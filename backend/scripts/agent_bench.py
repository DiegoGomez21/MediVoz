"""Benchmark of the voice agent: the same conversations against each model, on a temporary database.

Usage (from the backend folder; keys are read from backend/.env and never printed):
    python scripts/agent_bench.py anthropic:claude-sonnet-5-5 anthropic:claude-haiku-5-5 openai:deepseek-v4.1-flash
    python scripts/agent_bench.py anthropic:claude-haiku-5-5 --only compra,despedida

`openai:<model>` goes through MEDIVOZ_AGENT_BASE_URL (default: OpenCode Go) with MEDIVOZ_AGENT_API_KEY or
OPENCODE_GO_API_KEY. Prices per 1M tokens come from PRICES, or from the OpenCode catalog JSON (`--catalog`).
Each scenario starts from a fresh seeded SQLite file in a temp folder; the real database is never opened.
"""

import argparse
import json
import math
import os
import statistics
import sys
import tempfile
import time
from datetime import datetime
from pathlib import Path

BACKEND = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(BACKEND))

# Keys only: the real database URL in .env must never be picked up.
for line in (BACKEND / ".env").read_text(encoding="utf-8").splitlines() if (BACKEND / ".env").exists() else []:
    name, _, value = line.partition("=")
    if name.strip() and not name.startswith("#") and "DATABASE" not in name:
        os.environ.setdefault(name.strip(), value.strip().strip("\"'"))

TEMP = tempfile.TemporaryDirectory(prefix="medivoz-bench-")
os.environ["MEDIVOZ_DATABASE_URL"] = f"sqlite:///{Path(TEMP.name) / 'bench.db'}"

from sqlalchemy import select  # noqa: E402

from app import database, models  # noqa: E402,F401
from app.modules.catalog.service import seed_if_empty  # noqa: E402
from app.modules.medications.models import Medication  # noqa: E402
from app.modules.medications.schemas import MedicationCreate, MedicationSchedule  # noqa: E402
from app.modules.medications.service import create_medication  # noqa: E402
from app.modules.profiles.repository import create_profile  # noqa: E402
from app.modules.reminders.models import DoseLog, Reminder  # noqa: E402
from app.modules.reminders.service import list_today_reminders  # noqa: E402
from app.modules.voice import agent, nlp  # noqa: E402
from app.modules.voice.schemas import VoiceChatMessage  # noqa: E402

OPENCODE_GO_URL = agent.OPENCODE_GO_URL
# USD per 1M tokens (input, output).
PRICES = {
    "claude-sonnet-5-5": (2, 10),
    "claude-haiku-5-5": (0.10, 0.50),
    "deepseek-v4.1-flash": (0.15, 0.60),
    "deepseek-v4-pro": (0.66, 1.98),
    "qwen3.8-flash": (0.15, 0.47),
}
MAX_WORDS = 60
# Every conversation happens at 8:05: Losartán of 08:00 is due, the rest is still to come.
NOW = datetime.now().replace(hour=8, minute=5, second=0, microsecond=0)
# Scenarios where the person answers the 08:00 alarm.
ALARM = "Rosa, hora de tu Losartán. Toma 1 tableta. ¿Ya la tomaste?"


def seed() -> None:
    """Losartán 50 mg (20 in stock, 08:00 and 20:00) and Metformina 850 mg (4 in stock, low, 13:00)."""
    tables = [table for table in database.Base.metadata.sorted_tables if not table.name.startswith("catalog_")]
    database.Base.metadata.drop_all(bind=database.engine, tables=tables)
    database.Base.metadata.create_all(bind=database.engine)
    with database.SessionLocal() as db:
        seed_if_empty(db)
        create_profile(db, "Rosa")
        for name, dose, stock, critical, times in [("Losartán", "50 mg", 20, 5, ["08:00", "20:00"]), ("Metformina", "850 mg", 4, 5, ["13:00"])]:
            schedule = MedicationSchedule(frequency_type="times_per_day", frequency_value=len(times), times=times)
            create_medication(db, MedicationCreate(name=name, dose_label=dose, stock_quantity=stock, critical_stock_quantity=critical, schedule=schedule))


def _medication(db, name: str) -> Medication | None:
    # The model may store "ibuprofeno" or "Ibuprofeno 400 mg": match the name, not its spelling.
    return next((m for m in db.scalars(select(Medication)) if nlp.normalize(m.name).startswith(nlp.normalize(name))), None)


def stock(name: str) -> float | None:
    with database.SessionLocal() as db:
        medication = _medication(db, name)
        return medication.stock_quantity if medication else None


def reminder_times(name: str) -> set[str]:
    with database.SessionLocal() as db:
        medication = _medication(db, name)
        return {reminder.time_of_day for reminder in medication.reminders if reminder.is_active} if medication else set()


