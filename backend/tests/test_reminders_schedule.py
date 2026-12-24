import sqlite3
from datetime import date

from conftest import link_saved_person
from fastapi.testclient import TestClient


def create_medication(client: TestClient, stock: int = 10, critical: int = 2) -> dict:
    response = client.post(
        "/medications",
        json={"name": "Metformina", "dose_label": "500 mg", "stock_quantity": stock, "critical_stock_quantity": critical},
    )
    assert response.status_code == 201
    return response.json()


def stock_of(client: TestClient, medication: dict) -> int:
    return client.get(f"/medications/{medication['id']}").json()["stock_quantity"]


def today_status(client: TestClient) -> dict[int, str]:
    return {item["id"]: item["today_status"] for item in client.get("/reminders/today").json()}


def test_reminder_defaults_to_every_day_and_one_unit(client: TestClient):
    medication = create_medication(client)

    reminder = client.post("/reminders", json={"medication_id": medication["id"], "time_of_day": "08:00"}).json()

    assert reminder["days_of_week"] == [1, 2, 3, 4, 5, 6, 7]
    assert reminder["dose_quantity"] == 1
    assert reminder["instructions"] is None


def test_reminder_stores_schedule_dose_and_instructions(client: TestClient):
    medication = create_medication(client)

    created = client.post(
        "/reminders",
        json={
            "medication_id": medication["id"],
            "time_of_day": "08:00",
            "days_of_week": [5, 1, 3, 1],
            "dose_quantity": 2,
            "instructions": "  Con el desayuno  ",
        },
    ).json()

    assert created["days_of_week"] == [1, 3, 5]
    assert created["dose_quantity"] == 2
    assert created["instructions"] == "Con el desayuno"

    updated = client.patch(f"/reminders/{created['id']}", json={"days_of_week": [6, 7], "instructions": ""}).json()

    assert updated["days_of_week"] == [6, 7]
    assert updated["instructions"] is None
    assert updated["dose_quantity"] == 2


def test_reminder_rejects_invalid_days_and_dose(client: TestClient):
    medication = create_medication(client)
    base = {"medication_id": medication["id"], "time_of_day": "08:00"}

    assert client.post("/reminders", json={**base, "days_of_week": []}).status_code == 400
    assert client.post("/reminders", json={**base, "days_of_week": [0, 8]}).status_code == 400
    assert client.post("/reminders", json={**base, "dose_quantity": 0}).status_code == 400


def test_today_only_lists_reminders_scheduled_for_the_weekday(client: TestClient):
    medication = create_medication(client)
    today = date.today().isoweekday()
    another_day = today % 7 + 1
    client.post("/reminders", json={"medication_id": medication["id"], "time_of_day": "08:00", "days_of_week": [today]})
    client.post("/reminders", json={"medication_id": medication["id"], "time_of_day": "09:00", "days_of_week": [another_day]})

    response = client.get("/reminders/today")

    assert [item["time_of_day"] for item in response.json()] == ["08:00"]
    assert response.json()[0]["today_status"] == "pending"
    assert response.json()[0]["today_logged_at"] is None


def test_taken_dose_is_remembered_and_never_discounted_twice(client: TestClient):
    medication = create_medication(client, stock=10)
    reminder = client.post("/reminders", json={"medication_id": medication["id"], "time_of_day": "08:00", "dose_quantity": 2}).json()

    first = client.post(f"/reminders/{reminder['id']}/taken")
    second = client.post(f"/reminders/{reminder['id']}/taken")

    assert first.status_code == 201
    assert second.status_code == 200
    assert second.json()["id"] == first.json()["id"]
    assert first.json()["scheduled_date"] == date.today().isoformat()
    assert stock_of(client, medication) == 8
    today = client.get("/reminders/today").json()[0]
    assert today["today_status"] == "taken"
    assert today["today_logged_at"].endswith(("Z", "+00:00"))


def test_taken_dose_does_not_leave_negative_stock(client: TestClient):
    medication = create_medication(client, stock=1)
    reminder = client.post("/reminders", json={"medication_id": medication["id"], "time_of_day": "08:00", "dose_quantity": 3}).json()

    client.post(f"/reminders/{reminder['id']}/taken")

    assert stock_of(client, medication) == 0


def test_skipped_dose_keeps_the_stock_and_can_become_taken(client: TestClient):
    medication = create_medication(client, stock=10)
    reminder = client.post("/reminders", json={"medication_id": medication["id"], "time_of_day": "08:00"}).json()

    skipped = client.post(f"/reminders/{reminder['id']}/skipped")

    assert skipped.status_code == 201
    assert skipped.json()["status"] == "skipped"
    assert stock_of(client, medication) == 10
    assert today_status(client) == {reminder["id"]: "skipped"}

    taken = client.post(f"/reminders/{reminder['id']}/taken")

    assert taken.status_code == 200
    assert taken.json()["id"] == skipped.json()["id"]
    assert stock_of(client, medication) == 9
    assert today_status(client) == {reminder["id"]: "taken"}


def test_undo_restores_the_stock_and_the_pending_status(client: TestClient):
    medication = create_medication(client, stock=10)
    reminder = client.post("/reminders", json={"medication_id": medication["id"], "time_of_day": "08:00", "dose_quantity": 2}).json()
    client.post(f"/reminders/{reminder['id']}/taken")

    response = client.delete(f"/reminders/{reminder['id']}/today")

    assert response.status_code == 204
    assert stock_of(client, medication) == 10
    assert today_status(client) == {reminder["id"]: "pending"}
    assert client.delete(f"/reminders/{reminder['id']}/today").status_code == 204
    assert client.delete("/reminders/999/today").status_code == 404


