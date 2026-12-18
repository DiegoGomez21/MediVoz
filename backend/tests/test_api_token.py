import pytest
from fastapi.testclient import TestClient


def test_api_is_open_when_no_token_is_configured(client: TestClient, monkeypatch: pytest.MonkeyPatch):
    monkeypatch.delenv("MEDIVOZ_API_TOKEN", raising=False)

    assert client.get("/medications").status_code == 200


def test_token_protects_every_route_except_health(client: TestClient, monkeypatch: pytest.MonkeyPatch):
    monkeypatch.setenv("MEDIVOZ_API_TOKEN", "s3creto")

    assert client.get("/health").status_code == 200
    assert client.get("/medications").status_code == 401
    assert client.get("/medications", headers={"Authorization": "Bearer otro"}).status_code == 401
    assert client.get("/medications", headers={"Authorization": "Bearer s3creto"}).status_code == 200
    # CORS preflight carries no token and must still pass.
    preflight = client.options(
        "/medications", headers={"Origin": "http://x", "Access-Control-Request-Method": "GET"}
    )
    assert preflight.status_code == 200
