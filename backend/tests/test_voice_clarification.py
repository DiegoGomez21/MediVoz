from fastapi.testclient import TestClient


def create_medication(client: TestClient, name: str) -> dict:
    response = client.post(
        "/medications",
        json={"name": name, "dose_label": "500 mg", "stock_quantity": 10, "critical_stock_quantity": 2},
    )
    return response.json()


def run_command(client: TestClient, text: str, pending: dict | None = None) -> dict:
    body: dict = {"text": text}
    if pending is not None:
        body["pending"] = pending
    response = client.post("/voice/command", json=body)
    assert response.status_code == 200
    return response.json()


def metrics(client: TestClient) -> dict:
    return client.get("/voice/metrics").json()


def test_missing_time_is_asked_then_completed(client: TestClient):
    medication = create_medication(client, "Ibuprofeno")

    first = run_command(client, "Recuérdame tomar el ibuprofeno")

    assert first["success"] is False
    assert "¿A qué hora" in first["response_text"]
    assert first["pending"] == {
        "intent": "crear_recordatorio",
        "slot": "time",
        "medication_id": medication["id"],
        "time_of_day": None,
        "attempts": 1,
    }
    assert client.get("/reminders").json() == []

    second = run_command(client, "a las 8 de la noche", first["pending"])

    assert second["success"] is True
    assert second["pending"] is None
    assert second["intent"] == "crear_recordatorio"
    assert "8 de la noche" in second["response_text"]
    reminders = client.get("/reminders").json()
    assert [(item["medication_id"], item["time_of_day"]) for item in reminders] == [(medication["id"], "20:00")]


def test_missing_medication_is_asked_listing_names_then_completed(client: TestClient):
    create_medication(client, "Ibuprofeno")
    metformin = create_medication(client, "Metformina")

    first = run_command(client, "Recuérdame a las 8")

    assert first["success"] is False
    assert "Ibuprofeno" in first["response_text"] and "Metformina" in first["response_text"]
    assert first["pending"]["slot"] == "medication"
    assert first["pending"]["time_of_day"] == "08:00"

    second = run_command(client, "la metformina", first["pending"])

    assert second["success"] is True
    reminders = client.get("/reminders").json()
    assert [(item["medication_id"], item["time_of_day"]) for item in reminders] == [(metformin["id"], "08:00")]


def test_ambiguous_dose_asks_which_medication(client: TestClient):
    metformin = create_medication(client, "Metformina")
    losartan = create_medication(client, "Losartán")
    client.post("/reminders", json={"medication_id": metformin["id"], "time_of_day": "00:01"})
    client.post("/reminders", json={"medication_id": losartan["id"], "time_of_day": "00:02"})

    first = run_command(client, "Ya me tomé la pastilla")

    assert first["success"] is False
    assert "Metformina" in first["response_text"] and "Losartán" in first["response_text"]
    assert first["pending"]["intent"] == "registrar_toma"
    assert first["pending"]["slot"] == "medication"

    second = run_command(client, "la metformina", first["pending"])

    assert second["success"] is True
    assert second["response_text"].startswith("Listo, registré la toma de Metformina")
    assert client.get(f"/medications/{metformin['id']}").json()["stock_quantity"] == 9
    assert client.get(f"/medications/{losartan['id']}").json()["stock_quantity"] == 10


def test_cancel_drops_the_pending_question(client: TestClient):
    create_medication(client, "Ibuprofeno")
    first = run_command(client, "Recuérdame tomar el ibuprofeno")

    for word in ("cancelar", "no", "olvídalo"):
        result = run_command(client, word, first["pending"])
        assert result["pending"] is None
        assert result["success"] is True

    assert client.get("/reminders").json() == []


def test_asks_again_once_then_gives_up_with_help(client: TestClient):
    create_medication(client, "Ibuprofeno")
    first = run_command(client, "Recuérdame tomar el ibuprofeno")

    second = run_command(client, "mmm no sé cuándo", first["pending"] | {"attempts": 1})
    assert second["pending"] is not None and second["pending"]["attempts"] == 2
    assert "¿A qué hora" in second["response_text"]

    third = run_command(client, "no sé cuándo", second["pending"])
    assert third["pending"] is None
    assert third["success"] is False
    assert "Puedes decirme" in third["response_text"]


def test_a_new_command_replaces_the_pending_question(client: TestClient):
    create_medication(client, "Ibuprofeno")
    first = run_command(client, "Recuérdame tomar el ibuprofeno")

    result = run_command(client, "¿Qué recordatorios tengo hoy?", first["pending"])

    assert result["intent"] == "recordatorios_hoy"
    assert result["pending"] is None


def test_invalid_pending_is_rejected(client: TestClient):
    bad = {"intent": "borrar_todo", "slot": "time", "attempts": 1}

    response = client.post("/voice/command", json={"text": "a las 8", "pending": bad})

    assert response.status_code == 400


def test_metrics_do_not_count_questions_and_count_the_action_once(client: TestClient):
    create_medication(client, "Ibuprofeno")
    first = run_command(client, "Recuérdame tomar el ibuprofeno")
    assert metrics(client)["total"] == 0

    run_command(client, "a las 8 de la noche", first["pending"])

    assert metrics(client)["by_intent"] == [{"intent": "crear_recordatorio", "total": 1, "successful": 1}]
