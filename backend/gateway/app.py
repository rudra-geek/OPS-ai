"""FastAPI API Gateway (replaces Spring Cloud Gateway).

Responsibilities:
- Validates JWTs and rejects logged-out tokens tracked in Redis
- Enforces per-user rate limits (default 100 req/min) in Redis
- Resolves target services via Service Discovery and proxies with Circuit Breakers
"""

from __future__ import annotations

from typing import Any

import httpx
from fastapi import APIRouter, FastAPI, HTTPException, Request, Response
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse
from starlette.middleware.base import BaseHTTPMiddleware

from backend.config_server.app import config_store
from backend.registry.app import registry
from backend.shared.circuit_breaker import circuit_registry
from backend.shared.redis_store import redis_store
from backend.shared.security import decode_and_validate_token

PUBLIC_PATH_PREFIXES = (
    "/health",
    "/docs",
    "/openapi.json",
    "/redoc",
    "/api/auth/login",
    "/api/auth/register",
)


class GatewayAuthAndRateLimitMiddleware(BaseHTTPMiddleware):
    """Receptionist middleware: checks JWT and applies Redis rate limiting."""

    async def dispatch(self, request: Request, call_next) -> Response:
        path = request.url.path

        if request.method == "OPTIONS" or any(path.startswith(p) for p in PUBLIC_PATH_PREFIXES):
            return await call_next(request)

        rate_subject = f"ip:{request.client.host if request.client else 'unknown'}"

        if path.startswith("/api/") or path.startswith("/gateway/"):
            auth_header = request.headers.get("authorization", "")
            if not auth_header.lower().startswith("bearer "):
                return JSONResponse(
                    status_code=401,
                    content={"detail": "Missing Bearer token at API Gateway"},
                )
            token = auth_header.split(" ", 1)[1].strip()
            try:
                claims = await decode_and_validate_token(token)
            except HTTPException as exc:
                return JSONResponse(status_code=exc.status_code, content={"detail": exc.detail})

            request.state.user = claims
            rate_subject = f"user:{claims.get('sub', rate_subject)}"

        gw_cfg = config_store.get_all().get("gateway", {})
        limit = int(gw_cfg.get("rate_limit_per_minute", 100))
        window = int(gw_cfg.get("rate_limit_window_seconds", 60))

        count, ttl = await redis_store.increment_rate_limit(
            f"rl:{rate_subject}", window_seconds=window
        )
        remaining = max(0, limit - count)

        if count > limit:
            return JSONResponse(
                status_code=429,
                content={"detail": f"Rate limit exceeded ({limit} requests per {window}s)"},
                headers={
                    "X-RateLimit-Limit": str(limit),
                    "X-RateLimit-Remaining": "0",
                    "Retry-After": str(ttl),
                },
            )

        response = await call_next(request)
        response.headers["X-RateLimit-Limit"] = str(limit)
        response.headers["X-RateLimit-Remaining"] = str(remaining)
        return response


proxy_router = APIRouter(prefix="/gateway", tags=["API Gateway Proxy"])


@proxy_router.api_route(
    "/{service_name}/{target_path:path}",
    methods=["GET", "POST", "PUT", "PATCH", "DELETE"],
)
async def proxy_to_registered_service(
    service_name: str,
    target_path: str,
    request: Request,
) -> Response:
    """Resolve `service_name` via Service Discovery and forward with a Circuit Breaker."""
    instance = registry.resolve(service_name)
    if instance is None:
        raise HTTPException(
            status_code=503,
            detail=f"Service '{service_name}' not found in Service Registry",
        )

    url = f"{instance.base_url}/{target_path.lstrip('/')}"
    body = await request.body()
    headers = {
        k: v
        for k, v in request.headers.items()
        if k.lower() not in {"host", "content-length"}
    }

    breaker = circuit_registry.get(f"gateway:{service_name}")

    async def _forward() -> httpx.Response:
        async with httpx.AsyncClient(timeout=15.0) as client:
            resp = await client.request(
                method=request.method,
                url=url,
                params=request.query_params,
                headers=headers,
                content=body if body else None,
            )
            if resp.status_code >= 500:
                raise RuntimeError(f"Upstream {service_name} returned {resp.status_code}")
            return resp

    def _fallback(exc: Exception) -> JSONResponse:
        return JSONResponse(
            status_code=503,
            content={
                "detail": f"Service '{service_name}' unavailable (circuit={breaker.state.value})",
                "reason": str(exc),
            },
        )

    result = await breaker.call(_forward, fallback=_fallback)
    if isinstance(result, JSONResponse):
        return result

    return Response(
        content=result.content,
        status_code=result.status_code,
        media_type=result.headers.get("content-type"),
    )


def add_gateway_middleware(app: FastAPI) -> None:
    """Attach CORS and Gateway JWT/RateLimit middleware to a FastAPI app."""
    app.add_middleware(GatewayAuthAndRateLimitMiddleware)
    app.add_middleware(
        CORSMiddleware,
        allow_origins=["*"],
        allow_credentials=True,
        allow_methods=["*"],
        allow_headers=["*"],
    )
