from datetime import datetime

import pytest
from fastapi.testclient import TestClient

from app import database
from app.modules.voice import nlp, service


def create_medication(client: TestClient, name: str, stock: int = 10, dose_label: str = "500 mg") -> dict:
    response = client.post("/medications", json={"name": name, "dose_label": dose_label, "stock_quantity": stock, "critical_stock_quantity": 2})
    return response.json()


def run_command(client: TestClient, text: str) -> dict:
    response = client.post("/voice/command", json={"text": text})
    assert response.status_code == 200
    return response.json()


def run_at(text: str, hour: int, minute: int = 0) -> str:
    """Run a command as if it were said today at the given time."""
    now = datetime.now().replace(hour=hour, minute=minute, second=0, microsecond=0)
    with database.SessionLocal() as db:
        return service.execute_command(db, text, now).response_text


def test_voice_command_does_not_register_the_same_dose_twice(client: TestClient):
    medication = create_medication(client, "Metformina", stock=10)
    client.post("/reminders", json={"medication_id": medication["id"], "time_of_day": "08:00"})
    run_command(client, "Ya me tomé la metformina")

    result = run_command(client, "Ya me tomé la metformina")

    assert result["success"] is True
    assert "Ya tenías registradas" in result["response_text"]
    assert client.get(f"/medications/{medication['id']}").json()["stock_quantity"] == 9


def test_voice_command_lists_today_doses_with_their_status(client: TestClient):
    medication = create_medication(client, "Metformina")
    reminder = client.post("/reminders", json={"medication_id": medication["id"], "time_of_day": "08:00"}).json()
    client.post("/reminders", json={"medication_id": medication["id"], "time_of_day": "13:00"})
    client.post(f"/reminders/{reminder['id']}/taken")

    result = run_command(client, "¿Qué recordatorios tengo hoy?")

    assert result["intent"] == "recordatorios_hoy"
    assert result["response_text"] == "Hoy tienes 2 tomas, 1 por tomar: Metformina a las 8 de la mañana, ya registrada; Metformina a la 1 de la tarde."


def test_voice_command_reports_days_of_supply(client: TestClient):
    medication = create_medication(client, "Metformina", stock=10)
    client.post("/reminders", json={"medication_id": medication["id"], "time_of_day": "08:00"})

    result = run_command(client, "¿Cuántas pastillas de metformina me quedan?")

    assert result["response_text"] == "Te quedan 10 unidades de Metformina 500 mg. Alcanza para unos 10 días."


def test_next_dose_mentions_the_overdue_dose_before_the_upcoming_one(client: TestClient):
    medication = create_medication(client, "Metformina")
    client.post("/reminders", json={"medication_id": medication["id"], "time_of_day": "08:00"})
    client.post("/reminders", json={"medication_id": medication["id"], "time_of_day": "20:00"})

    assert run_at("¿Qué medicamento sigue?", 7) == "Lo siguiente es Metformina 500 mg a las 8 de la mañana."
    assert run_at("¿Qué medicamento sigue?", 12) == (
        "Tienes atrasada Metformina 500 mg de las 8 de la mañana. Después sigue Metformina 500 mg a las 8 de la noche."
    )
    assert run_at("¿Qué medicamento sigue?", 22) == "Tienes atrasada Metformina 500 mg de las 8 de la mañana."


def test_next_dose_when_everything_is_registered(client: TestClient):
    medication = create_medication(client, "Metformina")
    reminder = client.post("/reminders", json={"medication_id": medication["id"], "time_of_day": "08:00"}).json()
    client.post(f"/reminders/{reminder['id']}/taken")

    assert run_at("¿Qué medicamento sigue?", 12) == "Ya registraste todas las tomas de hoy."


def test_voice_reads_only_the_strength_of_a_catalog_dose(client: TestClient):
    medication = create_medication(client, "Losartan", dose_label="50 mg · Tableta recubierta")
    client.post("/reminders", json={"medication_id": medication["id"], "time_of_day": "13:00"})

    assert run_at("¿Qué medicamento sigue?", 9) == "Lo siguiente es Losartan 50 mg a la 1 de la tarde."


@pytest.mark.parametrize(
    ("time_of_day", "at", "of"),
    [
        ("01:00", "a la 1 de la mañana", "de la 1 de la mañana"),
        ("13:30", "a la 1 y media de la tarde", "de la 1 y media de la tarde"),
        ("08:00", "a las 8 de la mañana", "de las 8 de la mañana"),
        ("12:00", "a las 12 del mediodía", "de las 12 del mediodía"),
        ("20:15", "a las 8 y 15 de la noche", "de las 8 y 15 de la noche"),
    ],
)
def test_spoken_time_uses_the_right_article(time_of_day, at, of):
    assert nlp.spoken_at(time_of_day) == at
    assert nlp.spoken_of(time_of_day) == of
