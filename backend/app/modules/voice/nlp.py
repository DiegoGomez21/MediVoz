"""Rule-based Spanish intent and entity recognizer for MediVoz voice commands.

The recognizer receives the text produced by Speech-to-Text (or typed by the
user) and returns an intent plus the entities needed to execute it. It is
deterministic and offline so it can be unit tested and explained, and it can be
replaced later by a statistical model behind the same `interpret` contract.
"""

import re
import unicodedata
from dataclasses import dataclass
from difflib import get_close_matches


REGISTER_DOSE = "registrar_toma"
CHECK_INVENTORY = "consultar_inventario"
CREATE_REMINDER = "crear_recordatorio"
NEXT_DOSE = "proxima_toma"
TODAY_REMINDERS = "recordatorios_hoy"
HELP = "ayuda"
UNKNOWN = "desconocido"

INTENTS = [REGISTER_DOSE, CHECK_INVENTORY, CREATE_REMINDER, NEXT_DOSE, TODAY_REMINDERS, HELP, UNKNOWN]

# Order matters: the first intent whose pattern matches wins.
INTENT_PATTERNS: list[tuple[str, re.Pattern[str]]] = [
    (HELP, re.compile(r"\b(ayuda|ayudame|que puedo (decir|hacer)|como funciona)\b")),
    (
        CREATE_REMINDER,
        re.compile(r"\b(recuerdame|recordarme|programa\w*|agendar|agendame|crea\w*|pon(me|er)?|nuevo recordatorio|alarma)\b"),
    ),
    (
        REGISTER_DOSE,
        re.compile(r"\b(tome|me tome|ya tome|tomada|tomado|registra\w* (que tome|la toma|toma)|marca\w* (como )?tomad[ao])\b"),
    ),
    (
        CHECK_INVENTORY,
        re.compile(r"\b(cuant[oa]s|quedan?|inventario|existencias|stock|reserva|se (me )?acab\w*)\b"),
    ),
    (
        NEXT_DOSE,
        re.compile(r"\b(sigue|siguiente|proxim[oa]|me toca|que (debo|tengo que) tomar|a que hora)\b"),
    ),
    (TODAY_REMINDERS, re.compile(r"\b(recordatorios?|pendientes?|hoy|agenda del dia)\b")),
]

NUMBER_WORDS = {
    "una": 1,
    "uno": 1,
    "dos": 2,
    "tres": 3,
    "cuatro": 4,
    "cinco": 5,
    "seis": 6,
    "siete": 7,
    "ocho": 8,
    "nueve": 9,
    "diez": 10,
    "once": 11,
    "doce": 12,
}

HOUR_TOKEN = r"(\d{1,2}|" + "|".join(NUMBER_WORDS) + r")"
TIME_WITH_MINUTES = re.compile(r"\b(\d{1,2})[:h](\d{2})\b")
TIME_WITH_WORDS = re.compile(
    r"\b(?:a la|a las|la|las)\s+" + HOUR_TOKEN + r"(?:\s+y\s+(media|cuarto|\d{1,2}))?"
    r"(?:\s+(de la manana|de la tarde|de la noche|de la madrugada|am|pm|a m|p m))?"
)
NOON = re.compile(r"\b(mediodia|medio dia)\b")
MIDNIGHT = re.compile(r"\bmedianoche\b")

STOPWORDS = {
    "a", "al", "de", "del", "el", "la", "las", "los", "me", "mi", "mis", "que", "y", "en", "un", "una",
    "por", "para", "con", "tome", "toma", "tomar", "registra", "registrar", "cuantas", "cuantos", "quedan",
    "queda", "recuerdame", "recordatorio", "programa", "programar", "hora", "horas", "manana", "tarde",
    "noche", "pastilla", "pastillas", "tableta", "tabletas", "ya", "hoy", "ahora",
}


@dataclass(frozen=True)
class KnownMedication:
    id: int
    name: str


@dataclass(frozen=True)
class Interpretation:
    intent: str
    medication: KnownMedication | None = None
    time_of_day: str | None = None


