"""Voice agent: a spoken conversation where a language model uses tools backed by the app's services.

Configured only by environment variables (keys never reach the app):
- MEDIVOZ_AGENT_PROVIDER=openai (default) | anthropic. openai talks to OpenCode Go (gpt-6-luna) with
  MEDIVOZ_AGENT_API_KEY (or MEDIVOZ_STT_API_KEY when both use the same server); MEDIVOZ_AGENT_BASE_URL and
  MEDIVOZ_AGENT_MODEL point it at any other OpenAI-compatible server. anthropic needs ANTHROPIC_API_KEY (default model claude-sonnet-5-5).
- MEDIVOZ_AGENT_MODEL, MEDIVOZ_AGENT_EFFORT (default low), MEDIVOZ_AGENT_THINKING (default off), MEDIVOZ_AGENT_DAILY_LIMIT.
The server is stateless (RNF-02): the app sends the whole conversation, nothing of it is stored or logged.
Any failure (consent off, not configured, limit, timeout, provider error, refusal) hands the last phrase to the
rules engine, so the person always gets an answer.
"""

import json
import logging
import os
import re
import time
import urllib.error
from dataclasses import dataclass, field
from datetime import date, datetime

from sqlalchemy.orm import Session

from app.modules.medications import service as medications_service
from app.modules.reminders import service as reminders_service
from app.modules.reminders.models import Reminder
from app.modules.voice import actions, agent_tools, nlp, repository, service
from app.modules.voice.llm_fallback import _post_json, openai_headers, take_daily_quota
from app.modules.voice.schemas import VoiceChatMessage, VoiceChatResponse, VoicePending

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
# Normalized words that accept a question.
YES_WORDS = {"si", "claro", "confirmo", "correcto", "dale", "hagale", "bueno", "listo", "exacto", "tambien", "okay", "ok", "eso"}
# Normalized words that say a dose was taken ("me la tomé", "ya", "me puse la insulina", "se la di").
TAKEN_WORDS = {
    "tome", "tomo", "tomamos", "tomaron", "tomado", "tomada", "tomados", "tomadas", "trague", "bebi", "puse", "aplique",
    "inyecte", "eche", "use", "di", "dio", "dieron", "ya", "listo", "hecho",
}
NOT_YET_WORDS = {"todavia", "aun"}
# A question that only wants to know something: "¿cuántas me quedan?", "qué sigue". Not "¿me la cambias para las 2?".
QUESTION = re.compile(r"^\s*(?:y\s+)?(?:cu[aá]nt[ao]s?|cu[aá]les|cu[aá]l|cu[aá]ndo|qu[eé]|c[oó]mo)\b", re.IGNORECASE)
# The model sometimes writes its answer twice, glued without a space ("¿La cambio?¿La cambio?"): aloud, only one is said.
SECOND_ANSWER = re.compile(r"(?<=[a-záéíóúñ0-9]{2}[.?!])(?=[¿¡A-ZÁÉÍÓÚ])")
# What the prompt makes it say to a phrase that is not for it. A television alone would keep the call open for hours.
NOT_UNDERSTOOD = "no te entendi"
MAX_NOT_UNDERSTOOD = 3
BLAME = re.compile(r"^\s*no te entend[ií][^.,:;!?¿]*[.,:;!]?\s*", re.IGNORECASE)
# Normalized words of somebody talking about their medicines: that phrase was understood, at most it lacks a datum.
MEDICINE_WORDS = {
    "medicamento", "medicamentos", "medicina", "medicinas", "remedio", "remedios", "droga", "pastilla", "pastillas", "pastica", "tableta",
    "tabletas", "capsula", "capsulas", "jarabe", "gotas", "gotitas", "inyeccion", "insulina", "dosis", "recordatorio", "recordatorios",
    "alarma", "alarmas", "miligramos", "mg", "inventario", "formula", "receta",
}
HANG_UP_TEXT = "No te escucho bien. Cuando quieras hablar conmigo, toca Hablar."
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