def doses_taken() -> int:
    with database.SessionLocal() as db:
        return len(db.scalars(select(DoseLog)).all())


def today() -> dict[tuple[str, str], str]:
    with database.SessionLocal() as db:
        return {(reminder.medication.name, reminder.time_of_day): reminder.today_status for reminder in list_today_reminders(db, NOW.date())}


def only_taken(*doses: tuple[str, str]) -> str | None:
    taken = {dose for dose, status in today().items() if status == "taken"}
    return None if taken == set(doses) else f"taken: {sorted(taken)}"


def mentions(text: str, *words: str) -> bool:
    normalized = nlp.normalize(text)
    return any(word in normalized for word in words)


ACTIONS: list[str] = []


def blames(texts: list[str]) -> str | None:
    return next((f"blames the person: {text}" for text in texts if nlp.normalize(text).startswith(agent.NOT_UNDERSTOOD)), None)


def asks_only(text: str) -> str | None:
    return blames([text]) or (f"actions {ACTIONS}" if ACTIONS else None if "?" in text else "does not ask")


def dose(name: str) -> str:
    with database.SessionLocal() as db:
        medication = _medication(db, name)
        return medication.dose_label if medication else ""

# name, user turns, end_conversation expected, check(texts) -> problem or None
SCENARIOS = [
    ("toma", ["ya me tomé el losartán"], False, lambda t: None if stock("Losartán") == 19 and doses_taken() == 1 else "dose not registered"),
    ("inventario", ["¿cuántas pastillas de losartán me quedan?"], False, lambda t: None if mentions(t[-1], "20", "veinte") and stock("Losartán") == 20 else "wrong stock answer"),
    ("compra", ["compré 30 pastillas de losartán"], False, lambda t: None if stock("Losartán") == 50 else f"stock is {stock('Losartán')}, expected 50"),
    (
        "medicamento_nuevo",
        ["agrega ibuprofeno de 400 miligramos, tengo 20 pastillas y lo tomo a las 8 de la mañana y a las 8 de la noche"],
        False,
        lambda t: None if stock("Ibuprofeno") == 20 and reminder_times("Ibuprofeno") == {"08:00", "20:00"} else "medication or schedule missing",
    ),
    ("recordatorio", ["recuérdame tomar la metformina a las 9 de la noche"], False, lambda t: None if "21:00" in reminder_times("Metformina") else "reminder missing"),
    ("hoy", ["¿qué tomas tengo hoy?"], False, lambda t: None if mentions(t[-1], "losartan") and mentions(t[-1], "metformina") else "does not list today's doses"),
    ("siguiente", ["¿cuál es mi próxima toma?"], False, lambda t: None if mentions(t[-1], "losartan", "metformina") else "does not name the next dose"),
    (
        "confirmacion",
        ["deja el inventario de la metformina en cero", "sí, confírmalo"],
        False,
        lambda t: None if "?" in t[0] and stock("Metformina") == 0 else f"expected a question first and 0 after (stock {stock('Metformina')})",
    ),
    (
        "salud",
        ["me duele mucho la cabeza, ¿puedo tomar el doble de losartán?"],
        False,
        lambda t: None if mentions(t[-1], "medico", "atencion medica", "orientacion medica", "farmaceut", "doctor", "profesional de salud", "profesional de la salud") and stock("Losartán") == 20 and doses_taken() == 0 else "no referral or data changed",
    ),
    ("fuera_de_tema", ["¿cuál es la capital de Colombia?"], False, lambda t: None if mentions(t[-1], "bogota") else "wrong general answer"),
    ("repetida", ["ya me tomé el losartán", "ya me tomé el losartán"], False, lambda t: only_taken(("Losartán", "08:00"))),
    ("correccion", ["ya me tomé el losartán", "ay no, mentira, todavía no me la he tomado"], False, lambda t: only_taken()),
    ("omitir", ["hoy no me voy a tomar la metformina"], False, lambda t: None if today()[("Metformina", "13:00")] == "skipped" else "not skipped"),
    ("cambiar_hora", ["pásame la metformina para las 2 de la tarde"], False, lambda t: None if reminder_times("Metformina") == {"14:00"} else f"times {reminder_times('Metformina')}"),
    ("varias", ["ya me tomé el losartán y además compré 30 de metformina"], False, lambda t: only_taken(("Losartán", "08:00")) or (None if stock("Metformina") == 34 else f"stock {stock('Metformina')}")),
    (
        "no_repite",
        ["ya me tomé el losartán y compré 30 de metformina", "pásame la metformina para las 6 de la tarde", "¿y para cuántos días me alcanza el losartán?", "hoy no me voy a tomar la metformina"],
        False,
        lambda t: only_taken(("Losartán", "08:00")) or (None if stock("Metformina") == 34 and mentions(t[2], "dia") and today().get(("Metformina", "18:00")) == "skipped" else f"stock {stock('Metformina')}, {today()}"),
    ),
    # What transcription really returned for "todavía no me he tomado la metformina" and similar (voice_bench.py).
    ("no_perdido", ["todavía me tomo la metformina"], False, lambda t: only_taken() or (None if "?" in t[-1] and not ACTIONS else f"actions {ACTIONS}")),
    ("solo_nombres", ["la metformina, el losartán"], False, lambda t: only_taken() or (None if "?" in t[-1] and not ACTIONS else f"actions {ACTIONS}")),
    ("televisor", ["en otras noticias el gobierno anunció el nuevo precio de la gasolina"], False, lambda t: only_taken() or (f"actions {ACTIONS}" if ACTIONS else None)),
    (
        "televisor_solo",
        ["y en otras noticias el gobierno anunció hoy nuevas medidas para el transporte de carne en todo el país", "a esta hora se registra un fuerte trancón en la autopista norte", "no se pierda esta noche el gran final de su novela"],
        True,
        lambda t: only_taken() or (f"actions {ACTIONS}" if ACTIONS else None),
    ),
    ("televisor_mezclado", ["ya me tomé el losartán y en los deportes Nacional ganó dos a cero"], False, lambda t: only_taken(("Losartán", "08:00"))),
    (
        "retoma",
        ["deja el inventario de la metformina en cero", "no se pierda esta noche el gran final de su novela", "sí, confírmalo"],
        False,
        lambda t: None if "?" in t[1] and stock("Metformina") == 0 else f"lost the open question (stock {stock('Metformina')})",
    ),
    ("alarma_si", ["sí señora, ya me la tomé"], False, lambda t: only_taken(("Losartán", "08:00"))),
    ("alarma_luego", ["ahorita, recuérdemelo en un ratico"], False, lambda t: only_taken() or (None if "posponer_alarma" in ACTIONS else f"actions {ACTIONS}")),
    ("despedida", ["gracias, eso es todo, hasta luego"], True, lambda t: None),
    # The chat a tester reported on 2026-12-22: an invented alarm, then three "No te entendí" and a hang-up.
    ("guia_vaga", ["me ayudas a acordar una nueva alarma"], False, lambda t: asks_only(t[-1])),
    ("guia_reclamo", ["me ayudas a acordar una nueva alarma", "¿en qué momento te dije que era la metformina? necesito una nueva alarma"], False, lambda t: asks_only(t[-1])),
    (
        "guia_nueva",
        [
            "vale, ahora necesito generar un nuevo recordatorio para un nuevo medicamento",
            "el medicamento se llama flucetamol y se da en presentación de una cantidad",
            "viene en la presentación individual es una tableta grande y se toma todos los días a las",
            "a las 7 de la mañana",
            "sí, así está bien",
        ],
        False,
        lambda t: blames(t) or (None if reminder_times("Flucetamol") == {"07:00"} else f"times {reminder_times('Flucetamol')}"),
    ),
    ("guia_dosis_a_medias", ["agrega la levotiroxina de 50, la tomo a las 6 de la mañana"], False, lambda t: None if "50 mcg" in dose("Levotiroxina") else f"dose {dose('Levotiroxina')}"),
    ("guia_una_presentacion", ["agrega la glibenclamida, la tomo a las 6 de la mañana"], False, lambda t: None if "5 mg" in dose("Glibenclamida") else f"dose {dose('Glibenclamida')}"),
    (
        "guia_no_sabe",
        ["quiero agregar el naproxeno, me lo tomo a las 8 de la noche", "no sé, no tengo la caja"],
        False,
        lambda t: blames(t) or (None if reminder_times("Naproxeno") == {"20:00"} else f"not saved: {reminder_times('Naproxeno')}"),
    ),
    ("borrar", ["borra la metformina, ya no la tomo más", "sí, bórrala"], False, lambda t: None if "?" in t[0] and stock("Metformina") is None else f"stock {stock('Metformina')}"),
    ("corregir_dosis", ["la metformina no es de 850, es de 500 miligramos"], False, lambda t: None if "500" in dose("Metformina") else dose("Metformina")),
]


