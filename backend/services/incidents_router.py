"""Incident Management router with distributed Redis task locking."""

from __future__ import annotations

import uuid
from typing import Any

from fastapi import APIRouter, Depends, HTTPException, status
from pydantic import BaseModel, Field
from sqlalchemy import select
from sqlalchemy.orm import Session

from backend.shared.database import get_db
from backend.shared.messaging import kafka_bus
from backend.shared.models import Incident, ServiceEntry
from backend.shared.redis_store import redis_store
from backend.shared.security import get_current_user

router = APIRouter(prefix="/incidents", tags=["Incidents"])


class IncidentCreate(BaseModel):
    """Payload to create an operational incident."""

    title: str = Field(..., min_length=3, max_length=200)
    description: str = ""
    severity: str = Field(default="medium", pattern="^(low|medium|high|critical)$")
    service_id: int | None = None


class IncidentUpdate(BaseModel):
    """Payload to update an incident."""

    status: str | None = Field(
        default=None, pattern="^(open|investigating|mitigated|resolved)$"
    )
    severity: str | None = Field(
        default=None, pattern="^(low|medium|high|critical)$"
    )
    ai_summary: str | None = None


def _serialize_incident(inc: Incident) -> dict[str, Any]:
    return {
        "id": inc.id,
        "title": inc.title,
        "description": inc.description,
        "severity": inc.severity,
        "status": inc.status,
        "service_id": inc.service_id,
        "reporter_id": inc.reporter_id,
        "ai_summary": inc.ai_summary,
        "created_at": inc.created_at.isoformat() if inc.created_at else None,
        "updated_at": inc.updated_at.isoformat() if inc.updated_at else None,
    }


@router.get("")
def list_incidents(
    status_filter: str | None = None,
    db: Session = Depends(get_db),
    _: dict[str, Any] = Depends(get_current_user),
) -> list[dict[str, Any]]:
    """List incidents, optionally filtered by status."""
    stmt = select(Incident).order_by(Incident.id.desc())
    if status_filter:
        stmt = stmt.where(Incident.status == status_filter)
    rows = db.scalars(stmt).all()
    return [_serialize_incident(r) for r in rows]


@router.post("", status_code=status.HTTP_201_CREATED)
async def create_incident(
    payload: IncidentCreate,
    db: Session = Depends(get_db),
    user: dict[str, Any] = Depends(get_current_user),
) -> dict[str, Any]:
    """Create a new incident and emit an `incident.created` event to Kafka."""
    if payload.service_id is not None and db.get(ServiceEntry, payload.service_id) is None:
        raise HTTPException(status_code=404, detail="Referenced service_id not found")

    inc = Incident(
        title=payload.title,
        description=payload.description,
        severity=payload.severity,
        status="open",
        service_id=payload.service_id,
        reporter_id=int(user["sub"]) if user.get("sub") else None,
    )
    db.add(inc)
    db.commit()
    db.refresh(inc)
    serialized = _serialize_incident(inc)
    await kafka_bus.publish(
        topic="ops.events",
        event_type="incident.created",
        payload=serialized,
        key=str(inc.id),
    )
    return serialized


@router.get("/{incident_id}")
def get_incident(
    incident_id: int,
    db: Session = Depends(get_db),
    _: dict[str, Any] = Depends(get_current_user),
) -> dict[str, Any]:
    """Get a single incident by ID."""
    inc = db.get(Incident, incident_id)
    if inc is None:
        raise HTTPException(status_code=404, detail="Incident not found")
    return _serialize_incident(inc)


@router.patch("/{incident_id}")
def update_incident(
    incident_id: int,
    payload: IncidentUpdate,
    db: Session = Depends(get_db),
    _: dict[str, Any] = Depends(get_current_user),
) -> dict[str, Any]:
    """Update incident status, severity, or AI summary."""
    inc = db.get(Incident, incident_id)
    if inc is None:
        raise HTTPException(status_code=404, detail="Incident not found")

    for field, value in payload.model_dump(exclude_none=True).items():
        setattr(inc, field, value)

    db.commit()
    db.refresh(inc)
    return _serialize_incident(inc)


@router.post("/{incident_id}/triage")
async def triage_incident(
    incident_id: int,
    db: Session = Depends(get_db),
    _: dict[str, Any] = Depends(get_current_user),
) -> dict[str, Any]:
    """Run automated triage on an incident under a distributed Redis lock."""
    inc = db.get(Incident, incident_id)
    if inc is None:
        raise HTTPException(status_code=404, detail="Incident not found")

    lock_name = f"incident-triage:{incident_id}"
    owner = str(uuid.uuid4())
    acquired = await redis_store.acquire_lock(lock_name, owner=owner, ttl_seconds=30)
    if not acquired:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="Triage already in progress by another worker",
        )

    try:
        inc.status = "investigating"
        inc.ai_summary = (
            f"Automated triage for '{inc.title}' (severity={inc.severity}): "
            "Check recent deployments, error spikes, and dependency circuit breakers."
        )
        db.commit()
        db.refresh(inc)
        return {"triage_lock_owner": owner, "incident": _serialize_incident(inc)}
    finally:
        await redis_store.release_lock(lock_name, owner=owner)
