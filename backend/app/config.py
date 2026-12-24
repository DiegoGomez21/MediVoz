"""One JSON environment variable, MEDIVOZ_CONFIG, that holds every server setting.

It is validated at start-up and copied into the individual MEDIVOZ_* variables the modules
already read, so a setting given both ways takes the JSON value.

    python -m app             check MEDIVOZ_CONFIG and list what it sets (never the values)
    python -m app --export    write the current settings as one JSON line to medivoz-config.json
"""

import json
import os
from typing import Literal

from pydantic import BaseModel, ConfigDict, Field, ValidationError

ENV_NAME = "MEDIVOZ_CONFIG"
Effort = Literal["none", "minimal", "low", "medium", "high"]


class _Section(BaseModel):
    # A misspelled key must stop the server instead of being silently ignored.
    model_config = ConfigDict(extra="forbid")


class AiConfig(_Section):
    enabled: bool | None = None
    provider: Literal["anthropic", "openai_compatible"] | None = None
    base_url: str | None = Field(default=None, pattern=r"^https?://")
    model: str | None = Field(default=None, min_length=1)
    api_key: str | None = Field(default=None, min_length=1)
    reasoning_effort: Effort | None = None
    daily_limit: int | None = Field(default=None, ge=0)


class SttConfig(_Section):
    base_url: str | None = Field(default=None, pattern=r"^https?://")
    model: str | None = Field(default=None, min_length=1)
    api_key: str | None = Field(default=None, min_length=1)
    reasoning_effort: Effort | None = None
    daily_limit: int | None = Field(default=None, ge=0)


class AgentConfig(_Section):
    provider: Literal["anthropic", "openai"] | None = None
    base_url: str | None = Field(default=None, pattern=r"^https?://")
    model: str | None = Field(default=None, min_length=1)
    api_key: str | None = Field(default=None, min_length=1)
    effort: Effort | None = None
    thinking: Literal["off", "adaptive"] | None = None
    daily_limit: int | None = Field(default=None, ge=0)


class MediVozConfig(_Section):
    api_token: str | None = Field(default=None, min_length=16)
    database_url: str | None = Field(default=None, min_length=1)
    # Shown on the privacy page, for questions and complaints about personal data.
    contact_email: str | None = Field(default=None, pattern=r"^[^@\s<>\"]+@[^@\s<>\"]+$")
    # Used by ai, stt and agent when they give no api_key of their own.
    provider_api_key: str | None = Field(default=None, min_length=1)
    anthropic_api_key: str | None = Field(default=None, min_length=1)
    ai: AiConfig = AiConfig()
    stt: SttConfig = SttConfig()
    agent: AgentConfig = AgentConfig()


TOP_LEVEL = {
    "api_token": "MEDIVOZ_API_TOKEN",
    "database_url": "MEDIVOZ_DATABASE_URL",
    "contact_email": "MEDIVOZ_CONTACT_EMAIL",
    "anthropic_api_key": "ANTHROPIC_API_KEY",
}
SECTIONS = ("ai", "stt", "agent")


class ConfigError(Exception):
    pass


def parse(raw: str) -> MediVozConfig:
    """Error messages name the field, never its value: the JSON carries keys."""
    try:
        return MediVozConfig.model_validate(json.loads(raw))
    except json.JSONDecodeError as exc:
        raise ConfigError(f"{ENV_NAME} is not valid JSON (line {exc.lineno}, column {exc.colno}): {exc.msg}") from None
    except ValidationError as exc:
        problems = "; ".join(f"{'.'.join(map(str, e['loc'])) or '(root)'}: {e['msg']}" for e in exc.errors())
        raise ConfigError(f"{ENV_NAME} is not valid: {problems}") from None


def to_env(config: MediVozConfig) -> dict[str, str]:
    env = {name: getattr(config, key) for key, name in TOP_LEVEL.items()}
    for section in SECTIONS:
        values = getattr(config, section).model_dump()
        if section != "agent" or values["provider"] != "anthropic":
            values["api_key"] = values["api_key"] or config.provider_api_key
        for key, value in values.items():
            env[f"MEDIVOZ_{section}_{key}".upper()] = value
    return {name: _text(value) for name, value in env.items() if value is not None}


def _text(value) -> str:
    return str(value).lower() if isinstance(value, bool) else str(value)


def load(environ=os.environ) -> list[str]:
    """Copies MEDIVOZ_CONFIG into the individual variables. Returns the names it set."""
    raw = environ.get(ENV_NAME, "").strip()
    if not raw:
        return []
    env = to_env(parse(raw))
    environ.update(env)
    return sorted(env)


def export(environ=os.environ) -> str:
    """The settings in use as one JSON line, ready to paste as MEDIVOZ_CONFIG."""
    config: dict = {key: environ.get(name) for key, name in TOP_LEVEL.items() if key != "database_url"}
    for section, model in (("ai", AiConfig), ("stt", SttConfig), ("agent", AgentConfig)):
        config[section] = {key: environ.get(f"MEDIVOZ_{section}_{key}".upper()) for key in model.model_fields}
    keys = {config[section]["api_key"] for section in SECTIONS} - {None}
    if len(keys) == 1:
        config["provider_api_key"] = keys.pop()
        for section in SECTIONS:
            config[section]["api_key"] = None
    pruned = {
        key: {k: v for k, v in value.items() if v} if isinstance(value, dict) else value
        for key, value in config.items()
        if value
    }
    # Round-trip through the model: it turns "true"/"200" into real values and rejects a bad setting.
    checked = MediVozConfig.model_validate(pruned)
    return checked.model_dump_json(exclude_none=True, exclude_defaults=True)

