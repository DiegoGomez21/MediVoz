from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy.orm import Session

from app.database import get_db
from app.modules.medications import repository as medications_repository
from app.modules.voice import agent, service, stt
from app.modules.voice.schemas import (
    TranscribeRequest,
    TranscribeResponse,
    VoiceChatRequest,
    VoiceChatResponse,
    VoiceCommandRequest,
    VoiceCommandResponse,
    VoiceMetrics,
)


router = APIRouter(prefix="/voice", tags=["voice"])


@router.post("/command", response_model=VoiceCommandResponse)
def run_voice_command(command_in: VoiceCommandRequest, db: Session = Depends(get_db)):
    return service.execute_command(db, command_in.text, pending=command_in.pending, allow_ai=command_in.allow_ai)


@router.post("/chat", response_model=VoiceChatResponse)
def run_voice_chat(chat_in: VoiceChatRequest, db: Session = Depends(get_db)):
    return agent.run_chat(db, chat_in.messages, chat_in.allow_ai, chat_in.alarm_reminder_ids or [chat_in.alarm_reminder_id])


@router.get("/metrics", response_model=VoiceMetrics)
def get_voice_metrics(db: Session = Depends(get_db)):
    return service.get_metrics(db)


@router.post("/transcribe", response_model=TranscribeResponse)
def transcribe_voice(audio_in: TranscribeRequest, db: Session = Depends(get_db)):
    if audio_in.format not in stt.FORMATS or len(audio_in.audio_base64) > stt.MAX_AUDIO_BASE64:
        raise HTTPException(status_code=400, detail="Formato de audio no válido o grabación muy larga.")
    if not audio_in.allow_ai:
        raise HTTPException(status_code=403, detail="Para hablar, activa «Hablar con MediVoz» en Ajustes. También puedes escribir.")
    names = [medication.name for medication in medications_repository.list_medications(db)]
    try:
        text = stt.transcribe(audio_in.audio_base64, audio_in.format, names, question=audio_in.question)
    except stt.SilentRecording:
        raise HTTPException(status_code=503, detail=stt.SILENT_MESSAGE)
    except stt.TranscriptionUnavailable:
        raise HTTPException(status_code=503, detail="Ahora no puedo escucharte. Toca «Escribir» y te ayudo igual.")
    if text is None:
        raise HTTPException(status_code=503, detail="No te entendí. Inténtalo de nuevo, hablando cerca del teléfono.")
    return TranscribeResponse(text=text)
