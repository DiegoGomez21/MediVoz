from typing import Literal

from pydantic import BaseModel, Field, field_validator


class VoicePending(BaseModel):
    """Question the assistant is waiting on. Held by the client so the backend stays stateless (RNF-02)."""

    intent: Literal["crear_recordatorio", "registrar_toma"]
    slot: Literal["medication", "time"]
    medication_id: int | None = None
    time_of_day: str | None = Field(default=None, pattern=r"^([01]\d|2[0-3]):[0-5]\d$")
    attempts: int = Field(default=1, ge=1, le=2)


class VoiceCommandRequest(BaseModel):
    text: str = Field(min_length=1, max_length=500)
    pending: VoicePending | None = None
    # Consent from the app's settings: without it the phrase never leaves the server.
    allow_ai: bool = False

    @field_validator("text")
    @classmethod
    def reject_blank_text(cls, value: str) -> str:
        cleaned = value.strip()
        if not cleaned:
            raise ValueError("text must not be blank")
        return cleaned


class TranscribeRequest(BaseModel):
    audio_base64: str
    format: str


class TranscribeResponse(BaseModel):
    text: str


class VoiceEntities(BaseModel):
    medication_id: int | None = None
    medication_name: str | None = None
    time_of_day: str | None = None


class VoiceCommandResponse(BaseModel):
    intent: str
    entities: VoiceEntities
    success: bool
    response_text: str
    pending: VoicePending | None = None
    resolved_by: Literal["rules", "ai"] = "rules"


class IntentMetric(BaseModel):
    intent: str
    total: int
    successful: int


class VoiceMetrics(BaseModel):
    total: int
    successful: int
    success_rate: float
    resolved_by_ai: int = 0
    by_intent: list[IntentMetric]
