"""Service Discovery API router."""

from __future__ import annotations

from dataclasses import asdict

from fastapi import APIRouter, HTTPException
from pydantic import BaseModel, Field

from app.services.registry import registry

router = APIRouter(prefix="/registry", tags=["Service Discovery"])


class RegisterRequest(BaseModel):
    service_name: str = Field(..., min_length=2)
    instance_id: str = Field(..., min_length=1)
    base_url: str = Field(..., min_length=4)
    health_url: str = ""
    metadata: dict[str, str] = Field(default_factory=dict)


class HeartbeatRequest(BaseModel):
    service_name: str
    instance_id: str


@router.post("/register")
async def register_service(payload: RegisterRequest) -> dict[str, object]:
    """Register a microservice in the directory."""
    inst = registry.register(
        service_name=payload.service_name,
        instance_id=payload.instance_id,
        base_url=payload.base_url,
        health_url=payload.health_url,
        metadata=payload.metadata,
    )
    return {"status": "registered", "instance": asdict(inst)}


@router.post("/heartbeat")
async def heartbeat(payload: HeartbeatRequest) -> dict[str, str]:
    """Renew an instance's registration TTL."""
    ok = registry.heartbeat(payload.service_name, payload.instance_id)
    if not ok:
        raise HTTPException(status_code=404, detail="Service instance not registered")
    return {"status": "alive"}


@router.delete("/deregister/{service_name}/{instance_id}")
async def deregister_service(service_name: str, instance_id: str) -> dict[str, str]:
    """Deregister a service instance."""
    ok = registry.deregister(service_name, instance_id)
    if not ok:
        raise HTTPException(status_code=404, detail="Service instance not found")
    return {"status": "deregistered"}


@router.get("/services")
async def list_services() -> dict[str, object]:
    """List all active registered services."""
    return {"services": registry.list_all()}


@router.get("/resolve/{service_name}")
async def resolve_service(service_name: str) -> dict[str, object]:
    """Resolve a service name to a live instance URL."""
    inst = registry.resolve(service_name)
    if inst is None:
        raise HTTPException(status_code=404, detail=f"Service '{service_name}' not available")
    return {"service_name": service_name, "instance": asdict(inst)}
