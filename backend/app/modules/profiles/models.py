from datetime import datetime, timezone

from sqlalchemy import Date, DateTime, String
from sqlalchemy.orm import Mapped, mapped_column

from app.database import Base


def utc_now() -> datetime:
    return datetime.now(timezone.utc)


class Profile(Base):
    """A person whose health MediVoz keeps. Which phones see whom is in modules/access."""

    __tablename__ = "profiles"

    id: Mapped[int] = mapped_column(primary_key=True, index=True)
    name: Mapped[str] = mapped_column(String(80), nullable=False)
    # Medical profile: what a doctor or an ambulance asks first. All optional.
    birth_date = mapped_column(Date, nullable=True)
    blood_type = mapped_column(String(3), nullable=True)
    allergies = mapped_column(String(500), nullable=True)
    conditions = mapped_column(String(500), nullable=True)
    emergency_name = mapped_column(String(80), nullable=True)
    emergency_phone = mapped_column(String(20), nullable=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utc_now, nullable=False)
