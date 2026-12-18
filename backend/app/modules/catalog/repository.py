from sqlalchemy import delete, func, or_, select
from sqlalchemy.orm import Session

from app.modules.catalog.models import CatalogMedication, CatalogUpdate


def count(db: Session) -> int:
    return db.scalar(select(func.count()).select_from(CatalogMedication)) or 0


def find_candidates(db: Session, tokens: list[str], limit: int) -> list[CatalogMedication]:
    statement = select(CatalogMedication)
    for token in tokens:
        # Match at the start of a word: "asa" finds "Asa" but not "Brasartan".
        statement = statement.where(or_(CatalogMedication.search_text.like(f"{token}%"), CatalogMedication.search_text.like(f"% {token}%")))
    return list(db.scalars(statement.limit(limit)).all())


def list_search_texts(db: Session) -> list[str]:
    return list(db.scalars(select(CatalogMedication.search_text)).all())


def replace_all(db: Session, medications: list[CatalogMedication], source: str) -> CatalogUpdate:
    db.execute(delete(CatalogMedication))
    db.add_all(medications)
    update = CatalogUpdate(source=source, total=len(medications))
    db.add(update)
    db.commit()
    db.refresh(update)
    return update


def last_update(db: Session) -> CatalogUpdate | None:
    return db.scalars(select(CatalogUpdate).order_by(CatalogUpdate.id.desc())).first()
