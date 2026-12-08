"""Service Catalog router with Redis caching."""

from __future__ import annotations

from typing import Any

from fastapi import APIRouter, Depends, HTTPException, status
from pydantic import BaseModel, Field
from sqlalchemy import select
from sqlalchemy.orm import Session

from backend.shared.database import get_db
from backend.shared.models import ServiceEntry
from backend.shared.redis_store import redis_store
from backend.shared.security import get_current_user

router = APIRouter(prefix="/services", tags=["Services"])

SERVICES_CACHE_KEY = "cache:services:all"


class ServiceCreate(BaseModel):
    """Payload to register a monitored service in the catalog."""

    name: str = Field(..., min_length=2)
    owner_team: str = "platform"
    tier: str = "tier-1"
    health_status: str = "healthy"
    endpoint_url: str = ""
    description: str = ""


class ServiceUpdate(BaseModel):
    """Payload to update service metadata or health status."""

    owner_team: str | None = None
    tier: str | None = None
    health_status: str | None = None
    endpoint_url: str | None = None
    description: str | None = None


def _serialize_service(svc: ServiceEntry) -> dict[str, Any]:
    return {
        "id": svc.id,
        "name": svc.name,
        "owner_team": svc.owner_team,
        "tier": svc.tier,
        "health_status": svc.health_status,
        "endpoint_url": svc.endpoint_url,
        "description": svc.description,
        "created_at": svc.created_at.isoformat() if svc.created_at else None,
    }


@router.get("")
async def list_services(
    db: Session = Depends(get_db),
    _: dict[str, Any] = Depends(get_current_user),
) -> dict[str, Any]:
    """List all monitored services (served from Redis cache when warm)."""
    cached = await redis_store.get_cache(SERVICES_CACHE_KEY)
    if cached is not None:
        return {"source": "redis-cache", "items": cached}

    rows = db.scalars(select(ServiceEntry).order_by(ServiceEntry.id.asc())).all()
    items = [_serialize_service(r) for r in rows]
    await redis_store.set_cache(SERVICES_CACHE_KEY, items, ttl_seconds=30)
    return {"source": "database", "items": items}


@router.post("", status_code=status.HTTP_201_CREATED)
async def create_service(
    payload: ServiceCreate,
    db: Session = Depends(get_db),
    _: dict[str, Any] = Depends(get_current_user),
) -> dict[str, Any]:
    """Add a service to the catalog and invalidate cache."""
    existing = db.scalar(select(ServiceEntry).where(ServiceEntry.name == payload.name))
    if existing is not None:
        raise HTTPException(status_code=409, detail="Service with this name already exists")

    svc = ServiceEntry(
        name=payload.name,
        owner_team=payload.owner_team,
        tier=payload.tier,
        health_status=payload.health_status,
        endpoint_url=payload.endpoint_url,
        description=payload.description,
    )
    db.add(svc)
    db.commit()
    db.refresh(svc)
    await redis_store.delete_cache(SERVICES_CACHE_KEY)
    return _serialize_service(svc)


@router.patch("/{service_id}")
async def update_service(
    service_id: int,
    payload: ServiceUpdate,
    db: Session = Depends(get_db),
    _: dict[str, Any] = Depends(get_current_user),
) -> dict[str, Any]:
    """Update a service entry and invalidate cache."""
    svc = db.get(ServiceEntry, service_id)
    if svc is None:
        raise HTTPException(status_code=404, detail="Service not found")

    for field, value in payload.model_dump(exclude_none=True).items():
        setattr(svc, field, value)

    db.commit()
    db.refresh(svc)
    await redis_store.delete_cache(SERVICES_CACHE_KEY)
    return _serialize_service(svc)
