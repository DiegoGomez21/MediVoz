from datetime import date, datetime, timedelta, timezone
from functools import wraps
from threading import Lock

from fastapi import HTTPException, status
from sqlalchemy.orm import Session

from app.database import utc_now
from app.modules.medications.repository import get_medication
from app.modules.reminders import repository
from app.modules.reminders.models import STATUS_PENDING, STATUS_SKIPPED, STATUS_TAKEN, DoseLog, Reminder
from app.modules.reminders.schemas import AdherenceDay, AdherenceReport, ReminderCreate, ReminderUpdate


# Recording a dose reads its log and then writes it and the inventory: two phones at once would discount it twice.
# shortcut: only works within one process, use a unique index when the API runs in several.
_recording = Lock()


def _one_at_a_time(record):
    @wraps(record)
    def wrapper(*args, **kwargs):
        with _recording:
            return record(*args, **kwargs)

    return wrapper


def local_today(now: datetime | None = None) -> date:
    """Calendar day of the device that runs the API; doses belong to local days."""
    return (now or datetime.now()).date()


def as_utc(moment: datetime) -> datetime:
    # SQLite returns naive datetimes that were stored in UTC; make that explicit for clients.
    return moment if moment.tzinfo else moment.replace(tzinfo=timezone.utc)


def _local_date(moment: datetime) -> date:
    return as_utc(moment).astimezone().date()


def moment_ago(seconds: int) -> datetime | None:
    """When a dose sent late really happened; None when it happens now."""
    return utc_now() - timedelta(seconds=seconds) if seconds else None


def _changed_after(dose_log: DoseLog, at: datetime | None) -> bool:
    """Somebody recorded this dose after a late record was made: the newest decision stays."""
    return at is not None and dose_log.status != STATUS_PENDING and as_utc(dose_log.taken_at) > at


def _day_of(on: date | None, at: datetime | None) -> date:
    return on or (_local_date(at) if at else local_today())


def list_reminders(db: Session) -> list[Reminder]:
    return repository.list_reminders(db)


def list_today_reminders(db: Session, on: date | None = None) -> list[Reminder]:
    """Active reminders scheduled for the day, each with the status of its dose."""
    day = on or local_today()
    reminders = [reminder for reminder in repository.list_active_reminders(db) if reminder.is_scheduled_on(day)]
    logs = {log.reminder_id: log for log in repository.list_dose_logs_between(db, day, day)}
    for reminder in reminders:
        log = logs.get(reminder.id)
        reminder.today_status = log.status if log else STATUS_PENDING
        reminder.today_logged_at = as_utc(log.taken_at) if log else None
    return reminders


def get_reminder_or_404(db: Session, reminder_id: int) -> Reminder:
    reminder = repository.get_reminder(db, reminder_id)
    if reminder is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Reminder not found")
    return reminder


def ensure_medication_exists(db: Session, medication_id: int) -> None:
    if get_medication(db, medication_id) is None:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Medication does not exist")


def create_reminder(db: Session, reminder_in: ReminderCreate) -> Reminder:
    ensure_medication_exists(db, reminder_in.medication_id)
    return repository.create_reminder(db, reminder_in)


def update_reminder(db: Session, reminder_id: int, reminder_in: ReminderUpdate) -> Reminder:
    reminder = get_reminder_or_404(db, reminder_id)
    if reminder_in.medication_id is not None:
        ensure_medication_exists(db, reminder_in.medication_id)
    return repository.update_reminder(db, reminder, reminder_in)


def delete_reminder(db: Session, reminder_id: int) -> None:
    reminder = get_reminder_or_404(db, reminder_id)
    repository.delete_reminder(db, reminder)


def _restore_units(reminder: Reminder, dose_log: DoseLog) -> None:
    if dose_log.units_deducted:
        reminder.medication.stock_quantity += dose_log.units_deducted
        dose_log.units_deducted = 0


