from datetime import date, datetime

from pydantic import BaseModel, ConfigDict, Field, field_validator, model_validator

from app.modules.medications.schemas import MedicationRead
from app.modules.reminders.validation import (  # noqa: F401 (re-exported)
    ALL_DAYS,
    MAX_DOSE_QUANTITY,
    TIME_OF_DAY_PATTERN,
    clean_instructions,
    validate_days_of_week,
    validate_dose_quantity,
    validate_time_of_day,
)


class ReminderCreate(BaseModel):
    medication_id: int = Field(gt=0)
    time_of_day: str
    days_of_week: list[int] = Field(default_factory=lambda: list(ALL_DAYS))
    dose_quantity: float = Field(default=1, ge=0.5, le=MAX_DOSE_QUANTITY)
    instructions: str | None = Field(default=None, max_length=160)
    is_active: bool = True
    start_date: date | None = None
    end_date: date | None = None
    interval_days: int | None = Field(default=None, ge=1, le=90)

    @field_validator("time_of_day")
    @classmethod
    def validate_create_time_of_day(cls, value: str) -> str:
        return validate_time_of_day(value)

    @field_validator("days_of_week")
    @classmethod
    def validate_create_days(cls, value: list[int]) -> list[int]:
        return validate_days_of_week(value)

    @field_validator("instructions")
    @classmethod
    def clean_create_instructions(cls, value: str | None) -> str | None:
        return clean_instructions(value)

    @field_validator("dose_quantity")
    @classmethod
    def validate_create_dose(cls, value: float) -> float:
        return validate_dose_quantity(value)

    @model_validator(mode="after")
    def validate_create_window(self):
        if self.start_date and self.end_date and self.end_date < self.start_date:
            raise ValueError("end_date must not be before start_date")
        return self


class ReminderUpdate(BaseModel):
    medication_id: int | None = Field(default=None, gt=0)
    time_of_day: str | None = None
    days_of_week: list[int] | None = None
    dose_quantity: float | None = Field(default=None, ge=0.5, le=MAX_DOSE_QUANTITY)
    instructions: str | None = Field(default=None, max_length=160)
    is_active: bool | None = None
    start_date: date | None = None
    end_date: date | None = None
    interval_days: int | None = Field(default=None, ge=1, le=90)

    @field_validator("time_of_day")
    @classmethod
    def validate_update_time_of_day(cls, value: str | None) -> str | None:
        if value is None:
            return value
        return validate_time_of_day(value)

    @field_validator("days_of_week")
    @classmethod
    def validate_update_days(cls, value: list[int] | None) -> list[int] | None:
        if value is None:
            return value
        return validate_days_of_week(value)

    @field_validator("instructions")
    @classmethod
    def clean_update_instructions(cls, value: str | None) -> str | None:
        return clean_instructions(value)

    @field_validator("dose_quantity")
    @classmethod
    def validate_update_dose(cls, value: float | None) -> float | None:
        return value if value is None else validate_dose_quantity(value)


class ReminderRead(BaseModel):
    id: int
    medication_id: int
    time_of_day: str
    days_of_week: list[int]
    dose_quantity: float
    instructions: str | None
    is_active: bool
    start_date: date | None = None
    end_date: date | None = None
    interval_days: int | None = None
    created_at: datetime
    updated_at: datetime
    medication: MedicationRead

    model_config = ConfigDict(from_attributes=True)

    @field_validator("days_of_week", mode="before")
    @classmethod
    def split_stored_days(cls, value):
        if isinstance(value, str):
            return [int(day) for day in value.split(",") if day]
        return value


class TodayReminderRead(ReminderRead):
    """A reminder scheduled for the day with what happened to its dose."""

    today_status: str
    today_logged_at: datetime | None = None


class DoseLogRead(BaseModel):
    id: int
    reminder_id: int
    status: str
    scheduled_date: date | None = None
    snooze_count: int = 0
    taken_at: datetime
    created_at: datetime

    model_config = ConfigDict(from_attributes=True)


class AdherenceDay(BaseModel):
    date: date
    scheduled: int
    taken: int
    skipped: int
    missed: int
    snoozed: int = 0


class AdherenceReport(BaseModel):
    days: list[AdherenceDay]
    scheduled: int
    taken: int
    skipped: int
    missed: int
    snoozed: int = 0
    rate: float | None
