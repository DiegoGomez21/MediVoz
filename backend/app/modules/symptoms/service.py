from datetime import timedelta

from fastapi import HTTPException, status
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.database import utc_now
from app.modules.profiles.repository import current_profile_id
from app.modules.symptoms.models import Symptom
from app.modules.symptoms.schemas import SymptomCreate


def list_symptoms(db: Session, days: int) -> list[Symptom]:
    since = utc_now() - timedelta(days=days)
    return list(
        db.scalars(
            select(Symptom)
            .where(Symptom.profile_id == current_profile_id(db), Symptom.occurred_at >= since)
            .order_by(Symptom.occurred_at.desc(), Symptom.id.desc())
        )
    )


def create_symptom(db: Session, symptom_in: SymptomCreate) -> Symptom:
    symptom = Symptom(**symptom_in.model_dump(), profile_id=current_profile_id(db))
    db.add(symptom)
    db.commit()
    db.refresh(symptom)
    return symptom


def delete_symptom(db: Session, symptom_id: int) -> None:
    symptom = db.get(Symptom, symptom_id)
    if symptom is None or symptom.profile_id != current_profile_id(db):
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Symptom not found")
    db.delete(symptom)
    db.commit()
