from datetime import date, timedelta

import pytest
from fastapi.testclient import TestClient
from test_voice_chat import call, chat, provider, say  # noqa: F401  (`provider` is a fixture)


def test_medical_profile_is_saved_and_can_be_emptied(client: TestClient):
    empty = {"birth_date": None, "blood_type": None, "allergies": None, "conditions": None, "emergency_name": None, "emergency_phone": None}
    assert client.get("/profiles/1/medical").json() == empty
    full = {"birth_date": "1948-05-02", "blood_type": "O+", "allergies": "Penicilina", "conditions": "Presión alta", "emergency_name": "Ana", "emergency_phone": "+57 300 123 4567"}

    assert client.put("/profiles/1/medical", json=full).json() == full
    assert client.get("/profiles/1/medical").json() == full
    assert client.put("/profiles/1/medical", json={**full, "allergies": "  "}).json()["allergies"] is None


@pytest.mark.parametrize("wrong", [{"blood_type": "Z"}, {"birth_date": (date.today() + timedelta(days=1)).isoformat()}, {"emergency_phone": "llamar"}])
def test_impossible_medical_data_is_rejected(client: TestClient, wrong: dict):
    assert client.put("/profiles/1/medical", json=wrong).status_code == 400


def test_symptoms_are_listed_newest_first_and_can_be_deleted(client: TestClient):
    client.post("/symptoms", json={"name": " mareo ", "intensity": 2})
    second = client.post("/symptoms", json={"name": "Dolor de cabeza", "note": "Después del almuerzo"}).json()

    listed = client.get("/symptoms").json()

    assert [(item["name"], item["intensity"]) for item in listed] == [("Dolor de cabeza", None), ("Mareo", 2)]
    assert listed[0]["occurred_at"].endswith("Z")
    assert client.delete(f"/symptoms/{second['id']}").status_code == 204
    assert [item["name"] for item in client.get("/symptoms").json()] == ["Mareo"]
    assert client.post("/symptoms", json={"name": "  "}).status_code == 400
    assert client.post("/symptoms", json={"name": "Mareo", "intensity": 4}).status_code == 400


def test_a_symptom_told_by_voice_is_saved(client: TestClient, provider):  # noqa: F811
    provider[0][:] = [call("registrar_sintoma", sintoma="dolor de cabeza", intensidad="fuerte"), say("Quedó anotado para tu médico.")]

    response = chat(client, "me duele mucho la cabeza").json()

    assert response["actions"] == ["registrar_sintoma"]
    assert [(item["name"], item["intensity"]) for item in client.get("/symptoms").json()] == [("Dolor de cabeza", 3)]


def test_the_model_cannot_invent_a_symptom(client: TestClient, provider):  # noqa: F811
    provider[0][:] = [call("registrar_sintoma", sintoma="fiebre"), say("¿Qué sientes?")]

    response = chat(client, "no me siento bien").json()

    assert response["actions"] == []
    assert client.get("/symptoms").json() == []


def test_the_summary_tells_the_saved_symptoms(client: TestClient, provider):  # noqa: F811
    client.post("/symptoms", json={"name": "Mareo", "intensity": 1})
    provider[0][:] = [call("resumen_sintomas"), say("Anotaste mareo.")]

    chat(client, "qué síntomas he tenido")

    assert "Mareo (leve)" in provider[1][-1]["body"]["messages"][-1]["content"]
