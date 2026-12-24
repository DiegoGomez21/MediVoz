from pathlib import Path

import pytest
from fastapi.testclient import TestClient

HUGE = 10**30


def test_server_uses_the_colombian_day():
    """In UTC the day changes at 7 p.m. in Colombia: evening doses would be recorded on the next day."""
    dockerfile = (Path(__file__).parents[1] / "Dockerfile").read_text(encoding="utf-8")

    assert "TZ=America/Bogota" in dockerfile
    assert "tzdata" in dockerfile


@pytest.mark.parametrize("number", ["NaN", "Infinity", "-Infinity"])
def test_a_number_that_json_cannot_repeat_is_a_bad_request(client: TestClient, number: str):
    body = f'{{"name": "Losartán", "dose_label": "50 mg", "stock_quantity": {number}}}'

    response = client.post("/medications", content=body, headers={"Content-Type": "application/json"})

    assert response.status_code == 400


def test_a_bad_request_does_not_repeat_what_was_sent(client: TestClient):
    response = client.post("/medications", json={"name": "Losartán secreto" * 20, "dose_label": "50 mg"})

    assert response.status_code == 400
    assert response.json()["detail"][0]["loc"] == ["body", "name"]
    assert "secreto" not in response.text


@pytest.mark.parametrize("path", [f"/medications/{HUGE}", f"/symptoms/{HUGE}"])
def test_a_huge_id_is_a_bad_request(client: TestClient, path: str):
    assert client.delete(path).status_code == 400


def test_text_that_cannot_be_stored_is_a_bad_request(client: TestClient):
    response = client.post(
        "/medications", content='{"name": "Losart\\ud800", "dose_label": "50 mg"}', headers={"Content-Type": "application/json"}
    )

    assert response.status_code == 400
    assert client.get("/medications").json() == []


@pytest.mark.parametrize("field", ["stock_quantity", "critical_stock_quantity"])
def test_stock_has_an_upper_limit(client: TestClient, field: str):
    medication = {"name": "Losartán", "dose_label": "50 mg"}

    assert client.post("/medications", json={**medication, field: 100_001}).status_code == 400
    created = client.post("/medications", json={**medication, field: 100_000})
    assert created.status_code == 201
    assert client.patch(f"/medications/{created.json()['id']}", json={field: 100_001}).status_code == 400
