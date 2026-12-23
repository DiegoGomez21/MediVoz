"""Speech to text: the phone records, a model behind an OpenAI-compatible server transcribes.

It can be a chat model that listens (mimo-v2.6-flash) or a speech-to-text one (whisper-large-v3-turbo, gpt-transcribe,
voxtral-mini-transcribe-3); the model's name tells which endpoint to call.

Configured only on the server: MEDIVOZ_STT_BASE_URL, MEDIVOZ_STT_MODEL and MEDIVOZ_STT_API_KEY (for example
OpenCode Go with mimo-v2.6-flash, zero data retention). The audio is sent once and never stored here (RNF-02).
The person's medication names go along as a hint, so "losartán" is not heard as "los artán".
"""

import base64
import binascii
from array import array
import logging
import os
import re
import shutil
import subprocess
import tempfile
import urllib.error
from datetime import date

from app.modules.voice import nlp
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
# Measured with real Colombian voices (voice_bench.py --real): asking the model to judge first whether anybody speaks
# "near the phone" made it answer "nobody" to 7 of 19 clean recordings. A television alone now gets transcribed; the
# agent is the one that ignores it (scenario "televisor" of agent_bench.py).
PROMPT = (
    "Transcribe palabra por palabra, en español de Colombia, lo que dice la persona del audio. Puede ser una persona mayor "
    "que habla bajo, despacio y con pausas para respirar: une todos los pedazos hasta el final. No resumas, no corrijas ni "
    "completes con palabras que no oíste. Pon mucho cuidado en «no», «ya» y «todavía», porque cambian el sentido. Si además "
    "se oye un televisor o gente al fondo, transcribe solo la voz más cercana. Responde solo con el texto, sin comillas. "
    f"Únicamente si no hay ninguna voz, solo ruido o silencio, responde {NO_SPEECH}."
)
# What Whisper learned from video subtitles and writes over noise or silence (measured with voice_bench.py).
INVENTED = re.compile(r"suscr[ií]bete al canal|subt[ií]tulos (realizados )?por|amara\.org", re.IGNORECASE)

_usage: dict = {"day": None, "count": 0}


SILENT_MESSAGE = (
    "El micrófono no captó ningún sonido. Desliza desde arriba y revisa que «Acceso al micrófono» esté activado, "
    "y cierra otras apps que lo usen."
)
# Peak of a 16-bit sample. A real room never records below this; a blocked microphone records pure zeros.
SILENT_PEAK = 30
# About -50 dB: below this, what barely stands out is the room, not a faint voice.
QUIET_PEAK = 104
# Takes away the rumble and 12 dB of steady noise. More than that also takes away parts of a breathless voice.
LESS_NOISE = "highpass=f=90,afftdn=nr=12:nf=-40:tn=1"
SAMPLE_RATE = 16000
# 30 ms of samples: the step used to tell the voice from the room.
FRAME = 480
MARGIN_FRAMES = 12
# How much of the room is left between words, and how much a faint voice can be raised.
PAUSE_GAIN = 0.12
MAX_GAIN = 200


class TranscriptionUnavailable(Exception):
    """Transcription is off on this server."""


class SilentRecording(Exception):
    """The recording holds no sound at all: the phone's microphone is blocked or taken by another app."""


