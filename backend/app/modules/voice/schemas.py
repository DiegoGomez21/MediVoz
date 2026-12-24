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


class VoiceChatMessage(BaseModel):
    role: Literal["user", "assistant"]
    text: str = Field(min_length=1, max_length=500)
    # What that answer saved: it closes a request, so what comes after it is the one still being built.
    actions: list[str] = Field(default_factory=list, max_length=20)

    @field_validator("text")
    @classmethod
    def reject_blank_text(cls, value: str) -> str:
        cleaned = value.strip()
        if not cleaned:
            raise ValueError("text must not be blank")
        return cleaned


class VoiceChatRequest(BaseModel):
    """The whole conversation, held by the app: the server keeps no history (RNF-02)."""

    messages: list[VoiceChatMessage] = Field(min_length=1, max_length=24)
    allow_ai: bool = False
    # The dose whose alarm the person is answering, so "ya me la tomé" needs no name.
    alarm_reminder_id: int | None = None
    # Every dose of that alarm, when several medicines share the hour.
    alarm_reminder_ids: list[int] = Field(default_factory=list, max_length=100)

    @field_validator("messages")
    @classmethod
    def last_message_is_from_the_user(cls, value: list[VoiceChatMessage]) -> list[VoiceChatMessage]:
        if value[-1].role != "user":
            raise ValueError("the last message must come from the user")
        return value


class VoiceChatResponse(BaseModel):
    response_text: str
    success: bool
    end_conversation: bool = False
    resolved_by: Literal["rules", "ai"] = "rules"
    # Names of the tools that changed data, so the app refreshes its screens.
    actions: list[str] = Field(default_factory=list)


class TranscribeRequest(BaseModel):
    audio_base64: str
    format: str
    # The person's consent: without it the recording is not sent to the provider.
    allow_ai: bool = False
    # What the assistant asked last: it makes a short answer ("a las siete") easier to hear. Never stored.
    question: str | None = Field(default=None, max_length=500)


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
