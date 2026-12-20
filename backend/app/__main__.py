"""Settings check and export: see app/config.py."""

import sys

from pydantic import ValidationError

from app import config

try:
    if "--export" in sys.argv:
        with open("medivoz-config.json", "w", encoding="utf-8") as file:
            file.write(config.export())
        print("Written to medivoz-config.json (holds keys: do not share or commit it).")
    else:
        names = config.load()
        print(f"{config.ENV_NAME} is valid. It sets: {', '.join(names)}" if names else f"{config.ENV_NAME} is not set.")
except (config.ConfigError, ValidationError) as exc:
    sys.exit(str(exc) if isinstance(exc, config.ConfigError) else f"Current settings are not valid: {exc.error_count()} problem(s)")
