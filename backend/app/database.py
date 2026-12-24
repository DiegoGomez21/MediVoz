import os
from collections.abc import Generator
from datetime import datetime, timezone

from fastapi import Header
from sqlalchemy import create_engine, event
from sqlalchemy.engine import Engine
from sqlalchemy.orm import DeclarativeBase, Session, sessionmaker


DEFAULT_DATABASE_URL = "sqlite:///./medivoz.db"


class Base(DeclarativeBase):
    pass


def utc_now() -> datetime:
    return datetime.now(timezone.utc)


def _create_engine(database_url: str) -> Engine:
    connect_args = {"check_same_thread": False} if database_url.startswith("sqlite") else {}
    # A request keeps its connection while it waits for a free thread. With a limit of connections, many phones
    # at once would leave the threads waiting for connections and the connections waiting for threads.
    db_engine = create_engine(database_url, connect_args=connect_args, max_overflow=-1)

    if database_url.startswith("sqlite"):

        @event.listens_for(db_engine, "connect")
        def _enable_sqlite_foreign_keys(dbapi_connection, connection_record):
            cursor = dbapi_connection.cursor()
            cursor.execute("PRAGMA foreign_keys=ON")
            # Reading does not wait for whoever is writing, and the other way round.
            cursor.execute("PRAGMA journal_mode=WAL")
            cursor.execute("PRAGMA synchronous=NORMAL")
            cursor.close()

    return db_engine


DATABASE_URL = os.getenv("MEDIVOZ_DATABASE_URL") or os.getenv("DATABASE_URL", DEFAULT_DATABASE_URL)
engine = _create_engine(DATABASE_URL)
SessionLocal = sessionmaker(autocommit=False, autoflush=False, bind=engine)


def configure_database(database_url: str) -> None:
    global DATABASE_URL, engine, SessionLocal

    DATABASE_URL = database_url
    engine = _create_engine(database_url)
    SessionLocal = sessionmaker(autocommit=False, autoflush=False, bind=engine)


# Columns added after the first release. SQLite cannot alter tables through create_all,
# so existing databases receive them here when the API starts.
ADDED_COLUMNS = {
    "profiles": {
        "birth_date": "DATE",
        "blood_type": "VARCHAR(3)",
        "allergies": "VARCHAR(500)",
        "conditions": "VARCHAR(500)",
        "emergency_name": "VARCHAR(80)",
        "emergency_phone": "VARCHAR(20)",
    },
    "medications": {
        "profile_id": "INTEGER REFERENCES profiles(id)",
        "stock_quantity": "INTEGER NOT NULL DEFAULT 0",
        "critical_stock_quantity": "INTEGER NOT NULL DEFAULT 0",
        "catalog_cum": "VARCHAR(40)",
        "active_ingredient": "VARCHAR(400)",
        "pharmaceutical_form": "VARCHAR(120)",
        "laboratory": "VARCHAR(255)",
        "schedule": "JSON",
    },
    "reminders": {
        "days_of_week": "VARCHAR(20) NOT NULL DEFAULT '1,2,3,4,5,6,7'",
        "dose_quantity": "INTEGER NOT NULL DEFAULT 1",
        "instructions": "VARCHAR(160)",
        "start_date": "DATE",
        "end_date": "DATE",
        "interval_days": "INTEGER",
    },
    "dose_logs": {
        "scheduled_date": "DATE",
        "units_deducted": "INTEGER NOT NULL DEFAULT 0",
        "snooze_count": "INTEGER NOT NULL DEFAULT 0",
    },
    "voice_interactions": {
        "resolved_by": "VARCHAR(10) NOT NULL DEFAULT 'rules'",
    },
}


def ensure_schema_columns() -> None:
    if not DATABASE_URL.startswith("sqlite"):
        return

    with engine.begin() as connection:
        for table, added_columns in ADDED_COLUMNS.items():
            existing = {row[1] for row in connection.exec_driver_sql(f"PRAGMA table_info({table})")}
            if not existing:
                continue
            for column, definition in added_columns.items():
                if column not in existing:
                    connection.exec_driver_sql(f"ALTER TABLE {table} ADD COLUMN {column} {definition}")
        # create_all adds the indexes of new tables only.
        connection.exec_driver_sql("CREATE INDEX IF NOT EXISTS ix_dose_logs_reminder_day ON dose_logs (reminder_id, scheduled_date)")
        # Logs written before doses were tied to a calendar day.
        connection.exec_driver_sql("UPDATE dose_logs SET scheduled_date = date(taken_at, 'localtime') WHERE scheduled_date IS NULL")


def get_db(x_profile_id: int | None = Header(default=None)) -> Generator[Session, None, None]:
    db = SessionLocal()
    # The repositories read it through profiles.repository.current_profile_id.
    db.info["profile_id"] = x_profile_id
    # Nobody, until access.service.require_device says whom this phone can see.
    db.info["access"] = {}
    db.info["only_reads"] = False
    try:
        yield db
    finally:
        db.close()
