import json
import urllib.error
from datetime import datetime
from types import SimpleNamespace

import pytest
from fastapi.testclient import TestClient

from app.modules.catalog.schemas import CatalogSuggestion
from app.modules.voice import agent, agent_tools


def say(text: str) -> dict:
    return {"choices": [{"finish_reason": "stop", "message": {"role": "assistant", "content": text}}], "usage": {"prompt_tokens": 10, "completion_tokens": 5}}


def call(name: str, **args) -> dict:
    message = {
        "role": "assistant",
        "content": None,
        "tool_calls": [{"id": f"call_{name}", "type": "function", "function": {"name": name, "arguments": json.dumps(args)}}],
    }
    return {"choices": [{"finish_reason": "tool_calls", "message": message}], "usage": {"prompt_tokens": 10, "completion_tokens": 5}}


@pytest.fixture()
def provider(monkeypatch: pytest.MonkeyPatch):
    """An OpenAI-compatible agent against a scripted fake server: tests never reach a real provider."""
    monkeypatch.setenv("MEDIVOZ_AGENT_PROVIDER", "openai")
    monkeypatch.setenv("MEDIVOZ_AGENT_BASE_URL", "https://agent.example/v1/")
    monkeypatch.setenv("MEDIVOZ_AGENT_MODEL", "fake-model")
    monkeypatch.setenv("MEDIVOZ_AGENT_API_KEY", "test-key")
    monkeypatch.delenv("MEDIVOZ_AGENT_DAILY_LIMIT", raising=False)
    monkeypatch.delenv("MEDIVOZ_AGENT_THINKING", raising=False)
    monkeypatch.setattr(agent, "_usage", {"day": None, "count": 0})
    replies: list = []
    requests: list[dict] = []

    def fake_post(url: str, body: dict, headers: dict, timeout: float) -> dict:
        requests.append({"url": url, "body": json.loads(json.dumps(body)), "headers": headers})
        reply = replies.pop(0)
        if isinstance(reply, Exception):
            raise reply
        return reply

    monkeypatch.setattr(agent, "_post_json", fake_post)
    return replies, requests


def chat(client: TestClient, text: str = "hola", allow_ai: bool = True, history: list | None = None):
    messages = [*(history or []), {"role": "user", "text": text}]
    return client.post("/voice/chat", json={"messages": messages, "allow_ai": allow_ai})


def create_losartan(client: TestClient, stock: float = 10, times: list[str] | None = None) -> dict:
    body = {"name": "Losartán", "dose_label": "50 mg", "stock_quantity": stock}
    if times:
        body["schedule"] = {"frequency_type": "times_per_day", "frequency_value": len(times), "times": times}
    return client.post("/medications", json=body).json()


def stock_of(client: TestClient, medication_id: int) -> float:
    return next(item for item in client.get("/medications").json() if item["id"] == medication_id)["stock_quantity"]


def test_sets_the_inventory_through_the_service(client: TestClient, provider):
    replies, requests = provider
    medication = create_losartan(client)
    replies += [call("actualizar_inventario", medicamento="losartan", cantidad=30, modo="fijar"), say("Listo, ahora tienes 30 pastillas.")]

    response = chat(client, "tengo 30 pastillas de losartán")

    assert response.json() == {
        "response_text": "Listo, ahora tienes 30 pastillas.",
        "success": True,
        "end_conversation": False,
        "resolved_by": "ai",
        "actions": ["actualizar_inventario"],
    }
    assert stock_of(client, medication["id"]) == 30
    assert requests[0]["url"] == "https://agent.example/v1/chat/completions"
    assert requests[0]["body"]["tool_choice"] == "auto"
    assert requests[0]["headers"]["User-Agent"].startswith("MediVoz/")
    # The tool result goes back to the model as a tool message.
    assert requests[1]["body"]["messages"][-1]["role"] == "tool"


def test_adds_to_the_inventory(client: TestClient, provider):
    replies, _ = provider
    medication = create_losartan(client, stock=10)
    replies += [call("actualizar_inventario", medicamento="Losartán", cantidad=30, modo="sumar"), say("Listo, ya tienes 40.")]

    chat(client, "compré 30 pastillas de losartán")

    assert stock_of(client, medication["id"]) == 40


def test_registers_a_dose_and_discounts_the_stock(client: TestClient, provider):
    replies, _ = provider
    medication = create_losartan(client, stock=10, times=["08:00"])
    replies += [call("registrar_toma", medicamento="losartán"), say("Listo, registré tu toma.")]

    response = chat(client, "ya me tomé el losartán")

    assert response.json()["actions"] == ["registrar_toma"]
    assert stock_of(client, medication["id"]) == 9


def test_creates_a_medication_with_its_schedule(client: TestClient, provider):
    replies, _ = provider
    replies += [
        # Models often pass the name as heard, in lowercase; the list shows it capitalized.
        call("crear_medicamento", nombre="metformina", dosis="850 mg", cantidad_inicial=60, horas=["08:00", "20:00"]),
        say("Listo, agregué la metformina."),
    ]

    response = chat(client, "agrega metformina de 850, dos veces al día")

    created = client.get("/medications").json()[0]
    assert (created["name"], created["stock_quantity"]) == ("Metformina", 60)
    assert created["schedule"]["times"] == ["08:00", "20:00"]
    assert sorted(item["time_of_day"] for item in client.get("/reminders").json()) == ["08:00", "20:00"]
    assert response.json()["actions"] == ["crear_medicamento"]


