"""What MediVoz does for each request and the Spanish phrases it answers with.

Shared by the rule-based commands (`service`) and the conversational agent (`agent_tools`).
"""

from datetime import datetime

from sqlalchemy.orm import Session

from app.modules.medications import repository as medications_repository
from app.modules.medications.models import Medication
from app.modules.reminders import service as reminders_service
from app.modules.reminders.models import STATUS_PENDING, Reminder
from app.modules.reminders.schemas import ReminderCreate
from app.modules.voice import nlp

MAX_SPOKEN_STOCK = 4


def join(names: list[str]) -> str:
    return names[0] if len(names) == 1 else f"{', '.join(names[:-1])} y {names[-1]}"


def pending_medications(db: Session, now: datetime | None) -> list[Medication]:
    seen: dict[int, Medication] = {}
    for reminder in reminders_service.list_today_reminders(db, now.date() if now else None):
        if _is_pending(reminder):
            seen.setdefault(reminder.medication_id, reminder.medication)
    return list(seen.values())


def _minutes(time_of_day: str) -> int:
    hour, minute = (int(part) for part in time_of_day.split(":"))
    return hour * 60 + minute


def _now_hhmm(now: datetime | None) -> str:
    return (now or datetime.now()).strftime("%H:%M")


def medication_label(medication: Medication) -> str:
    # Catalog doses look like "50 mg · Tableta recubierta"; only the strength is read aloud.
    strength = medication.dose_label.split(" · ")[0]
    return f"{medication.name} {strength}".strip()


def units(quantity: float) -> str:
    # Stock can hold half tablets (1.5), which are read aloud as "1 y media".
    whole = int(quantity)
    if quantity == whole:
        return "1 unidad" if whole == 1 else f"{whole} unidades"
    return f"{whole} y media unidades" if whole else "media unidad"


def _remaining(quantity: float) -> str:
    return f"Te queda {units(quantity)}" if quantity <= 1 else f"Te quedan {units(quantity)}"


def _is_pending(reminder: Reminder) -> bool:
    return reminder.today_status == STATUS_PENDING


def register_dose(db: Session, medication: Medication | None, now: datetime | None) -> tuple[bool, str]:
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
        return True, f"Ya tenías registradas las tomas de {medication.name} de hoy. No desconté nada."

    current = _minutes(_now_hhmm(now))
    nearest = min(pending, key=lambda reminder: abs(_minutes(reminder.time_of_day) - current))
    reminders_service.mark_taken(db, nearest.id, day)
    db.refresh(medication)

    message = f"Listo, registré la toma de {medication_label(medication)} {nlp.spoken_of(nearest.time_of_day)}."
    if medication.is_stock_low:
        message += f" Atención: {_remaining(medication.stock_quantity).lower()}, conviene reclamar o comprar más."
    return True, message


def check_inventory(db: Session, medication: Medication | None) -> tuple[bool, str]:
    if medication is not None:
        message = f"{_remaining(medication.stock_quantity)} de {medication_label(medication)}."
        if medication.is_stock_low:
            message += " Es hora de comprar más."
        elif medication.days_of_supply is not None:
            days = medication.days_of_supply
            message += " Alcanza para 1 día." if days == 1 else f" Alcanza para unos {days} días."
        return True, message

    medications = medications_repository.list_medications(db)
    if not medications:
        return True, "Todavía no tienes medicamentos guardados."

    low_stock = [medication.name for medication in medications if medication.is_stock_low]
    if low_stock:
        return True, f"Se están acabando: {', '.join(low_stock)}. Es hora de comprar más."
    # Read aloud, so a long list stays short: the rest is on the medicines screen.
    amounts = [f"{medication.name}: {_remaining(medication.stock_quantity).lower()}" for medication in medications[:MAX_SPOKEN_STOCK]]
    return True, f"No se está acabando ninguna. {'. '.join(amounts)}."


def create_reminder(db: Session, medication: Medication | None, time_of_day: str | None) -> tuple[bool, str]:
    if medication is None:
        return False, "¿Para qué medicamento quieres el recordatorio?"
    if time_of_day is None:
        return False, f"¿A qué hora quieres que te recuerde tomar {medication.name}?"

    reminders_service.create_reminder(db, ReminderCreate(medication_id=medication.id, time_of_day=time_of_day))
    return True, f"Listo. Te recordaré tomar {medication_label(medication)} {nlp.spoken_at(time_of_day)}."


def next_dose(db: Session, now: datetime | None) -> tuple[bool, str]:
    reminders: list[Reminder] = reminders_service.list_today_reminders(db, now.date() if now else None)
    if not reminders:
        return True, "No tienes tomas programadas para hoy."

    current = _now_hhmm(now)
    pending = [reminder for reminder in reminders if _is_pending(reminder)]
    overdue = [reminder for reminder in pending if reminder.time_of_day < current]
    upcoming = [reminder for reminder in pending if reminder.time_of_day >= current]

    def describe(reminder: Reminder, moment) -> str:
        return f"{medication_label(reminder.medication)} {moment(reminder.time_of_day)}"

    # An overdue dose matters more than the next one, so it is said first.
    if overdue and upcoming:
        return True, f"Tienes atrasada {describe(overdue[0], nlp.spoken_of)}. Después sigue {describe(upcoming[0], nlp.spoken_at)}."
    if overdue:
        return True, f"Tienes atrasada {describe(overdue[0], nlp.spoken_of)}."
    if upcoming:
        return True, f"Lo siguiente es {describe(upcoming[0], nlp.spoken_at)}."
    return True, "Ya registraste todas las tomas de hoy."


def today_reminders(db: Session, now: datetime | None) -> tuple[bool, str]:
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
