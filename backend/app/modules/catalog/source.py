"""Official CUM (INVIMA) source: download, normalization and local CSV subset.

The catalog is a local subset of the "Código Único de Medicamentos vigentes"
dataset published by INVIMA in Datos Abiertos Colombia. Only public,
non-clinical identification data is stored.
"""

import csv
import json
import re
import unicodedata
from collections.abc import Callable
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path
from urllib.parse import urlencode
from urllib.request import Request, urlopen


DATASET_ID = "i7cb-raxc"
DATASET_URL = f"https://www.datos.gov.co/resource/{DATASET_ID}.json"
DATASET_PAGE = f"https://www.datos.gov.co/d/{DATASET_ID}"

# Lives inside the module because backend/data/ is ignored by Git (local databases).
BUNDLED_CSV_PATH = Path(__file__).resolve().parent / "data" / "cum_subset.csv"

CSV_FIELDS = [
    "cum",
    "nombre_comercial",
    "principio_activo",
    "concentracion",
    "forma_farmaceutica",
    "via_administracion",
    "presentacion",
    "laboratorio",
    "atc",
]

# Stems of active ingredients of common chronic-use medications. They are matched
# with LIKE against `principioactivo`, so salts and spelling variants are included.
CHRONIC_INGREDIENT_STEMS = [
    "LOSARTAN", "ENALAPRIL", "AMLODIPIN", "HIDROCLOROTIAZIDA", "METOPROLOL", "CARVEDILOL", "VALSARTAN",
    "FUROSEMIDA", "ESPIRONOLACTONA", "METFORMINA", "GLIBENCLAMIDA", "SITAGLIPTINA", "EMPAGLIFLOZINA",
    "INSULINA", "ATORVASTATINA", "ROSUVASTATINA", "LOVASTATINA", "GEMFIBRO", "ACETILSALICILICO",
    "CLOPIDOGREL", "WARFARINA", "LEVOTIROXINA", "OMEPRAZOL", "SALBUTAMOL", "BECLOMETASONA",
    "ACETAMINOFEN", "IBUPROFENO", "NAPROXENO", "ALENDRON", "SERTRALINA", "FLUOXETINA", "TAMSULOSINA",
    "ALOPURINOL", "PREGABALINA",
]

SELECT_FIELDS = (
    "expediente,consecutivocum,producto,titular,descripcioncomercial,atc,viaadministracion,"
    "principioactivo,unidadmedida,cantidad,formafarmaceutica"
)
ACTIVE_FILTER = "estadocum='Activo' AND estadoregistro='Vigente'"
PAGE_SIZE = 50000
EXPEDIENTE_CHUNK = 80

LOWERCASE_WORDS = {"de", "del", "la", "el", "y", "con", "para", "en", "por", "a"}
UNIT_WORDS = {"mg", "ml", "g", "mcg", "kg", "l", "mmol", "meq"}
UPPERCASE_WORDS = {"ui", "mk", "lp", "xr", "sr", "hct", "iv", "im"}

# Words that start the pharmaceutical form inside a commercial name.
FORM_WORDS = {
    "tableta", "tabletas", "tab", "tabs", "capsula", "capsulas", "cap", "caps", "comprimido", "comprimidos",
    "gragea", "grageas", "jarabe", "suspension", "solucion", "gotas", "inyectable", "polvo", "crema", "gel",
    "unguento", "aerosol", "inhalador", "supositorio", "supositorios", "ampolla", "ampollas", "elixir",
    "emulsion", "granulado", "granulos", "sobre", "sobres", "liofilizado", "pluma", "vial", "dosis",
    "equivalente",
}
DOTTED_ABBREVIATION = re.compile(r"(?:[a-z]\.){1,4}[a-z]?")  # S.A., S.A.S.
GLUED_UNIT = re.compile(r"(\d\s*(?:mg|mcg|ml|ui))(?=[a-zA-Z])", re.IGNORECASE)
STRENGTH_TOKEN = re.compile(r"\d[\d.,]*\s*(?:mg|mcg|ml|ui|g|%)?(?![a-zA-Z])", re.IGNORECASE)
STRAY_UNIT = re.compile(r"(?<![a-zA-Z])(?:mg|mcg|ml|ui)(?![a-zA-Z])", re.IGNORECASE)

