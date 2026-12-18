from datetime import date, timedelta

from fastapi.testclient import TestClient


TODAY = date.today()


def create(client: TestClient, schedule: dict | None, stock: int = 30) -> dict:
    payload = {"name": "Amoxicilina", "dose_label": "500 mg", "stock_quantity": stock, "critical_stock_quantity": 3}
    if schedule is not None:
        payload["schedule"] = schedule
    response = client.post("/medications", json=payload)
    assert response.status_code == 201, response.text
    return response.json()


def reminders_of(client: TestClient, medication: dict, active_only: bool = True) -> list[dict]:
    items = [item for item in client.get("/reminders").json() if item["medication_id"] == medication["id"]]
    return [item for item in items if item["is_active"]] if active_only else items


def today_ids(client: TestClient) -> set[int]:
    return {item["id"] for item in client.get("/reminders/today").json()}


def test_times_per_day_creates_one_reminder_per_time(client: TestClient):
    medication = create(
        client,
        {"frequency_type": "times_per_day", "frequency_value": 2, "times": ["20:00", "08:00"], "dose_quantity": 1, "instructions": "Con comida"},
    )

    reminders = reminders_of(client, medication)
    assert [item["time_of_day"] for item in reminders] == ["08:00", "20:00"]
    assert all(item["instructions"] == "Con comida" and item["start_date"] == TODAY.isoformat() for item in reminders)
    assert medication["schedule"]["frequency_type"] == "times_per_day"
    assert medication["schedule"]["times"] == ["08:00", "20:00"]


def test_times_per_day_requires_as_many_times_as_the_frequency(client: TestClient):
    response = client.post(
        "/medications",
        json={"name": "X", "dose_label": "1", "schedule": {"frequency_type": "times_per_day", "frequency_value": 3, "times": ["08:00"]}},
    )
    assert response.status_code == 400


def test_every_hours_spreads_the_doses_over_the_day(client: TestClient):
    medication = create(client, {"frequency_type": "every_hours", "frequency_value": 8, "times": ["06:00"]})

    assert [item["time_of_day"] for item in reminders_of(client, medication)] == ["06:00", "14:00", "22:00"]
    assert medication["schedule"]["times"] == ["06:00", "14:00", "22:00"]


def test_every_hours_rejects_intervals_that_do_not_divide_the_day(client: TestClient):
    response = client.post(
        "/medications",
        json={"name": "X", "dose_label": "1", "schedule": {"frequency_type": "every_hours", "frequency_value": 7, "times": ["06:00"]}},
    )
    assert response.status_code == 400


def test_weekdays_keeps_the_chosen_days(client: TestClient):
    medication = create(client, {"frequency_type": "weekdays", "times": ["09:00"], "days_of_week": [1, 4]})

    assert reminders_of(client, medication)[0]["days_of_week"] == [1, 4]


def test_every_days_is_due_on_the_start_day_and_then_every_n_days(client: TestClient):
    starts_today = create(client, {"frequency_type": "every_days", "frequency_value": 3, "times": ["09:00"]})
    started_yesterday = create(
        client, {"frequency_type": "every_days", "frequency_value": 3, "times": ["10:00"], "start_date": (TODAY - timedelta(days=1)).isoformat()}
    )

    ids = today_ids(client)
    assert reminders_of(client, starts_today)[0]["id"] in ids
    assert reminders_of(client, started_yesterday)[0]["id"] not in ids
    assert reminders_of(client, starts_today)[0]["interval_days"] == 3


def test_as_needed_creates_no_reminders(client: TestClient):
    medication = create(client, {"frequency_type": "as_needed", "dose_quantity": 1})

    assert reminders_of(client, medication, active_only=False) == []
    assert medication["schedule"]["frequency_type"] == "as_needed"
    assert medication["days_of_supply"] is None


def test_treatment_outside_its_dates_is_not_scheduled_today(client: TestClient):
    finished = create(
        client,
        {
            "frequency_type": "times_per_day",
            "frequency_value": 1,
            "times": ["08:00"],
            "start_date": (TODAY - timedelta(days=7)).isoformat(),
            "end_date": (TODAY - timedelta(days=1)).isoformat(),
        },
    )
    future = create(client, {"frequency_type": "times_per_day", "frequency_value": 1, "times": ["09:00"], "start_date": (TODAY + timedelta(days=2)).isoformat()})

    ids = today_ids(client)
    assert reminders_of(client, finished)[0]["id"] not in ids
    assert reminders_of(client, future)[0]["id"] not in ids
    assert client.get(f"/medications/{finished['id']}").json()["days_of_supply"] is None


