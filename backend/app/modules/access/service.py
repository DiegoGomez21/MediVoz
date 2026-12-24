"""Which phone may see whom.

Every phone holds a random secret (X-Device-Token) and a list of people. A phone gets a person by
creating them or with a code made by a phone that already has them. `require_device` leaves that list
in `db.info`, and `profiles.repository.current_profile_id` checks it on every read and change.
"""

import hashlib
import secrets
from datetime import datetime, timedelta

from fastapi import Depends, Header, HTTPException, Request, status
from sqlalchemy import delete, exists, or_, select, update
from sqlalchemy.orm import Session, aliased

from app.database import get_db, utc_now
from app.modules.access.models import FAMILY, Device, DeviceAccess, Invite


# No 0/O, 1/I/L: the code is also read aloud and typed. 31^8 is about 40 bits, for a code that lasts minutes.
CODE_ALPHABET = "23456789ABCDEFGHJKMNPQRSTUVWXYZ"
CODE_LENGTH = 8
INVITE_LIFE = timedelta(minutes=15)

UNKNOWN_DEVICE = "Device not linked"
READ_ONLY = "Este celular solo puede consultar."


def _hash(secret: str) -> str:
    # The secrets are random and long, so a plain digest is enough; nobody can guess them from a dictionary.
    return hashlib.sha256(secret.encode()).hexdigest()


def create_device(db: Session) -> tuple[Device, str]:
    token = secrets.token_urlsafe(32)
    device = Device(token_hash=_hash(token))
    db.add(device)
    db.commit()
    return device, token


def require_device(request: Request, x_device_token: str = Header(default=""), db: Session = Depends(get_db)) -> int:
    device_id = db.scalar(select(Device.id).where(Device.token_hash == _hash(x_device_token)))
    if device_id is None:
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail=UNKNOWN_DEVICE)
    rows = db.execute(select(DeviceAccess.profile_id, DeviceAccess.role).where(DeviceAccess.device_id == device_id))
    db.info["access"] = {profile_id: role for profile_id, role in rows}
    db.info["only_reads"] = request.method in ("GET", "HEAD")
    return device_id


def check_access(db: Session, profile_id: int) -> None:
    """Somebody else's person looks the same as one that does not exist."""
    access = db.info["access"]
    if profile_id not in access:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Profile not found")
    if access[profile_id] == FAMILY and not db.info["only_reads"]:
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail=READ_ONLY)


def grant(db: Session, device_id: int, profile_id: int, role: str) -> None:
    """Adds the person to the phone. A second code can turn "only looks" into "changes", never the opposite."""
    current = db.scalar(select(DeviceAccess).where(DeviceAccess.device_id == device_id, DeviceAccess.profile_id == profile_id))
    if current is None:
        db.add(DeviceAccess(device_id=device_id, profile_id=profile_id, role=role))
    elif current.role == FAMILY:
        current.role = role


def create_invite(db: Session, device_id: int | None, profile_id: int | None, role: str | None, life: timedelta = INVITE_LIFE) -> tuple[str, datetime]:
    now = utc_now()
    db.execute(delete(Invite).where(Invite.expires_at < now))
    code = "".join(secrets.choice(CODE_ALPHABET) for _ in range(CODE_LENGTH))
    invite = Invite(code_hash=_hash(code), device_id=device_id, profile_id=profile_id, role=role, expires_at=now + life)
    db.add(invite)
    db.commit()
    return code, now + life


def redeem_invite(db: Session, device_id: int, code: str) -> dict[int, str]:
    """Links the phone and returns what it received: {profile_id: role}."""
    code_hash = _hash("".join(char for char in code.upper() if char.isalnum()))
    now = utc_now()
    # Marking it used and checking it are one statement: two phones cannot spend the same code.
    spent = db.execute(update(Invite).where(Invite.code_hash == code_hash, Invite.used_at.is_(None), Invite.expires_at > now).values(used_at=now))
    if spent.rowcount != 1:
        db.rollback()
        raise HTTPException(status_code=status.HTTP_410_GONE, detail="Ese código ya no sirve. Pide uno nuevo en el otro celular.")
    invite = db.scalar(select(Invite).where(Invite.code_hash == code_hash))
    if invite.profile_id is not None:
        received = {invite.profile_id: invite.role}
    else:
        rows = db.execute(select(DeviceAccess.profile_id, DeviceAccess.role).where(DeviceAccess.device_id == invite.device_id))
        received = {profile_id: role for profile_id, role in rows}
    # The phone that made the code may have lost the person, or be another phone's only-look one, since then.
    if invite.device_id is not None and invite.profile_id is not None:
        maker = db.scalar(select(DeviceAccess.role).where(DeviceAccess.device_id == invite.device_id, DeviceAccess.profile_id == invite.profile_id))
        if maker in (None, FAMILY):
            received = {}
    if not received:
        db.commit()
        raise HTTPException(status_code=status.HTTP_410_GONE, detail="Ese código ya no sirve. Pide uno nuevo en el otro celular.")
    for profile_id, role in received.items():
        grant(db, device_id, profile_id, role)
    db.commit()
    return received


def list_linked(db: Session, profile_id: int) -> list[DeviceAccess]:
    return list(db.scalars(select(DeviceAccess).where(DeviceAccess.profile_id == profile_id).order_by(DeviceAccess.id)))


def unlink(db: Session, device_id: int, profile_id: int, access_id: int) -> None:
    linked = list_linked(db, profile_id)
    target = next((access for access in linked if access.id == access_id), None)
    if target is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Device not found")
    if target.device_id != device_id and db.info["access"].get(profile_id) == FAMILY:
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail=READ_ONLY)
    target_device_id = target.device_id
    # Without this the medicines would stay on the server with nobody able to open or delete them.
    # Checking and deleting are one statement: two phones removing each other at once cannot both succeed.
    other = aliased(DeviceAccess)
    another_manages = exists().where(other.profile_id == profile_id, other.role != FAMILY, other.id != access_id)
    removed = db.execute(delete(DeviceAccess).where(DeviceAccess.id == access_id, or_(DeviceAccess.role == FAMILY, another_manages)).execution_options(synchronize_session=False))
    if removed.rowcount != 1:
        db.rollback()
        raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail="Es el único celular que maneja estas medicinas. Conecta otro antes, o borra los datos.")
    # Codes made by the removed phone for this person die with it.
    db.execute(delete(Invite).where(Invite.device_id == target_device_id, Invite.profile_id == profile_id))
    db.commit()
