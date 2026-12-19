"""Voice agent: a spoken conversation where a language model uses tools backed by the app's services.

Configured only by environment variables (keys never reach the app):
- MEDIVOZ_AGENT_PROVIDER=openai (default) | anthropic. openai talks to OpenCode Go (gpt-6-luna) with
  MEDIVOZ_AGENT_API_KEY; MEDIVOZ_AGENT_BASE_URL and MEDIVOZ_AGENT_MODEL point it at any other OpenAI-compatible
  server. anthropic needs ANTHROPIC_API_KEY (default model claude-sonnet-5-5).
- MEDIVOZ_AGENT_MODEL, MEDIVOZ_AGENT_EFFORT (default low), MEDIVOZ_AGENT_THINKING (default off), MEDIVOZ_AGENT_DAILY_LIMIT.
The server is stateless (RNF-02): the app sends the whole conversation, nothing of it is stored or logged.
Any failure (consent off, not configured, limit, timeout, provider error, refusal) hands the last phrase to the
rules engine, so the person always gets an answer.
"""

import json
import logging
import os
import time
import urllib.error
from dataclasses import dataclass, field
from datetime import date, datetime

from sqlalchemy.orm import Session

from app.modules.voice import agent_tools, nlp, repository, service
from app.modules.voice.llm_fallback import _post_json, openai_headers, take_daily_quota
from app.modules.voice.schemas import VoiceChatMessage, VoiceChatResponse

logger = logging.getLogger(__name__)

# Chosen with scripts/agent_bench.py (ADR-014): the project runs only on the OpenCode Go subscription.
OPENCODE_GO_URL = "https://opencode.ai/inference/go/openai/v1"
DEFAULT_MODEL = "gpt-6-luna"
CLAUDE_MODEL = "claude-sonnet-5-5"
# Normalized phrases that close a call ("adiós", "eso es todo", "ya terminé"...).
FAREWELLS = (
    "adios", "hasta luego", "hasta manana", "hasta pronto", "hasta la proxima", "chao", "chau", "nos vemos",
    "eso es todo", "eso era todo", "nada mas", "ya termine", "terminar", "colgar", "cuelga",
)
SERVER_SIDE_FALLBACK_BETA = "server-side-fallback-2026-07-01"
MAX_TOOL_ROUNDS = 4
MAX_TOKENS = 1024
TIMEOUT_SECONDS = 12.0
DEFAULT_DAILY_LIMIT = 300

# Calls made today. shortcut: kept in memory, so it resets on restart; move it to the database if the API runs on several workers.
_usage: dict = {"day": None, "count": 0}

WEEKDAYS = ["lunes", "martes", "miércoles", "jueves", "viernes", "sábado", "domingo"]
MONTHS = ["enero", "febrero", "marzo", "abril", "mayo", "junio", "julio", "agosto", "septiembre", "octubre", "noviembre", "diciembre"]

SYSTEM_PROMPT = """Eres MediVoz, la voz de una aplicación de medicamentos para personas mayores en Colombia. Hablas con la persona por teléfono, en español colombiano, con calidez y sencillez, tratándola de «tú».

Hoy es {today}, y son las {time}.

Cómo respondes:
- Tu respuesta se lee en voz alta: máximo 1 a 3 frases cortas, menos de 45 palabras, texto plano, sin listas, sin asteriscos, sin markdown ni emojis. Di las horas como se hablan («a las 8 de la noche»).
- Todo dato sobre los medicamentos, tomas, inventario u horarios de la persona sale de una herramienta, nunca lo inventes ni lo supongas. Si la herramienta da error o no hay dato, dilo y pregunta lo que falta.
- Puedes registrar tomas, consultar y cambiar el inventario, crear medicamentos con sus horarios y crear recordatorios. Haz lo que la persona pide sin dar rodeos; cuando termines, cuéntale en una frase lo que quedó hecho. Si dice que compró o le entregaron pastillas, súmalas al inventario sin preguntar.
- La gente nombra sus pastillas por su uso («la de la presión», «la del azúcar») o con diminutivos («la pastica»). Si con su lista de medicamentos es claro cuál es, úsalo y nómbralo en la respuesta.
- Si el medicamento sigue siendo ambiguo, falta una hora o una cantidad, o el cambio es grande (por ejemplo dejar el inventario en cero), confirma con una pregunta antes de usar la herramienta.
- Preguntas fuera de la aplicación: responde breve y con honestidad, en general, sin inventar datos. Si no sabes, dilo.
- Salud: da solo información general. No diagnostiques, no cambies dosis ni digas que dejen un medicamento; sugiere consultar al médico o al farmacéutico, en pocas palabras. Si describe una emergencia (dolor fuerte en el pecho, ahogo, desmayo, sobredosis), lo primero que dices es que llame al 123 ya.
- Cuando la persona se despida o diga que ya terminó, usa la herramienta terminar_conversacion y despídete en una frase."""


