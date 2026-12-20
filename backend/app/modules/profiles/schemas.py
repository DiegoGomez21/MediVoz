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


class ProfileRead(BaseModel):
    id: int
    name: str

    model_config = ConfigDict(from_attributes=True)
