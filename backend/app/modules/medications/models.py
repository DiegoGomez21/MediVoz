from datetime import date, datetime, timezone

from sqlalchemy import JSON, DateTime, Float, ForeignKey, Integer, String
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.database import Base


def utc_now() -> datetime:
    return datetime.now(timezone.utc)


class Medication(Base):
    __tablename__ = "medications"

    id: Mapped[int] = mapped_column(primary_key=True, index=True)
    # Person who takes it. Nullable only so old databases can receive the column; start-up fills it in.
    profile_id = mapped_column(ForeignKey("profiles.id"), nullable=True, index=True)
    name: Mapped[str] = mapped_column(String(120), nullable=False, index=True)
    dose_label: Mapped[str] = mapped_column(String(120), nullable=False)
    # Float so half tablets can be discounted; SQLite keeps whole values as integers.
    stock_quantity: Mapped[float] = mapped_column(Float, default=0, nullable=False)
    critical_stock_quantity: Mapped[int] = mapped_column(Integer, default=0, nullable=False)
    # Dosing regimen as entered in the form (frequency, times, dose, dates); its reminders are generated from it.
    schedule = mapped_column(JSON, nullable=True)
    # Identification copied from the CUM catalog when the medication was picked from it.
    # Nullable columns are declared without Mapped[... | None]: SQLAlchemy 2.0.36 cannot resolve unions on Python 3.14.
    catalog_cum = mapped_column(String(40), nullable=True)
    active_ingredient = mapped_column(String(400), nullable=True)
    pharmaceutical_form = mapped_column(String(120), nullable=True)
    laboratory = mapped_column(String(255), nullable=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utc_now, nullable=False)
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True),
        default=utc_now,
        onupdate=utc_now,
        nullable=False,
    )

    reminders = relationship("Reminder", back_populates="medication", cascade="all, delete-orphan")

    @property
    def is_stock_low(self) -> bool:
        return self.stock_quantity <= self.critical_stock_quantity

    @property
    def days_of_supply(self) -> int | None:
        """Days the stock lasts with the current reminders; None when nothing is scheduled."""
        today = date.today()
        daily_units = sum(reminder.daily_units for reminder in self.reminders if reminder.is_active and not reminder.has_ended(today))
        if daily_units <= 0:
            return None
        return int(self.stock_quantity / daily_units)