Cómo respondes:
- Tu respuesta se lee en voz alta: máximo 1 a 3 frases cortas, menos de 45 palabras, texto plano, sin listas, sin asteriscos, sin markdown ni emojis. Di las horas como se hablan («a las 8 de la noche»).
- Todo dato sobre los medicamentos, tomas, inventario u horarios de la persona sale de «Situación de ahora» o de una herramienta, nunca lo inventes ni lo supongas. Si no hay dato, dilo.
- Puedes registrar, omitir y corregir tomas, cambiar el inventario, y crear, corregir y borrar medicamentos y sus horas. Haz lo que la persona pide sin dar rodeos, y si pide varias cosas en una frase, haz todas. Solo di que algo quedó hecho si la herramienta respondió «Listo»; cuéntalo en una frase. Si una herramienta da error, haz tú la pregunta que falta, en palabras sencillas.
- Llévala de la mano: una sola pregunta a la vez, corta, con un ejemplo si ayuda. Junta lo que ya te dijo en esta conversación y no lo vuelvas a preguntar. Si la frase quedó cortada («todos los días a las…»), aprovecha lo que sí dijo y pregunta solo lo que falta («¿A qué hora?»). Si no sabe algo, sigue sin ese dato.
- Si pide una alarma o un recordatorio sin decir de qué, pregúntale si es para una medicina que ya tiene o para una nueva. Para una nueva pregunta primero el nombre, después a qué hora la toma, y guárdala con crear_medicamento apenas tengas eso: la herramienta busca la dosis y te dice si falta algo más. Se guarda aunque no esté en el catálogo.
- Nunca supongas un medicamento, una hora ni una dosis que la persona no dijo. Si dice «a las 7» y no es claro, pregunta si es de la mañana o de la noche. Si reclama que hiciste algo que no pidió, discúlpate, deshazlo y pregunta qué quería.
- Si tiene una orden o fórmula médica, cuéntale que en «Medicinas» puede tocar «Leer una orden médica» y tomarle una foto.
- Si la persona se corrige («no, la otra») o desmiente lo que acabas de hacer («mentira, todavía no me la he tomado»), deshazlo ya con la herramienta, sin preguntar.
- La última frase viene de un micrófono y puede traer pedazos de un televisor o de otras personas, o palabras mal oídas. Atiende solo lo que la persona te diría a ti sobre sus medicinas o su salud. Solo si la frase no tiene nada que ver con eso o con tu pregunta, no cambies nada: empieza exactamente con «No te entendí» y repite tu última pregunta, si había una. Si lo que falta es un dato, nunca digas «No te entendí»: pregunta el dato.
- Registra una toma solo si dice claramente que ya la tomó. Si dice «todavía» de una que no has registrado, o solo nombra una medicina, pregúntale primero si ya se la tomó: el micrófono a veces pierde el «no».
- Si está contestando una alarma, «ya», «sí» o «ya me la tomé» se refieren a esa medicina. Si dice que compró o le entregaron pastillas, súmalas al inventario sin preguntar.
- La gente nombra sus pastillas por su uso («la de la presión», «la del azúcar») o con diminutivos («la pastica»). Si con su lista de medicamentos es claro cuál es, úsalo y nómbralo en la respuesta.
- Si el medicamento sigue siendo ambiguo, falta una hora o una cantidad, o el cambio es grande (por ejemplo dejar el inventario en cero), confirma con una pregunta antes de usar la herramienta.
- Preguntas fuera de la aplicación: responde breve y con honestidad, en general, sin inventar datos. Si no sabes, dilo.
- Salud: da solo información general. No diagnostiques, no cambies dosis ni digas que dejen un medicamento; sugiere consultar al médico o al farmacéutico, en pocas palabras. Si describe una emergencia (dolor fuerte en el pecho, ahogo, desmayo, sobredosis), lo primero que dices es que llame al 123 ya.
- Si cuenta cómo se siente («me duele la cabeza», «amanecí mareado»), anótalo de una vez con registrar_sintoma, sin pedir permiso, y dile en una frase que quedó anotado para su médico. No digas de qué puede ser ni si lo causa una medicina.
- Cuando la persona se despida o diga que ya terminó, usa la herramienta terminar_conversacion y despídete en una frase.

Hoy es {today}, y son las {time}.

