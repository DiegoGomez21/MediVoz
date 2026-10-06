from sqlalchemy import case, func, select
from sqlalchemy.orm import Session

from app.modules.voice.models import VoiceInteraction


def create_interaction(db: Session, intent: str, success: bool) -> VoiceInteraction:
    interaction = VoiceInteraction(intent=intent, success=success)
    db.add(interaction)
    db.commit()
    db.refresh(interaction)
    return interaction


def count_by_intent(db: Session) -> list[tuple[str, int, int]]:
    statement = (
        select(
            VoiceInteraction.intent,
            func.count(VoiceInteraction.id),
            func.sum(case((VoiceInteraction.success.is_(True), 1), else_=0)),
        )
        .group_by(VoiceInteraction.intent)
        .order_by(VoiceInteraction.intent)
    )
    return [(intent, total, int(successful or 0)) for intent, total, successful in db.execute(statement).all()]
