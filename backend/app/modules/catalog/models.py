from datetime import datetime, timezone

from sqlalchemy import DateTime, Integer, String, Text
from sqlalchemy.orm import Mapped, mapped_column

from app.database import Base


def utc_now() -> datetime:
    return datetime.now(timezone.utc)


class CatalogMedication(Base):
    """One product of the official CUM (INVIMA) subset kept locally for autocomplete."""

    __tablename__ = "catalog_medications"

    id: Mapped[int] = mapped_column(primary_key=True)
    cum: Mapped[str] = mapped_column(String(40), nullable=False, unique=True, index=True)
    product_name: Mapped[str] = mapped_column(String(255), nullable=False)
    short_name: Mapped[str] = mapped_column(String(255), nullable=False, index=True)
    active_ingredient: Mapped[str] = mapped_column(Text, nullable=False, default="")
    concentration: Mapped[str] = mapped_column(String(255), nullable=False, default="")
    pharmaceutical_form: Mapped[str] = mapped_column(String(120), nullable=False, default="")
    administration_route: Mapped[str] = mapped_column(String(120), nullable=False, default="")
    presentation: Mapped[str] = mapped_column(Text, nullable=False, default="")
    laboratory: Mapped[str] = mapped_column(String(255), nullable=False, default="")
    atc: Mapped[str] = mapped_column(String(20), nullable=False, default="")
    search_text: Mapped[str] = mapped_column(Text, nullable=False, default="")


class CatalogUpdate(Base):
    """History of catalog loads: the bundled file or a manual update from the official source."""

    __tablename__ = "catalog_updates"

    id: Mapped[int] = mapped_column(primary_key=True)
    source: Mapped[str] = mapped_column(String(20), nullable=False)
    total: Mapped[int] = mapped_column(Integer, nullable=False)
    updated_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utc_now, nullable=False)
