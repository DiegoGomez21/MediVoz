from datetime import datetime

from pydantic import BaseModel, ConfigDict, Field, field_validator


class MedicationBase(BaseModel):
    name: str = Field(min_length=1, max_length=120)
    dose_label: str = Field(min_length=1, max_length=120)
    stock_quantity: int = Field(default=0, ge=0)
    critical_stock_quantity: int = Field(default=0, ge=0)

    @field_validator("name", "dose_label")
    @classmethod
    def strip_and_reject_blank(cls, value: str) -> str:
        cleaned = value.strip()
        if not cleaned:
            raise ValueError("must not be blank")
        return cleaned


class MedicationCreate(MedicationBase):
    pass


class MedicationUpdate(BaseModel):
    name: str | None = Field(default=None, min_length=1, max_length=120)
    dose_label: str | None = Field(default=None, min_length=1, max_length=120)
    stock_quantity: int | None = Field(default=None, ge=0)
    critical_stock_quantity: int | None = Field(default=None, ge=0)

    @field_validator("name", "dose_label")
    @classmethod
    def strip_optional_and_reject_blank(cls, value: str | None) -> str | None:
        if value is None:
            return value
        cleaned = value.strip()
        if not cleaned:
            raise ValueError("must not be blank")
        return cleaned


class MedicationRead(MedicationBase):
    id: int
    created_at: datetime
    updated_at: datetime
    stock_quantity: int
    critical_stock_quantity: int
    is_stock_low: bool

    model_config = ConfigDict(from_attributes=True)
