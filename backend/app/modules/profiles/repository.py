from fastapi import HTTPException, status
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.modules.profiles.models import Profile


DEFAULT_NAME = "Mi perfil"


def list_profiles(db: Session) -> list[Profile]:
    return list(db.scalars(select(Profile).order_by(Profile.id)).all())


def get_profile_or_404(db: Session, profile_id: int) -> Profile:
    profile = db.get(Profile, profile_id)
    if profile is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Profile not found")
    return profile


def current_profile_id(db: Session) -> int:
    """Whose data this request reads or changes: the X-Profile-Id header (see get_db), or the first profile."""
    requested = db.info.get("profile_id")
    if requested is not None:
        return get_profile_or_404(db, requested).id
    profile_id = db.scalars(select(Profile.id).order_by(Profile.id)).first()
    if profile_id is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Profile not found")
    return profile_id


def create_profile(db: Session, name: str) -> Profile:
    profile = Profile(name=name)
    db.add(profile)
    db.commit()
    db.refresh(profile)
    return profile


def rename_profile(db: Session, profile: Profile, name: str) -> Profile:
    profile.name = name
    db.commit()
    db.refresh(profile)
    return profile
