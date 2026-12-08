"""Pydantic request and response schemas."""

from __future__ import annotations

from typing import Any

from pydantic import BaseModel, Field


class RegisterRequest(BaseModel):
    email: str = Field(..., min_length=3)
    full_name: str = Field(..., min_length=1)
    password: str = Field(..., min_length=6)
    role: str = Field(default="engineer")


class LoginRequest(BaseModel):
    email: str
    password: str


class TokenResponse(BaseModel):
    access_token: str
    token_type: str = "bearer"
    expires_in: int
    user: dict[str, Any]


class ServiceCreate(BaseModel):
    name: str = Field(..., min_length=2)
    owner_team: str = "platform"
    tier: str = "tier-1"
    health_status: str = "healthy"
    endpoint_url: str = ""
    description: str = ""


class ServiceUpdate(BaseModel):
    owner_team: str | None = None
    tier: str | None = None
    health_status: str | None = None
    endpoint_url: str | None = None
    description: str | None = None


class IncidentCreate(BaseModel):
    title: str = Field(..., min_length=3, max_length=200)
    description: str = ""
    severity: str = Field(default="medium", pattern="^(low|medium|high|critical)$")
    service_id: int | None = None


class IncidentUpdate(BaseModel):
    status: str | None = Field(
        default=None, pattern="^(open|investigating|mitigated|resolved)$"
    )
    severity: str | None = Field(
        default=None, pattern="^(low|medium|high|critical)$"
    )
    ai_summary: str | None = None


class ApprovalCreate(BaseModel):
    incident_id: int
    action_type: str = Field(..., min_length=2, max_length=100)
    reason: str = ""


class ApprovalDecision(BaseModel):
    decision: str = Field(..., pattern="^(approved|rejected)$")
    decision_note: str = ""


class PolicyCreate(BaseModel):
    name: str = Field(..., min_length=2, max_length=120)
    description: str = ""
    rule_type: str = "remediation"
    condition_expr: str = Field(..., min_length=1)
    action: str = Field(..., min_length=1)
    enabled: bool = True


class PolicyEvaluateRequest(BaseModel):
    severity: str = "medium"
    service_tier: str = "tier-1"


class AIAnalyzeRequest(BaseModel):
    prompt: str = Field(..., min_length=1)
    model: str | None = None
    simulate_failure: bool = False
