"""Service catalog ORM model."""

from __future__ import annotations

from datetime import datetime, timezone
from typing import TYPE_CHECKING

from sqlalchemy import DateTime, Integer, String, Text
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.core.database import Base

if TYPE_CHECKING:
    from app.models.incident import Incident


def _utcnow() -> datetime:
    return datetime.now(timezone.utc)


class ServiceEntry(Base):
    """Monitored backend/infrastructure service catalog entry."""

    __tablename__ = "services"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, index=True)
    name: Mapped[str] = mapped_column(String(120), unique=True, index=True, nullable=False)
    owner_team: Mapped[str] = mapped_column(String(120), default="platform", nullable=False)
    tier: Mapped[str] = mapped_column(String(32), default="tier-1", nullable=False)
    health_status: Mapped[str] = mapped_column(String(32), default="healthy", nullable=False)
    endpoint_url: Mapped[str] = mapped_column(String(255), default="", nullable=False)
    description: Mapped[str] = mapped_column(Text, default="", nullable=False)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=_utcnow)

    incidents: Mapped[list["Incident"]] = relationship(back_populates="service")
