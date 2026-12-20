"""Speech to text: the phone records, an audio-capable model behind an OpenAI-compatible server transcribes.

Configured only on the server: MEDIVOZ_STT_BASE_URL, MEDIVOZ_STT_MODEL and MEDIVOZ_STT_API_KEY (for example
OpenCode Go with mimo-v2.6-flash, zero data retention). The audio is sent once and never stored here (RNF-02).
The person's medication names go along as a hint, so "losartán" is not heard as "los artán".
"""

import base64
import binascii
from array import array
import logging
import os
import shutil
import subprocess
import tempfile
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
# With only room noise the model used to answer with the hint's medication names (9 of 9 tries), which a call
# could take as "I took it". It now answers this marker instead.
NO_SPEECH = "[SIN VOZ]"
PROMPT = (
    "Transcribe literalmente lo que dice la persona, en español. Puede ser una persona mayor que habla bajo, "
    "despacio o con pausas para respirar: transcribe todo lo que dice, sin resumir ni inventar palabras. "
    f"Si no se oye a nadie hablando (solo ruido o silencio), responde exactamente {NO_SPEECH}. "
    "Responde solo con el texto, sin comillas."
)

_usage: dict = {"day": None, "count": 0}


SILENT_MESSAGE = (
    "El micrófono no captó ningún sonido. Desliza desde arriba y revisa que «Acceso al micrófono» esté activado, "
    "y cierra otras apps que lo usen."
)
# Peak of a 16-bit sample. A real room never records below this; a blocked microphone records pure zeros.
SILENT_PEAK = 30
# A 32 kbps mp3 shorter than a quarter of a second holds no word.
MIN_PHRASE_BYTES = 1000


class TranscriptionUnavailable(Exception):
    """Transcription is off on this server."""


class SilentRecording(Exception):
    """The recording holds no sound at all: the phone's microphone is blocked or taken by another app."""


def _is_silent(wav: bytes) -> bool:
    start = wav.find(b"data") + 8
    samples = array("h", wav[start:len(wav) - (len(wav) - start) % 2])
    return max(map(abs, samples), default=0) < SILENT_PEAK


def is_enabled() -> bool:
    return bool(os.getenv("MEDIVOZ_STT_BASE_URL") and os.getenv("MEDIVOZ_STT_MODEL"))


# Cuts the quiet before and after the phrase: the detector waits 2.5 s of silence before sending.
TRIM = (
    "silenceremove=start_periods=1:start_threshold=-50dB:start_silence=0.3,areverse,"
    "silenceremove=start_periods=1:start_threshold=-50dB:start_silence=0.3,areverse"
)


def _ffmpeg(ffmpeg: str, source: list[str], output: list[str], data: bytes | None = None) -> bytes:
    command = [ffmpeg, "-loglevel", "error", *source, "-ac", "1", "-ar", "16000", *output, "pipe:1"]
    return subprocess.run(command, input=data, capture_output=True, timeout=15, check=True).stdout


def _prepare(audio_base64: str, audio_format: str) -> tuple[str, str] | None:
    """A small mp3 of just the phrase, with an evened-out volume. None when nothing rises above the room noise.

    The provider refused the Android phone's m4a recordings, and a trimmed 32 kbps mp3 came back in about
    1.8 s against 3.1 s for the whole wav, with the same words (measured 2026-12-20). Without ffmpeg, or if
    the conversion fails, the recording goes as it came. The audio passes through a temporary folder that is
    deleted right away (RNF-02): an m4a with its index at the end cannot be read from a pipe.
    """
    ffmpeg = shutil.which("ffmpeg")
    if ffmpeg is None:
        return audio_base64, audio_format
    try:
        with tempfile.TemporaryDirectory() as folder:
            source = os.path.join(folder, f"input.{audio_format}")
            with open(source, "wb") as file:
                file.write(base64.b64decode(audio_base64, validate=True))
            wav = _ffmpeg(ffmpeg, ["-i", source], ["-f", "wav"])
        if _is_silent(wav):
            raise SilentRecording()
        mp3 = _ffmpeg(ffmpeg, ["-f", "wav", "-i", "pipe:0"], ["-af", f"{TRIM},dynaudnorm", "-b:a", "32k", "-f", "mp3"], wav)
    except (OSError, subprocess.SubprocessError, binascii.Error) as error:
        logger.warning("Audio conversion failed (format %s): %s", audio_format, type(error).__name__)
        return audio_base64, audio_format
    return (base64.b64encode(mp3).decode(), "mp3") if len(mp3) > MIN_PHRASE_BYTES else None


def transcribe(audio_base64: str, audio_format: str, medication_names: list[str] = (), today: date | None = None) -> str | None:
    """Returns the phrase, or None when the model heard nothing or failed. Raises if transcription is off."""
    if not is_enabled():
        raise TranscriptionUnavailable()
    prepared = _prepare(audio_base64, audio_format)
    if prepared is None:
        return None
    audio_base64, audio_format = prepared
    if not take_daily_quota(_usage, int(os.getenv("MEDIVOZ_STT_DAILY_LIMIT", DEFAULT_DAILY_LIMIT)), today or date.today()):
        logger.warning("STT daily limit reached")
        return None
    hint = (
        f"Nombres de medicamentos, solo para escribirlos bien si la persona los dice: {', '.join(medication_names)}. "
        "Nunca escribas un nombre que no se oiga en el audio. "
    ) if medication_names else ""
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
    return text if choice.get("finish_reason") == "stop" and text and NO_SPEECH not in text else None