FetchJson = Callable[[dict[str, str]], list[dict]]


def normalize(text: str) -> str:
    """Lowercase, strip accents and punctuation so search tolerates spelling."""
    decomposed = unicodedata.normalize("NFKD", text.lower())
    without_accents = "".join(char for char in decomposed if not unicodedata.combining(char))
    cleaned = re.sub(r"[^a-z0-9\s]", " ", without_accents)
    return re.sub(r"\s+", " ", cleaned).strip()


def display_text(text: str) -> str:
    """Turn the official upper-case text into readable sentence-style words."""
    words = re.sub(r"\s+", " ", text.replace("®", " ")).strip().split(" ")
    rendered = []
    for index, word in enumerate(words):
        lowered = word.lower()
        if lowered in UPPERCASE_WORDS or DOTTED_ABBREVIATION.fullmatch(lowered):
            rendered.append(lowered.upper())
        elif lowered in UNIT_WORDS or (index > 0 and lowered in LOWERCASE_WORDS):
            rendered.append(lowered)
        else:
            rendered.append(lowered[:1].upper() + lowered[1:])
    return " ".join(rendered)


def short_name(product_name: str) -> str:
    """Name without strength or form, e.g. 'LOSARTAN POTASICO 50 MG TABLETAS' -> 'Losartan Potasico'."""
    # Separate glued tokens such as "H40/12.5MG/TAB" or "40 MGCAPSULAS" before cutting.
    spaced = GLUED_UNIT.sub(lambda match: f"{match.group(1)} ", product_name.replace("®", " "))
    spaced = re.sub(r"([+/])", lambda match: f" {match.group(1)} ", spaced)
    words = []
    for word in spaced.split():
        if normalize(word) in FORM_WORDS:
            break
        words.append(word)
    head = STRENGTH_TOKEN.sub(" ", " ".join(words))
    head = STRAY_UNIT.sub(" ", head)
    head = re.sub(r"(\s*[+/])+\s*(?=[+/])", " ", head)
    head = re.sub(r"\s+", " ", head).strip(" +/.,-(")
    if len(head) < 3:
        head = product_name
    return display_text(head)


def format_unit(unit: str) -> str:
    """The source mixes 'MG', 'mg.' and 'IU'; keep one spelling per unit."""
    cleaned = (unit or "").strip().rstrip(".").lower()
    if cleaned in {"ui", "iu", "u.i"}:
        return "UI"
    return "U" if cleaned == "u" else cleaned


def format_amount(amount: str) -> str:
    try:
        number = float(amount)
    except (TypeError, ValueError):
        return (amount or "").strip()
    return f"{number:g}"


def fetch_official_json(params: dict[str, str]) -> list[dict]:
    request = Request(f"{DATASET_URL}?{urlencode(params)}", headers={"Accept": "application/json", "User-Agent": "MediVoz-CUM/1.0"})
    with urlopen(request, timeout=60) as response:  # noqa: S310 - fixed https URL of the official dataset
        return json.loads(response.read().decode("utf-8"))


def _expedientes_for_stem(stem: str, fetch_json: FetchJson) -> set[str]:
    rows = fetch_json(
        {
            "$select": "expediente",
            "$where": f"{ACTIVE_FILTER} AND upper(principioactivo) like '%{stem}%'",
            "$group": "expediente",
            "$limit": str(PAGE_SIZE),
        }
    )
    return {row["expediente"] for row in rows if row.get("expediente")}


def _rows_for_expedientes(expedientes: list[str], fetch_json: FetchJson) -> list[dict]:
    quoted = ",".join(f"'{expediente}'" for expediente in expedientes)
    return fetch_json(
        {
            "$select": SELECT_FIELDS,
            "$where": f"{ACTIVE_FILTER} AND expediente in({quoted})",
            "$limit": str(PAGE_SIZE),
        }
    )


