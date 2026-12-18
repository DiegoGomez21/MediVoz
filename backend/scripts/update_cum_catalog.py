"""Regenerate backend/app/modules/catalog/data/cum_subset.csv from the official INVIMA CUM dataset.

Usage (from the backend folder):
    python scripts/update_cum_catalog.py
"""

import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from app.modules.catalog import source  # noqa: E402


def main() -> None:
    print(f"Descargando el subconjunto del CUM desde {source.DATASET_PAGE} ...")
    rows = source.download_subset()
    source.save_csv(rows)
    print(f"Listo: {len(rows)} medicamentos guardados en {source.BUNDLED_CSV_PATH}")


if __name__ == "__main__":
    main()