def test_creates_a_reminder(client: TestClient, provider):
    replies, _ = provider
    create_losartan(client)
    replies += [call("crear_recordatorio", medicamento="losartan", hora="21:00"), say("Listo, te recordaré.")]

    response = chat(client, "recuérdame el losartán a las 9 de la noche")

    assert [item["time_of_day"] for item in client.get("/reminders").json()] == ["21:00"]
    assert response.json()["actions"] == ["crear_recordatorio"]


def test_read_only_tools_are_not_actions(client: TestClient, provider):
    replies, requests = provider
    create_losartan(client, stock=7)
    replies += [call("resumen_adherencia", dias=7), say("Todavía no hay tomas que contar.")]

    response = chat(client, "¿cómo voy esta semana?")

    assert response.json()["actions"] == []
    assert requests[1]["body"]["messages"][-1]["role"] == "tool"


def at(monkeypatch: pytest.MonkeyPatch, hour: int, minute: int = 0) -> None:
    """Fix the clock the agent reads; the day stays today."""
    moment = datetime.now().replace(hour=hour, minute=minute, second=0, microsecond=0)
    monkeypatch.setattr(agent, "datetime", SimpleNamespace(now=lambda: moment))


def statuses(client: TestClient) -> dict[str, str]:
    return {item["time_of_day"]: item["today_status"] for item in client.get("/reminders/today").json()}


def test_the_model_starts_each_turn_knowing_medicines_and_todays_doses(client: TestClient, provider):
    replies, requests = provider
    create_losartan(client, stock=7, times=["08:00"])
    replies += [say("Te quedan 7 pastillas.")]

    chat(client, "¿cuántas me quedan?")

    system = requests[0]["body"]["messages"][0]["content"]
    assert "Losartán 50 mg: 7 unidades" in system and "08:00" in system and "1 por tomar" in system


def test_saying_it_twice_does_not_register_the_evening_dose(client: TestClient, provider, monkeypatch: pytest.MonkeyPatch):
    replies, requests = provider
    at(monkeypatch, 8, 5)
    medication = create_losartan(client, stock=10, times=["08:00", "20:00"])
    replies += [call("registrar_toma", medicamento="losartan"), say("Listo."), call("registrar_toma", medicamento="losartan"), say("Ya la tenías registrada.")]

    chat(client, "ya me tomé el losartán")
    response = chat(client, "ya me tomé el losartán")

    assert statuses(client) == {"08:00": "taken", "20:00": "pending"}
    assert stock_of(client, medication["id"]) == 9
    assert response.json()["actions"] == []
    assert "No registré otra" in requests[3]["body"]["messages"][-1]["content"]


def test_an_extra_dose_is_registered_once_the_person_confirms_it(client: TestClient, provider, monkeypatch: pytest.MonkeyPatch):
    replies, _ = provider
    at(monkeypatch, 14)
    create_losartan(client, stock=10, times=["08:00", "20:00"])
    replies += [call("registrar_toma", medicamento="losartan"), say("Listo."), call("registrar_toma", medicamento="losartan", confirmado=True), say("Listo.")]

    chat(client, "ya me tomé el losartán")
    chat(client, "sí, también esa", history=[{"role": "user", "text": "ya me tomé el losartán"}, {"role": "assistant", "text": "¿También te tomaste la de la noche?"}])

    assert statuses(client) == {"08:00": "taken", "20:00": "taken"}


@pytest.mark.parametrize("answer", ["Listo, lo registré.", "Listo, lo registré. ¿Algo más?"])
def test_the_model_cannot_confirm_on_behalf_of_the_person(client: TestClient, provider, monkeypatch: pytest.MonkeyPatch, answer: str):
    replies, _ = provider
    at(monkeypatch, 8, 5)
    create_losartan(client, times=["08:00", "20:00"])
    replies += [call("registrar_toma", medicamento="losartan"), say(answer), call("registrar_toma", medicamento="losartan", confirmado=True), say("Ya estaba.")]

    chat(client, "ya me tomé el losartán")
    chat(client, "ya me tomé el losartán", history=[{"role": "user", "text": "ya me tomé el losartán"}, {"role": "assistant", "text": answer}])

    assert statuses(client) == {"08:00": "taken", "20:00": "pending"}


ASKED = "¿Cuál te tomaste, el losartán o la metformina?"


@pytest.mark.parametrize(
    ("phrase", "asked", "registered"),
    [
        ("¿Cuántas pastillas de losartán me quedan?", None, False),
        ("cuántas me quedan de losartán", None, False),
        ("¿Ya me tomé el losartán?", None, False),
        # What transcription returned for "todavía no me he tomado el losartán" with a television on.
        ("Todavía me tomo el losartán.", None, False),
        ("El losartán.", None, False),
        ("no, el losartán no", ASKED, False),
        ("El losartán.", ASKED, True),
        ("ya, señorita", "Hora de tu losartán. ¿Ya la tomaste?", True),
        ("Me tomé el losartán, ¿qué sigue?", None, True),
        ("mi hija me dio el losartán", None, True),
    ],
)
def test_records_a_dose_only_when_the_person_said_it(client: TestClient, provider, monkeypatch: pytest.MonkeyPatch, phrase: str, asked: str | None, registered: bool):
    # Asked how many were left, the model recorded a dose nobody mentioned in 4 of 14 tries.
    replies, _ = provider
    at(monkeypatch, 8, 5)
    medication = create_losartan(client, stock=10, times=["08:00"])
    replies += [call("registrar_toma", medicamento="losartan", confirmado=True), say("Te quedan 10.")]

    response = chat(client, phrase, history=[{"role": "assistant", "text": asked}] if asked else None)

    assert response.json()["actions"] == (["registrar_toma"] if registered else [])
    assert stock_of(client, medication["id"]) == (9 if registered else 10)


