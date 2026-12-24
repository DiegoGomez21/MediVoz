import base64
import io
import math
import shutil
import subprocess
import urllib.error
from array import array

import httpx
import pytest
from fastapi.testclient import TestClient

from app import ai_client
from app.modules.voice import stt

AUDIO = base64.b64encode(b"fake-m4a-bytes").decode()


@pytest.fixture()
def fake_stt(monkeypatch: pytest.MonkeyPatch):
    """Turns transcription on against a fake OpenAI-compatible server: tests never spend quota."""
    monkeypatch.setenv("MEDIVOZ_STT_BASE_URL", "https://stt.example/v1/")
    monkeypatch.setenv("MEDIVOZ_STT_MODEL", "mimo-v2.6-flash")
    monkeypatch.setenv("MEDIVOZ_STT_API_KEY", "test-key")
    monkeypatch.delenv("MEDIVOZ_STT_REASONING_EFFORT", raising=False)
    monkeypatch.setattr(stt, "_usage", {"day": None, "count": 0})
    calls: list[tuple] = []
    answer = {"content": " Ya me tomé el losartán.\n", "finish_reason": "stop"}

    def fake_post(url: str, body: dict, headers: dict, timeout: float) -> dict:
        calls.append((url, body, headers))
        assert timeout == stt.TIMEOUT_SECONDS
        message = {key: value for key, value in answer.items() if key != "finish_reason"}
        return {"choices": [{"finish_reason": answer["finish_reason"], "message": message}]}

    monkeypatch.setattr(stt, "post_json", fake_post)
    return calls, answer


def test_transcribes_the_recorded_phrase(client: TestClient, fake_stt):
    calls, _ = fake_stt

    response = client.post("/voice/transcribe", json={"audio_base64": AUDIO, "format": "m4a", "allow_ai": True})

    assert response.status_code == 200
    assert response.json() == {"text": "Ya me tomé el losartán."}
    url, body, headers = calls[0]
    assert url == "https://stt.example/v1/chat/completions"
    assert body["model"] == "mimo-v2.6-flash"
    assert body["reasoning_effort"] == "none"
    assert body["messages"][0]["content"][1] == {"type": "input_audio", "input_audio": {"data": AUDIO, "format": "m4a"}}
    assert headers["Authorization"] == "Bearer test-key"
    assert headers["User-Agent"].startswith("MediVoz/")
    assert headers["x-opencode-session"]


@pytest.mark.skipif(shutil.which("ffmpeg") is None, reason="needs ffmpeg, as the Docker image has")
def _recording(tmp_path, source: str) -> str:
    path = tmp_path / "phone.m4a"
    subprocess.run(["ffmpeg", "-loglevel", "error", "-f", "lavfi", "-i", source, "-c:a", "aac", "-b:a", "32k", "-ar", "16000", str(path)], check=True)
    return base64.b64encode(path.read_bytes()).decode()


def _seconds(mp3: bytes, tmp_path) -> float:
    path = tmp_path / "sent.mp3"
    path.write_bytes(mp3)
    probe = subprocess.run(["ffprobe", "-v", "error", "-show_entries", "format=duration", "-of", "csv=p=0", str(path)], capture_output=True, text=True, check=True)
    return float(probe.stdout)


def test_sends_only_the_phrase_as_a_small_mp3(client: TestClient, fake_stt, tmp_path):
    # The provider refused every m4a the Android phone recorded, and the quiet around the phrase only slows it.
    calls, _ = fake_stt
    quiet = "anoisesrc=c=pink:a=0.0005:r=16000"
    audio = _recording(tmp_path, f"{quiet}:d=1[a];sine=frequency=300:duration=1[b];{quiet}:d=3[c];[a][b][c]concat=n=3:v=0:a=1")

    response = client.post("/voice/transcribe", json={"audio_base64": audio, "format": "m4a", "allow_ai": True})

    assert response.status_code == 200
    sent = calls[0][1]["messages"][0]["content"][1]["input_audio"]
    assert sent["format"] == "mp3"
    assert 0.9 < _seconds(base64.b64decode(sent["data"]), tmp_path) < 2.2


