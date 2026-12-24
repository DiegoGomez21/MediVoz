from fastapi import APIRouter, Depends, Response, status
from sqlalchemy import select, update
from sqlalchemy.orm import Session

from app.database import get_db
from app.modules.access import service as access_service
from app.modules.access.schemas import LinkedDevice
from app.modules.medications.models import Medication
from app.modules.profiles import repository
from app.modules.profiles.models import Profile
from app.modules.profiles.schemas import MedicalProfile, ProfileCreate, ProfileRead, ProfileWrite


router = APIRouter(prefix="/profiles", tags=["profiles"])


def adopt_orphan_medications(db: Session) -> None:
    """Databases from before profiles: the first profile takes the medications that have no owner."""
    if db.scalar(select(Medication.id).where(Medication.profile_id.is_(None)).limit(1)) is None:
        return
    first = db.scalar(select(Profile.id).order_by(Profile.id)) or repository.create_profile(db, repository.DEFAULT_NAME).id
    db.execute(update(Medication).where(Medication.profile_id.is_(None)).values(profile_id=first))
    db.commit()


@router.get("", response_model=list[ProfileRead])
def list_profiles(db: Session = Depends(get_db)):
    return repository.list_profiles(db)


@router.post("", response_model=ProfileRead, status_code=status.HTTP_201_CREATED)
def create_profile(profile_in: ProfileCreate, device_id: int = Depends(access_service.require_device), db: Session = Depends(get_db)):
    return repository.create_profile(db, profile_in.name, device_id, profile_in.role)


@router.patch("/{profile_id}", response_model=ProfileRead)
def rename_profile(profile_id: int, profile_in: ProfileWrite, db: Session = Depends(get_db)):
    return repository.rename_profile(db, repository.get_own_profile(db, profile_id), profile_in.name)


@router.delete("/{profile_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_profile(profile_id: int, db: Session = Depends(get_db)):
    repository.delete_profile(db, repository.get_own_profile(db, profile_id))
    return Response(status_code=status.HTTP_204_NO_CONTENT)


@router.get("/{profile_id}/medical", response_model=MedicalProfile)
def get_medical(profile_id: int, db: Session = Depends(get_db)):
    return repository.get_own_profile(db, profile_id)


@router.put("/{profile_id}/medical", response_model=MedicalProfile)
def update_medical(profile_id: int, medical_in: MedicalProfile, db: Session = Depends(get_db)):
    return repository.update_medical(db, repository.get_own_profile(db, profile_id), medical_in)


@router.get("/{profile_id}/devices", response_model=list[LinkedDevice])
def list_devices(profile_id: int, device_id: int = Depends(access_service.require_device), db: Session = Depends(get_db)):
    access_service.check_access(db, profile_id)
    return [
        LinkedDevice(id=access.id, role=access.role, linked_at=access.created_at, is_this_device=access.device_id == device_id)
        for access in access_service.list_linked(db, profile_id)
    ]


@router.delete("/{profile_id}/devices/{access_id}", status_code=status.HTTP_204_NO_CONTENT)
def unlink_device(profile_id: int, access_id: int, device_id: int = Depends(access_service.require_device), db: Session = Depends(get_db)):
    if profile_id in db.info["access"]:
        # A phone that only looks may still leave; `unlink` checks the rest.
        access_service.unlink(db, device_id, profile_id, access_id)
        return Response(status_code=status.HTTP_204_NO_CONTENT)
    access_service.check_access(db, profile_id)
