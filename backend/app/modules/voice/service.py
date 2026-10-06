from datetime import datetime

from sqlalchemy.orm import Session

from app.modules.medications import repository as medications_repository
from app.modules.medications.models import Medication
from app.modules.reminders import service as reminders_service
from app.modules.reminders.models import Reminder
from app.modules.reminders.schemas import ReminderCreate
from app.modules.voice import nlp, repository
from app.modules.voice.schemas import IntentMetric, VoiceCommandResponse, VoiceEntities, VoiceMetrics


HELP_TEXT = (
    "Puedes decirme, por ejemplo: «ya tomé la metformina», "
    "«¿cuántas pastillas de losartán me quedan?», "
    "«recuérdame tomar el ibuprofeno a las 8 de la noche» "
    "o «¿qué medicamento sigue?»."
)


def _minutes(time_of_day: str) -> int:
    hour, minute = (int(part) for part in time_of_day.split(":"))
    return hour * 60 + minute


def _now_hhmm(now: datetime | None) -> str:
    return (now or datetime.now()).strftime("%H:%M")


def _medication_label(medication: Medication) -> str:
    return f"{medication.name} {medication.dose_label}".strip()


def _register_dose(db: Session, medication: Medication | None, now: datetime | None) -> tuple[bool, str]:
    if medication is None:
        return False, "¿Qué medicamento tomaste? Dime su nombre, por ejemplo: «ya tomé la metformina»."

    reminders = [
        reminder
        for reminder in reminders_service.list_today_reminders(db)
        if reminder.medication_id == medication.id
    ]
    if not reminders:
        return False, f"No encontré un recordatorio activo para {medication.name}. Primero programa un horario."

    current = _minutes(_now_hhmm(now))
    nearest = min(reminders, key=lambda reminder: abs(_minutes(reminder.time_of_day) - current))
    reminders_service.mark_taken(db, nearest.id)
    db.refresh(medication)

    message = f"Listo, registré la toma de {_medication_label(medication)} de las {nlp.spoken_time(nearest.time_of_day)}."
    if medication.is_stock_low:
        message += f" Atención: te quedan {medication.stock_quantity} unidades, conviene reclamar o comprar más."
    return True, message


def _check_inventory(db: Session, medication: Medication | None) -> tuple[bool, str]:
    if medication is not None:
        message = f"Te quedan {medication.stock_quantity} unidades de {_medication_label(medication)}."
        if medication.is_stock_low:
            message += " Está en nivel crítico."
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
    return True, f"Listo. Te recordaré tomar {_medication_label(medication)} a las {nlp.spoken_time(time_of_day)}."


def _next_dose(db: Session, now: datetime | None) -> tuple[bool, str]:
    reminders: list[Reminder] = reminders_service.list_today_reminders(db)
    if not reminders:
        return True, "No tienes recordatorios activos."

    current = _now_hhmm(now)
    upcoming = [reminder for reminder in reminders if reminder.time_of_day >= current]
    if upcoming:
        reminder = upcoming[0]
        return True, f"Lo siguiente es {_medication_label(reminder.medication)} a las {nlp.spoken_time(reminder.time_of_day)}."

    reminder = reminders[0]
    return True, f"Por hoy no quedan tomas. Mañana empiezas con {_medication_label(reminder.medication)} a las {nlp.spoken_time(reminder.time_of_day)}."


def _today_reminders(db: Session) -> tuple[bool, str]:
    reminders = reminders_service.list_today_reminders(db)
    if not reminders:
        return True, "No tienes recordatorios activos para hoy."

    items = [f"{reminder.medication.name} a las {nlp.spoken_time(reminder.time_of_day)}" for reminder in reminders]
    return True, f"Hoy tienes {len(reminders)} tomas: {'; '.join(items)}."


def execute_command(db: Session, text: str, now: datetime | None = None) -> VoiceCommandResponse:
    medications = medications_repository.list_medications(db)
    known = [nlp.KnownMedication(id=medication.id, name=medication.name) for medication in medications]
    interpretation = nlp.interpret(text, known)

    medication = None
    if interpretation.medication is not None:
        medication = next(item for item in medications if item.id == interpretation.medication.id)

    if interpretation.intent == nlp.REGISTER_DOSE:
        success, response_text = _register_dose(db, medication, now)
    elif interpretation.intent == nlp.CHECK_INVENTORY:
        success, response_text = _check_inventory(db, medication)
    elif interpretation.intent == nlp.CREATE_REMINDER:
        success, response_text = _create_reminder(db, medication, interpretation.time_of_day)
    elif interpretation.intent == nlp.NEXT_DOSE:
        success, response_text = _next_dose(db, now)
    elif interpretation.intent == nlp.TODAY_REMINDERS:
        success, response_text = _today_reminders(db)
    elif interpretation.intent == nlp.HELP:
        success, response_text = True, HELP_TEXT
    else:
        success, response_text = False, f"No entendí la instrucción. {HELP_TEXT}"

    repository.create_interaction(db, interpretation.intent, success)

    return VoiceCommandResponse(
        intent=interpretation.intent,
        entities=VoiceEntities(
            medication_id=medication.id if medication else None,
            medication_name=medication.name if medication else None,
            time_of_day=interpretation.time_of_day,
        ),
        success=success,
        response_text=response_text,
    )


def get_metrics(db: Session) -> VoiceMetrics:
    rows = repository.count_by_intent(db)
    total = sum(row[1] for row in rows)
    successful = sum(row[2] for row in rows)
    return VoiceMetrics(
        total=total,
        successful=successful,
        success_rate=round(successful / total, 3) if total else 0.0,
        by_intent=[IntentMetric(intent=intent, total=count, successful=ok) for intent, count, ok in rows],
    )
