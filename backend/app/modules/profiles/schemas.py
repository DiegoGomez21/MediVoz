from datetime import date
from typing import Literal

from pydantic import BaseModel, ConfigDict, Field, field_validator


class ProfileWrite(BaseModel):
    name: str = Field(max_length=80)

    @field_validator("name")
    @classmethod
    def reject_blank_name(cls, value: str) -> str:
        value = value.strip()
        if not value:
            raise ValueError("name must not be blank")
        return value


class ProfileCreate(ProfileWrite):
    # "patient": the person holds this phone. "caregiver": this phone looks after them.
    role: Literal["patient", "caregiver"] = "patient"


class ProfileRead(BaseModel):
    id: int
    name: str
    role: str

    model_config = ConfigDict(from_attributes=True)


class MedicalProfile(BaseModel):
    birth_date: date | None = None
    blood_type: Literal["O+", "O-", "A+", "A-", "B+", "B-", "AB+", "AB-"] | None = None
    allergies: str | None = Field(default=None, max_length=500)
    conditions: str | None = Field(default=None, max_length=500)
    emergency_name: str | None = Field(default=None, max_length=80)
    emergency_phone: str | None = Field(default=None, max_length=20, pattern=r"^[0-9+ ()-]*$")

    model_config = ConfigDict(from_attributes=True)

    @field_validator("allergies", "conditions", "emergency_name", "emergency_phone", mode="before")
    @classmethod
    def blank_is_missing(cls, value):
        return (value.strip() or None) if isinstance(value, str) else value

    @field_validator("birth_date")
    @classmethod
    def reject_impossible_birth(cls, value: date | None) -> date | None:
        if value is not None and not date(1900, 1, 1) <= value <= date.today():
            raise ValueError("birth_date is not possible")
        return value
