"""Approvals router with RBAC enforcement for reviewers."""

from __future__ import annotations

from datetime import datetime, timezone
from typing import Any

from fastapi import APIRouter, Depends, HTTPException, status
from pydantic import BaseModel, Field
from sqlalchemy import select
from sqlalchemy.orm import Session

from backend.shared.database import get_db
from backend.shared.messaging import rabbitmq_queue
from backend.shared.models import Approval, Incident
from backend.shared.security import get_current_user, require_roles

router = APIRouter(prefix="/approvals", tags=["Approvals"])


class ApprovalCreate(BaseModel):
    """Payload to request an operational approval."""

    incident_id: int
    action_type: str = Field(..., min_length=2, max_length=100)
    reason: str = ""


class ApprovalDecision(BaseModel):
    """Payload to approve or reject a pending request."""

    decision: str = Field(..., pattern="^(approved|rejected)$")
    decision_note: str = ""


def _serialize_approval(app_row: Approval) -> dict[str, Any]:
    return {
        "id": app_row.id,
        "incident_id": app_row.incident_id,
        "action_type": app_row.action_type,
        "reason": app_row.reason,
        "status": app_row.status,
        "requested_by_id": app_row.requested_by_id,
        "reviewed_by_id": app_row.reviewed_by_id,
        "decision_note": app_row.decision_note,
        "created_at": app_row.created_at.isoformat() if app_row.created_at else None,
        "reviewed_at": app_row.reviewed_at.isoformat() if app_row.reviewed_at else None,
    }


@router.get("")
def list_approvals(
    db: Session = Depends(get_db),
    _: dict[str, Any] = Depends(get_current_user),
) -> list[dict[str, Any]]:
    """List all approval requests."""
    rows = db.scalars(select(Approval).order_by(Approval.id.desc())).all()
    return [_serialize_approval(r) for r in rows]


@router.post("", status_code=status.HTTP_201_CREATED)
def request_approval(
    payload: ApprovalCreate,
    db: Session = Depends(get_db),
    user: dict[str, Any] = Depends(get_current_user),
) -> dict[str, Any]:
    """Create a pending approval request for an incident."""
    if db.get(Incident, payload.incident_id) is None:
        raise HTTPException(status_code=404, detail="Incident not found")

    row = Approval(
        incident_id=payload.incident_id,
        action_type=payload.action_type,
        reason=payload.reason,
        status="pending",
        requested_by_id=int(user["sub"]),
    )
    db.add(row)
    db.commit()
    db.refresh(row)
    return _serialize_approval(row)


@router.post("/{approval_id}/decide")
async def decide_approval(
    approval_id: int,
    payload: ApprovalDecision,
    db: Session = Depends(get_db),
    reviewer: dict[str, Any] = Depends(require_roles("admin", "approver")),
) -> dict[str, Any]:
    """Approve or reject a request (requires `admin` or `approver` role)."""
    row = db.get(Approval, approval_id)
    if row is None:
        raise HTTPException(status_code=404, detail="Approval request not found")
    if row.status != "pending":
        raise HTTPException(status_code=409, detail=f"Approval is already {row.status}")

    row.status = payload.decision
    row.decision_note = payload.decision_note
    row.reviewed_by_id = int(reviewer["sub"])
    row.reviewed_at = datetime.now(timezone.utc)
    db.commit()
    db.refresh(row)

    serialized = _serialize_approval(row)
    if row.status == "approved":
        await rabbitmq_queue.enqueue(
            queue_name="ops.tasks",
            task_type="run_approved_fix",
            payload={
                "approval_id": row.id,
                "incident_id": row.incident_id,
                "action_type": row.action_type,
            },
        )
    return serialized
