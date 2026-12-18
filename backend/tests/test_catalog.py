import pytest
from fastapi.testclient import TestClient

from app.modules.catalog import source


def names(client: TestClient, query: str) -> list[str]:
    response = client.post("/catalog/search", json={"query": query})
    assert response.status_code == 200
    return [item["name"] for item in response.json()]


def test_catalog_is_seeded_from_the_bundled_subset(client: TestClient):
    status = client.get("/catalog/status").json()

    assert status["total"] == 8
    assert status["source"] == "bundled"
    assert status["updated_at"].endswith(("Z", "+00:00"))
    assert "datos.gov.co" in status["dataset_url"]


def test_search_returns_identification_fields_for_autocomplete(client: TestClient):
    response = client.post("/catalog/search", json={"query": "losar"})

    first = response.json()[0]
    assert first == {
        "cum": "19965332-2",
        "name": "Losartan",
        "product_name": "Losartan",
        "active_ingredient": "Losartan potasico",
        "concentration": "50 mg",
        "pharmaceutical_form": "Tableta recubierta",
        "administration_route": "Oral",
        "presentation": first["presentation"],
        "laboratory": "Memphis Products S.A.",
        "dose_label": "50 mg · Tableta recubierta",
    }


def test_search_ranks_name_matches_first_and_then_matches_by_ingredient(client: TestClient):
    # Cozaar is found through its active ingredient, so it goes after the products named Losartan.
    assert names(client, "losartan") == ["Losartan", "Losartan", "Losartan HCT", "Cozaar"]


def test_search_finds_brands_and_active_ingredients(client: TestClient):
    assert names(client, "cozaar") == ["Cozaar"]
    assert names(client, "hidroclorotiazida") == ["Losartan HCT"]
    assert "Cozaar" in names(client, "potasico")


def test_search_tolerates_accents_and_misspelling(client: TestClient):
    assert names(client, "Lozartán")[0] == "Losartan"
    assert names(client, "ACETAMINOFÉN") == ["Acetaminofen"]


def test_search_matches_word_starts_only(client: TestClient):
    assert names(client, "asa") == ["Asa"]


def test_search_ignores_queries_that_are_too_short_or_unknown(client: TestClient):
    assert names(client, "l") == []
    assert names(client, "") == []
    assert names(client, "zzzzqq") == []


def test_search_limit(client: TestClient):
    response = client.post("/catalog/search", json={"query": "losartan", "limit": 2})

    assert len(response.json()) == 2


def official_rows(total: int) -> list[dict]:
    return [
        {
            "cum": f"9000{index}-1",
            "nombre_comercial": f"ENALAPRIL {index} MG TABLETAS",
            "principio_activo": "ENALAPRIL MALEATO",
            "concentracion": f"{index} mg",
            "forma_farmaceutica": "TABLETA",
            "via_administracion": "ORAL",
            "presentacion": "CAJA POR 30 TABLETAS",
            "laboratorio": "LABORATORIO DE PRUEBA S.A.",
            "atc": "C09AA02",
        }
        for index in range(1, total + 1)
    ]


def test_manual_update_replaces_the_catalog_with_the_official_source(client: TestClient, monkeypatch: pytest.MonkeyPatch):
    monkeypatch.setattr(source, "download_subset", lambda: official_rows(120))

    response = client.post("/catalog/update")

    assert response.status_code == 200
    assert response.json()["total"] == 120
    assert response.json()["source"] == "official"
    assert names(client, "enalapril")[0] == "Enalapril"
    assert names(client, "losartan") == []


def test_manual_update_keeps_the_catalog_when_the_source_is_unreachable(client: TestClient, monkeypatch: pytest.MonkeyPatch):
    def offline():
        raise OSError("sin conexión")

    monkeypatch.setattr(source, "download_subset", offline)

    response = client.post("/catalog/update")

    assert response.status_code == 503
    assert "INVIMA" in response.json()["detail"]
    assert client.get("/catalog/status").json()["total"] == 8


