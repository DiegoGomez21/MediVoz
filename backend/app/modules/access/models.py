from datetime import datetime, timezone

from sqlalchemy import DateTime, ForeignKey, String, UniqueConstraint
from sqlalchemy.orm import Mapped, mapped_column

from app.database import Base


# What a phone may do with a person's data. "patient" and "caregiver" change it; "family" only reads.
PATIENT, CAREGIVER, FAMILY = "patient", "caregiver", "family"


def utc_now() -> datetime:
    return datetime.now(timezone.utc)


class Device(Base):
    """A phone. It proves who it is with a random secret; only the hash of that secret is stored."""

    __tablename__ = "devices"

    id: Mapped[int] = mapped_column(primary_key=True)
    token_hash: Mapped[str] = mapped_column(String(64), unique=True, nullable=False)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utc_now, nullable=False)


class DeviceAccess(Base):
    """A person a phone can see."""

    __tablename__ = "device_access"
    __table_args__ = (UniqueConstraint("device_id", "profile_id"),)

    id: Mapped[int] = mapped_column(primary_key=True)
    device_id: Mapped[int] = mapped_column(ForeignKey("devices.id", ondelete="CASCADE"), nullable=False, index=True)
    profile_id: Mapped[int] = mapped_column(ForeignKey("profiles.id", ondelete="CASCADE"), nullable=False, index=True)
    role: Mapped[str] = mapped_column(String(10), nullable=False)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utc_now, nullable=False)


class Invite(Base):
    """A code, shown as a QR, that links another phone. It works once and only for a while."""

    __tablename__ = "invites"

    id: Mapped[int] = mapped_column(primary_key=True)
    code_hash: Mapped[str] = mapped_column(String(64), unique=True, nullable=False)
    # Phone that made it. Without profile_id the new phone gets everything that phone can see.
    device_id = mapped_column(ForeignKey("devices.id", ondelete="CASCADE"), nullable=True)
    profile_id = mapped_column(ForeignKey("profiles.id", ondelete="CASCADE"), nullable=True)
    role = mapped_column(String(10), nullable=True)
    expires_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False)
    used_at = mapped_column(DateTime(timezone=True), nullable=True)
