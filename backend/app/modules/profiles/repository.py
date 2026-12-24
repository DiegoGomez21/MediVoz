from fastapi import HTTPException, status
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.modules.access import service as access_service
from app.modules.medications.models import Medication
from app.modules.profiles.models import Profile
from app.modules.profiles.schemas import MedicalProfile
from app.modules.symptoms.models import Symptom


DEFAULT_NAME = "Mi perfil"


def list_profiles(db: Session) -> list[Profile]:
    """The people the request's phone can see, each with what the phone may do (`role`)."""
    access = db.info["access"]
    profiles = list(db.scalars(select(Profile).where(Profile.id.in_(access)).order_by(Profile.id)).all())
    for profile in profiles:
        profile.role = access[profile.id]
    return profiles


def get_own_profile(db: Session, profile_id: int) -> Profile:
    access_service.check_access(db, profile_id)
    profile = db.get(Profile, profile_id)
    profile.role = db.info["access"][profile_id]
    return profile


def current_profile_id(db: Session) -> int:
    """Whose data this request reads or changes: the X-Profile-Id header (see get_db), or the phone's first person."""
    requested = db.info.get("profile_id")
    if "access" in db.info:
        profile_id = requested if requested is not None else min(db.info["access"], default=0)
        access_service.check_access(db, profile_id)
        return profile_id
    # Outside a request (scripts, tests of the services) there is no phone to check.
    profile_id = requested or db.scalars(select(Profile.id).order_by(Profile.id)).first()
    if profile_id is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Profile not found")
    return profile_id


def create_profile(db: Session, name: str, device_id: int | None = None, role: str = "patient") -> Profile:
    profile = Profile(name=name)
    db.add(profile)
    db.flush()
    if device_id is not None:
        access_service.grant(db, device_id, profile.id, role)
    db.commit()
    db.refresh(profile)
    profile.role = role
    return profile


def rename_profile(db: Session, profile: Profile, name: str) -> Profile:
    role = profile.role
    profile.name = name
    db.commit()
    db.refresh(profile)
    profile.role = role
    return profile


def update_medical(db: Session, profile: Profile, medical: MedicalProfile) -> Profile:
    for field, value in medical.model_dump().items():
        setattr(profile, field, value)
    db.commit()
    db.refresh(profile)
    return profile


def delete_profile(db: Session, profile: Profile) -> None:
    """Everything of the person: medicines with their reminders and doses, symptoms, medical profile and linked phones."""
    # Through the ORM: databases from before the profiles have no cascade from profile to medication.
    for medication in db.scalars(select(Medication).where(Medication.profile_id == profile.id)):
        db.delete(medication)
    for symptom in db.scalars(select(Symptom).where(Symptom.profile_id == profile.id)):
        db.delete(symptom)
    db.flush()
    db.delete(profile)  # Its phones and codes go with it (ON DELETE CASCADE).
    db.commit()
