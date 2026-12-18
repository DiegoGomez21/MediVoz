from fastapi import APIRouter, Depends
from sqlalchemy.orm import Session

from app.database import get_db
from app.modules.catalog import service
from app.modules.catalog.schemas import CatalogSearchRequest, CatalogStatus, CatalogSuggestion


router = APIRouter(prefix="/catalog", tags=["catalog"])


# POST keeps what the user types out of URLs and access logs, like the voice commands.
@router.post("/search", response_model=list[CatalogSuggestion])
def search_catalog(search_in: CatalogSearchRequest, db: Session = Depends(get_db)):
    return service.search(db, search_in.query, search_in.limit)


@router.get("/status", response_model=CatalogStatus)
def get_catalog_status(db: Session = Depends(get_db)):
    return service.get_status(db)


@router.post("/update", response_model=CatalogStatus)
def update_catalog(db: Session = Depends(get_db)):
    return service.update_from_official(db)
