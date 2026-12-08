"""Unified OPSai FastAPI Application."""

from __future__ import annotations

import sys
from contextlib import asynccontextmanager
from pathlib import Path

# Ensure `backend/` is on sys.path whether started from root or `backend/`
_BACKEND_DIR = str(Path(__file__).resolve().parent.parent)
if _BACKEND_DIR not in sys.path:
    sys.path.insert(0, _BACKEND_DIR)

from fastapi import FastAPI  # noqa: E402

from app.api.ai import router as ai_router  # noqa: E402
from app.api.approvals import router as approvals_router  # noqa: E402
from app.api.auth import router as auth_router  # noqa: E402
from app.api.incidents import router as incidents_router  # noqa: E402
from app.api.messaging import router as messaging_router  # noqa: E402
from app.api.policies import router as policies_router  # noqa: E402
from app.api.registry import router as registry_router  # noqa: E402
from app.api.services import router as services_router  # noqa: E402
from app.core.config import load_env, router as config_router  # noqa: E402
from app.core.database import init_db  # noqa: E402
from app.services.gateway import add_gateway_middleware, proxy_router  # noqa: E402
from app.services.registry import registry  # noqa: E402

load_env()


@asynccontextmanager
async def lifespan(_: FastAPI):
    """Initialize database tables and register core logical services."""
    init_db()
    for svc_name in (
        "auth-service",
        "incident-service",
        "service-catalog",
        "approval-service",
        "policy-service",
        "ai-service",
    ):
        registry.register(
            service_name=svc_name,
            instance_id=f"{svc_name}-local-1",
            base_url="http://127.0.0.1:8000/api",
        )
    yield


def create_app() -> FastAPI:
    """Build and configure the FastAPI application."""
    app = FastAPI(
        title="OPSai FastAPI Platform",
        description=(
            "FastAPI microservices architecture with API Gateway (JWT + Redis rate limiting), "
            "Service Discovery, Config Server, SQLAlchemy ORM, Redis store, "
            "Circuit Breakers, and Kafka/RabbitMQ messaging."
        ),
        version="1.0.0",
        lifespan=lifespan,
    )

    add_gateway_middleware(app)

    for domain_router in (
        auth_router,
        services_router,
        incidents_router,
        approvals_router,
        policies_router,
        ai_router,
        messaging_router,
        config_router,
        registry_router,
    ):
        app.include_router(domain_router, prefix="/api")

    app.include_router(proxy_router)

    @app.get("/health", tags=["Health"])
    async def health() -> dict[str, str]:
        return {"status": "UP", "framework": "fastapi"}

    return app


app = create_app()