def normalize(text: str) -> str:
    """Lowercase, strip accents and punctuation (keeping ':' for times)."""
    decomposed = unicodedata.normalize("NFKD", text.lower())
    without_accents = "".join(char for char in decomposed if not unicodedata.combining(char))
    cleaned = re.sub(r"[^a-z0-9:\s]", " ", without_accents)
    return re.sub(r"\s+", " ", cleaned).strip()


def detect_intent(normalized_text: str) -> str:
    for intent, pattern in INTENT_PATTERNS:
        if pattern.search(normalized_text):
            return intent
    return UNKNOWN


def _parse_hour(token: str) -> int:
    return NUMBER_WORDS[token] if token in NUMBER_WORDS else int(token)


def _apply_period(hour: int, period: str | None) -> int:
    if period is None:
        return hour
    if period in {"de la tarde", "pm", "p m"}:
        return hour + 12 if hour < 12 else hour
    if period == "de la noche":
        if hour == 12:
            return 0
        return hour + 12 if 6 <= hour < 12 else hour
    # de la manana, de la madrugada, am
    return 0 if hour == 12 else hour


def extract_time(normalized_text: str) -> str | None:
    match = TIME_WITH_MINUTES.search(normalized_text)
    if match:
        hour, minute = int(match.group(1)), int(match.group(2))
        if hour <= 23 and minute <= 59:
            return f"{hour:02d}:{minute:02d}"

    match = TIME_WITH_WORDS.search(normalized_text)
    if match:
        hour = _parse_hour(match.group(1))
        minutes_token = match.group(2)
        minute = 0
        if minutes_token == "media":
            minute = 30
        elif minutes_token == "cuarto":
            minute = 15
        elif minutes_token:
            minute = int(minutes_token)
        hour = _apply_period(hour, match.group(3))
        if hour <= 23 and minute <= 59:
            return f"{hour:02d}:{minute:02d}"

    if NOON.search(normalized_text):
        return "12:00"
    if MIDNIGHT.search(normalized_text):
        return "00:00"
    return None


def extract_medication(normalized_text: str, medications: list[KnownMedication]) -> KnownMedication | None:
    """Find the medication mentioned in the text, tolerating small STT spelling errors."""
    by_normalized_name = {normalize(medication.name): medication for medication in medications}

    # Longest names first so "acido folico" wins over "acido".
    for name in sorted(by_normalized_name, key=len, reverse=True):
        if re.search(rf"\b{re.escape(name)}\b", normalized_text):
            return by_normalized_name[name]

    first_words = {name.split()[0]: medication for name, medication in by_normalized_name.items() if name}
    candidates = [word for word in normalized_text.split() if word not in STOPWORDS and len(word) >= 4]
    for word in candidates:
        close = get_close_matches(word, list(first_words), n=1, cutoff=0.8)
        if close:
            return first_words[close[0]]
    return None


def interpret(text: str, medications: list[KnownMedication]) -> Interpretation:
    normalized_text = normalize(text)
    return Interpretation(
        intent=detect_intent(normalized_text),
        medication=extract_medication(normalized_text, medications),
        time_of_day=extract_time(normalized_text),
    )


def spoken_time(time_of_day: str) -> str:
    """Render HH:MM as natural Spanish for Text-to-Speech, e.g. '20:30' -> '8 y 30 de la noche'."""
    hour, minute = (int(part) for part in time_of_day.split(":"))
    if hour == 12 and minute == 0:
        return "12 del mediodía"
    if hour < 12:
        period = "de la mañana"
    elif hour < 19:
        period = "de la tarde"
    else:
        period = "de la noche"
    display_hour = hour % 12 or 12
    if minute == 0:
        return f"{display_hour} {period}"
    if minute == 30:
        return f"{display_hour} y media {period}"
    return f"{display_hour} y {minute} {period}"


def _article(time_of_day: str) -> str:
    """'la' for one o'clock and 'las' for the rest: «a la 1 de la tarde», «a las 8 de la noche»."""
    hour = int(time_of_day.split(":")[0])
    return "la" if hour % 12 == 1 else "las"


def spoken_at(time_of_day: str) -> str:
    return f"a {_article(time_of_day)} {spoken_time(time_of_day)}"


def spoken_of(time_of_day: str) -> str:
    return f"de {_article(time_of_day)} {spoken_time(time_of_day)}"
