from fastapi import APIRouter, Depends, Query, Response, status
from sqlalchemy.orm import Session

from app.database import get_db
from app.modules.symptoms import service
from app.modules.symptoms.schemas import SymptomCreate, SymptomRead


router = APIRouter(prefix="/symptoms", tags=["symptoms"])


@router.get("", response_model=list[SymptomRead])
def list_symptoms(days: int = Query(default=30, ge=1, le=365), db: Session = Depends(get_db)):
    return service.list_symptoms(db, days)


@router.post("", response_model=SymptomRead, status_code=status.HTTP_201_CREATED)
def create_symptom(symptom_in: SymptomCreate, db: Session = Depends(get_db)):
    return service.create_symptom(db, symptom_in)


@router.delete("/{symptom_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_symptom(symptom_id: int, db: Session = Depends(get_db)):
    service.delete_symptom(db, symptom_id)
    return Response(status_code=status.HTTP_204_NO_CONTENT)
