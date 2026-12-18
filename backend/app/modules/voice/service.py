from datetime import datetime

from sqlalchemy.orm import Session

from app.modules.medications import repository as medications_repository
from app.modules.medications.models import Medication
from app.modules.reminders import service as reminders_service
from app.modules.reminders.models import STATUS_PENDING, Reminder
from app.modules.reminders.schemas import ReminderCreate
from app.modules.voice import llm_fallback, nlp, repository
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


def _join(names: list[str]) -> str:
    return names[0] if len(names) == 1 else f"{', '.join(names[:-1])} y {names[-1]}"


def _pending_medications(db: Session, now: datetime | None) -> list[Medication]:
    seen: dict[int, Medication] = {}
    for reminder in reminders_service.list_today_reminders(db, now.date() if now else None):
        if _is_pending(reminder):
            seen.setdefault(reminder.medication_id, reminder.medication)
    return list(seen.values())


def _question(intent: str, slot: str, medication: Medication | None, options: list[Medication]) -> str:
    if slot == "time":
        return f"¿A qué hora quieres que te recuerde tomar {medication.name}?"
    names = [option.name for option in options]
    listed = f" Tienes: {_join(names)}." if 0 < len(names) <= MAX_LISTED else ""
    if intent == nlp.REGISTER_DOSE:
        return f"¿Cuál medicamento tomaste?{listed}"
    return f"¿Para qué medicamento quieres el recordatorio?{listed}"


def _minutes(time_of_day: str) -> int:
    hour, minute = (int(part) for part in time_of_day.split(":"))
    return hour * 60 + minute


def _now_hhmm(now: datetime | None) -> str:
    return (now or datetime.now()).strftime("%H:%M")


def _medication_label(medication: Medication) -> str:
    # Catalog doses look like "50 mg · Tableta recubierta"; only the strength is read aloud.
    strength = medication.dose_label.split(" · ")[0]
    return f"{medication.name} {strength}".strip()


def _units(quantity: float) -> str:
    # Stock can hold half tablets (1.5), which are read aloud as "1 y media".
    whole = int(quantity)
    if quantity == whole:
        return "1 unidad" if whole == 1 else f"{whole} unidades"
    return f"{whole} y media unidades" if whole else "media unidad"


def _remaining(quantity: float) -> str:
    return f"Te queda {_units(quantity)}" if quantity <= 1 else f"Te quedan {_units(quantity)}"


def _is_pending(reminder: Reminder) -> bool:
    return reminder.today_status == STATUS_PENDING


def _register_dose(db: Session, medication: Medication | None, now: datetime | None) -> tuple[bool, str]:
    if medication is None:
        return False, "¿Qué medicamento tomaste? Dime su nombre, por ejemplo: «ya tomé la metformina»."

    day = now.date() if now else None
    reminders = [
        reminder
        for reminder in reminders_service.list_today_reminders(db, day)
        if reminder.medication_id == medication.id
    ]
    if not reminders:
        return False, f"No encontré un recordatorio activo para {medication.name} hoy. Primero programa un horario."

    pending = [reminder for reminder in reminders if _is_pending(reminder)]
    if not pending:
        return True, f"Ya tenías registradas las tomas de {medication.name} de hoy. No desconté nada del inventario."

    current = _minutes(_now_hhmm(now))
    nearest = min(pending, key=lambda reminder: abs(_minutes(reminder.time_of_day) - current))
    reminders_service.mark_taken(db, nearest.id, day)
    db.refresh(medication)

    message = f"Listo, registré la toma de {_medication_label(medication)} {nlp.spoken_of(nearest.time_of_day)}."
    if medication.is_stock_low:
        message += f" Atención: {_remaining(medication.stock_quantity).lower()}, conviene reclamar o comprar más."
    return True, message


def _check_inventory(db: Session, medication: Medication | None) -> tuple[bool, str]:
    if medication is not None:
        message = f"{_remaining(medication.stock_quantity)} de {_medication_label(medication)}."
        if medication.is_stock_low:
            message += " Está en nivel crítico."
        elif medication.days_of_supply is not None:
            days = medication.days_of_supply
            message += " Alcanza para 1 día." if days == 1 else f" Alcanza para unos {days} días."
        return True, message

    medications = medications_repository.list_medications(db)
    if not medications:
        return True, "Todavía no tienes medicamentos registrados en el inventario."

    low_stock = [medication.name for medication in medications if medication.is_stock_low]
    message = f"Tienes {len(medications)} medicamentos registrados."
    if low_stock:
        message += f" Con stock bajo: {', '.join(low_stock)}."
    else:
        message += " Ninguno está en nivel crítico."
    return True, message


def _create_reminder(db: Session, medication: Medication | None, time_of_day: str | None) -> tuple[bool, str]:
    if medication is None:
        return False, "¿Para qué medicamento quieres el recordatorio?"
    if time_of_day is None:
        return False, f"¿A qué hora quieres que te recuerde tomar {medication.name}?"

    reminders_service.create_reminder(db, ReminderCreate(medication_id=medication.id, time_of_day=time_of_day))
    return True, f"Listo. Te recordaré tomar {_medication_label(medication)} {nlp.spoken_at(time_of_day)}."


def _next_dose(db: Session, now: datetime | None) -> tuple[bool, str]:
    reminders: list[Reminder] = reminders_service.list_today_reminders(db, now.date() if now else None)
    if not reminders:
        return True, "No tienes tomas programadas para hoy."

    current = _now_hhmm(now)
    pending = [reminder for reminder in reminders if _is_pending(reminder)]
    overdue = [reminder for reminder in pending if reminder.time_of_day < current]
    upcoming = [reminder for reminder in pending if reminder.time_of_day >= current]

    def describe(reminder: Reminder, moment) -> str:
        return f"{_medication_label(reminder.medication)} {moment(reminder.time_of_day)}"

    # An overdue dose matters more than the next one, so it is said first.
    if overdue and upcoming:
        return True, f"Tienes atrasada {describe(overdue[0], nlp.spoken_of)}. Después sigue {describe(upcoming[0], nlp.spoken_at)}."
    if overdue:
        return True, f"Tienes atrasada {describe(overdue[0], nlp.spoken_of)}."
    if upcoming:
        return True, f"Lo siguiente es {describe(upcoming[0], nlp.spoken_at)}."
    return True, "Ya registraste todas las tomas de hoy."


def _today_reminders(db: Session, now: datetime | None) -> tuple[bool, str]:
    reminders = reminders_service.list_today_reminders(db, now.date() if now else None)
    if not reminders:
        return True, "No tienes tomas programadas para hoy."

    items = [
        f"{reminder.medication.name} {nlp.spoken_at(reminder.time_of_day)}{'' if _is_pending(reminder) else ', ya registrada'}"
        for reminder in reminders
    ]
    pending = sum(_is_pending(reminder) for reminder in reminders)
    count = "1 toma" if len(reminders) == 1 else f"{len(reminders)} tomas"
    return True, f"Hoy tienes {count}, {pending} por tomar: {'; '.join(items)}."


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
        options = _pending_medications(db, now)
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
        success, response_text = _register_dose(db, medication, now)
    elif intent == nlp.CHECK_INVENTORY:
        success, response_text = _check_inventory(db, medication)
    elif intent == nlp.CREATE_REMINDER:
        success, response_text = _create_reminder(db, medication, time_of_day)
    elif intent == nlp.NEXT_DOSE:
        success, response_text = _next_dose(db, now)
    elif intent == nlp.TODAY_REMINDERS:
        success, response_text = _today_reminders(db, now)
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
