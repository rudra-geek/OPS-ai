"""Unified OPSai FastAPI Application.

Combines the API Gateway (JWT + Redis rate limiting + proxy), Service Discovery,
Config Server, and all FastAPI domain services (Auth, Services, Incidents,
Approvals, Policies, AI with Circuit Breaker) behind `/api`.
"""

from __future__ import annotations

from contextlib import asynccontextmanager

from fastapi import FastAPI

from backend.shared.env import load_env

load_env()

from backend.config_server.app import router as config_router
from backend.gateway.app import add_gateway_middleware, proxy_router
from backend.registry.app import registry, router as registry_router
from backend.services.ai_router import router as ai_router
from backend.services.approvals_router import router as approvals_router
from backend.services.auth_router import router as auth_router
from backend.services.incidents_router import router as incidents_router
from backend.services.messaging_router import router as messaging_router
from backend.services.policies_router import router as policies_router
from backend.services.services_router import router as services_router
from backend.shared.database import init_db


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
            "Service Discovery, Config Server, SQLAlchemy ORM, Redis store, and Circuit Breakers."
        ),
        version="1.0.0",
        lifespan=lifespan,
    )

    add_gateway_middleware(app)

    # Core domain routers mounted under /api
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

    # Gateway dynamic proxy for external/split microservice instances
    app.include_router(proxy_router)

    @app.get("/health", tags=["Health"])
    async def health() -> dict[str, str]:
        return {"status": "UP", "framework": "fastapi"}

    return app


app = create_app()
