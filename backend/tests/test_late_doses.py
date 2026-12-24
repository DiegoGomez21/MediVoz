"""Doses recorded without internet arrive later: `ago` says how many seconds ago the person tapped."""

from datetime import datetime, timedelta, timezone

import pytest
from fastapi.testclient import TestClient

from app.modules.reminders.service import as_utc

DAY = 24 * 3600


@pytest.fixture()
def reminder(client: TestClient) -> dict:
    medication = client.post("/medications", json={"name": "Losartán", "dose_label": "50 mg", "stock_quantity": 10}).json()
    return client.post("/reminders", json={"medication_id": medication["id"], "time_of_day": "08:00"}).json()


def stock(client: TestClient) -> float:
    return client.get("/medications").json()[0]["stock_quantity"]


def today_status(client: TestClient) -> str:
    return client.get("/reminders/today").json()[0]["today_status"]


def test_a_late_dose_keeps_the_time_it_was_taken(client: TestClient, reminder: dict):
    log = client.post(f"/reminders/{reminder['id']}/taken?ago={3 * DAY}").json()

    taken_at = as_utc(datetime.fromisoformat(log["taken_at"]))
    expected = datetime.now(timezone.utc) - timedelta(days=3)
    assert abs((taken_at - expected).total_seconds()) < 60
    assert log["scheduled_date"] == expected.astimezone().date().isoformat()
    assert stock(client) == 9
    assert today_status(client) == "pending"


def test_sending_a_late_dose_twice_discounts_once(client: TestClient, reminder: dict):
    first = client.post(f"/reminders/{reminder['id']}/taken?ago=5")
    second = client.post(f"/reminders/{reminder['id']}/taken?ago=5")

    assert (first.status_code, second.status_code) == (201, 200)
    assert stock(client) == 9


def test_a_late_record_does_not_replace_a_newer_one(client: TestClient, reminder: dict):
    client.post(f"/reminders/{reminder['id']}/taken")

    log = client.post(f"/reminders/{reminder['id']}/skipped?ago=1").json()
    assert log["status"] == "taken"

    assert client.delete(f"/reminders/{reminder['id']}/today?ago=1").status_code == 204
    assert today_status(client) == "taken"
    assert stock(client) == 9


def test_a_late_record_replaces_an_older_one(client: TestClient, reminder: dict):
    client.post(f"/reminders/{reminder['id']}/taken?ago={2 * DAY + 60}")
    log = client.post(f"/reminders/{reminder['id']}/skipped?ago={2 * DAY + 30}").json()
    assert log["status"] == "skipped"
    assert stock(client) == 10


def test_a_late_undo_removes_the_dose_of_its_day(client: TestClient, reminder: dict):
    client.post(f"/reminders/{reminder['id']}/taken?ago={2 * DAY + 60}")
    client.delete(f"/reminders/{reminder['id']}/today?ago={2 * DAY + 30}")

    assert stock(client) == 10


def test_a_late_snooze_does_not_hide_a_dose_taken_before_it(client: TestClient, reminder: dict):
    client.post(f"/reminders/{reminder['id']}/snoozed?ago=5")
    client.post(f"/reminders/{reminder['id']}/taken?ago=60")

    assert stock(client) == 9


@pytest.mark.parametrize("ago", [-1, 31 * DAY, "ayer"])
def test_an_impossible_time_is_a_bad_request(client: TestClient, reminder: dict, ago):
    assert client.post(f"/reminders/{reminder['id']}/taken?ago={ago}").status_code == 400
    assert stock(client) == 10
