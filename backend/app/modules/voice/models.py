from datetime import datetime, timezone

from sqlalchemy import DateTime, String
from sqlalchemy.orm import Mapped, mapped_column

from app.database import Base


def utc_now() -> datetime:
    return datetime.now(timezone.utc)


class VoiceInteraction(Base):
    """Anonymous usage metric for a voice command.

    The transcribed text is intentionally not stored: only the recognized intent
    and whether the command could be executed, to measure voice command efficacy.
    """

    __tablename__ = "voice_interactions"

    id: Mapped[int] = mapped_column(primary_key=True, index=True)
    intent: Mapped[str] = mapped_column(String(40), nullable=False, index=True)
    success: Mapped[bool] = mapped_column(nullable=False)
    # "rules" (nlp.py) or "ai" (llm_fallback.py), to compare both in the evaluation.
    resolved_by: Mapped[str] = mapped_column(String(10), default="rules", nullable=False)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utc_now, nullable=False)