@pytest.mark.skipif(shutil.which("ffmpeg") is None, reason="needs ffmpeg, as the Docker image has")
def test_a_quiet_room_asks_to_repeat_without_calling_the_model(client: TestClient, fake_stt, tmp_path):
    calls, _ = fake_stt
    audio = _recording(tmp_path, "anoisesrc=c=pink:a=0.0015:r=16000:d=3")

    response = client.post("/voice/transcribe", json={"audio_base64": audio, "format": "m4a", "allow_ai": True})

    assert response.status_code == 503
    assert response.json()["detail"] == "No te entendí. Inténtalo de nuevo, hablando cerca del teléfono."
    assert calls == []


@pytest.mark.skipif(shutil.which("ffmpeg") is None, reason="needs ffmpeg, as the Docker image has")
def test_says_the_microphone_sent_silence_instead_of_not_understood(client: TestClient, fake_stt, tmp_path):
    # A phone whose microphone is blocked records pure zeros although the app has the permission.
    calls, _ = fake_stt
    recording = tmp_path / "blocked.m4a"
    subprocess.run(
        ["ffmpeg", "-loglevel", "error", "-f", "lavfi", "-i", "anullsrc=r=16000:cl=mono", "-t", "2", "-c:a", "aac", str(recording)],
        check=True,
    )

    response = client.post("/voice/transcribe", json={"audio_base64": base64.b64encode(recording.read_bytes()).decode(), "format": "m4a", "allow_ai": True})

    assert response.status_code == 503
    assert response.json()["detail"] == stt.SILENT_MESSAGE
    assert calls == []


def test_sends_the_recording_as_it_came_when_it_cannot_be_converted(client: TestClient, fake_stt, monkeypatch: pytest.MonkeyPatch):
    calls, _ = fake_stt
    monkeypatch.setattr(stt.shutil, "which", lambda name: None)

    client.post("/voice/transcribe", json={"audio_base64": AUDIO, "format": "m4a", "allow_ai": True})

    assert calls[0][1]["messages"][0]["content"][1]["input_audio"] == {"data": AUDIO, "format": "m4a"}


def test_names_the_persons_medications_so_the_model_spells_them_right(client: TestClient, fake_stt):
    calls, _ = fake_stt
    client.post("/medications", json={"name": "Losartán", "dose_label": "50 mg"})

    client.post("/voice/transcribe", json={"audio_base64": AUDIO, "format": "m4a", "allow_ai": True})

    instruction = calls[0][1]["messages"][0]["content"][0]
    assert instruction["type"] == "text"
    assert "Losartán" in instruction["text"]


def test_never_takes_the_list_of_names_read_back_as_the_persons_words(client: TestClient, fake_stt):
    _, answer = fake_stt
    for name in ("Losartán", "Metformina", "Ácido fólico"):
        client.post("/medications", json={"name": name, "dose_label": "1"})

    for text, status in (
        ("Losartán, Metformina, Ácido fólico.", 503),
        ("Losartán. Metformina. La metformina.", 503),
        ("El losartán y la metformina.", 200),
        ("El ácido fólico.", 200),
    ):
        answer["content"] = text
        assert client.post("/voice/transcribe", json={"audio_base64": AUDIO, "format": "m4a", "allow_ai": True}).status_code == status, text


def test_tells_the_model_what_was_asked_and_never_takes_it_as_the_answer(client: TestClient, fake_stt):
    calls, answer = fake_stt
    body = {"audio_base64": AUDIO, "format": "m4a", "allow_ai": True, "question": "¿La de la mañana o la de la noche?"}

    for text, status in (("La de la mañana.", 200), ("¿La de la mañana o la de la noche?", 503)):
        answer["content"] = text
        assert client.post("/voice/transcribe", json=body).status_code == status, text

    assert "«¿La de la mañana o la de la noche?»" in calls[0][1]["messages"][0]["content"][0]["text"]


def test_raises_a_faint_voice_and_turns_the_room_down_in_the_pauses():
    def tone(seconds: float, level: int) -> list[int]:
        return [int(level * math.sin(n / 5)) for n in range(int(seconds * stt.SAMPLE_RATE))]

    # A faint voice (level 300) in two pieces, with a television (level 40) before, between and after.
    phrase = stt._phrase(array("h", tone(2, 40) + tone(1, 300) + tone(1.5, 40) + tone(1, 300) + tone(2, 40)))

    middle = len(phrase) // 2
    assert 3.5 < len(phrase) / stt.SAMPLE_RATE < 4.5
    assert max(phrase) > 25000
    assert max(phrase[middle - 4000 : middle + 4000]) < 1000
    assert stt._phrase(array("h", tone(3, 40))) is None


