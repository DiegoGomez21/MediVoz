from pydantic import BaseModel, Field, field_validator


class VoiceCommandRequest(BaseModel):
    text: str = Field(min_length=1, max_length=500)

    @field_validator("text")
    @classmethod
    def reject_blank_text(cls, value: str) -> str:
        cleaned = value.strip()
        if not cleaned:
            raise ValueError("text must not be blank")
        return cleaned


class VoiceEntities(BaseModel):
    medication_id: int | None = None
    medication_name: str | None = None
    time_of_day: str | None = None


class VoiceCommandResponse(BaseModel):
    intent: str
    entities: VoiceEntities
    success: bool
    response_text: str


class IntentMetric(BaseModel):
    intent: str
    total: int
    successful: int


class VoiceMetrics(BaseModel):
    total: int
    successful: int
    success_rate: float
    by_intent: list[IntentMetric]
