import re
from collections import Counter
from datetime import datetime, timezone
from difflib import SequenceMatcher, get_close_matches

from fastapi import HTTPException, status
from sqlalchemy.orm import Session

from app.modules.catalog import repository, source
from app.modules.catalog.models import CatalogMedication
from app.modules.catalog.schemas import CatalogStatus, CatalogSuggestion


MIN_QUERY_LENGTH = 2
CANDIDATE_LIMIT = 2000
MIN_OFFICIAL_ROWS = 100
NO_DOSE = "Dosis sin anotar"
SOURCE_BUNDLED = "bundled"
SOURCE_OFFICIAL = "official"


def _to_model(row: dict) -> CatalogMedication:
    name = source.short_name(row["nombre_comercial"])
    return CatalogMedication(
        cum=row["cum"],
        product_name=row["nombre_comercial"],
        short_name=name,
        active_ingredient=row["principio_activo"],
        concentration=row["concentracion"],
        pharmaceutical_form=row["forma_farmaceutica"],
        administration_route=row["via_administracion"],
        presentation=row["presentacion"],
        laboratory=row["laboratorio"],
        atc=row["atc"],
        search_text=source.normalize(f"{name} {row['nombre_comercial']} {row['principio_activo']}"),
    )


def _to_suggestion(medication: CatalogMedication) -> CatalogSuggestion:
    form = medication.pharmaceutical_form.capitalize()
    return CatalogSuggestion(
        cum=medication.cum,
        name=medication.short_name,
        product_name=source.display_text(medication.product_name),
        active_ingredient=medication.active_ingredient.capitalize(),
        concentration=medication.concentration,
        pharmaceutical_form=form,
        administration_route=medication.administration_route.capitalize(),
        presentation=medication.presentation.capitalize(),
        laboratory=source.display_text(medication.laboratory),
        dose_label=" · ".join(part for part in (medication.concentration, form) if part),
    )


def seed_if_empty(db: Session) -> None:
    """Load the bundled CUM subset the first time the API starts."""
    if repository.count(db) > 0:
        return
    rows = source.load_csv()
    if rows:
        repository.replace_all(db, [_to_model(row) for row in rows], SOURCE_BUNDLED)


SOLID_FORMS = ("TABLETA", "CAPSULA", "COMPRIMIDO", "GRAGEA")
TO_MILLIGRAMS = {"g": 1000.0, "mcg": 0.001}


def _first_amount(concentration: str) -> float:
    """First strength in milligrams, so 500 mg sorts before 1 g."""
    match = re.search(r"(\d+(?:\.\d+)?)\s*([a-zA-Z]+)?", concentration)
    if not match:
        return 0.0
    return float(match.group(1)) * TO_MILLIGRAMS.get((match.group(2) or "").lower(), 1.0)


def _form_family(pharmaceutical_form: str) -> str:
    return pharmaceutical_form.split(" ")[0] if pharmaceutical_form else ""


def _rank(medication: CatalogMedication, query: str, tokens: list[str]) -> tuple:
    name = source.normalize(medication.short_name)
    if name.startswith(query):
        relevance = 0
    elif any(word.startswith(tokens[0]) for word in name.split()):
        relevance = 1
    else:
        relevance = 2  # Found by active ingredient or by the full commercial name.
    return (
        relevance,
        medication.active_ingredient.count(" + "),
        not medication.pharmaceutical_form.startswith(SOLID_FORMS),
        len(name),
        name,
        _first_amount(medication.concentration),
    )


def _correct_tokens(db: Session, tokens: list[str]) -> list[str]:
    """Replace misspelled words with a close catalog word (e.g. 'lozartan' -> 'losartan').

    Among close words the most frequent one wins, so a generic beats a rare brand.
    """
    frequency = Counter(word for text in repository.list_search_texts(db) for word in set(text.split()) if len(word) >= 4)
    vocabulary = sorted(frequency)
    corrected = []
    for token in tokens:
        close = get_close_matches(token, vocabulary, n=5, cutoff=0.75) if len(token) >= 4 else []
        corrected.append(max(close, key=lambda word: frequency[word]) if close else token)
    return corrected


