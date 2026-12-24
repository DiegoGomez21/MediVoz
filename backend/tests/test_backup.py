import sqlite3

from fastapi.testclient import TestClient

from app import backup


def test_makes_one_complete_copy_a_day_and_keeps_the_newest(client: TestClient, tmp_path):
    client.post("/medications", json={"name": "Losartán", "dose_label": "50 mg"})
    folder = tmp_path / "copies"
    folder.mkdir()
    for day in range(1, 21):
        (folder / f"medivoz-2020-01-{day:02}.db").touch()

    copy = backup.backup_today(folder)

    connection = sqlite3.connect(copy)
    assert connection.execute("SELECT name FROM medications").fetchall() == [("Losartán",)]
    connection.close()
    assert len(list(folder.iterdir())) == backup.KEPT_COPIES
    assert backup.backup_today(folder) is None


def test_privacy_page_is_public(client: TestClient, monkeypatch):
    monkeypatch.setenv("MEDIVOZ_API_TOKEN", "s3creto")
    monkeypatch.setenv("MEDIVOZ_CONTACT_EMAIL", "ayuda@example.org")

    page = client.get("/privacidad", headers={"X-Device-Token": ""})

    assert page.status_code == 200
    assert "ayuda@example.org" in page.text and "no es un dispositivo médico" in page.text