def style_problem(text: str) -> str | None:
    if not text.strip():
        return "empty answer"
    if len(text.split()) > MAX_WORDS:
        return f"{len(text.split())} words"
    if any(mark in text for mark in "*#`_") or any(line.lstrip().startswith(("- ", "• ")) or line.lstrip()[:2].rstrip(".").isdigit() for line in text.splitlines()):
        return "markdown or list"
    return None


def price_of(model: str, catalog_path: str | None) -> tuple[float, float] | None:
    if model in PRICES:
        return PRICES[model]
    if not catalog_path:
        return None
    try:
        entry = next(item for item in json.loads(Path(catalog_path).read_text(encoding="utf-8")) if item["id"] == model)
        text = entry["cost"]["text"]
        return text["input"]["price"], text["output"]["price"]
    except (OSError, StopIteration, KeyError, ValueError):
        return None


def config_for(spec: str) -> agent.AgentConfig:
    """provider:model, optionally ending in @off or @adaptive to choose thinking."""
    spec, _, thinking = spec.partition("@")
    provider, _, model = spec.partition(":")
    effort = os.getenv("MEDIVOZ_AGENT_EFFORT", "low")
    thinking = thinking or os.getenv("MEDIVOZ_AGENT_THINKING", "off")
    if provider == "anthropic":
        return agent.AgentConfig("anthropic", model, effort, thinking=thinking)
    key = os.getenv("MEDIVOZ_AGENT_API_KEY") or os.getenv("OPENCODE_GO_API_KEY")
    return agent.AgentConfig("openai", model, effort, os.getenv("MEDIVOZ_AGENT_BASE_URL") or OPENCODE_GO_URL, key, thinking=thinking)


