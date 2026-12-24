"""What keeps the API fast with many phones and many medicines."""

from concurrent.futures import ThreadPoolExecutor

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import event

from app import database


def add_medication(client: TestClient, number: int) -> dict:
    medication = client.post("/medications", json={"name": f"Medicina {number}", "dose_label": "50 mg", "stock_quantity": 100}).json()
    return client.post("/reminders", json={"medication_id": medication["id"], "time_of_day": "08:00"}).json()


def queries_of(client: TestClient, path: str) -> int:
    seen = []

    def count(*args) -> None:
        seen.append(args[2])

    event.listen(database.engine, "before_cursor_execute", count)
    try:
        assert client.get(path).status_code == 200
    finally:
        event.remove(database.engine, "before_cursor_execute", count)
    return len(seen)


@pytest.mark.parametrize("path", ["/medications", "/reminders", "/reminders/today"])
def test_more_medicines_do_not_need_more_queries(client: TestClient, path: str):
    add_medication(client, 1)
    with_one = queries_of(client, path)
    for number in range(2, 8):
        add_medication(client, number)

    assert queries_of(client, path) == with_one


def test_many_phones_at_once_do_not_wait_for_a_connection(client: TestClient):
    """A request keeps its connection while it waits for a thread: with a limit, they block one another."""
    busy = [database.engine.connect() for _ in range(40)]
    try:
        assert client.get("/medications").status_code == 200
    finally:
        for connection in busy:
            connection.close()


def test_a_dose_tapped_on_several_phones_at_once_is_discounted_once(client: TestClient):
    reminders = [add_medication(client, number) for number in range(15)]

    with ThreadPoolExecutor(8) as phones:
        for reminder in reminders:
            answers = list(phones.map(lambda _: client.post(f"/reminders/{reminder['id']}/taken").status_code, range(8)))
            assert sorted(answers) == [200] * 7 + [201]

    assert {medication["stock_quantity"] for medication in client.get("/medications").json()} == {99}


def test_an_old_database_receives_the_dose_index(client: TestClient):
    with database.engine.begin() as connection:
        connection.exec_driver_sql("DROP INDEX ix_dose_logs_reminder_day")

    database.ensure_schema_columns()

    with database.engine.connect() as connection:
        names = {row[1] for row in connection.exec_driver_sql("PRAGMA index_list(dose_logs)")}
    assert "ix_dose_logs_reminder_day" in names