@pytest.mark.parametrize(("phrase", "expected"), [("oye, ¿cuántas me quedan?", 10), ("¿me dejas el losartán en 20?", 20)])
def test_a_question_changes_nothing_but_a_polite_request_does(client: TestClient, provider, phrase: str, expected: int):
    replies, _ = provider
    medication = create_losartan(client, stock=10)
    replies += [call("actualizar_inventario", medicamento="losartan", cantidad=20, modo="fijar"), say("Listo.")]

    chat(client, phrase)

    assert stock_of(client, medication["id"]) == expected


def test_an_answer_written_twice_is_said_once(client: TestClient, provider):
    replies, _ = provider
    replies += [say("Es un cambio grande. ¿La dejo en cero?Es un cambio grande. ¿La pongo en cero?")]

    assert chat(client).json()["response_text"] == "Es un cambio grande. ¿La dejo en cero?"


def test_a_late_dose_goes_before_one_that_is_not_due_yet(client: TestClient, provider, monkeypatch: pytest.MonkeyPatch):
    replies, _ = provider
    at(monkeypatch, 15)  # Closer to 20:00 than to 08:00.
    create_losartan(client, times=["08:00", "20:00"])
    replies += [call("registrar_toma", medicamento="losartan"), say("Listo.")]

    chat(client, "ya me tomé el losartán")

    assert statuses(client) == {"08:00": "taken", "20:00": "pending"}


def test_undoes_the_last_dose_and_returns_the_units(client: TestClient, provider, monkeypatch: pytest.MonkeyPatch):
    replies, _ = provider
    at(monkeypatch, 8, 5)
    medication = create_losartan(client, stock=10, times=["08:00"])
    replies += [call("registrar_toma", medicamento="losartan"), say("Listo."), call("deshacer_toma"), say("Listo, lo quité.")]

    chat(client, "ya me tomé el losartán")
    response = chat(client, "no, mentira, todavía no")

    assert statuses(client) == {"08:00": "pending"}
    assert stock_of(client, medication["id"]) == 10
    assert response.json()["actions"] == ["deshacer_toma"]


def test_skips_a_dose_without_touching_the_inventory(client: TestClient, provider, monkeypatch: pytest.MonkeyPatch):
    replies, _ = provider
    at(monkeypatch, 8, 5)
    medication = create_losartan(client, stock=10, times=["08:00", "20:00"])
    replies += [call("omitir_toma", medicamento="losartan"), say("Listo, hoy no la tomas.")]

    chat(client, "hoy no me voy a tomar el losartán")

    assert statuses(client) == {"08:00": "skipped", "20:00": "pending"}
    assert stock_of(client, medication["id"]) == 10


def test_changes_the_times_and_keeps_the_rest_of_the_schedule(client: TestClient, provider):
    replies, _ = provider
    schedule = {"frequency_type": "times_per_day", "frequency_value": 2, "times": ["08:00", "20:00"], "dose_quantity": 2, "instructions": "Con comida"}
    client.post("/medications", json={"name": "Losartán", "dose_label": "50 mg", "schedule": schedule})
    replies += [call("cambiar_horario", medicamento="losartan", horas=["07:00", "20:00"]), say("Listo.")]

    response = chat(client, "pásame el losartán de las 8 de la mañana a las 7")

    saved = client.get("/medications").json()[0]["schedule"]
    assert (saved["times"], saved["dose_quantity"], saved["instructions"]) == (["07:00", "20:00"], 2, "Con comida")
    assert sorted(item["time_of_day"] for item in client.get("/reminders/today").json()) == ["07:00", "20:00"]
    assert response.json()["actions"] == ["cambiar_horario"]


def test_asks_before_removing_every_time(client: TestClient, provider):
    replies, requests = provider
    create_losartan(client, times=["08:00"])
    replies += [call("cambiar_horario", medicamento="losartan", horas=[]), say("¿Seguro?")]

    response = chat(client, "quítame los avisos del losartán")

    assert statuses(client) == {"08:00": "pending"}
    assert response.json()["actions"] == []
    assert "pregúntale" in requests[1]["body"]["messages"][-1]["content"]


def test_a_reminder_made_by_voice_stays_in_the_schedule(client: TestClient, provider):
    replies, _ = provider
    create_losartan(client, times=["08:00"])
    replies += [call("crear_recordatorio", medicamento="losartan", hora="21:00"), say("Listo.")]

    chat(client, "recuérdame también el losartán a las 9 de la noche")

    assert client.get("/medications").json()[0]["schedule"]["times"] == ["08:00", "21:00"]


def test_a_reminder_by_voice_keeps_the_times_of_a_paused_medicine(client: TestClient, provider):
    replies, _ = provider
    create_losartan(client, times=["08:00"])
    client.patch(f"/reminders/{alarm_of(client)}", json={"is_active": False})
    replies += [call("crear_recordatorio", medicamento="losartan", hora="21:00"), say("Listo.")]

    chat(client, "recuérdame el losartán a las 9 de la noche")

    assert client.get("/medications").json()[0]["schedule"]["times"] == ["08:00", "21:00"]


