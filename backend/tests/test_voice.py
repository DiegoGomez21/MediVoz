from fastapi.testclient import TestClient


def create_medication(client: TestClient, name: str, stock: int = 10, critical: int = 2) -> dict:
    response = client.post(
        "/medications",
        json={"name": name, "dose_label": "500 mg", "stock_quantity": stock, "critical_stock_quantity": critical},
    )
    return response.json()


def run_command(client: TestClient, text: str) -> dict:
    response = client.post("/voice/command", json={"text": text})
    assert response.status_code == 200
    return response.json()


def test_voice_command_creates_reminder(client: TestClient):
    medication = create_medication(client, "Ibuprofeno")

    result = run_command(client, "Recuérdame tomar el ibuprofeno a las 8 de la noche")

    assert result["intent"] == "crear_recordatorio"
    assert result["success"] is True
    assert result["entities"] == {"medication_id": medication["id"], "medication_name": "Ibuprofeno", "time_of_day": "20:00"}
    assert "8 de la noche" in result["response_text"]
    reminders = client.get("/reminders").json()
    assert [(reminder["medication_id"], reminder["time_of_day"]) for reminder in reminders] == [(medication["id"], "20:00")]


def test_voice_command_asks_for_missing_time(client: TestClient):
    create_medication(client, "Ibuprofeno")

    result = run_command(client, "Recuérdame tomar el ibuprofeno")

    assert result["success"] is False
    assert "qué hora" in result["response_text"]
    assert client.get("/reminders").json() == []


def test_voice_command_registers_dose_and_decreases_stock(client: TestClient):
    medication = create_medication(client, "Metformina", stock=3, critical=2)
    client.post("/reminders", json={"medication_id": medication["id"], "time_of_day": "08:00"})

    result = run_command(client, "Ya me tomé la metformina")

    assert result["intent"] == "registrar_toma"
    assert result["success"] is True
    assert result["response_text"].startswith("Listo, registré la toma de Metformina 500 mg de las 8 de la mañana.")
    assert "Atención: te quedan 2 unidades" in result["response_text"]
    assert client.get(f"/medications/{medication['id']}").json()["stock_quantity"] == 2


def test_voice_command_without_reminder_does_not_register_dose(client: TestClient):
    medication = create_medication(client, "Metformina", stock=3)

    result = run_command(client, "Ya me tomé la metformina")

    assert result["success"] is False
    assert client.get(f"/medications/{medication['id']}").json()["stock_quantity"] == 3


def test_voice_command_reports_inventory(client: TestClient):
    create_medication(client, "Losartán", stock=1, critical=2)

    result = run_command(client, "¿Cuántas pastillas de losartan me quedan?")

    assert result["intent"] == "consultar_inventario"
    assert result["response_text"] == "Te queda 1 unidad de Losartán 500 mg. Es hora de comprar más."


def test_voice_command_reports_what_is_left_of_every_medication(client: TestClient):
    create_medication(client, "Losartán", stock=12)
    assert run_command(client, "¿Cuántas pastillas me quedan?")["response_text"] == "No se está acabando ninguna. Losartán: te quedan 12 unidades."

    create_medication(client, "Metformina", stock=1)
    assert run_command(client, "¿Cuántas pastillas me quedan?")["response_text"] == "Se están acabando. Metformina: te queda 1 unidad. Es hora de comprar más."


def test_voice_command_reports_next_dose(client: TestClient):
    medication = create_medication(client, "Metformina")
    client.post("/reminders", json={"medication_id": medication["id"], "time_of_day": "08:00"})

    result = run_command(client, "¿Qué medicamento sigue?")

    assert result["intent"] == "proxima_toma"
    assert "Metformina" in result["response_text"]


def test_unknown_voice_command_returns_help(client: TestClient):
    result = run_command(client, "Cuéntame un chiste")

    assert result["intent"] == "desconocido"
    assert result["success"] is False
    assert "Puedes decirme" in result["response_text"]


def test_blank_voice_command_is_rejected(client: TestClient):
    response = client.post("/voice/command", json={"text": "   "})

    assert response.status_code == 400


def test_voice_metrics_count_interactions_without_storing_text(client: TestClient):
    create_medication(client, "Losartán")
    run_command(client, "¿Cuántas de losartán me quedan?")
    run_command(client, "Cuéntame un chiste")

    metrics = client.get("/voice/metrics").json()

    assert metrics["total"] == 2
    assert metrics["successful"] == 1
    assert metrics["success_rate"] == 0.5
    assert metrics["by_intent"] == [
        {"intent": "consultar_inventario", "total": 1, "successful": 1},
        {"intent": "desconocido", "total": 1, "successful": 0},
    ]
