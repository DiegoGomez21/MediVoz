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
        yield test_client

    database.Base.metadata.drop_all(bind=database.engine)