def alarm_of(client: TestClient) -> int:
    return client.get("/reminders/today").json()[0]["id"]


def answer_alarm(client: TestClient, text: str, reminder_id: int, allow_ai: bool = True):
    messages = [{"role": "assistant", "text": "Hora de tu Losartán. ¿Ya la tomaste?"}, {"role": "user", "text": text}]
    return client.post("/voice/chat", json={"messages": messages, "allow_ai": allow_ai, "alarm_reminder_id": reminder_id})


def test_the_model_knows_which_alarm_the_person_is_answering(client: TestClient, provider):
    replies, requests = provider
    create_losartan(client, times=["08:00"])
    replies += [say("Listo.")]

    answer_alarm(client, "ya me la tomé", alarm_of(client))

    messages = requests[0]["body"]["messages"]
    assert "Acaba de sonar la alarma de Losartán 50 mg" in messages[0]["content"]
    assert "Hora de tu Losartán. ¿Ya la tomaste?" in messages[0]["content"]
    assert [message["role"] for message in messages] == ["system", "user"]


def test_postponing_is_only_offered_while_answering_an_alarm(client: TestClient, provider):
    replies, requests = provider
    create_losartan(client, times=["08:00"])
    replies += [say("Hola."), call("posponer_alarma"), say("Listo, te aviso en 10 minutos.")]

    chat(client, "hola")
    response = answer_alarm(client, "recuérdame en un rato", alarm_of(client))

    names = [[tool["function"]["name"] for tool in request["body"]["tools"]] for request in requests[:2]]
    assert ["posponer_alarma" in offered for offered in names] == [False, True]
    assert response.json()["actions"] == ["posponer_alarma"]


def test_the_rules_also_know_the_alarm(client: TestClient, monkeypatch: pytest.MonkeyPatch):
    at(monkeypatch, 8, 5)
    create_losartan(client, times=["08:00"])
    client.post("/medications", json={"name": "Metformina", "dose_label": "850 mg", "schedule": {"frequency_type": "times_per_day", "frequency_value": 1, "times": ["13:00"]}})
    first = alarm_of(client)

    response = answer_alarm(client, "ya me la tomé", first, allow_ai=False)

    assert response.json()["resolved_by"] == "rules"
    assert statuses(client) == {"08:00": "taken", "13:00": "pending"}


def alarm_of_three(client: TestClient) -> list[int]:
    for name in ("Losartán", "Metformina", "Omeprazol"):
        client.post("/medications", json={"name": name, "dose_label": "50 mg", "stock_quantity": 10, "schedule": {"frequency_type": "times_per_day", "frequency_value": 1, "times": ["08:00"]}})
    return [reminder["id"] for reminder in client.get("/reminders/today").json()]


def answer_group(client: TestClient, text: str, ids: list[int], allow_ai: bool = True):
    messages = [{"role": "assistant", "text": "Hora de tus 3 medicinas. ¿Ya las tomaste?"}, {"role": "user", "text": text}]
    return client.post("/voice/chat", json={"messages": messages, "allow_ai": allow_ai, "alarm_reminder_id": ids[0], "alarm_reminder_ids": ids}).json()


def taken_today(client: TestClient) -> list[str]:
    return [reminder["medication"]["name"] for reminder in client.get("/reminders/today").json() if reminder["today_status"] == "taken"]


def test_the_model_records_every_medicine_of_the_alarm_at_once(client: TestClient, provider, monkeypatch: pytest.MonkeyPatch):
    at(monkeypatch, 8, 5)
    replies, requests = provider
    ids = alarm_of_three(client)
    replies += [call("registrar_alarma"), say("Listo, registré las tres.")]

    response = answer_group(client, "sí, ya me las tomé", ids)

    assert "Losartán 50 mg, Metformina 50 mg y Omeprazol 50 mg" in requests[0]["body"]["messages"][0]["content"]
    assert taken_today(client) == ["Losartán", "Metformina", "Omeprazol"]
    assert response["actions"] == ["registrar_toma"]


def test_the_alarm_is_not_recorded_when_nobody_said_it_was_taken(client: TestClient, provider, monkeypatch: pytest.MonkeyPatch):
    at(monkeypatch, 8, 5)
    replies, _ = provider
    ids = alarm_of_three(client)
    replies += [call("registrar_alarma"), say("¿Ya las tomaste?")]

    assert answer_group(client, "todavía no", ids)["actions"] == []
    assert taken_today(client) == []


def test_recording_the_whole_alarm_is_only_offered_with_several_medicines(client: TestClient, provider):
    replies, requests = provider
    create_losartan(client, times=["08:00"])
    replies += [say("Hola.")]

    answer_alarm(client, "hola", alarm_of(client))

    assert "registrar_alarma" not in [tool["function"]["name"] for tool in requests[0]["body"]["tools"]]


@pytest.mark.parametrize(
    ("text", "taken"),
    [
        ("ya me las tomé", ["Losartán", "Metformina", "Omeprazol"]),
        ("ya me tomé el losartán", ["Losartán"]),
        ("ya me las tomé menos la metformina", []),
    ],
)
def test_the_rules_record_the_whole_alarm_or_the_one_named(client: TestClient, monkeypatch: pytest.MonkeyPatch, text: str, taken: list[str]):
    at(monkeypatch, 8, 5)
    ids = alarm_of_three(client)

    response = answer_group(client, text, ids, allow_ai=False)

    assert taken_today(client) == taken
    assert response["success"] is bool(taken)