@dataclass
class AgentConfig:
    provider: str = "openai"
    model: str | None = DEFAULT_MODEL
    effort: str = "low"
    base_url: str | None = OPENCODE_GO_URL
    api_key: str | None = None
    # "off" measured the same success with a steadier wait on a voice call (agent_bench.py); "adaptive" lets it think.
    thinking: str = "off"

    @classmethod
    def from_env(cls) -> "AgentConfig":
        provider = os.getenv("MEDIVOZ_AGENT_PROVIDER", "openai")
        base_url = os.getenv("MEDIVOZ_AGENT_BASE_URL")
        if provider == "anthropic":
            default_model = CLAUDE_MODEL
        else:
            # Another OpenAI-compatible server has no sensible default model; OpenCode Go does.
            default_model = None if base_url else DEFAULT_MODEL
            base_url = base_url or OPENCODE_GO_URL
        return cls(
            provider=provider,
            model=os.getenv("MEDIVOZ_AGENT_MODEL") or default_model,
            effort=os.getenv("MEDIVOZ_AGENT_EFFORT", "low"),
            base_url=base_url,
            api_key=os.getenv("MEDIVOZ_AGENT_API_KEY"),
            thinking=os.getenv("MEDIVOZ_AGENT_THINKING", "off"),
        )

    def is_configured(self) -> bool:
        if self.provider == "openai":
            return bool(self.base_url and self.api_key and self.model)
        return bool(os.getenv("ANTHROPIC_API_KEY"))


class AgentUnavailable(Exception):
    """The provider could not give a usable answer (refusal, empty answer, tool loop that never ends)."""


@dataclass
class Turn:
    text: str
    end: bool = False
    actions: list[str] = field(default_factory=list)
    # Input tokens count cached reads at 10 % and cache writes at 125 %, as billed.
    tokens_in: float = 0
    tokens_out: float = 0


def system_prompt(now: datetime) -> str:
    today = f"{WEEKDAYS[now.weekday()]} {now.day} de {MONTHS[now.month - 1]} de {now.year}"
    return SYSTEM_PROMPT.format(today=today, time=now.strftime("%H:%M"))


class _Run:
    """One conversation turn: runs the tools the model asks for and keeps what they changed."""

    def __init__(self, db: Session, now: datetime, last_text: str = ""):
        self.db, self.now, self.turn = db, now, Turn(text="")
        # The model sometimes hung up after a task; the call only ends when the person said goodbye.
        self.goodbye = any(word in nlp.normalize(last_text) for word in FAREWELLS)
        self.deadline = time.monotonic() + TIMEOUT_SECONDS

    def remaining(self) -> float:
        left = self.deadline - time.monotonic()
        if left <= 0:
            raise TimeoutError("agent timeout")
        return left

    def use(self, name: str, raw_args) -> agent_tools.ToolResult:
        try:
            args = json.loads(raw_args or "{}") if isinstance(raw_args, str) else dict(raw_args or {})
        except ValueError:
            return agent_tools.ToolResult("Los argumentos no son un JSON válido.", True)
        if name == agent_tools.END_TOOL and not self.goodbye:
            return agent_tools.ToolResult("La persona no se ha despedido: no termines la llamada y sigue atendiéndola.", True)
        result = agent_tools.run_tool(self.db, name, args, self.now)
        if name == agent_tools.END_TOOL:
            self.turn.end = True
        elif name in agent_tools.DATA_TOOLS and not result.is_error and name not in self.turn.actions:
            self.turn.actions.append(name)
        return result

    def finish(self, text: str | None) -> Turn:
        self.turn.text = (text or "").strip() or ("Hasta luego." if self.turn.end else "")
        if not self.turn.text:
            raise AgentUnavailable("empty answer")
        return self.turn


def _history(messages: list[VoiceChatMessage]) -> list[dict]:
    chat = [{"role": message.role, "content": message.text} for message in messages]
    while chat and chat[0]["role"] != "user":
        chat.pop(0)  # Providers expect the conversation to open with the person.
    return chat


def _anthropic_client():
    import anthropic

    # No SDK retries: a person is waiting for the spoken answer.
    return anthropic.Anthropic(max_retries=0)


