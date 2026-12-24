import sqlite3

from conftest import link_saved_person
from fastapi.testclient import TestClient


def _as(profile_id: int) -> dict:
    return {"X-Profile-Id": str(profile_id)}


def test_people_can_be_added(client: TestClient):
    assert client.get("/profiles").json() == [{"id": 1, "name": "Mi perfil", "role": "patient"}]

    created = client.post("/profiles", json={"name": "  María Gómez ", "role": "caregiver"})

    assert created.status_code == 201
    assert created.json() == {"id": 2, "name": "María Gómez", "role": "caregiver"}
    assert [profile["name"] for profile in client.get("/profiles").json()] == ["Mi perfil", "María Gómez"]


def test_profile_name_is_required_and_can_be_changed(client: TestClient):
    assert client.post("/profiles", json={"name": "   "}).status_code == 400

    renamed = client.patch("/profiles/1", json={"name": "Diego"})

    assert renamed.json() == {"id": 1, "name": "Diego", "role": "patient"}
    assert client.patch("/profiles/99", json={"name": "Nadie"}).status_code == 404


def test_each_profile_keeps_its_own_medications_and_doses(client: TestClient):
    maria = client.post("/profiles", json={"name": "María"}).json()["id"]
    mine = client.post("/medications", json={"name": "Metformina", "dose_label": "500 mg"}).json()
    hers = client.post("/medications", json={"name": "Losartán", "dose_label": "50 mg", "stock_quantity": 10}, headers=_as(maria)).json()
    reminder = client.post("/reminders", json={"medication_id": hers["id"], "time_of_day": "08:00"}, headers=_as(maria)).json()

    assert [m["name"] for m in client.get("/medications").json()] == ["Metformina"]
    assert [m["name"] for m in client.get("/medications", headers=_as(maria)).json()] == ["Losartán"]
    assert client.get("/reminders").json() == []
    assert client.get("/reminders/today").json() == []
    assert [r["id"] for r in client.get("/reminders/today", headers=_as(maria)).json()] == [reminder["id"]]

    # Another person's records are not reachable by id.
    assert client.get(f"/medications/{hers['id']}").status_code == 404
    assert client.patch(f"/medications/{mine['id']}", json={"stock_quantity": 3}, headers=_as(maria)).status_code == 404
    assert client.post(f"/reminders/{reminder['id']}/taken").status_code == 404
    assert client.post("/reminders", json={"medication_id": hers["id"], "time_of_day": "09:00"}).status_code == 400

    assert client.post(f"/reminders/{reminder['id']}/taken", headers=_as(maria)).status_code == 201
    assert client.get("/reminders/adherence", headers=_as(maria)).json()["taken"] == 1
    assert client.get("/reminders/adherence").json()["taken"] == 0


def test_voice_commands_act_on_the_profile_of_the_request(client: TestClient):
    maria = client.post("/profiles", json={"name": "María"}).json()["id"]
    client.post("/medications", json={"name": "Losartán", "dose_label": "50 mg", "stock_quantity": 10}, headers=_as(maria))

    mine = client.post("/voice/command", json={"text": "cuánto losartán me queda"}).json()
    hers = client.post("/voice/command", json={"text": "cuánto losartán me queda"}, headers=_as(maria)).json()

    assert "10" not in mine["response_text"]
    assert "10" in hers["response_text"]


def test_unknown_profile_is_rejected(client: TestClient):
    assert client.get("/medications", headers=_as(99)).status_code == 404


def test_medications_saved_before_profiles_move_to_the_first_profile(tmp_path):
    from app import database
    from app.main import create_app

    database_path = tmp_path / "legacy.db"
    connection = sqlite3.connect(database_path)
    connection.execute("CREATE TABLE medications (id INTEGER PRIMARY KEY, name VARCHAR(120) NOT NULL, dose_label VARCHAR(120) NOT NULL, created_at DATETIME NOT NULL, updated_at DATETIME NOT NULL)")
    connection.execute("INSERT INTO medications (name, dose_label, created_at, updated_at) VALUES ('Metformina', '500 mg', '2026-01-01', '2026-01-01')")
    connection.commit()
    connection.close()
    database.configure_database(f"sqlite:///{database_path}")

    with TestClient(create_app()) as client:
        link_saved_person(client)
        assert [m["name"] for m in client.get("/medications", headers=_as(1)).json()] == ["Metformina"]