def test_a_failure_after_acting_reports_what_was_done_and_does_not_repeat_it(client: TestClient, provider):
    replies, _ = provider
    medication = create_losartan(client, stock=10)
    replies += [call("actualizar_inventario", medicamento="losartan", cantidad=30, modo="sumar"), TimeoutError()]

    response = chat(client, "compré 30 de losartán")

    assert stock_of(client, medication["id"]) == 40
    assert response.json()["actions"] == ["actualizar_inventario"]
    assert "40 unidades" in response.json()["response_text"]


def test_a_tool_error_goes_back_to_the_model(client: TestClient, provider):
    replies, requests = provider
    replies += [call("registrar_toma", medicamento="aspirina"), say("No encuentro la aspirina, ¿cuál tomaste?")]

    response = chat(client, "ya me tomé la aspirina")

    assert response.json()["actions"] == []
    assert response.json()["resolved_by"] == "ai"
    assert "No encontré" in requests[1]["body"]["messages"][-1]["content"]


def test_goodbye_ends_the_conversation(client: TestClient, provider):
    replies, _ = provider
    replies += [call("terminar_conversacion"), say("Hasta luego, cuídate.")]

    response = chat(client, "eso es todo, gracias")

    assert response.json()["end_conversation"] is True
    assert response.json()["actions"] == []


@pytest.mark.parametrize("before, hangs_up", [(["No te entendí.", "No te entendí. ¿Ya la tomaste?"], True), (["No te entendí.", "Te quedan 10."], False), (["No te entendí."], False)])
def test_hangs_up_after_three_phrases_in_a_row_that_were_not_for_it(client: TestClient, provider, before: list[str], hangs_up: bool):
    replies, _ = provider
    replies += [say("No te entendí. ¿Me lo repites?")]
    history = [message for answer in before for message in ({"role": "user", "text": "en otras noticias"}, {"role": "assistant", "text": answer})]

    response = chat(client, "el gobierno anunció nuevas medidas", history=history).json()

    assert response["end_conversation"] is hangs_up
    assert ("toca Hablar" in response["response_text"]) is hangs_up


def test_does_not_hang_up_when_the_person_did_not_say_goodbye(client: TestClient, provider):
    replies, requests = provider
    replies += [call("terminar_conversacion"), say("Listo, te recordaré la metformina.")]

    response = chat(client, "recuérdame la metformina a las 9 de la noche")

    assert response.json()["end_conversation"] is False
    assert "no se ha despedido" in requests[1]["body"]["messages"][-1]["content"]


def test_asks_before_a_big_inventory_drop(client: TestClient, provider):
    replies, requests = provider
    medication = create_losartan(client, stock=20)
    replies += [call("actualizar_inventario", medicamento="losartan", cantidad=0, modo="fijar"), say("¿Seguro que lo dejo en cero?")]

    response = chat(client, "deja el losartán en cero")

    assert stock_of(client, medication["id"]) == 20
    assert response.json()["actions"] == []
    assert "pregúntale" in requests[1]["body"]["messages"][-1]["content"]


def test_makes_a_big_inventory_drop_once_confirmed(client: TestClient, provider):
    replies, _ = provider
    medication = create_losartan(client, stock=20)
    replies += [call("actualizar_inventario", medicamento="losartan", cantidad=0, modo="fijar", confirmado=True), say("Listo, quedó en cero.")]

    response = chat(client, "sí, déjalo en cero", history=[{"role": "user", "text": "deja el losartán en cero"}, {"role": "assistant", "text": "¿Seguro?"}])

    assert stock_of(client, medication["id"]) == 0
    assert response.json()["actions"] == ["actualizar_inventario"]


def test_sends_the_history_and_todays_date_to_the_model(client: TestClient, provider):
    replies, requests = provider
    replies += [say("Sí, dime.")]
    history = [{"role": "user", "text": "hola"}, {"role": "assistant", "text": "Hola, ¿en qué te ayudo?"}]

    chat(client, "quiero hablar de mis pastillas", history=history)

    messages = requests[0]["body"]["messages"]
    assert messages[0]["role"] == "system" and "123" in messages[0]["content"]
    # Nothing was saved yet, so everything said belongs to the request being built.
    assert messages[1:] == [
        {"role": "user", "content": "hola"},
        {"role": "assistant", "content": "Hola, ¿en qué te ayudo?"},
        {"role": "user", "content": "quiero hablar de mis pastillas"},
    ]
    # Thinking is off by default; MEDIVOZ_AGENT_THINKING=adaptive sends the effort instead.
    assert requests[0]["body"]["reasoning_effort"] == "none"


def test_uses_opencode_go_by_default_with_only_its_key(client: TestClient, provider, monkeypatch: pytest.MonkeyPatch):
    replies, requests = provider
    for name in ("MEDIVOZ_AGENT_PROVIDER", "MEDIVOZ_AGENT_BASE_URL", "MEDIVOZ_AGENT_MODEL"):
        monkeypatch.delenv(name)
    replies += [say("Hola, ¿en qué te ayudo?")]

    response = chat(client, "hola")

    assert response.json()["resolved_by"] == "ai"
    assert requests[0]["url"] == "https://opencode.ai/inference/go/openai/v1/chat/completions"
    assert requests[0]["body"]["model"] == "gpt-6-luna"
    assert requests[0]["headers"]["Authorization"] == "Bearer test-key"


