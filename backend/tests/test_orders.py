import json
import logging
import urllib.error
from datetime import date, timedelta

import pytest
from fastapi.testclient import TestClient

from app.modules.orders import service

PHOTO = {"mime_type": "image/jpeg", "data_base64": "Zm90bw=="}


def item(nombre: str, **fields) -> dict:
    empty = {name: None for name in service.ReadMedication.model_fields}
    return {**empty, "horas": [], "dias_semana": [], "solo_si_necesita": False, "escrito": "", "dudoso": False, "nombre": nombre, **fields}


@pytest.fixture()
def provider(monkeypatch: pytest.MonkeyPatch):
    """A scripted reader: tests never send an order anywhere."""
    monkeypatch.setenv("MEDIVOZ_AGENT_PROVIDER", "openai")
    monkeypatch.setenv("MEDIVOZ_AGENT_BASE_URL", "https://agent.example/v1/")
    monkeypatch.setenv("MEDIVOZ_AGENT_MODEL", "fake-model")
    monkeypatch.setenv("MEDIVOZ_AGENT_API_KEY", "test-key")
    monkeypatch.setattr(service, "_usage", {"day": None, "count": 0})
    read: list = []
    requests: list[dict] = []

    def fake_post(url: str, body: dict, headers: dict, timeout: float) -> dict:
        requests.append(body)
        if read and isinstance(read[0], Exception):
            raise read[0]
        return {"choices": [{"message": {"content": json.dumps({"medicamentos": read})}}]}

    monkeypatch.setattr(service, "_post_json", fake_post)
    return read, requests


def read_order(client: TestClient, files: list | None = None, allow_ai: bool = True):
    return client.post("/orders/read", json={"files": files or [PHOTO], "allow_ai": allow_ai})


def test_reads_an_order_without_saving_it(client: TestClient, provider):
    read, _ = provider
    read += [
        item("LOSARTAN", concentracion="50 MG", unidades_por_toma=1, cada_horas=12, dias_tratamiento=30, cantidad=60, escrito="1 tableta cada 12 horas"),
        item("Acetaminofén", concentracion="500 mg", forma="tableta", unidades_por_toma=2, solo_si_necesita=True, indicaciones="Si hay dolor"),
        item("Ácido fólico", concentracion="1 mg", dias_semana=[1, 3, 5], horas=["08:00"]),
    ]

    losartan, acetaminophen, folic = read_order(client).json()["medications"]

    assert client.get("/medications").json() == []
    assert (losartan["name"], losartan["stock_quantity"], losartan["written"]) == ("Losartan", 60, "1 tableta cada 12 horas")
    assert losartan["catalog_cum"] and losartan["needs_review"] is False
    assert losartan["schedule"]["times"] == ["08:00", "20:00"]
    assert losartan["schedule"]["end_date"] == (date.today() + timedelta(days=29)).isoformat()
    assert (acetaminophen["schedule"]["frequency_type"], acetaminophen["schedule"]["dose_quantity"]) == ("as_needed", 2)
    assert folic["schedule"]["days_of_week"] == [1, 3, 5]
    # What was read can be saved as it is.
    fields = {key: value for key, value in losartan.items() if key not in {"written", "needs_review", "already_saved"}}
    assert client.post("/medications", json=fields).status_code == 201
    assert read_order(client).json()["medications"][0]["already_saved"] is True


def test_recognizes_a_medicine_already_saved_with_a_shorter_name(client: TestClient, provider):
    read, _ = provider
    client.post("/medications", json={"name": "Losartán", "dose_label": "50 mg"})
    read += [item("LOSARTAN POTASICO", concentracion="50 mg"), item("Metformina", concentracion="850 mg")]

    assert [medication["already_saved"] for medication in read_order(client).json()["medications"]] == [True, False]


def test_marks_for_review_what_it_cannot_be_sure_of(client: TestClient, provider):
    """A blurry "Flucetamol" was read as Fluconazol, another medicine, with no doubt from the model."""
    read, _ = provider
    read += [item("Fluconazol", forma="jarabe", veces_al_dia=1), item("Losartan", concentracion="50 mg"), item("Losartan", concentracion="50 mg", cada_horas=5)]

    unknown, no_hours, odd_hours = read_order(client).json()["medications"]

    assert unknown["needs_review"] and unknown["dose_label"] == "Jarabe"
    assert no_hours["needs_review"] and no_hours["schedule"] is None
    assert odd_hours["needs_review"] and odd_hours["schedule"] is None


def test_a_pdf_travels_as_a_file(client: TestClient, provider):
    _, requests = provider

    assert read_order(client, [{"mime_type": "application/pdf", "data_base64": "cGRm"}]).json() == {"medications": []}

    assert requests[0]["messages"][1]["content"][0]["file"]["file_data"] == "data:application/pdf;base64,cGRm"


def test_the_order_never_leaves_without_consent(client: TestClient, provider):
    _, requests = provider

    assert read_order(client, allow_ai=False).status_code == 503
    assert requests == []


def test_stops_at_the_daily_limit(client: TestClient, provider, monkeypatch: pytest.MonkeyPatch):
    monkeypatch.setattr(service, "DAILY_LIMIT", 1)

    assert [read_order(client).status_code for _ in range(2)] == [200, 503]


def test_a_failure_is_told_plainly_and_logs_nothing_of_the_order(client: TestClient, provider, caplog: pytest.LogCaptureFixture):
    read, _ = provider
    read += [urllib.error.HTTPError("https://agent.example", 429, "Losartan secreto", {}, None)]

    with caplog.at_level(logging.WARNING):
        response = read_order(client)

    assert response.status_code == 503 and "agrega las medicinas a mano" in response.json()["detail"]
    assert "429" in caplog.text and "Losartan" not in caplog.text


@pytest.mark.parametrize("files", [[], [PHOTO] * 5, [{**PHOTO, "mime_type": "text/html"}], [{**PHOTO, "data_base64": "x" * 11_000_000}] * 2])
def test_rejects_invalid_files(client: TestClient, files):
    assert client.post("/orders/read", json={"files": files, "allow_ai": True}).status_code == 400