def test_noise_without_a_voice_asks_to_repeat_instead_of_naming_a_medication(client: TestClient, fake_stt):
    calls, answer = fake_stt
    answer["content"] = f" {stt.NO_SPEECH}\n"

    response = client.post("/voice/transcribe", json={"audio_base64": AUDIO, "format": "m4a", "allow_ai": True})

    assert response.status_code == 503
    assert response.json()["detail"] == "No te entendí. Inténtalo de nuevo, hablando cerca del teléfono."
    instruction = calls[0][1]["messages"][0]["content"][0]["text"]
    assert stt.NO_SPEECH in instruction


def test_reads_the_phrase_when_the_model_answers_in_its_reasoning_field(client: TestClient, fake_stt):
    _, answer = fake_stt
    answer.update(content=None, reasoning_content="Ya me tomé el losartán.")

    response = client.post("/voice/transcribe", json={"audio_base64": AUDIO, "format": "m4a", "allow_ai": True})

    assert response.json() == {"text": "Ya me tomé el losartán."}


def test_says_in_spanish_when_transcription_is_not_configured(client: TestClient, monkeypatch: pytest.MonkeyPatch):
    monkeypatch.delenv("MEDIVOZ_STT_BASE_URL", raising=False)

    response = client.post("/voice/transcribe", json={"audio_base64": AUDIO, "format": "m4a", "allow_ai": True})

    assert response.status_code == 503
    assert response.json()["detail"] == "Ahora no puedo escucharte. Toca «Escribir» y te ayudo igual."


def test_failed_or_silent_audio_asks_to_repeat(client: TestClient, fake_stt, monkeypatch: pytest.MonkeyPatch):
    _, answer = fake_stt
    answer["content"] = "   "

    silent = client.post("/voice/transcribe", json={"audio_base64": AUDIO, "format": "m4a", "allow_ai": True})

    def broken(*_, **__):
        raise TimeoutError()

    monkeypatch.setattr(stt, "post_json", broken)
    failed = client.post("/voice/transcribe", json={"audio_base64": AUDIO, "format": "m4a", "allow_ai": True})

    for response in (silent, failed):
        assert response.status_code == 503
        assert response.json()["detail"] == "No te entendí. Inténtalo de nuevo, hablando cerca del teléfono."


def test_sends_mp4_audio_as_m4a_the_format_the_model_reads(client: TestClient, fake_stt):
    calls, _ = fake_stt

    assert client.post("/voice/transcribe", json={"audio_base64": AUDIO, "format": "mp4", "allow_ai": True}).status_code == 200

    assert calls[0][1]["messages"][0]["content"][1]["input_audio"]["format"] == "m4a"


def test_rejects_formats_the_model_cannot_read(client: TestClient, fake_stt):
    calls, _ = fake_stt

    for audio_format in ("webm", "aac"):
        assert client.post("/voice/transcribe", json={"audio_base64": AUDIO, "format": audio_format, "allow_ai": True}).status_code == 400
    assert calls == []


def test_logs_why_the_provider_rejected_the_audio(client: TestClient, fake_stt, monkeypatch: pytest.MonkeyPatch, caplog):
    def rejected(*_, **__):
        reason = io.BytesIO(b'{"error":{"param":"invalid audio format"}}')
        raise urllib.error.HTTPError("https://stt.example/v1", 400, "Bad Request", {}, reason)

    monkeypatch.setattr(stt, "post_json", rejected)

    response = client.post("/voice/transcribe", json={"audio_base64": AUDIO, "format": "m4a", "allow_ai": True})

    assert response.status_code == 503
    assert "STT rejected (400, format m4a, " in caplog.text
    assert f"header {AUDIO[:16]!r}" in caplog.text
    assert "invalid audio format" in caplog.text


