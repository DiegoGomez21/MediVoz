from datetime import datetime

from pydantic import BaseModel, Field


class CatalogSearchRequest(BaseModel):
    query: str = Field(default="", max_length=80)
    limit: int = Field(default=8, ge=1, le=20)


class CatalogSuggestion(BaseModel):
    cum: str
    name: str
    product_name: str
    active_ingredient: str
    concentration: str
    pharmaceutical_form: str
    administration_route: str
    presentation: str
    laboratory: str
    dose_label: str


class CatalogStatus(BaseModel):
    total: int
    source: str | None
    updated_at: datetime | None
    dataset_url: str
