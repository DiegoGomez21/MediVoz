from datetime import datetime

from sqlalchemy.orm import Session

from app.modules.medications import repository as medications_repository
from app.modules.medications.models import Medication
from app.modules.voice import actions, llm_fallback, nlp, repository
from app.modules.voice.schemas import IntentMetric, VoiceCommandResponse, VoiceEntities, VoiceMetrics, VoicePending


HELP_TEXT = (
    "Puedes decirme, por ejemplo: «ya tomé la metformina», "
    "«¿cuántas pastillas de losartán me quedan?», "
    "«recuérdame tomar el ibuprofeno a las 8 de la noche» "
    "o «¿qué medicamento sigue?»."
)


CANCEL_WORDS = {"cancelar", "cancela", "olvidalo", "olvida", "dejalo", "nada"}
CANCEL_PHRASES = {"no", "no gracias", "ya no"}
MAX_ASKS = 2
MAX_LISTED = 4


def _is_cancel(normalized: str) -> bool:
    return normalized in CANCEL_PHRASES or (len(normalized.split()) <= 3 and bool(CANCEL_WORDS & set(normalized.split())))


def _question(intent: str, slot: str, medication: Medication | None, options: list[Medication]) -> str:
    if slot == "time":
        return f"¿A qué hora quieres que te recuerde tomar {medication.name}?"
    names = [option.name for option in options]
    listed = f" Tienes: {actions.join(names)}." if 0 < len(names) <= MAX_LISTED else ""
    if intent == nlp.REGISTER_DOSE:
        return f"¿Cuál medicamento tomaste?{listed}"
    return f"¿Para qué medicamento quieres el recordatorio?{listed}"


def execute_command(
    db: Session, text: str, now: datetime | None = None, pending: VoicePending | None = None, allow_ai: bool = False
) -> VoiceCommandResponse:
    medications = medications_repository.list_medications(db)
    known = [nlp.KnownMedication(id=medication.id, name=medication.name) for medication in medications]
    by_id = {medication.id: medication for medication in medications}

    if pending is not None and _is_cancel(nlp.normalize(text)):
        return VoiceCommandResponse(
            intent=pending.intent, entities=VoiceEntities(), success=True, response_text="De acuerdo, lo dejamos así."
        )

    interpretation = nlp.interpret(text, known)
    resolved_by = "rules"
    # The AI is only asked, with the person's consent, about a new command the rules did not understand.
    if interpretation.intent == nlp.UNKNOWN and pending is None and allow_ai:
        ai_interpretation = llm_fallback.interpret(text, known, now.date() if now else None)
        if ai_interpretation is not None:
            interpretation, resolved_by = ai_interpretation, "ai"
    intent = interpretation.intent
    medication = by_id.get(interpretation.medication.id) if interpretation.medication else None
    time_of_day = interpretation.time_of_day

    # The answer to a question either fills the missing data or is a brand new command.
    if pending is not None and intent in (nlp.UNKNOWN, pending.intent):
        intent = pending.intent
        medication = medication or by_id.get(pending.medication_id)
        time_of_day = time_of_day or pending.time_of_day
    else:
        pending = None

    slot = None
    options = medications
    if intent == nlp.CREATE_REMINDER:
        if medication is None:
            slot = "medication"
        elif time_of_day is None:
            slot = "time"
    elif intent == nlp.REGISTER_DOSE and medication is None:
        options = actions.pending_medications(db, now)
        if len(options) == 1:
            medication = options[0]
        elif len(options) > 1:
            slot = "medication"

    entities = VoiceEntities(
        medication_id=medication.id if medication else None,
        medication_name=medication.name if medication else None,
        time_of_day=time_of_day,
    )

    if slot is not None and options:
        asks = pending.attempts + 1 if pending is not None and pending.slot == slot else 1
        if asks <= MAX_ASKS:
            # A clarification question is not a finished interaction, so it is not counted in the metrics.
            return VoiceCommandResponse(
                intent=intent,
                entities=entities,
                success=False,
                resolved_by=resolved_by,
                response_text=_question(intent, slot, medication, options),
                pending=VoicePending(
                    intent=intent,
                    slot=slot,
                    medication_id=medication.id if medication else None,
                    time_of_day=time_of_day,
                    attempts=asks,
                ),
            )
        success, response_text = False, f"No logré entender. {HELP_TEXT}"
    elif intent == nlp.REGISTER_DOSE:
        success, response_text = actions.register_dose(db, medication, now)
    elif intent == nlp.CHECK_INVENTORY:
        success, response_text = actions.check_inventory(db, medication)
    elif intent == nlp.CREATE_REMINDER:
        success, response_text = actions.create_reminder(db, medication, time_of_day)
    elif intent == nlp.NEXT_DOSE:
        success, response_text = actions.next_dose(db, now)
    elif intent == nlp.TODAY_REMINDERS:
        success, response_text = actions.today_reminders(db, now)
    elif intent == nlp.HELP:
        success, response_text = True, HELP_TEXT
    else:
        success, response_text = False, f"No entendí la instrucción. {HELP_TEXT}"

    repository.create_interaction(db, intent, success, resolved_by)

    return VoiceCommandResponse(
        intent=intent, entities=entities, success=success, response_text=response_text, resolved_by=resolved_by
    )


def get_metrics(db: Session) -> VoiceMetrics:
    rows = repository.count_by_intent(db)
    total = sum(row[1] for row in rows)
    successful = sum(row[2] for row in rows)
    return VoiceMetrics(
        total=total,
        successful=successful,
        success_rate=round(successful / total, 3) if total else 0.0,
        resolved_by_ai=repository.count_resolved_by_ai(db),
        by_intent=[IntentMetric(intent=intent, total=count, successful=ok) for intent, count, ok in rows],
    )
