import base64

import pytest
from fastapi.testclient import TestClient

from app.modules.voice import stt

AUDIO = base64.b64encode(b"fake-m4a-bytes").decode()


@pytest.fixture()
def fake_stt(monkeypatch: pytest.MonkeyPatch):
    """Turns transcription on against a fake OpenAI-compatible server: tests never spend quota."""
    monkeypatch.setenv("MEDIVOZ_STT_BASE_URL", "https://stt.example/v1/")
    monkeypatch.setenv("MEDIVOZ_STT_MODEL", "gemini-4-argon")
    monkeypatch.setenv("MEDIVOZ_STT_API_KEY", "test-key")
    monkeypatch.setattr(stt, "_usage", {"day": None, "count": 0})
    calls: list[tuple] = []
    answer = {"content": " Ya me tomé el losartán.\n", "finish_reason": "stop"}

    def fake_post(url: str, body: dict, headers: dict, timeout: float) -> dict:
        calls.append((url, body, headers))
        assert timeout == stt.TIMEOUT_SECONDS
        return {"choices": [{"finish_reason": answer["finish_reason"], "message": {"content": answer["content"]}}]}

    monkeypatch.setattr(stt, "_post_json", fake_post)
    return calls, answer


def test_transcribes_the_recorded_phrase(client: TestClient, fake_stt):
    calls, _ = fake_stt

    response = client.post("/voice/transcribe", json={"audio_base64": AUDIO, "format": "m4a"})

    assert response.status_code == 200
    assert response.json() == {"text": "Ya me tomé el losartán."}
    url, body, headers = calls[0]
    assert url == "https://stt.example/v1/chat/completions"
    assert body["model"] == "gemini-4-argon"
    assert body["messages"][1]["content"][0] == {"type": "input_audio", "input_audio": {"data": AUDIO, "format": "m4a"}}
    assert headers["Authorization"] == "Bearer test-key"
    assert headers["User-Agent"].startswith("MediVoz/")
    assert headers["x-opencode-session"]


def test_says_in_spanish_when_transcription_is_not_configured(client: TestClient, monkeypatch: pytest.MonkeyPatch):
    monkeypatch.delenv("MEDIVOZ_STT_BASE_URL", raising=False)

    response = client.post("/voice/transcribe", json={"audio_base64": AUDIO, "format": "m4a"})

    assert response.status_code == 503
    assert response.json()["detail"] == "El reconocimiento de voz no está disponible. Escribe tu orden."


def test_failed_or_silent_audio_asks_to_repeat(client: TestClient, fake_stt, monkeypatch: pytest.MonkeyPatch):
    _, answer = fake_stt
    answer["content"] = "   "

    silent = client.post("/voice/transcribe", json={"audio_base64": AUDIO, "format": "m4a"})

    def broken(*_, **__):
        raise TimeoutError()

    monkeypatch.setattr(stt, "_post_json", broken)
    failed = client.post("/voice/transcribe", json={"audio_base64": AUDIO, "format": "m4a"})

    for response in (silent, failed):
        assert response.status_code == 503
        assert response.json()["detail"] == "No te entendí. Inténtalo de nuevo, hablando cerca del teléfono."


def test_rejects_unknown_formats_and_long_recordings(client: TestClient, fake_stt):
    calls, _ = fake_stt

    assert client.post("/voice/transcribe", json={"audio_base64": AUDIO, "format": "exe"}).status_code == 400
    too_long = "A" * (stt.MAX_AUDIO_BASE64 + 4)
    assert client.post("/voice/transcribe", json={"audio_base64": too_long, "format": "m4a"}).status_code == 400
    assert calls == []


def test_daily_limit_stops_transcriptions(client: TestClient, fake_stt, monkeypatch: pytest.MonkeyPatch):
    calls, _ = fake_stt
    monkeypatch.setenv("MEDIVOZ_STT_DAILY_LIMIT", "1")

    assert client.post("/voice/transcribe", json={"audio_base64": AUDIO, "format": "m4a"}).status_code == 200
    assert client.post("/voice/transcribe", json={"audio_base64": AUDIO, "format": "m4a"}).status_code == 503
    assert len(calls) == 1