def test_another_openai_server_needs_its_own_model(client: TestClient, provider, monkeypatch: pytest.MonkeyPatch):
    _, requests = provider
    monkeypatch.delenv("MEDIVOZ_AGENT_MODEL")

    assert_answered_by_rules(chat(client, "¿qué medicamento sigue?"), requests)


def test_records_one_anonymous_interaction_per_turn(client: TestClient, provider):
    replies, _ = provider
    replies += [say("Hola, ¿cómo estás?")]

    chat(client, "hola")

    metrics = client.get("/voice/metrics").json()
    assert (metrics["total"], metrics["resolved_by_ai"]) == (1, 1)
    assert metrics["by_intent"][0]["intent"] == "conversacion"


def assert_answered_by_rules(response, requests=None, calls: int = 0):
    assert response.status_code == 200
    body = response.json()
    assert body["resolved_by"] == "rules"
    assert body["end_conversation"] is False
    assert body["response_text"]
    if requests is not None:
        assert len(requests) == calls


def test_falls_back_to_rules_without_consent(client: TestClient, provider):
    _, requests = provider

    assert_answered_by_rules(chat(client, "¿qué medicamento sigue?", allow_ai=False), requests)


def test_falls_back_to_rules_when_not_configured(client: TestClient, provider, monkeypatch: pytest.MonkeyPatch):
    _, requests = provider
    monkeypatch.delenv("MEDIVOZ_AGENT_API_KEY")

    assert_answered_by_rules(chat(client, "¿qué medicamento sigue?"), requests)


@pytest.mark.parametrize(("speech_url", "resolved_by"), [("https://agent.example/v1", "ai"), ("https://other.example/v1", "rules")])
def test_uses_the_speech_key_only_with_the_same_provider(client: TestClient, provider, monkeypatch: pytest.MonkeyPatch, speech_url: str, resolved_by: str):
    replies, requests = provider
    replies += [say("Hola.")]
    monkeypatch.delenv("MEDIVOZ_AGENT_API_KEY")
    monkeypatch.setenv("MEDIVOZ_STT_BASE_URL", speech_url)
    monkeypatch.setenv("MEDIVOZ_STT_API_KEY", "speech-key")

    assert chat(client, "hola").json()["resolved_by"] == resolved_by
    assert [request["headers"]["Authorization"] for request in requests] == (["Bearer speech-key"] if resolved_by == "ai" else [])


@pytest.mark.parametrize(
    "failure",
    [
        TimeoutError(),
        urllib.error.HTTPError("https://agent.example", 500, "boom", {}, None),
        {"choices": [{"finish_reason": "content_filter", "message": {"role": "assistant", "content": ""}}]},
    ],
    ids=["timeout", "provider error", "refused"],
)
def test_falls_back_to_rules_when_the_provider_fails(client: TestClient, provider, failure):
    replies, requests = provider
    replies += [failure]

    assert_answered_by_rules(chat(client, "¿qué medicamento sigue?"), requests, calls=1)


def test_falls_back_to_rules_when_the_daily_limit_is_reached(client: TestClient, provider, monkeypatch: pytest.MonkeyPatch):
    replies, requests = provider
    monkeypatch.setenv("MEDIVOZ_AGENT_DAILY_LIMIT", "1")
    replies += [say("Hola.")]

    assert chat(client, "hola").json()["resolved_by"] == "ai"
    assert_answered_by_rules(chat(client, "¿qué medicamento sigue?"), requests, calls=1)


def test_falls_back_when_the_model_never_stops_calling_tools(client: TestClient, provider):
    replies, _ = provider
    replies += [call("proxima_toma")] * (agent.MAX_TOOL_ROUNDS + 1)

    assert_answered_by_rules(chat(client, "¿qué medicamento sigue?"))


def fake_anthropic(monkeypatch: pytest.MonkeyPatch, stop_reason: str = "end_turn"):
    calls: list[tuple[str, dict]] = []
    response = SimpleNamespace(
        stop_reason=stop_reason,
        content=[SimpleNamespace(type="thinking", thinking="..."), SimpleNamespace(type="text", text="Hola, ¿en qué te ayudo?")],
        usage=SimpleNamespace(input_tokens=10, output_tokens=5, cache_creation_input_tokens=0, cache_read_input_tokens=0),
    )

    def create(kind: str):
        return lambda **kwargs: calls.append((kind, kwargs)) or response

    client = SimpleNamespace(messages=SimpleNamespace(create=create("plain")), beta=SimpleNamespace(messages=SimpleNamespace(create=create("beta"))))
    monkeypatch.setattr(agent, "_anthropic_client", lambda: client)
    return calls


@pytest.fixture()
def claude(monkeypatch: pytest.MonkeyPatch):
    monkeypatch.setenv("MEDIVOZ_AGENT_PROVIDER", "anthropic")
    monkeypatch.setenv("ANTHROPIC_API_KEY", "test-key")
    monkeypatch.delenv("MEDIVOZ_AGENT_MODEL", raising=False)
    monkeypatch.delenv("MEDIVOZ_AGENT_EFFORT", raising=False)
    monkeypatch.delenv("MEDIVOZ_AGENT_THINKING", raising=False)
    monkeypatch.setattr(agent, "_usage", {"day": None, "count": 0})


