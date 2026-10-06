from fastapi import APIRouter, Depends
from sqlalchemy.orm import Session

from app.database import get_db
from app.modules.voice import service
from app.modules.voice.schemas import VoiceCommandRequest, VoiceCommandResponse, VoiceMetrics


router = APIRouter(prefix="/voice", tags=["voice"])


@router.post("/command", response_model=VoiceCommandResponse)
def run_voice_command(command_in: VoiceCommandRequest, db: Session = Depends(get_db)):
    return service.execute_command(db, command_in.text)


@router.get("/metrics", response_model=VoiceMetrics)
def get_voice_metrics(db: Session = Depends(get_db)):
    return service.get_metrics(db)
