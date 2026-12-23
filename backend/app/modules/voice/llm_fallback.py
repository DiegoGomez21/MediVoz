"""IA-1: a language model interprets voice commands that the rules in nlp.py could not understand.

Off unless MEDIVOZ_AI_ENABLED=true on the server. The model is configuration, not code:
- MEDIVOZ_AI_PROVIDER=anthropic (default): Claude, needs ANTHROPIC_API_KEY.
- MEDIVOZ_AI_PROVIDER=openai_compatible: an open model behind Ollama, vLLM or llama.cpp, needs
  MEDIVOZ_AI_BASE_URL (e.g. http://ollama:11434/v1) and MEDIVOZ_AI_MODEL (e.g. qwen2.5:3b).
MEDIVOZ_AI_MODEL also overrides the Claude model. Keys never reach the app. Only the phrase and the
medication names leave the server, and nothing of it is stored here (RNF-02). Any failure returns
None, so the rules' answer stands.
"""

import io
import json
import logging
import os
import re
import urllib.error
import uuid
from datetime import date
from typing import Literal

import httpx
from pydantic import BaseModel

from app.modules.voice import nlp

logger = logging.getLogger(__name__)

MODEL = "claude-haiku-5-5"
MAX_TOKENS = 256
TIMEOUT_SECONDS = 5.0
DEFAULT_DAILY_LIMIT = 200
TIME_PATTERN = re.compile(r"^([01]\d|2[0-3]):[0-5]\d$")

SYSTEM_PROMPT = (
    "Eres el intérprete de comandos de MediVoz, un asistente de medicamentos para personas mayores "
    "en Colombia. Recibes una frase dicha en voz alta y la lista de medicamentos de la persona. "
    "Devuelve solo la intención y los datos que la frase dice. Intenciones: "
    "registrar_toma (dice que ya tomó un medicamento), consultar_inventario (pregunta cuánto le queda), "
    "crear_recordatorio (pide que le recuerden tomar algo), proxima_toma (pregunta qué sigue), "
    "recordatorios_hoy (pregunta qué toma hoy), ayuda (pregunta qué puede decir), "
    "desconocido (cualquier otra cosa, incluidas preguntas médicas). "
    "medication_id es el número de la lista o null si no lo nombra claramente. "
    "time_of_day es la hora en formato HH:MM de 24 horas o null si no la dice. No inventes datos."
)

Intent = Literal[
    "registrar_toma", "consultar_inventario", "crear_recordatorio", "proxima_toma", "recordatorios_hoy", "ayuda", "desconocido"
]


class AiCommand(BaseModel):
    intent: Intent
    medication_id: int | None
    time_of_day: str | None


# One open connection for every call: a spoken phrase makes two or three, and opening each took about 0.2 s more.
_http = httpx.Client(limits=httpx.Limits(keepalive_expiry=120))

# Calls made today. shortcut: kept in memory, so it resets on restart; move it to the database if the API runs on several workers.
_usage: dict = {"day": None, "count": 0}


def _provider() -> str:
    return os.getenv("MEDIVOZ_AI_PROVIDER", "anthropic")


def is_enabled() -> bool:
    if os.getenv("MEDIVOZ_AI_ENABLED", "").lower() not in {"1", "true", "yes"}:
        return False
    if _provider() == "openai_compatible":
        return bool(os.getenv("MEDIVOZ_AI_BASE_URL") and os.getenv("MEDIVOZ_AI_MODEL"))
    return bool(os.getenv("ANTHROPIC_API_KEY"))


def take_daily_quota(usage: dict, limit: int, today: date) -> bool:
    if usage["day"] != today:
        usage.update(day=today, count=0)
    if usage["count"] >= limit:
        return False
    usage["count"] += 1
    return True


def _take_daily_quota(today: date) -> bool:
    return take_daily_quota(_usage, int(os.getenv("MEDIVOZ_AI_DAILY_LIMIT", DEFAULT_DAILY_LIMIT)), today)


