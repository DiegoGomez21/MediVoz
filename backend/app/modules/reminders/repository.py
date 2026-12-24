from datetime import date

from sqlalchemy import select
from sqlalchemy.orm import Session, joinedload

from app.modules.medications.models import Medication
from app.modules.profiles.repository import current_profile_id
from app.modules.reminders.models import DoseLog, Reminder
from app.modules.reminders.schemas import ReminderCreate, ReminderUpdate


def _stored_fields(values: dict) -> dict:
    if values.get("days_of_week") is not None:
        values["days_of_week"] = ",".join(str(day) for day in values["days_of_week"])
    return values


def _own_reminders(db: Session):
    """Reminders of the request's profile, with their medication and what its days of supply need."""
    return (
        select(Reminder)
        .join(Medication, Reminder.medication_id == Medication.id)
        .where(Medication.profile_id == current_profile_id(db))
        .options(joinedload(Reminder.medication).selectinload(Medication.reminders))
    )


def list_reminders(db: Session) -> list[Reminder]:
    statement = _own_reminders(db).order_by(Reminder.id)
    return list(db.scalars(statement).all())


def list_active_reminders(db: Session) -> list[Reminder]:
    statement = (
        _own_reminders(db)
        .where(Reminder.is_active.is_(True))
        .order_by(Reminder.time_of_day, Reminder.id)
    )
    return list(db.scalars(statement).all())


def get_reminder(db: Session, reminder_id: int) -> Reminder | None:
    statement = _own_reminders(db).where(Reminder.id == reminder_id)
    return db.scalars(statement).first()


def create_reminder(db: Session, reminder_in: ReminderCreate) -> Reminder:
    reminder = Reminder(**_stored_fields(reminder_in.model_dump()))
    db.add(reminder)
    db.commit()
    db.refresh(reminder)
    return get_reminder(db, reminder.id) or reminder


def update_reminder(db: Session, reminder: Reminder, reminder_in: ReminderUpdate) -> Reminder:
    for field, value in _stored_fields(reminder_in.model_dump(exclude_unset=True)).items():
        setattr(reminder, field, value)
    db.commit()
    db.refresh(reminder)
    return get_reminder(db, reminder.id) or reminder


def delete_reminder(db: Session, reminder: Reminder) -> None:
    db.delete(reminder)
    db.commit()


def get_dose_log(db: Session, reminder_id: int, day: date) -> DoseLog | None:
    statement = select(DoseLog).where(DoseLog.reminder_id == reminder_id, DoseLog.scheduled_date == day).order_by(DoseLog.id.desc())
    return db.scalars(statement).first()


def list_dose_logs_between(db: Session, start: date, end: date) -> list[DoseLog]:
    statement = (
        select(DoseLog)
        .join(Reminder, DoseLog.reminder_id == Reminder.id)
        .join(Medication, Reminder.medication_id == Medication.id)
        .where(Medication.profile_id == current_profile_id(db), DoseLog.scheduled_date >= start, DoseLog.scheduled_date <= end)
        .order_by(DoseLog.id)
    )
    return list(db.scalars(statement).all())