def search(db: Session, query: str, limit: int = 8) -> list[CatalogSuggestion]:
    normalized = source.normalize(query)
    if len(normalized) < MIN_QUERY_LENGTH:
        return []

    tokens = normalized.split()
    candidates = repository.find_candidates(db, tokens, CANDIDATE_LIMIT)
    if not candidates:
        tokens = _correct_tokens(db, tokens)
        normalized = " ".join(tokens)
        candidates = repository.find_candidates(db, tokens, CANDIDATE_LIMIT)

    # The same product from several laboratories, or with an equivalent coating, is one choice for the patient.
    unique: dict[tuple[str, str, str], CatalogMedication] = {}
    for medication in sorted(candidates, key=lambda item: _rank(item, normalized, tokens)):
        key = (source.normalize(medication.short_name), medication.concentration, _form_family(medication.pharmaceutical_form))
        unique.setdefault(key, medication)
        if len(unique) == limit:
            break
    return [_to_suggestion(medication) for medication in unique.values()]


def presentations(db: Session, name: str) -> tuple[list[CatalogSuggestion], str | None]:
    """The strengths and forms sold under that name, and a similar name when the catalog has none with it."""
    wanted = source.normalize(name)
    found = search(db, name, limit=20)
    words = set(wanted.split())
    exact = [
        item for item in found
        if words <= set(source.normalize(f"{item.name} {item.active_ingredient}").split())
        # "Losartán" alone is not the tablet that also brings hydrochlorothiazide.
        and ("+" not in item.active_ingredient or source.normalize(item.name) == wanted)
    ]
    # The generic before the brands that contain it, and pills before powders and syrups.
    exact = [item for item in exact if source.normalize(item.name).startswith(wanted)] or exact
    exact = [item for item in exact if source.normalize(item.pharmaceutical_form).upper().startswith(SOLID_FORMS)] or exact
    if exact:
        return exact, None
    names = [item.name for item in found]
    return [], next((close for close in names if SequenceMatcher(None, source.normalize(close), wanted).ratio() >= 0.75), None)


def with_strength(options: list[CatalogSuggestion], strength: str, form: str = "") -> list[CatalogSuggestion]:
    """Those with that strength, and with that form if the catalog has it. "50" matches any unit; "50 mg" never matches 50 mcg."""
    text = strength.replace(",", ".")
    has_unit = bool(re.search(r"\d\s*[a-zA-Z]", text))
    wanted = _first_amount(text if has_unit else re.sub(r"[^\d.]", "", text))
    if not wanted:
        return []
    amounts = [(item, _first_amount(item.concentration if has_unit else re.sub(r"[a-zA-Z]", "", item.concentration))) for item in options]
    # The catalog writes "1000.06 mg" where the box says 1000.
    found = [item for item, amount in amounts if abs(amount - wanted) <= wanted * 0.01]
    return [item for item in found if source.normalize(item.pharmaceutical_form).startswith(source.normalize(form))] or found


def medication_details(item: CatalogSuggestion | None, dose: str, form: str) -> dict:
    """Dose and identification of a new medication, from the catalog or as the person said it."""
    if item is not None:
        return {
            "dose_label": item.dose_label[:120], "catalog_cum": item.cum, "active_ingredient": item.active_ingredient[:400],
            "pharmaceutical_form": item.pharmaceutical_form[:120], "laboratory": item.laboratory[:255],
        }
    form = form.capitalize()
    return {"dose_label": " · ".join(part for part in (dose, form) if part) or NO_DOSE, "pharmaceutical_form": form or None}


def _as_utc(moment: datetime) -> datetime:
    # SQLite returns naive datetimes that were stored in UTC.
    return moment if moment.tzinfo else moment.replace(tzinfo=timezone.utc)


def get_status(db: Session) -> CatalogStatus:
    update = repository.last_update(db)
    return CatalogStatus(
        total=repository.count(db),
        source=update.source if update else None,
        updated_at=_as_utc(update.updated_at) if update else None,
        dataset_url=source.DATASET_PAGE,
    )


def update_from_official(db: Session) -> CatalogStatus:
    """Manual update: download the subset again from the official INVIMA dataset."""
    try:
        rows = source.download_subset()
    except (OSError, ValueError) as error:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="No fue posible consultar la fuente oficial del INVIMA. Se conserva el catálogo actual.",
        ) from error

    if len(rows) < MIN_OFFICIAL_ROWS:
        raise HTTPException(
            status_code=status.HTTP_502_BAD_GATEWAY,
            detail="La fuente oficial devolvió un catálogo incompleto. Se conserva el catálogo actual.",
        )

    repository.replace_all(db, [_to_model(row) for row in rows], SOURCE_OFFICIAL)
    return get_status(db)
