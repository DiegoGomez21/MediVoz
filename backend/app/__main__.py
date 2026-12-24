"""Settings check and export (see app/config.py), and codes for people that no phone has.

    python -m app --invite        list the people
    python -m app --invite 3      print a code that links a phone to person 3 (lasts one day, works once)

The code is for people saved before 0.8.0, or for somebody who lost their only phone. Whoever runs this
already controls the server; check that the phone belongs to that person before giving the code.
"""

import sys
from datetime import timedelta

from pydantic import ValidationError

from app import config


def invite(profile_id: int | None) -> str:
    from app import database, models
    from app.modules.access import service

    database.Base.metadata.create_all(bind=database.engine)
    database.ensure_schema_columns()
    with database.SessionLocal() as db:
        if profile_id is None:
            return "\n".join(f"{profile.id}  {profile.name}" for profile in db.query(models.Profile).order_by(models.Profile.id)) or "No people yet."
        if db.get(models.Profile, profile_id) is None:
            sys.exit(f"There is no person {profile_id}.")
        code, _ = service.create_invite(db, None, profile_id, "caregiver", timedelta(days=1))
        return code


try:
    if "--invite" in sys.argv:
        config.load()
        print(invite(int(sys.argv[2]) if len(sys.argv) > 2 else None))
    elif "--export" in sys.argv:
        with open("medivoz-config.json", "w", encoding="utf-8") as file:
            file.write(config.export())
        print("Written to medivoz-config.json (holds keys: do not share or commit it).")
    else:
        names = config.load()
        print(f"{config.ENV_NAME} is valid. It sets: {', '.join(names)}" if names else f"{config.ENV_NAME} is not set.")
except (config.ConfigError, ValidationError) as exc:
    sys.exit(str(exc) if isinstance(exc, config.ConfigError) else f"Current settings are not valid: {exc.error_count()} problem(s)")
