from typing import Annotated

from fastapi import APIRouter, Depends, Query, Response, status
from sqlalchemy.orm import Session

from app.database import get_db
from app.modules.reminders import service
from app.modules.reminders.models import STATUS_SKIPPED, STATUS_TAKEN
from app.modules.reminders.schemas import (
    AdherenceReport,
    DoseLogRead,
    ReminderCreate,
    ReminderRead,
    ReminderUpdate,
    TodayReminderRead,
)


router = APIRouter(prefix="/reminders", tags=["reminders"])

# A phone without internet sends its doses later. It says how long ago, not at what time: its clock may be wrong.
SecondsAgo = Annotated[int, Query(ge=0, le=30 * 24 * 3600)]


@router.post("", response_model=ReminderRead, status_code=status.HTTP_201_CREATED)
def create_reminder(reminder_in: ReminderCreate, db: Session = Depends(get_db)):
    return service.create_reminder(db, reminder_in)


@router.get("", response_model=list[ReminderRead])
def list_reminders(db: Session = Depends(get_db)):
    return service.list_reminders(db)


@router.get("/today", response_model=list[TodayReminderRead])
def list_today_reminders(db: Session = Depends(get_db)):
    return service.list_today_reminders(db)


@router.get("/adherence", response_model=AdherenceReport)
def get_adherence(days: int = Query(default=7, ge=1, le=90), db: Session = Depends(get_db)):
    return service.get_adherence(db, days)


@router.get("/{reminder_id}", response_model=ReminderRead)
def get_reminder(reminder_id: int, db: Session = Depends(get_db)):
    return service.get_reminder_or_404(db, reminder_id)


@router.patch("/{reminder_id}", response_model=ReminderRead)
def update_reminder(
    reminder_id: int,
    reminder_in: ReminderUpdate,
    db: Session = Depends(get_db),
):
    return service.update_reminder(db, reminder_id, reminder_in)


@router.delete("/{reminder_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_reminder(reminder_id: int, db: Session = Depends(get_db)):
    service.delete_reminder(db, reminder_id)
    return Response(status_code=status.HTTP_204_NO_CONTENT)


def _log_dose(reminder_id: int, dose_status: str, ago: int, response: Response, db: Session):
    dose_log, created = service.log_dose(db, reminder_id, dose_status, at=service.moment_ago(ago))
    if not created:
        response.status_code = status.HTTP_200_OK
    return dose_log


@router.post("/{reminder_id}/taken", response_model=DoseLogRead, status_code=status.HTTP_201_CREATED)
def mark_reminder_taken(reminder_id: int, response: Response, ago: SecondsAgo = 0, db: Session = Depends(get_db)):
    return _log_dose(reminder_id, STATUS_TAKEN, ago, response, db)


@router.post("/{reminder_id}/skipped", response_model=DoseLogRead, status_code=status.HTTP_201_CREATED)
def mark_reminder_skipped(reminder_id: int, response: Response, ago: SecondsAgo = 0, db: Session = Depends(get_db)):
    return _log_dose(reminder_id, STATUS_SKIPPED, ago, response, db)


@router.post("/{reminder_id}/snoozed", response_model=DoseLogRead, status_code=status.HTTP_201_CREATED)
def snooze_reminder(reminder_id: int, response: Response, ago: SecondsAgo = 0, db: Session = Depends(get_db)):
    dose_log, created = service.snooze_dose(db, reminder_id, at=service.moment_ago(ago))
    if not created:
        response.status_code = status.HTTP_200_OK
    return dose_log


@router.delete("/{reminder_id}/today", status_code=status.HTTP_204_NO_CONTENT)
def undo_today_dose(reminder_id: int, ago: SecondsAgo = 0, db: Session = Depends(get_db)):
    service.undo_dose(db, reminder_id, at=service.moment_ago(ago))
    return Response(status_code=status.HTTP_204_NO_CONTENT)