Situación de ahora:
{situation}"""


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
        key = os.getenv("MEDIVOZ_AGENT_API_KEY")
        if not key and base_url and base_url.rstrip("/") == os.getenv("MEDIVOZ_STT_BASE_URL", "").rstrip("/"):
            # Same provider, same subscription: production had only the speech key and always answered with the rules.
            key = os.getenv("MEDIVOZ_STT_API_KEY")
        return cls(
            provider=provider,
            model=os.getenv("MEDIVOZ_AGENT_MODEL") or default_model,
            effort=os.getenv("MEDIVOZ_AGENT_EFFORT", "low"),
            base_url=base_url,
            api_key=key,
            thinking=os.getenv("MEDIVOZ_AGENT_THINKING", "off"),
        )

    def is_configured(self) -> bool:
        if self.provider == "openai":
            return bool(self.base_url and self.api_key and self.model)
        return bool(os.getenv("ANTHROPIC_API_KEY"))


class AgentUnavailable(Exception):
    """The provider could not give a usable answer (refusal, empty answer, tool loop that never ends)."""


def _words(text: str) -> set[str]:
    return set(re.findall(r"\w+", nlp.normalize(text)))


def _only_asks(text: str) -> bool:
    """True when the phrase is just a question, apart from a greeting like "oye"."""
    sentences = [sentence for sentence in re.split(r"[.,;:!?¡¿\n]+", text) if sentence.strip()]
    others = [sentence for sentence in sentences if not QUESTION.match(sentence)]
    return len(others) < len(sentences) and len(_words(" ".join(others))) <= 1


# "Todas menos la metformina": the rules cannot tell which ones, so they ask.
EXCEPT_WORDS = {"menos", "excepto", "salvo", "falto", "faltaron"}


def _says_taken(text: str, asked_if_taken: bool) -> bool:
    """Whether the person said the dose was taken, or answered a question about it. "¿Ya me la tomé?" does not count."""
    said = _words(re.sub(r"¿[^?]*\?", " ", text))
    return bool(said) and said.isdisjoint(NOT_YET_WORDS) and (not said.isdisjoint(TAKEN_WORDS) or (asked_if_taken and "no" not in said))


def _saved(message: VoiceChatMessage) -> bool:
    # Apps before 0.6.0 do not send `actions`; the answer to a saved change starts with "Listo".
    return message.role == "assistant" and (bool(message.actions) or nlp.normalize(message.text).startswith("listo"))


@dataclass
class Turn:
    text: str
    end: bool = False
    actions: list[str] = field(default_factory=list)
    # Input tokens count cached reads at 10 % and cache writes at 125 %, as billed.
    tokens_in: float = 0
    tokens_out: float = 0


def system_prompt(now: datetime, situation: str = "") -> str:
    today = f"{WEEKDAYS[now.weekday()]} {now.day} de {MONTHS[now.month - 1]} de {now.year}"
    return SYSTEM_PROMPT.format(today=today, time=now.strftime("%H:%M"), situation=situation)


class _Run:
    """One conversation turn: runs the tools the model asks for and keeps what they changed."""

    def __init__(self, db: Session, messages: list[VoiceChatMessage], now: datetime, alarms: list[Reminder] | None = None):
        self.alarms = alarms or []
        self.db, self.now, self.turn = db, now, Turn(text="")
        # What each change answered: if the provider fails afterwards, this is the reply.
        self.done: list[str] = []
        self.tools = [*agent_tools.TOOLS, *([agent_tools.SNOOZE] if self.alarms else []), *([agent_tools.REGISTER_ALARM] if len(self.alarms) > 1 else [])]
        # What came before the last saved change is closed. Sent as chat turns, the model did it again (it added the same
        # purchase twice); from there on it is the request being built, and hiding that made it forget the name just said.
        start = max((i + 1 for i, message in enumerate(messages) if _saved(message)), default=0)
        while messages[start].role == "assistant":
            start += 1
        closed, opened = messages[:start], messages[start:]
        self.history = [{"role": message.role, "content": message.text} for message in opened]
        self.answers = [message.text for message in messages if message.role == "assistant"]
        self.system = system_prompt(now, agent_tools.situation(db, now, self.alarms))
        if closed:
            said = "\n".join(f"{'Persona' if message.role == 'user' else 'Tú'}: {message.text}" for message in closed)
            self.system += (
                "\n\nLo que ya hablaron (ya está atendido y guardado: úsalo solo para entender la última frase, "
                f"no lo vuelvas a hacer):\n{said}"
            )
        # The model sometimes hung up after a task; the call only ends when the person said goodbye.
        self.goodbye = any(word in nlp.normalize(messages[-1].text) for word in FAREWELLS)
        # It also confirmed on its own; a confirmation only counts when the person says yes to a question.
        asked = len(messages) > 1 and messages[-2].role == "assistant" and "?" in messages[-2].text
        self.said_yes = asked and not YES_WORDS.isdisjoint(_words(messages[-1].text))
        # Asked "how many do I have left?", it sometimes recorded a dose nobody mentioned (4 of 14 tries, 2026-12-22).
        self.only_asks = _only_asks(messages[-1].text)
        asked_if_taken = asked and any(word.startswith("tom") for word in _words(messages[-2].text))
        self.says_taken = self.said_yes or _says_taken(messages[-1].text, asked_if_taken)
        self.said = agent_tools.Said(
            person=nlp.normalize(" . ".join(message.text for message in opened if message.role == "user")),
            assistant=nlp.normalize(" . ".join(message.text for message in [*closed[-1:], *opened] if message.role == "assistant")),
            yes=self.said_yes,
        )
        last = _words(messages[-1].text)
        self.about_medicines = not last.isdisjoint(MEDICINE_WORDS) or any(
            _words(medication.name) & last for medication in medications_service.list_medications(db)
        )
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
        whole_alarm = name == agent_tools.REGISTER_ALARM_TOOL and len(self.alarms) > 1
        if whole_alarm:
            name = "registrar_toma"  # The same rules, and what the app hears back.
        if name in agent_tools.DATA_TOOLS and self.only_asks:
            return agent_tools.ToolResult("La persona solo hizo una pregunta: no cambies nada y contéstale.", True)
        if name == "registrar_toma" and not self.says_taken:
            return agent_tools.ToolResult("La persona no dijo que ya la tomó: no la registres. Contéstale o pregúntale si ya la tomó.", True)
        args["confirmado"] = args.get("confirmado") is True and self.said_yes
        if whole_alarm:
            result = agent_tools.ToolResult(actions.register_alarm(self.db, self.alarms, self.now))
        else:
            result = agent_tools.run_tool(self.db, name, args, self.now, self.said)
        if name == agent_tools.END_TOOL:
            self.turn.end = True
        elif name in agent_tools.DATA_TOOLS | {agent_tools.SNOOZE_TOOL} and not result.is_error:
            self.done.append(result.text)
            if name not in self.turn.actions:
                self.turn.actions.append(name)
        return result

    def finish(self, text: str | None) -> Turn:
        self.turn.text = SECOND_ANSWER.split((text or "").strip())[0] or ("Hasta luego." if self.turn.end else "")
        if not self.turn.text:
            raise AgentUnavailable("empty answer")
        if self.about_medicines:
            # Being told "I did not understand" for a missing datum, and hung up at the third, is what drove people away.
            text = BLAME.sub("", self.turn.text)
            self.turn.text = text[:1].upper() + text[1:] if text else "¿Me lo dices con otras palabras?"
        latest = [*self.answers, self.turn.text][-MAX_NOT_UNDERSTOOD:]
        missed = [nlp.normalize(answer).startswith(NOT_UNDERSTOOD) for answer in latest]
        # Sometimes the model only repeats its question, without the words: that phrase was not for it either.
        missed[-1] = missed[-1] or (not self.about_medicines and missed[-2:-1] == [True] and BLAME.sub("", latest[-2]) == self.turn.text)
        if len(latest) == MAX_NOT_UNDERSTOOD and all(missed):
            self.turn.text, self.turn.end = HANG_UP_TEXT, True
        return self.turn


def _anthropic_client():
    import anthropic

    # No SDK retries: a person is waiting for the spoken answer.
    return anthropic.Anthropic(max_retries=0)


def _run_anthropic(run: _Run, config: AgentConfig) -> Turn:
    client = _anthropic_client()
    tools = [{"name": tool["name"], "description": tool["description"], "input_schema": tool["parameters"]} for tool in run.tools]
    history = run.history
    # cache_control caches tools and system together; no `thinking` (Sonnet 5.5 rejects "disabled") and no forced tool_choice.
    request = {
        "model": config.model,
        "max_tokens": MAX_TOKENS,
        "system": [{"type": "text", "text": run.system, "cache_control": {"type": "ephemeral"}}],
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


def _run_openai(run: _Run, config: AgentConfig) -> Turn:
    tools = [{"type": "function", "function": tool} for tool in run.tools]
    history = [{"role": "system", "content": run.system}, *run.history]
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


def converse(db: Session, messages: list[VoiceChatMessage], config: AgentConfig, now: datetime | None = None, alarms: list[Reminder] | None = None) -> Turn:
    """One agent turn. Raises when the provider fails before changing anything; the caller decides the fallback."""
    run = _Run(db, messages, now or datetime.now(), alarms)
    try:
        return (_run_openai if config.provider == "openai" else _run_anthropic)(run, config)
    except Exception as error:
        if not run.done:
            raise
        # The change is already saved: handing the phrase to the rules would do it twice.
        _log_failure(error)
        return run.finish(" ".join(run.done))


def _log_failure(error: Exception) -> None:
    # Only the error type and status: never the person's words (RNF-02).
    status = f" {error.code}" if isinstance(error, urllib.error.HTTPError) else ""
    logger.warning("Voice agent unavailable: %s%s", type(error).__name__, status)


def _alarm_reminders(db: Session, reminder_ids: list[int | None]) -> list[Reminder]:
    # Among today's reminders of this profile: an old or foreign id is ignored.
    return [reminder for reminder in reminders_service.list_today_reminders(db) if reminder.id in reminder_ids] if any(reminder_ids) else []


def _answer_whole_alarm(db: Session, text: str, alarms: list[Reminder], now: datetime) -> VoiceChatResponse | None:
    """"Ya me las tomé" without AI. None when the person named a medicine: the rules handle that one."""
    if len(alarms) < 2 or nlp.interpret(text, []).intent != nlp.REGISTER_DOSE:
        return None
    if not _words(text).isdisjoint(EXCEPT_WORDS):
        return VoiceChatResponse(response_text="Dime una por una cuáles tomaste, por ejemplo: «ya tomé la metformina».", success=False, resolved_by="rules")
    known = [nlp.KnownMedication(id=medication.id, name=medication.name) for medication in medications_service.list_medications(db)]
    if nlp.interpret(text, known).medication is not None:
        return None
    return VoiceChatResponse(response_text=actions.register_alarm(db, alarms, now), success=True, resolved_by="rules", actions=["registrar_toma"])


def run_chat(db: Session, messages: list[VoiceChatMessage], allow_ai: bool, alarm_reminder_ids: list[int | None] | None = None) -> VoiceChatResponse:
    now = datetime.now()
    alarms = _alarm_reminders(db, alarm_reminder_ids or [])
    config = AgentConfig.from_env()
    limit = int(os.getenv("MEDIVOZ_AGENT_DAILY_LIMIT", DEFAULT_DAILY_LIMIT))
    if allow_ai and config.is_configured() and take_daily_quota(_usage, limit, date.today()):
        try:
            turn = converse(db, messages, config, now, alarms)
        except Exception as error:  # Network, timeout, credits, refusal or SDK errors: the rules answer instead.
            _log_failure(error)
        else:
            repository.create_interaction(db, turn.actions[0] if turn.actions else "conversacion", True, "ai")
            return VoiceChatResponse(
                response_text=turn.text, success=True, end_conversation=turn.end, resolved_by="ai", actions=turn.actions
            )

    text = messages[-1].text
    answer = _answer_whole_alarm(db, text, alarms, now)
    if answer is not None:
        return answer
    pending = None
    if len(alarms) == 1 and nlp.interpret(text, []).intent == nlp.REGISTER_DOSE:
        pending = VoicePending(intent=nlp.REGISTER_DOSE, slot="medication", medication_id=alarms[0].medication_id)
    result = service.execute_command(db, text, now, pending)
    done = [result.intent] if result.success and result.intent in agent_tools.DATA_TOOLS else []
    return VoiceChatResponse(response_text=result.response_text, success=result.success, resolved_by="rules", actions=done)