def _create_client():
    import anthropic

    # No retries: a person is waiting for the spoken answer.
    return anthropic.Anthropic(timeout=TIMEOUT_SECONDS, max_retries=0)


def _ask_claude(prompt: str) -> AiCommand | None:
    response = _create_client().messages.parse(
        model=os.getenv("MEDIVOZ_AI_MODEL") or MODEL,
        max_tokens=MAX_TOKENS,
        # A short classification: thinking would only add latency and cost.
        thinking={"type": "disabled"},
        system=SYSTEM_PROMPT,
        messages=[{"role": "user", "content": prompt}],
        output_format=AiCommand,
    )
    return response.parsed_output if response.stop_reason == "end_turn" else None


def openai_headers(api_key: str | None) -> dict:
    """Headers for an OpenAI-compatible server. MediVoz names itself honestly; OpenCode Go also asks for a session id."""
    headers = {"Content-Type": "application/json", "User-Agent": "MediVoz/1.0", "x-opencode-session": str(uuid.uuid4())}
    if api_key:
        headers["Authorization"] = f"Bearer {api_key}"
    return headers


def _post_json(url: str, body: dict, headers: dict, timeout: float = TIMEOUT_SECONDS, files: dict | None = None) -> dict:
    """The body travels as JSON, or as a form when there are files."""
    if files:
        headers = {name: value for name, value in headers.items() if name != "Content-Type"}  # httpx writes the form's own
        response = _http.post(url, data=body, files=files, headers=headers, timeout=timeout)
    else:
        response = _http.post(url, json=body, headers=headers, timeout=timeout)
    if response.is_error:
        raise urllib.error.HTTPError(url, response.status_code, response.reason_phrase, response.headers, io.BytesIO(response.content))
    return response.json()


def _ask_open_model(prompt: str) -> AiCommand | None:
    """Any server that speaks the OpenAI chat completions format (Ollama, vLLM, llama.cpp)."""
    choice = _post_json(
        os.environ["MEDIVOZ_AI_BASE_URL"].rstrip("/") + "/chat/completions",
        {
            "model": os.environ["MEDIVOZ_AI_MODEL"],
            "max_tokens": MAX_TOKENS,
            "temperature": 0,
            "messages": [{"role": "system", "content": SYSTEM_PROMPT}, {"role": "user", "content": prompt}],
            "response_format": {
                "type": "json_schema",
                "json_schema": {"name": "command", "schema": AiCommand.model_json_schema()},
            },
            # A classification needs little or no thinking; the lowest level the model accepts saves time and quota.
            **({"reasoning_effort": effort} if (effort := os.getenv("MEDIVOZ_AI_REASONING_EFFORT")) else {}),
        },
        openai_headers(os.getenv("MEDIVOZ_AI_API_KEY")),
    )["choices"][0]
    return AiCommand.model_validate_json(choice["message"]["content"]) if choice.get("finish_reason") == "stop" else None


def interpret(text: str, medications: list[nlp.KnownMedication], today: date | None = None) -> nlp.Interpretation | None:
    if not is_enabled() or not _take_daily_quota(today or date.today()):
        return None

    listed = "\n".join(f"{medication.id}: {medication.name}" for medication in medications) or "(ninguno)"
    prompt = f"Medicamentos:\n{listed}\n\nFrase: {text}"
    ask = _ask_open_model if _provider() == "openai_compatible" else _ask_claude
    try:
        command = ask(prompt)
    except Exception as error:  # Network, timeout, credits, bad JSON or SDK errors: the rules' answer stands.
        logger.warning("AI fallback unavailable: %s", type(error).__name__)
        return None

    if command is None or command.intent == nlp.UNKNOWN:
        return None

    by_id = {medication.id: medication for medication in medications}
    time_of_day = command.time_of_day if command.time_of_day and TIME_PATTERN.match(command.time_of_day) else None
    return nlp.Interpretation(intent=command.intent, medication=by_id.get(command.medication_id), time_of_day=time_of_day)
