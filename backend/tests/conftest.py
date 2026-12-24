from collections.abc import Generator
from pathlib import Path

import pytest
from fastapi.testclient import TestClient

from app import database
from app.main import create_app
from app.modules.catalog import source as catalog_source


CATALOG_FIXTURE = Path(__file__).parent / "fixtures" / "cum_fixture.csv"


@pytest.fixture(autouse=True)
def small_catalog(monkeypatch: pytest.MonkeyPatch) -> None:
    """Seed the API with eight real CUM rows instead of the full bundled subset."""
    monkeypatch.setattr(catalog_source, "BUNDLED_CSV_PATH", CATALOG_FIXTURE)


@pytest.fixture()
def client(tmp_path) -> Generator[TestClient, None, None]:
    database_path = tmp_path / "test.db"
    database.configure_database(f"sqlite:///{database_path}")

    app = create_app()

    with TestClient(app) as test_client:
        # Most tests are about one phone with one person, as after the first steps of the app.
        test_client.headers["X-Device-Token"] = test_client.post("/devices").json()["token"]
        test_client.post("/profiles", json={"name": "Mi perfil"})
        yield test_client

    database.Base.metadata.drop_all(bind=database.engine)


def link_saved_person(client: TestClient, profile_id: int = 1) -> None:
    """Gives the client a phone and links it to a person of an old database, with a code of the server's owner."""
    from app.modules.access import service

    client.headers["X-Device-Token"] = client.post("/devices").json()["token"]
    with database.SessionLocal() as db:
        code, _ = service.create_invite(db, None, profile_id, "caregiver")
    assert client.post("/invites/redeem", json={"code": code}).status_code == 200
