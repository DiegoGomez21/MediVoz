from fastapi.testclient import TestClient


def test_medication_keeps_the_identification_picked_from_the_catalog(client: TestClient):
    created = client.post(
        "/medications",
        json={
            "name": "Losartan",
            "dose_label": "50 mg · Tableta recubierta",
            "catalog_cum": "19965332-2",
            "active_ingredient": "Losartan potasico",
            "pharmaceutical_form": "Tableta recubierta",
            "laboratory": "Memphis Products S.A.",
        },
    ).json()

    assert created["catalog_cum"] == "19965332-2"
    assert created["active_ingredient"] == "Losartan potasico"

    cleared = client.patch(f"/medications/{created['id']}", json={"name": "Mi losartán", "catalog_cum": None, "laboratory": None}).json()

    assert cleared["name"] == "Mi losartán"
    assert cleared["catalog_cum"] is None
    assert cleared["laboratory"] is None
    assert cleared["active_ingredient"] == "Losartan potasico"


def test_medication_without_catalog_has_empty_identification(client: TestClient):
    created = client.post("/medications", json={"name": "Remedio casero", "dose_label": "1 cucharada"}).json()

    assert created["catalog_cum"] is None
    assert created["days_of_supply"] is None


def test_days_of_supply_follows_the_active_reminders(client: TestClient):
    medication = client.post("/medications", json={"name": "Metformina", "dose_label": "850 mg", "stock_quantity": 30}).json()
    base = {"medication_id": medication["id"]}
    client.post("/reminders", json={**base, "time_of_day": "08:00", "dose_quantity": 2})
    client.post("/reminders", json={**base, "time_of_day": "20:00"})
    paused = client.post("/reminders", json={**base, "time_of_day": "12:00"}).json()
    client.patch(f"/reminders/{paused['id']}", json={"is_active": False})

    assert client.get(f"/medications/{medication['id']}").json()["days_of_supply"] == 10

    # One unit a week: four units last four weeks.
    weekly = client.post("/medications", json={"name": "Alendronato", "dose_label": "70 mg", "stock_quantity": 4}).json()
    client.post("/reminders", json={"medication_id": weekly["id"], "time_of_day": "07:00", "days_of_week": [1]})

    assert client.get(f"/medications/{weekly['id']}").json()["days_of_supply"] == 28
