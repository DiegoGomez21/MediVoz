"""Speech to text: the phone records, an audio-capable model behind an OpenAI-compatible server transcribes.

Configured only on the server: MEDIVOZ_STT_BASE_URL, MEDIVOZ_STT_MODEL and MEDIVOZ_STT_API_KEY (for example
OpenCode Go with mimo-v2.6-flash, zero data retention). The audio is sent once and never stored here (RNF-02).
The person's medication names go along as a hint, so "losartán" is not heard as "los artán".
"""

import logging
import os
from datetime import date

from app.modules.voice.llm_fallback import _post_json, openai_headers, take_daily_quota

logger = logging.getLogger(__name__)

FORMATS = {"m4a", "mp4", "aac", "wav", "mp3", "webm", "ogg"}
# About 60 s of phone audio at 64 kbps, in base64.
MAX_AUDIO_BASE64 = 700_000
# About 0.000014 USD per phrase with mimo-v2.6-flash; the cap guards against a stuck microphone loop.
DEFAULT_DAILY_LIMIT = 100
MAX_TOKENS = 400
# Listening to audio takes the model 2 to 4 s; the person already waits for it.
TIMEOUT_SECONDS = 15.0
PROMPT = "Transcribe literalmente lo que dice la persona, en español. Responde solo con el texto, sin comillas."

_usage: dict = {"day": None, "count": 0}


class TranscriptionUnavailable(Exception):
    """Transcription is off on this server."""


def is_enabled() -> bool:
    return bool(os.getenv("MEDIVOZ_STT_BASE_URL") and os.getenv("MEDIVOZ_STT_MODEL"))


def transcribe(audio_base64: str, audio_format: str, medication_names: list[str] = (), today: date | None = None) -> str | None:
    """Returns the phrase, or None when the model heard nothing or failed. Raises if transcription is off."""
    if not is_enabled():
        raise TranscriptionUnavailable()
    if not take_daily_quota(_usage, int(os.getenv("MEDIVOZ_STT_DAILY_LIMIT", DEFAULT_DAILY_LIMIT)), today or date.today()):
        logger.warning("STT daily limit reached")
        return None
    hint = f"Medicamentos que la persona puede nombrar: {', '.join(medication_names)}. " if medication_names else ""
    try:
        choice = _post_json(
            os.environ["MEDIVOZ_STT_BASE_URL"].rstrip("/") + "/chat/completions",
            {
                "model": os.environ["MEDIVOZ_STT_MODEL"],
                "max_tokens": MAX_TOKENS,
                "temperature": 0,
                # A dictation needs no thinking; with it on, mimo-v2.6-flash sometimes answers nothing.
                "reasoning_effort": os.getenv("MEDIVOZ_STT_REASONING_EFFORT", "none"),
                "messages": [
                    {
                        "role": "user",
                        "content": [
                            {"type": "text", "text": hint + PROMPT},
                            {"type": "input_audio", "input_audio": {"data": audio_base64, "format": audio_format}},
                        ],
                    },
                ],
            },
            openai_headers(os.getenv("MEDIVOZ_STT_API_KEY")),
            timeout=TIMEOUT_SECONDS,
        )["choices"][0]
    except Exception as error:  # Network, timeout, quota or provider errors: the person is asked to repeat.
        logger.warning("STT unavailable: %s", type(error).__name__)
        return None
    message = choice.get("message", {})
    # Some audio models (MiMo) put the dictation in the reasoning field and leave content empty.
    text = (message.get("content") or message.get("reasoning_content") or "").strip()
    return text if choice.get("finish_reason") == "stop" and text else None