def _phrase(samples: array) -> array | None:
    """Just the phrase, at an even volume and with the room turned down in its pauses. None when nobody speaks.

    Everything is relative to this recording: a fixed level cut faint voices, and raising the volume of each stretch
    on its own (dynaudnorm) also raised the television in the pauses. Measured with scripts/voice_bench.py.
    """
    peaks = [max(map(abs, samples[i : i + FRAME])) for i in range(0, len(samples) - FRAME + 1, FRAME)]
    ranked = sorted(peaks)
    if not ranked:
        return None
    room, voice = ranked[len(ranked) // 10], ranked[int(len(ranked) * 0.97)]
    heard = [i for i, peak in enumerate(peaks) if peak > max(room * 1.6, voice * 0.05)]
    if not heard or (voice < QUIET_PEAK and voice < room * 3):
        return None
    first, last = max(0, heard[0] - MARGIN_FRAMES), min(len(peaks), heard[-1] + MARGIN_FRAMES)
    volume = min(MAX_GAIN, 28000 / max(voice, 1))
    phrase, gain, hold = array("h"), PAUSE_GAIN, 0
    for i in range(first, last):
        # Opens 120 ms before the voice and stays 240 ms after it: soft beginnings and endings are kept.
        hold = 8 if max(peaks[i : i + 4]) > voice * 0.22 else hold - 1
        goal = 1.0 if hold > 0 else PAUSE_GAIN
        step = (goal - gain) / FRAME
        phrase.extend(
            max(-32767, min(32767, int(sample * volume * (gain + step * n))))
            for n, sample in enumerate(samples[i * FRAME : (i + 1) * FRAME])
        )
        gain = goal
    return phrase


def _echoes_the_hint(text: str, medication_names: list[str]) -> bool:
    """With a voice it cannot make out, the model may answer names from the list ("Losartán, Metformina.").

    Taken as said, that could record a dose nobody took. A person naming two joins them with "y" or adds a verb.
    """
    names = [set(re.findall(r"\w+", nlp.normalize(name))) for name in medication_names]
    said = set(re.findall(r"\w+", nlp.normalize(text))) - {"el", "la"}
    return sum(bool(name & said) for name in names) >= 2 and said <= set().union(*names)


def _echoes_the_question(text: str, question: str | None) -> bool:
    """The model read back what it was told had been asked. A short piece of it ("la de la mañana") is a real answer."""
    said, asked = nlp.normalize(text), nlp.normalize(question or "")
    return bool(asked) and said in asked and len(said) >= 0.6 * len(asked)


def is_enabled() -> bool:
    return bool(os.getenv("MEDIVOZ_STT_BASE_URL") and os.getenv("MEDIVOZ_STT_MODEL"))


def _ffmpeg(ffmpeg: str, source: list[str], output: list[str], data: bytes | None = None) -> bytes:
    command = [ffmpeg, "-loglevel", "error", *source, "-ac", "1", "-ar", str(SAMPLE_RATE), *output, "pipe:1"]
    return subprocess.run(command, input=data, capture_output=True, timeout=15, check=True).stdout


def _prepare(audio_base64: str, audio_format: str) -> tuple[str, str] | None:
    """A small mp3 of just the phrase (see _phrase). None when nothing rises above the room noise.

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
            samples = array("h", _ffmpeg(ffmpeg, ["-i", source], ["-f", "s16le"]))
        if max(map(abs, samples), default=0) < SILENT_PEAK:
            raise SilentRecording()
        raw = ["-f", "s16le", "-ar", str(SAMPLE_RATE), "-ac", "1", "-i", "pipe:0"]
        phrase = _phrase(array("h", _ffmpeg(ffmpeg, raw, ["-af", LESS_NOISE, "-f", "s16le"], samples.tobytes())))
        if phrase is None:
            return None
        mp3 = _ffmpeg(ffmpeg, raw, ["-b:a", "32k", "-f", "mp3"], phrase.tobytes())
    except (OSError, subprocess.SubprocessError, binascii.Error) as error:
        logger.warning("Audio conversion failed (format %s): %s", audio_format, type(error).__name__)
        return audio_base64, audio_format
    return base64.b64encode(mp3).decode(), "mp3"


def _ask_chat_model(audio_base64: str, audio_format: str, medication_names: list[str], question: str | None) -> str | None:
    hint = (
        f"Nombres de medicamentos, solo para escribirlos bien si la persona los dice: {', '.join(medication_names)}. "
        "Nunca escribas un nombre que no se oiga en el audio. "
    ) if medication_names else ""
    if question:
        hint += f"Le acaban de preguntar: «{question}». No escribas esa pregunta. "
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
    message = choice.get("message", {})
    # Some audio models (MiMo) put the dictation in the reasoning field and leave content empty.
    text = message.get("content") or message.get("reasoning_content")
    return text if choice.get("finish_reason") == "stop" else None


def _ask_speech_model(audio_base64: str, audio_format: str, medication_names: list[str], question: str | None) -> str | None:
    """These models take no instructions: the prompt is text that "came before", which only helps with the spelling."""
    names = f"Medicamentos: {', '.join(medication_names)}." if medication_names else ""
    return _post_json(
        os.environ["MEDIVOZ_STT_BASE_URL"].rstrip("/") + "/audio/transcriptions",
        {"model": os.environ["MEDIVOZ_STT_MODEL"], "language": "es", "prompt": f"{question or ''} {names}".strip()},
        openai_headers(os.getenv("MEDIVOZ_STT_API_KEY")),
        timeout=TIMEOUT_SECONDS,
        files={"file": (f"audio.{audio_format}", base64.b64decode(audio_base64))},
    ).get("text")


def transcribe(audio_base64: str, audio_format: str, medication_names: list[str] = (), today: date | None = None, question: str | None = None) -> str | None:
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
    dedicated = re.search("whisper|transcribe", os.environ["MEDIVOZ_STT_MODEL"])
    try:
        text = (_ask_speech_model if dedicated else _ask_chat_model)(audio_base64, audio_format, medication_names, question)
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
    text = (text or "").strip()
    if not text or NO_SPEECH in text or INVENTED.search(text) or _echoes_the_hint(text, medication_names) or _echoes_the_question(text, question):
        return None
    return text
