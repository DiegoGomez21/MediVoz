"""Daily copy of the SQLite database, on when MEDIVOZ_BACKUP_DIR is set (the Docker image sets /data/backups).

The copies live on the same disk as the database: they save it from a mistake or a damaged file, not from losing
the server. To restore one: stop the API, copy the file over the database, start the API.
"""

import asyncio
import logging
import os
from datetime import date
from pathlib import Path

from app import database

logger = logging.getLogger(__name__)

KEPT_COPIES = 14
CHECK_SECONDS = 6 * 3600


def backup_today(folder: Path) -> Path | None:
    """Makes today's copy if it is missing and deletes the ones that are too old."""
    folder.mkdir(parents=True, exist_ok=True)
    target = folder / f"medivoz-{date.today().isoformat()}.db"
    if target.exists():
        return None
    # A copy cut short must never look like a good one.
    partial = target.with_suffix(".partial")
    partial.unlink(missing_ok=True)
    with database.engine.connect() as connection:
        connection.exec_driver_sql("VACUUM INTO ?", (str(partial),))
    partial.replace(target)
    for old in sorted(folder.glob("medivoz-*.db"))[:-KEPT_COPIES]:
        old.unlink()
    return target


async def keep_backups() -> None:
    folder = os.getenv("MEDIVOZ_BACKUP_DIR")
    if not folder or not database.DATABASE_URL.startswith("sqlite"):
        return
    while True:
        try:
            await asyncio.to_thread(backup_today, Path(folder))
        except Exception:
            logger.exception("Database backup failed")
        await asyncio.sleep(CHECK_SECONDS)
