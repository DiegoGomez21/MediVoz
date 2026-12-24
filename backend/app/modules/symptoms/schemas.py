from datetime import datetime, timezone
from typing import Literal

from pydantic import BaseModel, ConfigDict, Field, field_validator


class SymptomCreate(BaseModel):
    name: str = Field(max_length=80)
    intensity: Literal[1, 2, 3] | None = None
    note: str | None = Field(default=None, max_length=300)

    @field_validator("name")
    @classmethod
    def clean_name(cls, value: str) -> str:
        value = " ".join(value.split())
        if not value:
            raise ValueError("name must not be blank")
        return value[:1].upper() + value[1:]

    @field_validator("note")
    @classmethod
    def blank_note_is_missing(cls, value: str | None) -> str | None:
        return (value or "").strip() or None


class SymptomRead(BaseModel):
    id: int
    name: str
    intensity: int | None
    note: str | None
    occurred_at: datetime

    model_config = ConfigDict(from_attributes=True)

    @field_validator("occurred_at")
    @classmethod
    def as_utc(cls, value: datetime) -> datetime:
        # SQLite gives back naive moments that were stored in UTC.
        return value if value.tzinfo else value.replace(tzinfo=timezone.utc)