@pytest.mark.parametrize(
    ("model", "thinking"),
    [("claude-sonnet-5-5", {"type": "between_tools"}), ("claude-haiku-5-5", {"type": "disabled"})],
)
def test_thinking_is_off_by_default_with_the_setting_each_claude_model_accepts(client: TestClient, claude, monkeypatch: pytest.MonkeyPatch, model, thinking):
    monkeypatch.setenv("MEDIVOZ_AGENT_MODEL", model)
    calls = fake_anthropic(monkeypatch)

    chat(client, "hola")

    assert calls[0][1]["thinking"] == thinking


def test_adaptive_thinking_omits_the_thinking_setting(client: TestClient, claude, monkeypatch: pytest.MonkeyPatch):
    monkeypatch.setenv("MEDIVOZ_AGENT_THINKING", "adaptive")
    calls = fake_anthropic(monkeypatch)

    chat(client, "hola")

    assert "thinking" not in calls[0][1]


def test_sonnet_uses_the_server_side_fallback(client: TestClient, claude, monkeypatch: pytest.MonkeyPatch):
    calls = fake_anthropic(monkeypatch)

    response = chat(client, "hola")

    assert response.json()["response_text"] == "Hola, ¿en qué te ayudo?"
    kind, kwargs = calls[0]
    assert kind == "beta" and kwargs["model"] == "claude-sonnet-5-5"
    assert kwargs["betas"] == ["server-side-fallback-2026-07-01"] and kwargs["fallbacks"] == "default"
    assert kwargs["output_config"] == {"effort": "low"}
    assert "tool_choice" not in kwargs
    assert kwargs["system"][0]["cache_control"] == {"type": "ephemeral"}


def test_haiku_uses_the_plain_messages_api(client: TestClient, claude, monkeypatch: pytest.MonkeyPatch):
    monkeypatch.setenv("MEDIVOZ_AGENT_MODEL", "claude-haiku-5-5")
    calls = fake_anthropic(monkeypatch)

    chat(client, "hola")

    kind, kwargs = calls[0]
    assert kind == "plain" and "fallbacks" not in kwargs and "betas" not in kwargs


def test_falls_back_to_rules_when_claude_refuses(client: TestClient, claude, monkeypatch: pytest.MonkeyPatch):
    fake_anthropic(monkeypatch, stop_reason="refusal")

    assert_answered_by_rules(chat(client, "¿qué medicamento sigue?"))


@pytest.mark.parametrize(
    "messages",
    [
        [],
        [{"role": "user", "text": "hola"}, {"role": "assistant", "text": "Hola"}],
        [{"role": "user", "text": "x"}] * 25,
        [{"role": "user", "text": "x" * 501}],
        [{"role": "user", "text": "   "}],
        [{"role": "system", "text": "hola"}],
    ],
    ids=["empty", "last is not the user", "too many", "too long", "blank", "bad role"],
)
def test_rejects_invalid_requests(client: TestClient, messages):
    assert client.post("/voice/chat", json={"messages": messages}).status_code == 400


def turns(*texts: str) -> list[dict]:
    """A conversation: the person and the assistant take turns."""
    return [{"role": "assistant" if index % 2 else "user", "text": text} for index, text in enumerate(texts)]


def tool_answer(requests: list[dict]) -> str:
    return next(message["content"] for message in reversed(requests[-1]["body"]["messages"]) if message["role"] == "tool")


@pytest.mark.parametrize(
    "last", [{"text": "Anotado.", "actions": ["actualizar_inventario"]}, {"text": "Listo, ahora tienes 40."}], ids=["app 0.6.0", "older app"]
)
def test_what_came_before_a_saved_change_is_closed(client: TestClient, provider, last):
    replies, requests = provider
    replies += [say("¿Cómo se llama?")]
    history = [{"role": "user", "text": "compré 30"}, {"role": "assistant", **last}, *turns("necesito una alarma", "¿Para cuál?")]

    chat(client, "una nueva", history=history)

    messages = requests[0]["body"]["messages"]
    # As chat turns, the model carried out the finished requests again (it added the same purchase twice).
    assert [message["content"] for message in messages[1:]] == ["necesito una alarma", "¿Para cuál?", "una nueva"]
    assert f"Persona: compré 30\nTú: {last['text']}" in messages[0]["content"]


def test_never_sets_an_alarm_nobody_asked_for(client: TestClient, provider):
    """Reported on 2026-12-22: "me ayudas a acordar una nueva alarma" ended in ibuprofen at 2 a.m."""
    replies, requests = provider
    create_losartan(client)
    client.post("/medications", json={"name": "Ibuprofeno", "dose_label": "400 mg"})
    replies += [call("crear_recordatorio", medicamento="Ibuprofeno", hora="02:00"), say("¿Para qué medicina es?")]

    response = chat(client, "me ayudas a acordar una nueva alarma").json()

    assert response["actions"] == [] and client.get("/reminders").json() == []
    assert "no ha dicho para qué medicamento" in tool_answer(requests)


@pytest.mark.parametrize(
    "tool", [call("crear_recordatorio", medicamento="losartan", hora="08:00"), call("cambiar_horario", medicamento="losartan", horas=["08:00"])]
)
def test_never_supposes_the_hour(client: TestClient, provider, tool):
    replies, requests = provider
    create_losartan(client)
    replies += [tool, say("¿A qué hora?")]

    chat(client, "recuérdame el losartán")

    assert client.get("/reminders").json() == []
    assert "no ha dicho la hora" in tool_answer(requests)


