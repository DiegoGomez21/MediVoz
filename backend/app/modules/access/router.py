from fastapi import APIRouter, Depends, status
from sqlalchemy.orm import Session

from app.database import get_db
from app.modules.access import service
from app.modules.access.schemas import DeviceCreated, InviteCreate, InviteCreated, InviteRedeem
from app.modules.profiles import repository as profiles_repository
from app.modules.profiles.schemas import ProfileRead


router = APIRouter(tags=["access"])


@router.post("/devices", response_model=DeviceCreated, status_code=status.HTTP_201_CREATED)
def create_device(db: Session = Depends(get_db)):
    """The only route a new phone can use. Its secret is shown once and sees nobody until it creates or receives a person."""
    return DeviceCreated(token=service.create_device(db)[1])


@router.post("/invites", response_model=InviteCreated, status_code=status.HTTP_201_CREATED)
def create_invite(invite_in: InviteCreate, device_id: int = Depends(service.require_device), db: Session = Depends(get_db)):
    if invite_in.profile_id is not None:
        service.check_access(db, invite_in.profile_id)
    code, expires_at = service.create_invite(db, device_id, invite_in.profile_id, invite_in.role)
    return InviteCreated(code=code, expires_at=expires_at)


# The code travels in the body: URLs end up in access logs.
@router.post("/invites/redeem", response_model=list[ProfileRead])
def redeem_invite(redeem_in: InviteRedeem, device_id: int = Depends(service.require_device), db: Session = Depends(get_db)):
    received = service.redeem_invite(db, device_id, redeem_in.code)
    db.info["access"].update(received)
    return [profile for profile in profiles_repository.list_profiles(db) if profile.id in received]
