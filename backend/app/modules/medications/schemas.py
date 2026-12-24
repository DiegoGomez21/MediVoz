from datetime import date, datetime, timedelta
from typing import Literal

from pydantic import BaseModel, ConfigDict, Field, field_validator, model_validator

from app.modules.reminders.validation import (
    ALL_DAYS,
    MAX_DOSE_QUANTITY,
    clean_instructions,
    validate_days_of_week,
    validate_dose_quantity,
    validate_time_of_day,
)


FrequencyType = Literal["times_per_day", "every_hours", "weekdays", "every_days", "as_needed"]
MAX_TIMES_PER_DAY = 6


def spread_every_hours(first_time: str, hours: int) -> list[str]:
    """Doses of one day for "every N hours", starting at the first dose."""
    start = datetime.strptime(first_time, "%H:%M")
    return sorted({(start + timedelta(hours=hours * step)).strftime("%H:%M") for step in range(24 // hours)})


class MedicationSchedule(BaseModel):
    """How the medication is taken. Mirrors the HL7 FHIR Timing idea: frequency, times, dose and bounds."""

    frequency_type: FrequencyType
    # Times per day, hours between doses or days between doses, depending on the type.
    frequency_value: int | None = Field(default=None, ge=1, le=90)
    times: list[str] = Field(default_factory=list, max_length=24)
    days_of_week: list[int] = Field(default_factory=lambda: list(ALL_DAYS))
    dose_quantity: float = Field(default=1, ge=0.5, le=MAX_DOSE_QUANTITY)
    start_date: date = Field(default_factory=date.today)
    end_date: date | None = None
    instructions: str | None = Field(default=None, max_length=160)

    @field_validator("times")
    @classmethod
    def validate_times(cls, value: list[str]) -> list[str]:
        return sorted({validate_time_of_day(time) for time in value})

    @field_validator("days_of_week")
    @classmethod
    def validate_days(cls, value: list[int]) -> list[int]:
        return validate_days_of_week(value)

    @field_validator("dose_quantity")
    @classmethod
    def validate_dose(cls, value: float) -> float:
        return validate_dose_quantity(value)

    @field_validator("instructions")
    @classmethod
    def clean_schedule_instructions(cls, value: str | None) -> str | None:
        return clean_instructions(value)

    @model_validator(mode="after")
    def validate_frequency(self):
        kind, value = self.frequency_type, self.frequency_value
        if self.end_date and self.end_date < self.start_date:
            raise ValueError("end_date must not be before start_date")
        if kind == "as_needed":
            self.times = []
            return self
        if not self.times:
            raise ValueError("at least one time is required")
        if kind == "times_per_day":
            if value is None or value > MAX_TIMES_PER_DAY or len(self.times) != value:
                raise ValueError("times_per_day needs as many distinct times as the frequency")
        elif kind == "every_hours":
            if value is None or value > 24 or 24 % value:
                raise ValueError("every_hours needs an interval that divides the day (1, 2, 3, 4, 6, 8, 12 or 24)")
            self.times = spread_every_hours(self.times[0], value)
        elif kind == "every_days" and (value is None or value < 2):
            raise ValueError("every_days needs an interval of at least 2 days")
        if kind != "weekdays":
            self.days_of_week = list(ALL_DAYS)
        return self


def _strip_and_reject_blank(value: str) -> str:
    cleaned = value.strip()
    if not cleaned:
        raise ValueError("must not be blank")
    return cleaned


def _strip_optional(value: str | None) -> str | None:
    if value is None:
        return value
    return value.strip() or None


# Far above any real box; it stops a mistyped or dictated number.
MAX_STOCK = 100_000


class MedicationBase(BaseModel):
    name: str = Field(min_length=1, max_length=120)
    dose_label: str = Field(min_length=1, max_length=120)
    stock_quantity: float = Field(default=0, ge=0, le=MAX_STOCK)
    critical_stock_quantity: int = Field(default=0, ge=0, le=MAX_STOCK)
    catalog_cum: str | None = Field(default=None, max_length=40)
    active_ingredient: str | None = Field(default=None, max_length=400)
    pharmaceutical_form: str | None = Field(default=None, max_length=120)
    laboratory: str | None = Field(default=None, max_length=255)
    schedule: MedicationSchedule | None = None

    @field_validator("name", "dose_label")
    @classmethod
    def strip_and_reject_blank(cls, value: str) -> str:
        return _strip_and_reject_blank(value)

    @field_validator("catalog_cum", "active_ingredient", "pharmaceutical_form", "laboratory")
    @classmethod
    def strip_catalog_fields(cls, value: str | None) -> str | None:
        return _strip_optional(value)

    @field_validator("stock_quantity")
    @classmethod
    def validate_stock_halves(cls, value: float | None) -> float | None:
        return value if value is None else validate_dose_quantity(value)


class MedicationCreate(MedicationBase):
    pass


class MedicationUpdate(BaseModel):
    name: str | None = Field(default=None, min_length=1, max_length=120)
    dose_label: str | None = Field(default=None, min_length=1, max_length=120)
    stock_quantity: float | None = Field(default=None, ge=0, le=MAX_STOCK)
    critical_stock_quantity: int | None = Field(default=None, ge=0, le=MAX_STOCK)
    catalog_cum: str | None = Field(default=None, max_length=40)
    active_ingredient: str | None = Field(default=None, max_length=400)
    pharmaceutical_form: str | None = Field(default=None, max_length=120)
    laboratory: str | None = Field(default=None, max_length=255)
    # Absent: reminders untouched. A schedule regenerates them; null removes the regimen.
    schedule: MedicationSchedule | None = None

    @field_validator("name", "dose_label")
    @classmethod
    def strip_optional_and_reject_blank(cls, value: str | None) -> str | None:
        if value is None:
            return value
        return _strip_and_reject_blank(value)

    @field_validator("catalog_cum", "active_ingredient", "pharmaceutical_form", "laboratory")
    @classmethod
    def strip_catalog_fields(cls, value: str | None) -> str | None:
        return _strip_optional(value)

    @field_validator("stock_quantity")
    @classmethod
    def validate_stock_halves(cls, value: float | None) -> float | None:
        return value if value is None else validate_dose_quantity(value)


class MedicationRead(MedicationBase):
    id: int
    created_at: datetime
    updated_at: datetime
    stock_quantity: float
    critical_stock_quantity: int
    is_stock_low: bool
    days_of_supply: int | None = None

    model_config = ConfigDict(from_attributes=True)