@_one_at_a_time
def log_dose(
    db: Session, reminder_id: int, dose_status: str, on: date | None = None, at: datetime | None = None
) -> tuple[DoseLog, bool]:
    """Record today's dose, or the one of the day of `at`, as taken or skipped. Returns the log and whether it was created.

    There is one log per reminder and day, so confirming twice never discounts the inventory twice.
    """
    reminder = get_reminder_or_404(db, reminder_id)
    day = _day_of(on, at)
    dose_log = repository.get_dose_log(db, reminder.id, day)
    if dose_log is not None and (dose_log.status == dose_status or _changed_after(dose_log, at)):
        return dose_log, False

    created = dose_log is None
    if dose_log is None:
        dose_log = DoseLog(reminder_id=reminder.id, scheduled_date=day, taken_at=at or utc_now())
        db.add(dose_log)
    else:
        _restore_units(reminder, dose_log)
        dose_log.taken_at = at or utc_now()
    dose_log.status = dose_status

    if dose_status == STATUS_TAKEN:
        medication = reminder.medication
        deducted = min(reminder.dose_quantity, medication.stock_quantity)
        medication.stock_quantity -= deducted
        dose_log.units_deducted = deducted

    db.commit()
    db.refresh(dose_log)
    return dose_log, created


def mark_taken(db: Session, reminder_id: int, on: date | None = None) -> DoseLog:
    return log_dose(db, reminder_id, STATUS_TAKEN, on)[0]


@_one_at_a_time
def snooze_dose(
    db: Session, reminder_id: int, on: date | None = None, at: datetime | None = None
) -> tuple[DoseLog, bool]:
    """Count a postponed alarm. A new log stays pending until the dose is taken or skipped."""
    reminder = get_reminder_or_404(db, reminder_id)
    day = _day_of(on, at)
    dose_log = repository.get_dose_log(db, reminder.id, day)
    created = dose_log is None
    if created:
        dose_log = DoseLog(reminder_id=reminder.id, scheduled_date=day, status=STATUS_PENDING, snooze_count=0)
        db.add(dose_log)
    dose_log.snooze_count += 1
    db.commit()
    db.refresh(dose_log)
    return dose_log, created


@_one_at_a_time
def undo_dose(db: Session, reminder_id: int, on: date | None = None, at: datetime | None = None) -> None:
    """Remove today's log and give the discounted units back to the inventory."""
    reminder = get_reminder_or_404(db, reminder_id)
    dose_log = repository.get_dose_log(db, reminder.id, _day_of(on, at))
    if dose_log is None or _changed_after(dose_log, at):
        return
    _restore_units(reminder, dose_log)
    db.delete(dose_log)
    db.commit()


def get_adherence(db: Session, days: int = 7, now: datetime | None = None) -> AdherenceReport:
    """Therapeutic adherence of the last days: doses taken over doses that were due.

    Past schedules are not versioned, so each day is evaluated with the current
    reminders (active, created on or before that day) plus any dose that was logged.
    """
    current = now or datetime.now()
    today = current.date()
    current_time = current.strftime("%H:%M")
    start = today - timedelta(days=days - 1)

    reminders = repository.list_reminders(db)
    logs = {(log.reminder_id, log.scheduled_date): log for log in repository.list_dose_logs_between(db, start, today)}

    report_days = []
    for offset in range(days):
        day = start + timedelta(days=offset)
        scheduled = taken = skipped = snoozed = 0
        for reminder in reminders:
            log = logs.get((reminder.id, day))
            snoozed += log.snooze_count if log is not None else 0
            is_due = reminder.is_active and reminder.is_scheduled_on(day) and _local_date(reminder.created_at) <= day
            if day == today and reminder.time_of_day > current_time:
                is_due = False  # Later today: not due yet.
            if log is None and not is_due:
                continue
            scheduled += 1
            taken += log is not None and log.status == STATUS_TAKEN
            skipped += log is not None and log.status == STATUS_SKIPPED
        report_days.append(AdherenceDay(date=day, scheduled=scheduled, taken=taken, skipped=skipped, missed=scheduled - taken - skipped, snoozed=snoozed))

    total_scheduled = sum(day.scheduled for day in report_days)
    total_taken = sum(day.taken for day in report_days)
    total_skipped = sum(day.skipped for day in report_days)
    return AdherenceReport(
        days=report_days,
        scheduled=total_scheduled,
        taken=total_taken,
        skipped=total_skipped,
        missed=total_scheduled - total_taken - total_skipped,
        snoozed=sum(day.snoozed for day in report_days),
        rate=round(total_taken / total_scheduled, 3) if total_scheduled else None,
    )
