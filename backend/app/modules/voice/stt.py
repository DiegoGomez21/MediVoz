"""Speech to text: the phone records, an audio-capable model behind an OpenAI-compatible server transcribes.

Configured only on the server: MEDIVOZ_STT_BASE_URL, MEDIVOZ_STT_MODEL and MEDIVOZ_STT_API_KEY (for example
OpenCode Go with mimo-v2.6-flash, zero data retention). The audio is sent once and never stored here (RNF-02).
The person's medication names go along as a hint, so "losartán" is not heard as "los artán".
"""

import logging
import os
import urllib.error
from datetime import date

from app.modules.voice.llm_fallback import _post_json, openai_headers, take_daily_quota

logger = logging.getLogger(__name__)

# What the model reads (mp4 is sent as m4a); the web app turns its webm recording into wav first.
FORMATS = {"m4a", "mp4", "wav", "mp3", "ogg", "flac"}
# About 60 s of the web app's 16 kHz wav (32 kB/s) in base64; phone m4a at 32 kbps is about 8 times smaller.
MAX_AUDIO_BASE64 = 2_600_000
# About 0.000014 USD per phrase with mimo-v2.6-flash; the cap guards against a stuck microphone loop.
DEFAULT_DAILY_LIMIT = 100
MAX_TOKENS = 400
# Listening to a short phrase takes the model 2 to 4 s; a one-minute instruction takes longer.
TIMEOUT_SECONDS = 30.0
PROMPT = (
    "Transcribe literalmente lo que dice la persona, en español. Puede ser una persona mayor que habla bajo, "
    "despacio o con pausas para respirar: transcribe todo lo que dice, sin resumir ni inventar palabras. "
    "Responde solo con el texto, sin comillas."
)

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
                            # The model takes only mp3/flac/m4a/wav/ogg; mp4 audio is the same container as m4a.
                            {"type": "input_audio", "input_audio": {"data": audio_base64, "format": "m4a" if audio_format == "mp4" else audio_format}},
                        ],
                    },
                ],
            },
            openai_headers(os.getenv("MEDIVOZ_STT_API_KEY")),
            timeout=TIMEOUT_SECONDS,
        )["choices"][0]
    except urllib.error.HTTPError as error:
        # The provider's reason ("invalid audio format...") never contains the person's words (RNF-02).
        # The container header (MP4 "ftyp" brand) helps tell a bad recording format apart; it holds no speech.
        logger.warning(
            "STT rejected (%s, format %s, %d chars, header %r): %s",
            error.code, audio_format, len(audio_base64), audio_base64[:16], error.read(300).decode(errors="replace"),
        )
        return None
    except Exception as error:  # Network, timeout or quota errors: the person is asked to repeat.
        logger.warning("STT unavailable: %s", type(error).__name__)
        return None
    message = choice.get("message", {})
    # Some audio models (MiMo) put the dictation in the reasoning field and leave content empty.
    text = (message.get("content") or message.get("reasoning_content") or "").strip()
    return text if choice.get("finish_reason") == "stop" and text else None