def test_adherence_counts_taken_skipped_and_missed_doses(client: TestClient):
    medication = create_medication(client)
    taken = client.post("/reminders", json={"medication_id": medication["id"], "time_of_day": "00:00"}).json()
    skipped = client.post("/reminders", json={"medication_id": medication["id"], "time_of_day": "00:00"}).json()
    client.post("/reminders", json={"medication_id": medication["id"], "time_of_day": "00:00"})
    client.post(f"/reminders/{taken['id']}/taken")
    client.post(f"/reminders/{skipped['id']}/skipped")

    report = client.get("/reminders/adherence", params={"days": 7}).json()

    assert len(report["days"]) == 7
    today = report["days"][-1]
    assert today["date"] == date.today().isoformat()
    assert (today["scheduled"], today["taken"], today["skipped"], today["missed"]) == (3, 1, 1, 1)
    assert all(day["scheduled"] == 0 for day in report["days"][:-1])
    assert report["scheduled"] == 3
    assert report["rate"] == 0.333


def test_snoozed_dose_is_counted_and_can_still_be_taken(client: TestClient):
    medication = create_medication(client, stock=10)
    reminder = client.post("/reminders", json={"medication_id": medication["id"], "time_of_day": "00:00"}).json()

    first = client.post(f"/reminders/{reminder['id']}/snoozed")
    second = client.post(f"/reminders/{reminder['id']}/snoozed")

    assert first.status_code == 201
    assert second.status_code == 200
    assert second.json()["snooze_count"] == 2
    assert second.json()["status"] == "pending"
    assert stock_of(client, medication) == 10
    assert today_status(client) == {reminder["id"]: "pending"}
    report = client.get("/reminders/adherence", params={"days": 1}).json()
    assert (report["scheduled"], report["missed"], report["snoozed"]) == (1, 1, 2)

    taken = client.post(f"/reminders/{reminder['id']}/taken").json()

    assert (taken["status"], taken["snooze_count"]) == ("taken", 2)
    assert stock_of(client, medication) == 9
    report = client.get("/reminders/adherence", params={"days": 1}).json()
    assert (report["taken"], report["snoozed"], report["days"][-1]["snoozed"]) == (1, 2, 2)
    assert client.post("/reminders/999/snoozed").status_code == 404


def test_adherence_ignores_doses_that_are_not_due_yet(client: TestClient):
    from datetime import datetime

    from app import database
    from app.modules.reminders import service

    medication = create_medication(client)
    client.post("/reminders", json={"medication_id": medication["id"], "time_of_day": "08:00"})
    client.post("/reminders", json={"medication_id": medication["id"], "time_of_day": "20:00"})
    noon = datetime.combine(date.today(), datetime.min.time()).replace(hour=12)

    with database.SessionLocal() as db:
        report = service.get_adherence(db, days=1, now=noon)

    assert (report.scheduled, report.missed) == (1, 1)


def test_adherence_without_doses_has_no_rate(client: TestClient):
    report = client.get("/reminders/adherence").json()

    assert report["scheduled"] == 0
    assert report["rate"] is None


def test_legacy_reminder_tables_receive_the_new_columns(tmp_path):
    from app import database
    from app.main import create_app

    database_path = tmp_path / "legacy.db"
    connection = sqlite3.connect(database_path)
    connection.executescript(
        """
        CREATE TABLE medications (id INTEGER PRIMARY KEY, name VARCHAR(120) NOT NULL, dose_label VARCHAR(120) NOT NULL,
            stock_quantity INTEGER NOT NULL DEFAULT 0, critical_stock_quantity INTEGER NOT NULL DEFAULT 0,
            created_at DATETIME NOT NULL, updated_at DATETIME NOT NULL);
        CREATE TABLE reminders (id INTEGER PRIMARY KEY, medication_id INTEGER NOT NULL, time_of_day VARCHAR(5) NOT NULL,
            is_active BOOLEAN NOT NULL, created_at DATETIME NOT NULL, updated_at DATETIME NOT NULL);
        CREATE TABLE dose_logs (id INTEGER PRIMARY KEY, reminder_id INTEGER NOT NULL, status VARCHAR(20) NOT NULL,
            taken_at DATETIME NOT NULL, created_at DATETIME NOT NULL);
        INSERT INTO medications VALUES (1, 'Losartan', '50 mg', 20, 1, '2026-10-21 02:25:43', '2026-10-21 02:25:43');
        INSERT INTO reminders VALUES (1, 1, '10:00', 1, '2026-10-21 02:25:51', '2026-10-21 02:25:51');
        INSERT INTO dose_logs VALUES (1, 1, 'taken', '2026-10-21 15:00:00', '2026-10-21 15:00:00');
        """
    )
    connection.commit()
    connection.close()
    database.configure_database(f"sqlite:///{database_path}")

    with TestClient(create_app()) as client:
        link_saved_person(client)
        reminders = client.get("/reminders").json()
        today = client.get("/reminders/today").json()
        medication = client.get("/medications/1").json()

    assert reminders[0]["days_of_week"] == [1, 2, 3, 4, 5, 6, 7]
    assert reminders[0]["dose_quantity"] == 1
    assert today[0]["today_status"] == "pending"
    assert medication["catalog_cum"] is None
    assert medication["days_of_supply"] == 20
    connection = sqlite3.connect(database_path)
    assert connection.execute("SELECT scheduled_date FROM dose_logs").fetchone()[0] is not None
    connection.close()