def test_manual_update_rejects_an_incomplete_download(client: TestClient, monkeypatch: pytest.MonkeyPatch):
    monkeypatch.setattr(source, "download_subset", lambda: official_rows(5))

    response = client.post("/catalog/update")

    assert response.status_code == 502
    assert client.get("/catalog/status").json()["total"] == 8


@pytest.mark.parametrize(
    ("product", "expected"),
    [
        ("LOSARTAN POTASICO 50 MG TABLETAS RECUBIERTAS", "Losartan Potasico"),
        ("ARAMAX ® 5/50 MG CAPSULAS", "Aramax"),
        ("OLBERTAN® H40/12.5MG/TAB", "Olbertan H"),
        ("ESOMED 40 MGCAPSULAS", "Esomed"),
        ("METOCARBAMOL 500 MG + IBUPROFENO 200MG.", "Metocarbamol + Ibuprofeno"),
        ("XIGDUO®XR 5MG/1000MG", "Xigduo XR"),
        ("CARDIK ® 3 160/5/12.5", "Cardik"),
        ("DOLIVIUM® MAX", "Dolivium Max"),
    ],
)
def test_short_name_removes_strength_and_form(product, expected):
    assert source.short_name(product) == expected


def test_build_catalog_rows_groups_ingredients_and_packaging():
    def raw(consecutivo: str, ingredient: str, amount: str, unit: str, role: str = "FABRICANTE") -> dict:
        return {
            "expediente": "20048021",
            "consecutivocum": consecutivo,
            "producto": "CARDIK ®  3 160/5/12.5",
            "titular": "LABORATORIOS LEGRAND S.A.",
            "descripcioncomercial": f"CAJA NUMERO {consecutivo}",
            "atc": "C09DX01",
            "viaadministracion": "ORAL",
            "principioactivo": ingredient,
            "unidadmedida": unit,
            "cantidad": amount,
            "formafarmaceutica": "TABLETA RECUBIERTA",
            "nombrerol": role,
        }

    rows = source.build_catalog_rows(
        [
            raw("41", "VALSARTAN", "160", "MG"),
            raw("41", "AMLODIPINO", "5.0", "mg."),
            raw("41", "AMLODIPINO", "5.0", "mg.", role="IMPORTADOR"),
            # Same product in another package, with the ingredients in a different order.
            raw("42", "AMLODIPINO", "5", "mg"),
            raw("42", "VALSARTAN", "160", "mg"),
        ]
    )

    assert len(rows) == 1
    assert rows[0]["cum"] == "20048021-41"
    assert rows[0]["nombre_comercial"] == "CARDIK ® 3 160/5/12.5"
    assert rows[0]["principio_activo"] == "AMLODIPINO + VALSARTAN"
    assert rows[0]["concentracion"] == "5 mg + 160 mg"


def test_download_subset_queries_the_official_dataset_in_two_steps():
    calls = []

    def fake_fetch(params: dict[str, str]) -> list[dict]:
        calls.append(params)
        if params["$select"] == "expediente":
            return [{"expediente": "111"}]
        return [
            {
                "expediente": "111",
                "consecutivocum": "1",
                "producto": "LOSARTAN 50 MG",
                "titular": "LAB",
                "descripcioncomercial": "CAJA",
                "atc": "C09CA01",
                "viaadministracion": "ORAL",
                "principioactivo": "LOSARTAN POTASICO",
                "unidadmedida": "mg",
                "cantidad": "50",
                "formafarmaceutica": "TABLETA",
            }
        ]

    rows = source.download_subset(fetch_json=fake_fetch, stems=["LOSARTAN"])

    assert [row["cum"] for row in rows] == ["111-1"]
    assert "like '%LOSARTAN%'" in calls[0]["$where"]
    assert "estadocum='Activo'" in calls[0]["$where"]
    assert "expediente in('111')" in calls[1]["$where"]