def test_saves_a_medicine_that_is_not_in_the_catalog(client: TestClient, provider):
    replies, _ = provider
    replies += [call("crear_medicamento", nombre="flucetamol", forma="tableta", horas=["07:00"]), say("Listo, guardé Flucetamol.")]
    history = turns("el medicamento se llama flucetamol", "¿A qué hora lo tomas?")

    response = chat(client, "todos los días a las 7 de la mañana", history=history).json()

    saved = client.get("/medications").json()[0]
    assert response["actions"] == ["crear_medicamento"]
    assert (saved["name"], saved["dose_label"], saved["catalog_cum"]) == ("Flucetamol", "Tableta", None)
    assert [reminder["time_of_day"] for reminder in client.get("/reminders").json()] == ["07:00"]


def test_the_name_of_a_new_medicine_was_said_by_somebody(client: TestClient, provider):
    replies, requests = provider
    replies += [call("crear_medicamento", nombre="Alarma nueva", sin_horario=True), say("¿Cómo se llama?")]

    chat(client, "me ayudas a acordar una nueva alarma")

    assert client.get("/medications").json() == []
    assert "no ha dicho el nombre" in tool_answer(requests)


def _suggestion(concentration: str, form: str = "Tableta") -> CatalogSuggestion:
    return CatalogSuggestion(
        name="Glibenclamida", concentration=concentration, pharmaceutical_form=form, dose_label=f"{concentration} · {form}",
        cum=f"1-{concentration}", presentation="", product_name="Glibenclamida", administration_route="", laboratory="Lab", active_ingredient="Glibenclamida",
    )


def test_one_presentation_is_used_directly_and_several_are_asked(client: TestClient, provider, monkeypatch: pytest.MonkeyPatch):
    replies, requests = provider
    options = [_suggestion("5 mg")]
    monkeypatch.setattr(agent_tools.catalog_service, "presentations", lambda db, name: (options, None))
    create = call("crear_medicamento", nombre="glibenclamida", horas=["06:00"])
    options.append(_suggestion("50 mcg"))
    replies += [create, say("¿De 5 miligramos o de 50 microgramos?")]
    chat(client, "agrega la glibenclamida a las 6 de la mañana")
    assert client.get("/medications").json() == [] and "5 mg y 50 mcg" in tool_answer(requests)

    options.pop()
    replies += [create, say("Listo.")]
    chat(client, "agrega la glibenclamida a las 6 de la mañana")
    assert client.get("/medications").json()[0]["dose_label"] == "5 mg · Tableta"


def test_a_strength_without_unit_takes_the_one_of_the_catalog(client: TestClient, provider, monkeypatch: pytest.MonkeyPatch):
    replies, _ = provider
    monkeypatch.setattr(agent_tools.catalog_service, "presentations", lambda db, name: ([_suggestion("50 mcg"), _suggestion("100 mcg")], None))
    replies += [call("crear_medicamento", nombre="levotiroxina", dosis="50 mg", horas=["06:00"]), say("Listo.")]

    chat(client, "agrega la levotiroxina de 50 a las 6 de la mañana")

    assert client.get("/medications").json()[0]["dose_label"] == "50 mcg · Tableta"


def test_deletes_only_after_a_yes_about_deleting(client: TestClient, provider):
    replies, _ = provider
    create_losartan(client)
    delete = call("eliminar_medicamento", medicamento="losartan", confirmado=True)
    replies += [delete, say("¿Quieres borrar el Losartán?"), delete, say("¿Quieres borrar el Losartán?"), delete, say("Listo, lo borré.")]

    chat(client, "borra el losartán")
    chat(client, "sí", history=turns("hola", "¿Ya te tomaste el Losartán?"))
    assert len(client.get("/medications").json()) == 1

    chat(client, "sí, bórralo", history=turns("borra el losartán", "¿Quieres borrar el Losartán?"))
    assert client.get("/medications").json() == []


def test_corrects_the_dose_and_keeps_the_form(client: TestClient, provider):
    replies, _ = provider
    client.post("/medications", json={"name": "Losartan", "dose_label": "50 mg · Tableta recubierta", "catalog_cum": "19965332-2"})
    replies += [call("cambiar_medicamento", medicamento="losartan", dosis_nueva="100 mg"), say("Listo.")]

    chat(client, "el losartán es de 100")

    saved = client.get("/medications").json()[0]
    assert (saved["dose_label"], saved["catalog_cum"]) == ("100 mg · Tableta recubierta", None)


def test_a_phrase_about_medicines_is_never_blamed_or_hung_up(client: TestClient, provider):
    replies, _ = provider
    replies += [say("No te entendí. ¿Qué concentración tiene?")]
    history = turns("un medicamento nuevo", "No te entendí. ¿Cuál?", "ese", "No te entendí. ¿Cuál?")

    response = chat(client, "es una tableta grande", history=history).json()

    assert response["response_text"] == "¿Qué concentración tiene?" and response["end_conversation"] is False


def test_a_question_repeated_to_the_television_also_hangs_up(client: TestClient, provider):
    replies, _ = provider
    replies += [say("¿Ya la tomaste?")]
    history = turns("noticias", "No te entendí. ¿Ya la tomaste?", "deportes", "No te entendí. ¿Ya la tomaste?")

    assert chat(client, "el gran final de su novela", history=history).json()["end_conversation"] is True
