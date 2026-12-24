from datetime import date, datetime, timezone

from sqlalchemy import Date, DateTime, Float, ForeignKey, Index, Integer, String
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.database import Base


EVERY_DAY = "1,2,3,4,5,6,7"
STATUS_PENDING = "pending"
STATUS_TAKEN = "taken"
STATUS_SKIPPED = "skipped"


def utc_now() -> datetime:
    return datetime.now(timezone.utc)


class Reminder(Base):
    __tablename__ = "reminders"

    id: Mapped[int] = mapped_column(primary_key=True, index=True)
    medication_id: Mapped[int] = mapped_column(ForeignKey("medications.id", ondelete="CASCADE"), nullable=False, index=True)
    time_of_day: Mapped[str] = mapped_column(String(5), nullable=False, index=True)
    # ISO weekdays (1 = Monday ... 7 = Sunday) separated by commas.
    days_of_week: Mapped[str] = mapped_column(String(20), default=EVERY_DAY, nullable=False)
    # Units per dose in halves (0.5 = half a tablet).
    dose_quantity: Mapped[float] = mapped_column(Float, default=1, nullable=False)
    # Nullable columns are declared without Mapped[... | None]: SQLAlchemy 2.0.36 cannot resolve unions on Python 3.14.
    instructions = mapped_column(String(160), nullable=True)
    # Treatment window (inclusive); None means it has no start or no end.
    start_date = mapped_column(Date, nullable=True)
    end_date = mapped_column(Date, nullable=True)
    # Every N days counted from start_date; None means every scheduled weekday.
    interval_days = mapped_column(Integer, nullable=True)
    is_active: Mapped[bool] = mapped_column(default=True, nullable=False)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utc_now, nullable=False)
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True),
        default=utc_now,
        onupdate=utc_now,
        nullable=False,
    )

    medication = relationship("Medication", back_populates="reminders")
    dose_logs = relationship("DoseLog", back_populates="reminder", cascade="all, delete-orphan")

    @property
    def days(self) -> list[int]:
        return [int(day) for day in (self.days_of_week or EVERY_DAY).split(",") if day]

    def has_ended(self, day: date) -> bool:
        return self.end_date is not None and day > self.end_date

    def is_scheduled_on(self, day: date) -> bool:
        if self.has_ended(day) or (self.start_date is not None and day < self.start_date):
            return False
        if self.interval_days:
            return (day - (self.start_date or day)).days % self.interval_days == 0
        return day.isoweekday() in self.days

    @property
    def daily_units(self) -> float:
        """Average units per day, used to estimate how long the stock lasts."""
        if self.interval_days:
            return self.dose_quantity / self.interval_days
        return self.dose_quantity * len(self.days) / 7


class DoseLog(Base):
    __tablename__ = "dose_logs"
    __table_args__ = (Index("ix_dose_logs_reminder_day", "reminder_id", "scheduled_date"),)

    id: Mapped[int] = mapped_column(primary_key=True, index=True)
    reminder_id: Mapped[int] = mapped_column(ForeignKey("reminders.id", ondelete="CASCADE"), nullable=False, index=True)
    status: Mapped[str] = mapped_column(String(20), default=STATUS_TAKEN, nullable=False)
    # Local calendar day the dose belongs to; one log per reminder and day.
    scheduled_date = mapped_column(Date, nullable=True, index=True)
    # Units removed from the inventory, kept so that undoing the log restores them.
    units_deducted: Mapped[float] = mapped_column(Float, default=0, nullable=False)
    # Times the alarm was postponed; the dose may still end up taken, skipped or missed.
    snooze_count: Mapped[int] = mapped_column(Integer, default=0, nullable=False)
    taken_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utc_now, nullable=False)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utc_now, nullable=False)

    reminder = relationship("Reminder", back_populates="dose_logs")