def build_catalog_rows(raw_rows: list[dict]) -> list[dict]:
    """Group the official rows (one per ingredient and role) into one row per product."""
    presentations: dict[tuple[str, int], dict] = {}
    for raw in raw_rows:
        expediente = (raw.get("expediente") or "").strip()
        consecutivo = (raw.get("consecutivocum") or "").strip()
        product = (raw.get("producto") or "").strip()
        if not expediente or not consecutivo.isdigit() or not product:
            continue

        entry = presentations.setdefault(
            (expediente, int(consecutivo)),
            {
                "cum": f"{expediente}-{int(consecutivo)}",
                "nombre_comercial": re.sub(r"\s+", " ", product),
                "forma_farmaceutica": (raw.get("formafarmaceutica") or "").strip(),
                "via_administracion": (raw.get("viaadministracion") or "").strip(),
                "presentacion": re.sub(r"\s+", " ", (raw.get("descripcioncomercial") or "").strip()),
                "laboratorio": re.sub(r"\s+", " ", (raw.get("titular") or "").strip()),
                "atc": (raw.get("atc") or "").strip(),
                "ingredients": [],
            },
        )
        ingredient = (
            re.sub(r"\s+", " ", (raw.get("principioactivo") or "").strip()),
            f"{format_amount(raw.get('cantidad', ''))} {format_unit(raw.get('unidadmedida', ''))}".strip(),
        )
        if ingredient[0] and ingredient not in entry["ingredients"]:
            entry["ingredients"].append(ingredient)

    # Many CUM codes only differ in packaging; keep one per product, strength, form and holder.
    products: dict[tuple[str, str, str, str], dict] = {}
    for (_expediente, _consecutivo), entry in sorted(presentations.items()):
        # The source lists ingredients in no stable order; sort them so equal products compare equal.
        ingredients = sorted(entry.pop("ingredients"))
        entry["principio_activo"] = " + ".join(name for name, _amount in ingredients)
        entry["concentracion"] = " + ".join(amount for _name, amount in ingredients if amount)
        key = (normalize(entry["nombre_comercial"]), entry["concentracion"], entry["forma_farmaceutica"], entry["laboratorio"])
        products.setdefault(key, entry)

    return sorted(({field: entry[field] for field in CSV_FIELDS} for entry in products.values()), key=lambda row: (row["nombre_comercial"], row["cum"]))


def download_subset(fetch_json: FetchJson = fetch_official_json, stems: list[str] | None = None) -> list[dict]:
    """Download the chronic-use subset from the official INVIMA dataset."""
    stems = stems or CHRONIC_INGREDIENT_STEMS
    with ThreadPoolExecutor(max_workers=6) as pool:
        expedientes = sorted(set().union(*pool.map(lambda stem: _expedientes_for_stem(stem, fetch_json), stems)))
        chunks = [expedientes[index:index + EXPEDIENTE_CHUNK] for index in range(0, len(expedientes), EXPEDIENTE_CHUNK)]
        raw_rows = [row for rows in pool.map(lambda chunk: _rows_for_expedientes(chunk, fetch_json), chunks) for row in rows]
    return build_catalog_rows(raw_rows)


def load_csv(path: Path | None = None) -> list[dict]:
    csv_path = path or BUNDLED_CSV_PATH
    if not csv_path.exists():
        return []
    with csv_path.open(encoding="utf-8", newline="") as handle:
        return list(csv.DictReader(handle))


def save_csv(rows: list[dict], path: Path | None = None) -> None:
    csv_path = path or BUNDLED_CSV_PATH
    csv_path.parent.mkdir(parents=True, exist_ok=True)
    with csv_path.open("w", encoding="utf-8", newline="") as handle:
        writer = csv.DictWriter(handle, fieldnames=CSV_FIELDS)
        writer.writeheader()
        writer.writerows(rows)
