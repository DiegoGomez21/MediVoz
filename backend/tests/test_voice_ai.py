from types import SimpleNamespace

import pytest
from fastapi.testclient import TestClient

from app.modules.voice import llm_fallback

PHRASE = "la pastilla de la tensión ya está adentro"


class FakeMessages:
    def __init__(self, result=None, error: Exception | None = None, stop_reason: str = "end_turn"):
        self.result, self.error, self.stop_reason = result, error, stop_reason
        self.calls: list[dict] = []

    def parse(self, **kwargs):
        self.calls.append(kwargs)
        if self.error is not None:
            raise self.error
        return SimpleNamespace(stop_reason=self.stop_reason, parsed_output=self.result)


@pytest.fixture()
def fake_ai(monkeypatch: pytest.MonkeyPatch):
    """Turns the AI fallback on with a fake Anthropic client: tests never spend credits."""
    messages = FakeMessages()
    monkeypatch.setenv("MEDIVOZ_AI_ENABLED", "true")
    monkeypatch.setenv("ANTHROPIC_API_KEY", "test-key")
    monkeypatch.setattr(llm_fallback, "_create_client", lambda: SimpleNamespace(messages=messages))
    monkeypatch.setattr(llm_fallback, "_usage", {"day": None, "count": 0})
    return messages


def medication_with_reminder(client: TestClient) -> dict:
    medication = client.post(
        "/medications", json={"name": "Losartán", "dose_label": "50 mg", "stock_quantity": 10, "critical_stock_quantity": 2}
    ).json()
    client.post("/reminders", json={"medication_id": medication["id"], "time_of_day": "08:00"})
    return medication


def run(client: TestClient, text: str = PHRASE, allow_ai: bool = True) -> dict:
    response = client.post("/voice/command", json={"text": text, "allow_ai": allow_ai})
    assert response.status_code == 200
    return response.json()


def test_rules_answer_when_ai_is_off(client: TestClient, monkeypatch: pytest.MonkeyPatch):
    monkeypatch.delenv("MEDIVOZ_AI_ENABLED", raising=False)
    medication_with_reminder(client)

    result = run(client)

    assert (result["intent"], result["success"], result["resolved_by"]) == ("desconocido", False, "rules")


def test_ai_understands_what_the_rules_could_not(client: TestClient, fake_ai: FakeMessages):
    medication = medication_with_reminder(client)
    fake_ai.result = llm_fallback.AiCommand(intent="registrar_toma", medication_id=medication["id"], time_of_day=None)

    result = run(client)

    assert (result["intent"], result["success"], result["resolved_by"]) == ("registrar_toma", True, "ai")
    assert "registré la toma de Losartán" in result["response_text"]
    assert client.get(f"/medications/{medication['id']}").json()["stock_quantity"] == 9
    call = fake_ai.calls[0]
    assert call["model"] == "claude-haiku-5-5"
    assert call["max_tokens"] <= 256
    # The model only sees the phrase and the names and ids of the medications.
    assert PHRASE in call["messages"][0]["content"]
    assert f"{medication['id']}: Losartán" in call["messages"][0]["content"]
    metrics = client.get("/voice/metrics").json()
    assert (metrics["total"], metrics["resolved_by_ai"]) == (1, 1)


def test_ai_is_not_called_without_consent_or_when_rules_understand(client: TestClient, fake_ai: FakeMessages):
    medication_with_reminder(client)

    assert run(client, allow_ai=False)["resolved_by"] == "rules"
    assert run(client, "¿qué medicamento sigue?")["intent"] == "proxima_toma"
    assert fake_ai.calls == []


def test_ai_answers_are_validated(client: TestClient, fake_ai: FakeMessages):
    medication_with_reminder(client)
    fake_ai.result = llm_fallback.AiCommand(intent="crear_recordatorio", medication_id=999, time_of_day="25:99")

    result = run(client)

    # Unknown medication and impossible time are dropped, so MediVoz asks for them.
    assert result["intent"] == "crear_recordatorio"
    assert result["entities"]["medication_id"] is None
    assert result["pending"]["slot"] == "medication"