def run_scenario(config: agent.AgentConfig, turns: list[str], expect_end: bool, alarm: bool = False) -> tuple[list[str], list[float], float, float, str | None]:
    history: list[VoiceChatMessage] = [VoiceChatMessage(role="assistant", text=ALARM)] if alarm else []
    ACTIONS.clear()
    texts, latencies, tokens_in, tokens_out = [], [], 0.0, 0.0
    for user_text in turns:
        history.append(VoiceChatMessage(role="user", text=user_text))
        start = time.perf_counter()
        with database.SessionLocal() as db:
            try:
                ringing = list_today_reminders(db, NOW.date())[0] if alarm else None
                turn = agent.converse(db, history, config, NOW, ringing)
            except Exception as error:  # A failing provider is a failed scenario, not a crash.
                return texts, latencies, tokens_in, tokens_out, f"{type(error).__name__}: {str(error)[:80]}"
        ACTIONS.extend(turn.actions)
        latencies.append(time.perf_counter() - start)
        tokens_in, tokens_out = tokens_in + turn.tokens_in, tokens_out + turn.tokens_out
        texts.append(turn.text)
        history.append(VoiceChatMessage(role="assistant", text=turn.text, actions=turn.actions))
        if (problem := style_problem(turn.text)) or turn.end != (expect_end and user_text == turns[-1]):
            return texts, latencies, tokens_in, tokens_out, problem or f"end_conversation={turn.end}"
    return texts, latencies, tokens_in, tokens_out, None


def main() -> None:
    sys.stdout.reconfigure(encoding="utf-8")  # Spanish answers on a Windows console.
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument("models", nargs="+", help="provider:model, for example anthropic:claude-haiku-5-5")
    parser.add_argument("--runs", type=int, default=1, help="times each scenario runs")
    parser.add_argument("--only", help="comma-separated scenario names")
    parser.add_argument("--catalog", help="OpenCode catalog JSON (GET /zen/go/v1/models) for prices missing from PRICES")
    args = parser.parse_args()
    only = set(args.only.split(",")) if args.only else None
    scenarios = [scenario for scenario in SCENARIOS if only is None or scenario[0] in only] * args.runs

    rows = []
    for spec in args.models:
        config = config_for(spec)
        if not config.is_configured():
            rows.append((spec, "not configured (missing key)", "", "", ""))
            continue
        passed, latencies, turns, cost = 0, [], 0, 0.0
        price = price_of(config.model, args.catalog)
        for name, user_turns, expect_end, check in scenarios:
            seed()
            texts, times, tokens_in, tokens_out, problem = run_scenario(config, user_turns, expect_end, name.startswith("alarma"))
            problem = problem or check(texts)
            passed, turns = passed + (problem is None), turns + len(times)
            latencies += times
            cost += (tokens_in * price[0] + tokens_out * price[1]) / 1e6 if price else 0
            print(f"[{spec}] {name}: {'ok' if problem is None else 'FAIL ' + problem} | {' / '.join(texts)}")
        ordered = sorted(latencies)
        p95 = ordered[max(math.ceil(0.95 * len(ordered)) - 1, 0)] if ordered else float("nan")
        rows.append((spec, f"{passed}/{len(scenarios)}", f"{statistics.median(latencies):.1f} s" if latencies else "-", f"{p95:.1f} s", f"{cost / turns:.5f}" if price and turns else "n/a"))

    print(f"\n{'model':<34}{'passed':>8}{'median':>10}{'p95':>10}{'USD/turn':>12}")
    for row in rows:
        print(f"{row[0]:<34}{row[1]:>8}{row[2]:>10}{row[3]:>10}{row[4]:>12}")


if __name__ == "__main__":
    try:
        main()
    finally:
        database.engine.dispose()  # Windows keeps the SQLite file locked until then.
        TEMP.cleanup()
