"""What MediVoz does for each request and the Spanish phrases it answers with.

Shared by the rule-based commands (`service`) and the conversational agent (`agent_tools`).
"""

from datetime import datetime

from sqlalchemy.orm import Session

from app.modules.medications import repository as medications_repository
from app.modules.medications import service as medications_service
from app.modules.medications.models import Medication
from app.modules.medications.schemas import MedicationSchedule, MedicationUpdate
from app.modules.reminders import service as reminders_service
from app.modules.reminders.models import STATUS_PENDING, STATUS_SKIPPED, STATUS_TAKEN, Reminder
from app.modules.voice import nlp

MAX_SPOKEN_STOCK = 4
# A dose answered this long before its time still counts as that dose.
EARLY_MINUTES = 60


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
    if not any(char.isdigit() for char in strength):
        return medication.name  # Saved without a strength: "Tableta" or "Dosis sin anotar" adds nothing aloud.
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


def _today_of(db: Session, medication: Medication, day) -> list[Reminder]:
    return [reminder for reminder in reminders_service.list_today_reminders(db, day) if reminder.medication_id == medication.id]


def _current_dose(pending: list[Reminder], now: datetime | None) -> tuple[Reminder, bool]:
    """The dose the person is talking about, and whether its time has come (late ones go first)."""
    current = _minutes(_now_hhmm(now))
    due = [reminder for reminder in pending if _minutes(reminder.time_of_day) <= current + EARLY_MINUTES]
    return min(due or pending, key=lambda reminder: abs(_minutes(reminder.time_of_day) - current)), bool(due)


def register_dose(db: Session, medication: Medication | None, now: datetime | None, confirmed: bool = False) -> tuple[bool, str]:
    if medication is None:
        return False, "¿Qué medicamento tomaste? Dime su nombre, por ejemplo: «ya tomé la metformina»."

    day = now.date() if now else None
    reminders = _today_of(db, medication, day)
    if not reminders:
        return False, f"No encontré un recordatorio activo para {medication.name} hoy. Primero programa un horario."

    pending = [reminder for reminder in reminders if _is_pending(reminder)]
    if not pending:
        return True, f"Ya tenías registradas las tomas de {medication.name} de hoy. No desconté nada."

    nearest, is_due = _current_dose(pending, now)
    taken = [reminder for reminder in reminders if reminder.today_status == STATUS_TAKEN]
    # Saying it twice in the morning must not use up the evening dose.
    if taken and not is_due and not confirmed:
        return False, (
            f"Ya tenías registrada la toma de {medication_label(medication)} {nlp.spoken_of(taken[-1].time_of_day)}. "
            f"La siguiente es {nlp.spoken_at(nearest.time_of_day)}. No registré otra."
        )
    reminders_service.mark_taken(db, nearest.id, day)
    db.refresh(medication)

    message = f"Listo, registré la toma de {medication_label(medication)} {nlp.spoken_of(nearest.time_of_day)}."
    if medication.is_stock_low:
        message += f" Atención: {_remaining(medication.stock_quantity).lower()}, conviene reclamar o comprar más."
    return True, message


def register_alarm(db: Session, reminders: list[Reminder], now: datetime) -> str:
    """Every dose of an alarm that several medicines share."""
    pending = [reminder for reminder in reminders if _is_pending(reminder)]
    if not pending:
        return "Ya tenías registradas esas tomas. No desconté nada."
    for reminder in pending:
        reminders_service.mark_taken(db, reminder.id, now.date())
        db.refresh(reminder.medication)
    message = f"Listo, registré {join([medication_label(reminder.medication) for reminder in pending])}."
    low = [reminder.medication.name for reminder in pending if reminder.medication.is_stock_low]
    return f"{message} Atención: {'queda' if len(low) == 1 else 'quedan'} pocas unidades de {join(low)}." if low else message


def skip_dose(db: Session, medication: Medication, now: datetime) -> tuple[bool, str]:
    pending = [reminder for reminder in _today_of(db, medication, now.date()) if _is_pending(reminder)]
    if not pending:
        return False, f"No hay tomas de {medication.name} por tomar hoy."
    reminder, _ = _current_dose(pending, now)
    reminders_service.log_dose(db, reminder.id, STATUS_SKIPPED, now.date())
    return True, f"Listo, anoté que hoy no tomas {medication_label(medication)} {nlp.spoken_of(reminder.time_of_day)}."


def undo_dose(db: Session, medication: Medication | None, now: datetime) -> tuple[bool, str]:
    """Undo the last dose answered today, of one medication or of any."""
    today = _today_of(db, medication, now.date()) if medication else reminders_service.list_today_reminders(db, now.date())
    answered = [reminder for reminder in today if not _is_pending(reminder)]
    if not answered:
        return False, "Hoy no hay ninguna toma registrada para corregir."
    last = max(answered, key=lambda reminder: reminder.today_logged_at)
    reminders_service.undo_dose(db, last.id, now.date())
    return True, f"Listo, {medication_label(last.medication)} {nlp.spoken_of(last.time_of_day)} vuelve a quedar por tomar."


def current_times(medication: Medication) -> list[str]:
    return sorted({reminder.time_of_day for reminder in medication.reminders if reminder.is_active})


def set_times(db: Session, medication: Medication, times: list[str]) -> Medication:
    """Change the hours through the schedule, so the medicine's form and its reminders always agree."""
    schedule = dict(medication.schedule or {})
    if not schedule and medication.reminders:
        schedule["dose_quantity"] = medication.reminders[0].dose_quantity
    if not times:
        schedule.update(frequency_type="as_needed", frequency_value=None)
    elif schedule.get("frequency_type") not in ("every_days", "weekdays"):
        schedule.update(frequency_type="times_per_day", frequency_value=len(set(times)))
    schedule["times"] = times
    return medications_service.update_medication(db, medication.id, MedicationUpdate(schedule=MedicationSchedule(**schedule)))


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

    low_stock = [medication for medication in medications if medication.is_stock_low]
    # Read aloud, so a long list stays short: the rest is on the medicines screen.
    amounts = ". ".join(f"{medication.name}: {_remaining(medication.stock_quantity).lower()}" for medication in (low_stock or medications)[:MAX_SPOKEN_STOCK])
    if low_stock:
        return True, f"Se están acabando. {amounts}. Es hora de comprar más."
    return True, f"No se está acabando ninguna. {amounts}."


def create_reminder(db: Session, medication: Medication | None, time_of_day: str | None) -> tuple[bool, str]:
    if medication is None:
        return False, "¿Para qué medicamento quieres el recordatorio?"
    if time_of_day is None:
        return False, f"¿A qué hora quieres que te recuerde tomar {medication.name}?"

    try:
        # The schedule's own times too: a paused medicine has them without an active reminder.
        planned = (medication.schedule or {}).get("times", [])
        set_times(db, medication, sorted({*planned, *current_times(medication), time_of_day}))
    except ValueError:
        return False, f"{medication.name} ya tiene muchas horas al día. Cámbialas en la pantalla de Medicinas."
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