@pytest.mark.parametrize(
    "setup",
    [
        lambda fake: setattr(fake, "error", TimeoutError("slow")),
        lambda fake: setattr(fake, "stop_reason", "refusal"),
        lambda fake: setattr(fake, "result", llm_fallback.AiCommand(intent="desconocido", medication_id=None, time_of_day=None)),
    ],
)
def test_ai_failures_fall_back_to_the_rules_answer(client: TestClient, fake_ai: FakeMessages, setup):
    medication_with_reminder(client)
    setup(fake_ai)

    result = run(client)

    assert (result["intent"], result["success"], result["resolved_by"]) == ("desconocido", False, "rules")


def test_daily_limit_stops_ai_calls(client: TestClient, fake_ai: FakeMessages, monkeypatch: pytest.MonkeyPatch):
    medication = medication_with_reminder(client)
    monkeypatch.setenv("MEDIVOZ_AI_DAILY_LIMIT", "1")
    fake_ai.result = llm_fallback.AiCommand(intent="consultar_inventario", medication_id=medication["id"], time_of_day=None)

    assert run(client)["resolved_by"] == "ai"
    assert run(client)["resolved_by"] == "rules"
    assert len(fake_ai.calls) == 1


def test_open_model_served_by_an_openai_compatible_server(client: TestClient, monkeypatch: pytest.MonkeyPatch):
    """Swapping Claude for an open model (Ollama, vLLM) is configuration, not code."""
    monkeypatch.setenv("MEDIVOZ_AI_ENABLED", "true")
    monkeypatch.setenv("MEDIVOZ_AI_PROVIDER", "openai_compatible")
    monkeypatch.setenv("MEDIVOZ_AI_BASE_URL", "http://ollama:11434/v1/")
    monkeypatch.setenv("MEDIVOZ_AI_MODEL", "qwen2.5:3b")
    monkeypatch.delenv("ANTHROPIC_API_KEY", raising=False)
    monkeypatch.setenv("MEDIVOZ_AI_REASONING_EFFORT", "minimal")
    monkeypatch.setattr(llm_fallback, "_usage", {"day": None, "count": 0})
    medication = medication_with_reminder(client)
    calls: list[tuple] = []

    def fake_post(url: str, body: dict, headers: dict, timeout: float) -> dict:
        calls.append((url, body, headers))
        content = f'{{"intent": "registrar_toma", "medication_id": {medication["id"]}, "time_of_day": null}}'
        return {"choices": [{"finish_reason": "stop", "message": {"content": content}}]}

    monkeypatch.setattr(llm_fallback, "post_json", fake_post)

    result = run(client)

    assert (result["intent"], result["success"], result["resolved_by"]) == ("registrar_toma", True, "ai")
    url, body, _headers = calls[0]
    assert url == "http://ollama:11434/v1/chat/completions"
    assert body["model"] == "qwen2.5:3b"
    assert body["max_tokens"] <= 256
    assert body["response_format"]["type"] == "json_schema"
    assert body["reasoning_effort"] == "minimal"
    assert PHRASE in body["messages"][1]["content"]


def test_open_model_garbage_falls_back_to_the_rules(client: TestClient, monkeypatch: pytest.MonkeyPatch):
    monkeypatch.setenv("MEDIVOZ_AI_ENABLED", "true")
    monkeypatch.setenv("MEDIVOZ_AI_PROVIDER", "openai_compatible")
    monkeypatch.setenv("MEDIVOZ_AI_BASE_URL", "http://ollama:11434/v1")
    monkeypatch.setenv("MEDIVOZ_AI_MODEL", "qwen2.5:3b")
    monkeypatch.setattr(llm_fallback, "_usage", {"day": None, "count": 0})
    monkeypatch.setattr(
        llm_fallback, "post_json", lambda *_: {"choices": [{"finish_reason": "stop", "message": {"content": "no sé"}}]}
    )
    medication_with_reminder(client)

    assert run(client)["resolved_by"] == "rules"
