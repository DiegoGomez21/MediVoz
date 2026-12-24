from sqlalchemy import select
from sqlalchemy.orm import Session, selectinload

from app.modules.medications.models import Medication
from app.modules.profiles.repository import current_profile_id
from app.modules.medications.schemas import MedicationCreate, MedicationSchedule, MedicationUpdate
from app.modules.reminders.models import Reminder


def list_medications(db: Session) -> list[Medication]:
    statement = (
        select(Medication)
        .where(Medication.profile_id == current_profile_id(db))
        .options(selectinload(Medication.reminders))  # days_of_supply reads them
        .order_by(Medication.id)
    )
    return list(db.scalars(statement).all())


def get_medication(db: Session, medication_id: int) -> Medication | None:
    medication = db.get(Medication, medication_id)
    # Another person's medication is treated as missing.
    return medication if medication is not None and medication.profile_id == current_profile_id(db) else None


def _schedule_json(schedule: MedicationSchedule | None) -> dict | None:
    return schedule.model_dump(mode="json") if schedule is not None else None


def sync_schedule_reminders(medication: Medication, schedule: MedicationSchedule | None) -> None:
    """Make the medication's reminders match its schedule, keeping the dose history.

    A reminder whose time stays is updated in place; one that is no longer needed is
    deactivated when it has logged doses (so adherence keeps them) and deleted otherwise.
    """
    times = schedule.times if schedule is not None else []
    fields = {}
    if schedule is not None:
        fields = {
            "days_of_week": ",".join(str(day) for day in schedule.days_of_week),
            "dose_quantity": schedule.dose_quantity,
            "instructions": schedule.instructions,
            "start_date": schedule.start_date,
            "end_date": schedule.end_date,
            "interval_days": schedule.frequency_value if schedule.frequency_type == "every_days" else None,
            "is_active": True,
        }

    kept: set[str] = set()
    for reminder in list(medication.reminders):
        if reminder.time_of_day in times and reminder.time_of_day not in kept:
            kept.add(reminder.time_of_day)
            for field, value in fields.items():
                setattr(reminder, field, value)
        elif reminder.dose_logs:
            reminder.is_active = False
        else:
            medication.reminders.remove(reminder)  # delete-orphan cascade removes it

    for time in times:
        if time not in kept:
            medication.reminders.append(Reminder(time_of_day=time, **fields))


def create_medication(db: Session, medication_in: MedicationCreate) -> Medication:
    medication = Medication(**medication_in.model_dump(exclude={"schedule"}), profile_id=current_profile_id(db), schedule=_schedule_json(medication_in.schedule))
    db.add(medication)
    if medication_in.schedule is not None:
        sync_schedule_reminders(medication, medication_in.schedule)
    db.commit()
    db.refresh(medication)
    return medication


def update_medication(db: Session, medication: Medication, medication_in: MedicationUpdate) -> Medication:
    values = medication_in.model_dump(exclude_unset=True, exclude={"schedule"})
    for field, value in values.items():
        setattr(medication, field, value)
    if "schedule" in medication_in.model_fields_set:
        medication.schedule = _schedule_json(medication_in.schedule)
        sync_schedule_reminders(medication, medication_in.schedule)
    db.commit()
    db.refresh(medication)
    return medication


def delete_medication(db: Session, medication: Medication) -> None:
    db.delete(medication)
    db.commit()