def test_end_date_before_start_date_is_rejected(client: TestClient):
    response = client.post(
        "/medications",
        json={
            "name": "X",
            "dose_label": "1",
            "schedule": {"frequency_type": "times_per_day", "frequency_value": 1, "times": ["08:00"], "start_date": "2026-12-10", "end_date": "2026-12-01"},
        },
    )
    assert response.status_code == 400


def test_half_tablet_is_discounted_from_the_stock(client: TestClient):
    medication = create(client, {"frequency_type": "times_per_day", "frequency_value": 1, "times": ["00:00"], "dose_quantity": 0.5}, stock=10)
    reminder = reminders_of(client, medication)[0]

    assert client.post(f"/reminders/{reminder['id']}/taken").status_code in (200, 201)
    assert client.get(f"/medications/{medication['id']}").json()["stock_quantity"] == 9.5
    assert client.get(f"/medications/{medication['id']}").json()["days_of_supply"] == 19


def test_dose_quantity_must_be_whole_or_half_units(client: TestClient):
    response = client.post(
        "/medications",
        json={"name": "X", "dose_label": "1", "schedule": {"frequency_type": "times_per_day", "frequency_value": 1, "times": ["08:00"], "dose_quantity": 0.3}},
    )
    assert response.status_code == 400


def test_editing_the_schedule_keeps_matching_times_and_ends_removed_ones_with_history(client: TestClient):
    medication = create(client, {"frequency_type": "times_per_day", "frequency_value": 2, "times": ["00:00", "20:00"]})
    morning, evening = reminders_of(client, medication)
    client.post(f"/reminders/{morning['id']}/taken")

    response = client.patch(
        f"/medications/{medication['id']}",
        json={"schedule": {"frequency_type": "times_per_day", "frequency_value": 2, "times": ["20:00", "22:00"], "dose_quantity": 2}},
    )
    assert response.status_code == 200, response.text

    everything = {item["time_of_day"]: item for item in reminders_of(client, medication, active_only=False)}
    assert everything["20:00"]["id"] == evening["id"] and everything["20:00"]["dose_quantity"] == 2
    assert everything["00:00"]["id"] == morning["id"] and everything["00:00"]["is_active"] is False  # kept: it has a logged dose
    assert everything["22:00"]["is_active"] is True
    assert [item["time_of_day"] for item in reminders_of(client, medication)] == ["20:00", "22:00"]


def test_removed_time_without_history_is_deleted(client: TestClient):
    medication = create(client, {"frequency_type": "times_per_day", "frequency_value": 2, "times": ["08:00", "20:00"]})

    client.patch(f"/medications/{medication['id']}", json={"schedule": {"frequency_type": "as_needed"}})

    assert reminders_of(client, medication, active_only=False) == []


def test_patch_without_schedule_leaves_reminders_untouched(client: TestClient):
    medication = create(client, {"frequency_type": "times_per_day", "frequency_value": 1, "times": ["08:00"]})

    client.patch(f"/medications/{medication['id']}", json={"stock_quantity": 50})

    assert len(reminders_of(client, medication)) == 1
    assert client.get(f"/medications/{medication['id']}").json()["schedule"]["times"] == ["08:00"]


def test_medication_without_schedule_still_works_as_before(client: TestClient):
    medication = create(client, None)

    assert medication["schedule"] is None
    reminder = client.post("/reminders", json={"medication_id": medication["id"], "time_of_day": "08:00"}).json()
    assert reminder["start_date"] is None and reminder["end_date"] is None and reminder["interval_days"] is None
    assert reminder["id"] in today_ids(client)


def test_stock_accepts_halves_but_not_other_fractions(client: TestClient):
    medication = create(client, None)

    assert client.patch(f"/medications/{medication['id']}", json={"stock_quantity": 19.5}).json()["stock_quantity"] == 19.5
    assert client.patch(f"/medications/{medication['id']}", json={"stock_quantity": 19.3}).status_code == 400
