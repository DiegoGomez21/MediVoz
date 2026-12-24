from datetime import datetime
from typing import Literal

from pydantic import AwareDatetime, BaseModel, Field, model_validator


Role = Literal["patient", "caregiver", "family"]


class DeviceCreated(BaseModel):
    token: str


class InviteCreate(BaseModel):
    """One person with a role, or neither to share everything with another phone of the same owner."""

    profile_id: int | None = None
    role: Role | None = None

    @model_validator(mode="after")
    def both_or_neither(self) -> "InviteCreate":
        if (self.profile_id is None) != (self.role is None):
            raise ValueError("profile_id and role go together")
        return self


class InviteCreated(BaseModel):
    code: str
    expires_at: AwareDatetime


class InviteRedeem(BaseModel):
    code: str = Field(max_length=40)


class LinkedDevice(BaseModel):
    id: int
    role: Role
    linked_at: datetime
    is_this_device: bool
