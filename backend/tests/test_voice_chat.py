import json
import urllib.error
from types import SimpleNamespace

import pytest
from fastapi.testclient import TestClient

from app.modules.voice import agent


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
    replies += [call("consultar_inventario", medicamento="losartán"), say("Te quedan 7 pastillas.")]

    response = chat(client, "¿cuántas me quedan?")

    assert response.json()["actions"] == []
    assert "7" in requests[1]["body"]["messages"][-1]["content"]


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
    assert [message["role"] for message in messages[1:]] == ["user", "assistant", "user"]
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
        [{"role": "user", "text": "x"}] * 13,
        [{"role": "user", "text": "x" * 501}],
        [{"role": "user", "text": "   "}],
        [{"role": "system", "text": "hola"}],
    ],
    ids=["empty", "last is not the user", "too many", "too long", "blank", "bad role"],
)
def test_rejects_invalid_requests(client: TestClient, messages):
    assert client.post("/voice/chat", json={"messages": messages}).status_code == 400
