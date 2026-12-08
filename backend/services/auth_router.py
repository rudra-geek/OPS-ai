"""Authentication service router: register, login (JWT), logout (Redis revocation)."""

from __future__ import annotations

import time
from typing import Any

from fastapi import APIRouter, Depends, HTTPException, status
from fastapi.security import HTTPAuthorizationCredentials
from pydantic import BaseModel, Field
from sqlalchemy import select
from sqlalchemy.orm import Session

from backend.shared.database import get_db
from backend.shared.models import User
from backend.shared.redis_store import redis_store
from backend.shared.security import (
    bearer_scheme,
    create_access_token,
    get_current_user,
    hash_password,
    verify_password,
)

router = APIRouter(prefix="/auth", tags=["Auth"])


class RegisterRequest(BaseModel):
    """User registration payload."""

    email: str = Field(..., min_length=3)
    full_name: str = Field(..., min_length=1)
    password: str = Field(..., min_length=6)
    role: str = Field(default="engineer")


class LoginRequest(BaseModel):
    """User login payload."""

    email: str
    password: str


class TokenResponse(BaseModel):
    """JWT login response."""

    access_token: str
    token_type: str = "bearer"
    expires_in: int
    user: dict[str, Any]


@router.post("/register", status_code=status.HTTP_201_CREATED)
def register(payload: RegisterRequest, db: Session = Depends(get_db)) -> dict[str, Any]:
    """Create a new user account."""
    existing = db.scalar(select(User).where(User.email == payload.email.lower().strip()))
    if existing is not None:
        raise HTTPException(status_code=409, detail="Email is already registered")

    allowed_roles = {"engineer", "approver", "admin", "viewer"}
    role = payload.role if payload.role in allowed_roles else "engineer"

    user = User(
        email=payload.email.lower().strip(),
        full_name=payload.full_name.strip(),
        hashed_password=hash_password(payload.password),
        role=role,
    )
    db.add(user)
    db.commit()
    db.refresh(user)

    return {
        "id": user.id,
        "email": user.email,
        "full_name": user.full_name,
        "role": user.role,
    }


@router.post("/login", response_model=TokenResponse)
def login(payload: LoginRequest, db: Session = Depends(get_db)) -> TokenResponse:
    """Verify credentials and issue a signed JWT."""
    user = db.scalar(select(User).where(User.email == payload.email.lower().strip()))
    if user is None or not verify_password(payload.password, user.hashed_password):
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid email or password",
        )
    if not user.is_active:
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="User is disabled")

    token, _, expires_in = create_access_token(
        user_id=user.id,
        email=user.email,
        role=user.role,
    )
    return TokenResponse(
        access_token=token,
        expires_in=expires_in,
        user={
            "id": user.id,
            "email": user.email,
            "full_name": user.full_name,
            "role": user.role,
        },
    )


@router.post("/logout")
async def logout(
    user: dict[str, Any] = Depends(get_current_user),
    credentials: HTTPAuthorizationCredentials | None = Depends(bearer_scheme),
) -> dict[str, str]:
    """Revoke the current JWT in Redis so it cannot be reused."""
    jti = user.get("jti")
    exp = int(user.get("exp", 0))
    ttl = max(60, exp - int(time.time()))
    if jti:
        await redis_store.revoke_token(str(jti), ttl_seconds=ttl)
    return {"status": "logged_out"}


@router.get("/me")
async def me(user: dict[str, Any] = Depends(get_current_user)) -> dict[str, Any]:
    """Return the caller's identity and role directly from their JWT."""
    return {
        "user_id": user.get("sub"),
        "email": user.get("email"),
        "role": user.get("role"),
        "jti": user.get("jti"),
    }
