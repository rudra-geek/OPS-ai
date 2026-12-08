"""Governance and Remediation Policies API router."""

from __future__ import annotations

from typing import Any

from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.core.database import get_db
from app.core.security import get_current_user, require_roles
from app.models.policy import Policy
from app.schemas import PolicyCreate, PolicyEvaluateRequest

router = APIRouter(prefix="/policies", tags=["Policies"])


def _serialize_policy(p: Policy) -> dict[str, Any]:
    return {
        "id": p.id,
        "name": p.name,
        "description": p.description,
        "rule_type": p.rule_type,
        "condition_expr": p.condition_expr,
        "action": p.action,
        "enabled": p.enabled,
        "created_at": p.created_at.isoformat() if p.created_at else None,
    }


@router.get("")
def list_policies(
    db: Session = Depends(get_db),
    _: dict[str, Any] = Depends(get_current_user),
) -> list[dict[str, Any]]:
    """List all governance policies."""
    rows = db.scalars(select(Policy).order_by(Policy.id.asc())).all()
    return [_serialize_policy(r) for r in rows]


@router.post("", status_code=status.HTTP_201_CREATED)
def create_policy(
    payload: PolicyCreate,
    db: Session = Depends(get_db),
    _: dict[str, Any] = Depends(require_roles("admin", "approver")),
) -> dict[str, Any]:
    """Create a new policy (admin/approver only)."""
    existing = db.scalar(select(Policy).where(Policy.name == payload.name))
    if existing is not None:
        raise HTTPException(status_code=409, detail="Policy with this name already exists")

    policy = Policy(
        name=payload.name,
        description=payload.description,
        rule_type=payload.rule_type,
        condition_expr=payload.condition_expr,
        action=payload.action,
        enabled=payload.enabled,
    )
    db.add(policy)
    db.commit()
    db.refresh(policy)
    return _serialize_policy(policy)


@router.post("/evaluate")
def evaluate_policies(
    payload: PolicyEvaluateRequest,
    db: Session = Depends(get_db),
    _: dict[str, Any] = Depends(get_current_user),
) -> dict[str, Any]:
    """Evaluate enabled policies against an incident context."""
    rows = db.scalars(select(Policy).where(Policy.enabled.is_(True))).all()
    matched = []
    for p in rows:
        expr = p.condition_expr.lower()
        if payload.severity.lower() in expr or payload.service_tier.lower() in expr or expr == "*":
            matched.append({"policy": p.name, "action": p.action, "rule_type": p.rule_type})
    return {"matched_count": len(matched), "matches": matched}