def test_rejects_unknown_formats_and_long_recordings(client: TestClient, fake_stt):
    calls, _ = fake_stt

    assert client.post("/voice/transcribe", json={"audio_base64": AUDIO, "format": "exe", "allow_ai": True}).status_code == 400
    too_long = "A" * (stt.MAX_AUDIO_BASE64 + 4)
    assert client.post("/voice/transcribe", json={"audio_base64": too_long, "format": "m4a", "allow_ai": True}).status_code == 400
    assert calls == []


def test_accepts_a_minute_of_web_audio(client: TestClient, fake_stt):
    # The web app sends 16 kHz mono wav (32 kB per second); a slow, long instruction can last a minute.
    calls, _ = fake_stt
    minute_of_wav = "A" * 2_560_060

    assert client.post("/voice/transcribe", json={"audio_base64": minute_of_wav, "format": "wav", "allow_ai": True}).status_code == 200
    assert len(calls) == 1


def test_daily_limit_stops_transcriptions(client: TestClient, fake_stt, monkeypatch: pytest.MonkeyPatch):
    calls, _ = fake_stt
    monkeypatch.setenv("MEDIVOZ_STT_DAILY_LIMIT", "1")

    assert client.post("/voice/transcribe", json={"audio_base64": AUDIO, "format": "m4a", "allow_ai": True}).status_code == 200
    assert client.post("/voice/transcribe", json={"audio_base64": AUDIO, "format": "m4a", "allow_ai": True}).status_code == 503
    assert len(calls) == 1


@pytest.fixture()
def dedicated_stt(fake_stt, monkeypatch: pytest.MonkeyPatch):
    """A speech-to-text model: it has its own endpoint, which takes the file itself and answers {"text": ...}."""
    calls: list[tuple] = []
    answer = {"text": " Ya me tomé el losartán. "}
    monkeypatch.setenv("MEDIVOZ_STT_MODEL", "whisper-large-v3-turbo")

    def fake_post(url: str, body: dict, headers: dict, timeout: float, files: dict | None = None) -> dict:
        calls.append((url, body, files))
        return answer

    monkeypatch.setattr(stt, "post_json", fake_post)
    return calls, answer


def test_a_speech_to_text_model_uses_the_transcriptions_endpoint(dedicated_stt):
    calls, _ = dedicated_stt

    heard = stt.transcribe(AUDIO, "m4a", ["Losartán"], question="¿Cuál tomaste?")

    assert heard == "Ya me tomé el losartán."
    url, body, files = calls[0]
    assert url == "https://stt.example/v1/audio/transcriptions"
    assert (body["model"], body["language"]) == ("whisper-large-v3-turbo", "es")
    assert "Losartán" in body["prompt"] and "¿Cuál tomaste?" in body["prompt"]
    assert files == {"file": ("audio.m4a", b"fake-m4a-bytes")}


@pytest.mark.parametrize("text", ["", "¡Suscríbete al canal!", "Subtítulos realizados por la comunidad de Amara.org", "Losartán, Metformina."])
def test_what_whisper_writes_over_noise_is_not_taken_as_said(dedicated_stt, text: str):
    _, answer = dedicated_stt
    answer["text"] = text

    assert stt.transcribe(AUDIO, "m4a", ["Losartán", "Metformina"]) is None


def test_the_file_travels_as_a_form(monkeypatch: pytest.MonkeyPatch):
    sent: list[httpx.Request] = []

    def server(request: httpx.Request) -> httpx.Response:
        sent.append(request)
        return httpx.Response(200, json={"text": "hola"})

    monkeypatch.setattr(ai_client, "_http", httpx.Client(transport=httpx.MockTransport(server)))

    answer = ai_client.post_json("https://stt.example/v1/audio/transcriptions", {"model": "m"}, ai_client.openai_headers("k"), 5, files={"file": ("a.mp3", b"bytes")})

    assert answer == {"text": "hola"}
    assert sent[0].headers["content-type"].startswith("multipart/form-data; boundary=")
    assert sent[0].headers["authorization"] == "Bearer k"
    assert b'name="model"' in sent[0].content and b'filename="a.mp3"' in sent[0].content


def test_without_consent_the_recording_goes_nowhere(client: TestClient, monkeypatch: pytest.MonkeyPatch):
    monkeypatch.setattr(stt, "transcribe", lambda *args, **kwargs: pytest.fail("the recording left the server"))

    assert client.post("/voice/transcribe", json={"audio_base64": AUDIO, "format": "m4a"}).status_code == 403