def _run_anthropic(run: _Run, messages: list[VoiceChatMessage], config: AgentConfig) -> Turn:
    client = _anthropic_client()
    tools = [{"name": tool["name"], "description": tool["description"], "input_schema": tool["parameters"]} for tool in agent_tools.TOOLS]
    history = _history(messages)
    # cache_control caches tools and system together; no `thinking` (Sonnet 5.5 rejects "disabled") and no forced tool_choice.
    request = {
        "model": config.model,
        "max_tokens": MAX_TOKENS,
        "system": [{"type": "text", "text": system_prompt(run.now), "cache_control": {"type": "ephemeral"}}],
        "tools": tools,
        "output_config": {"effort": config.effort},
    }
    if config.thinking == "off":
        # Sonnet 5.5 turns thinking off only with "between_tools" ("disabled" is a 400); Haiku 5.5 takes "disabled".
        request["thinking"] = {"type": "between_tools" if config.model == "claude-sonnet-5-5" else "disabled"}
    # Only Sonnet 5.5 has the server-side fallback; Haiku uses the plain API.
    create = client.messages.create
    if config.model == "claude-sonnet-5-5":
        create = lambda **kwargs: client.beta.messages.create(betas=[SERVER_SIDE_FALLBACK_BETA], fallbacks="default", **kwargs)

    for _ in range(MAX_TOOL_ROUNDS + 1):
        response = create(messages=history, timeout=run.remaining(), **request)
        if response.stop_reason == "refusal":
            raise AgentUnavailable("refusal")
        usage = response.usage
        cached_write = getattr(usage, "cache_creation_input_tokens", 0) or 0
        cached_read = getattr(usage, "cache_read_input_tokens", 0) or 0
        run.turn.tokens_in += usage.input_tokens + 1.25 * cached_write + 0.1 * cached_read
        run.turn.tokens_out += usage.output_tokens
        # The assistant turn goes back unchanged (thinking blocks included): the history is append-only.
        history.append({"role": "assistant", "content": response.content})
        uses = [block for block in response.content if block.type == "tool_use"]
        if not uses:
            return run.finish("".join(block.text for block in response.content if block.type == "text"))
        results = []
        for use in uses:
            result = run.use(use.name, use.input)
            results.append({"type": "tool_result", "tool_use_id": use.id, "content": result.text, "is_error": result.is_error})
        history.append({"role": "user", "content": results})
    raise AgentUnavailable("too many tool rounds")


def _run_openai(run: _Run, messages: list[VoiceChatMessage], config: AgentConfig) -> Turn:
    tools = [{"type": "function", "function": tool} for tool in agent_tools.TOOLS]
    history = [{"role": "system", "content": system_prompt(run.now)}, *_history(messages)]
    url = (config.base_url or "").rstrip("/") + "/chat/completions"
    headers = openai_headers(config.api_key)

    for _ in range(MAX_TOOL_ROUNDS + 1):
        body = {
            "model": config.model,
            "max_tokens": MAX_TOKENS,
            "messages": history,
            "tools": tools,
            "tool_choice": "auto",
            "reasoning_effort": "none" if config.thinking == "off" else config.effort,
        }
        reply = _post_json(url, body, headers, timeout=run.remaining())
        choice = reply["choices"][0]
        usage = reply.get("usage") or {}
        run.turn.tokens_in += usage.get("prompt_tokens", 0)
        run.turn.tokens_out += usage.get("completion_tokens", 0)
        message = choice["message"]
        calls = message.get("tool_calls") or []
        if not calls:
            if choice.get("finish_reason") != "stop":
                raise AgentUnavailable(f"finish_reason {choice.get('finish_reason')}")
            # Some models (MiMo) put the text in the reasoning field and leave content empty.
            return run.finish(message.get("content") or message.get("reasoning_content"))
        history.append(message)  # Unchanged, so reasoning_content travels back with the tool calls.
        for call in calls:
            result = run.use(call["function"]["name"], call["function"].get("arguments"))
            content = f"Error: {result.text}" if result.is_error else result.text
            history.append({"role": "tool", "tool_call_id": call["id"], "content": content})
    raise AgentUnavailable("too many tool rounds")


def converse(db: Session, messages: list[VoiceChatMessage], config: AgentConfig, now: datetime | None = None) -> Turn:
    """One agent turn. Raises on any provider failure; the caller decides the fallback."""
    run = _Run(db, now or datetime.now(), messages[-1].text)
    return (_run_openai if config.provider == "openai" else _run_anthropic)(run, messages, config)


def _log_failure(error: Exception) -> None:
    # Only the error type and status: never the person's words (RNF-02).
    status = f" {error.code}" if isinstance(error, urllib.error.HTTPError) else ""
    logger.warning("Voice agent unavailable: %s%s", type(error).__name__, status)


def run_chat(db: Session, messages: list[VoiceChatMessage], allow_ai: bool) -> VoiceChatResponse:
    config = AgentConfig.from_env()
    limit = int(os.getenv("MEDIVOZ_AGENT_DAILY_LIMIT", DEFAULT_DAILY_LIMIT))
    if allow_ai and config.is_configured() and take_daily_quota(_usage, limit, date.today()):
        try:
            turn = converse(db, messages, config)
        except Exception as error:  # Network, timeout, credits, refusal or SDK errors: the rules answer instead.
            _log_failure(error)
        else:
            repository.create_interaction(db, turn.actions[0] if turn.actions else "conversacion", True, "ai")
            return VoiceChatResponse(
                response_text=turn.text, success=True, end_conversation=turn.end, resolved_by="ai", actions=turn.actions
            )

    result = service.execute_command(db, messages[-1].text, allow_ai=False)
    actions = [result.intent] if result.success and result.intent in agent_tools.DATA_TOOLS else []
    return VoiceChatResponse(response_text=result.response_text, success=result.success, resolved_by="rules", actions=actions)
