from fastapi import APIRouter, Depends, status
from sqlalchemy import update
from sqlalchemy.orm import Session

from app.database import get_db
from app.modules.medications.models import Medication
from app.modules.profiles import repository
from app.modules.profiles.schemas import ProfileRead, ProfileWrite


router = APIRouter(prefix="/profiles", tags=["profiles"])


def ensure_first_profile(db: Session) -> None:
    """Databases from before profiles: a first profile takes the medications that have no owner."""
    profiles = repository.list_profiles(db)
    first = profiles[0] if profiles else repository.create_profile(db, repository.DEFAULT_NAME)
    db.execute(update(Medication).where(Medication.profile_id.is_(None)).values(profile_id=first.id))
    db.commit()


@router.get("", response_model=list[ProfileRead])
def list_profiles(db: Session = Depends(get_db)):
    return repository.list_profiles(db)


@router.post("", response_model=ProfileRead, status_code=status.HTTP_201_CREATED)
def create_profile(profile_in: ProfileWrite, db: Session = Depends(get_db)):
    return repository.create_profile(db, profile_in.name)


@router.patch("/{profile_id}", response_model=ProfileRead)
def rename_profile(profile_id: int, profile_in: ProfileWrite, db: Session = Depends(get_db)):
    return repository.rename_profile(db, repository.get_profile_or_404(db, profile_id), profile_in.name)
