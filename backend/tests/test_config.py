import json

import pytest

from app import config


def test_json_fills_the_individual_variables():
    environ = {
        "MEDIVOZ_AI_MODEL": "old",
        config.ENV_NAME: json.dumps(
            {
                "api_token": "a" * 32,
                "provider_api_key": "shared",
                "ai": {"enabled": True, "model": "new", "daily_limit": 200},
                "stt": {"base_url": "https://example.test/v1", "model": "m", "api_key": "own"},
                "agent": {"thinking": "off"},
            }
        ),
    }

    names = config.load(environ)

    assert environ["MEDIVOZ_API_TOKEN"] == "a" * 32
    assert environ["MEDIVOZ_AI_ENABLED"] == "true"
    assert environ["MEDIVOZ_AI_MODEL"] == "new"
    assert environ["MEDIVOZ_AI_DAILY_LIMIT"] == "200"
    assert environ["MEDIVOZ_AI_API_KEY"] == "shared"
    assert environ["MEDIVOZ_STT_API_KEY"] == "own"
    assert environ["MEDIVOZ_AGENT_API_KEY"] == "shared"
    assert "MEDIVOZ_DATABASE_URL" not in environ
    assert "MEDIVOZ_AGENT_THINKING" in names


def test_without_the_variable_nothing_changes():
    environ = {"MEDIVOZ_AI_MODEL": "old"}

    assert config.load(environ) == []
    assert environ == {"MEDIVOZ_AI_MODEL": "old"}


@pytest.mark.parametrize(
    ("raw", "expected"),
    [
        ('{"ai": ', "not valid JSON"),
        ('{"ai": {"modle": "x"}}', "ai.modle"),
        ('{"stt": {"base_url": "opencode.ai"}}', "stt.base_url"),
        ('{"agent": {"daily_limit": -1}}', "agent.daily_limit"),
        ('{"api_token": "short"}', "api_token"),
    ],
)
def test_bad_json_is_rejected_without_showing_values(raw, expected):
    with pytest.raises(config.ConfigError) as error:
        config.load({config.ENV_NAME: raw})

    assert expected in str(error.value)
    assert "short" not in str(error.value) and "opencode.ai" not in str(error.value)


def test_export_round_trips_and_shares_one_key():
    environ = {
        "MEDIVOZ_API_TOKEN": "t" * 20,
        "MEDIVOZ_DATABASE_URL": "sqlite:///local.db",
        "MEDIVOZ_AI_ENABLED": "true",
        "MEDIVOZ_AI_API_KEY": "k",
        "MEDIVOZ_STT_API_KEY": "k",
        "MEDIVOZ_STT_DAILY_LIMIT": "100",
    }

    exported = json.loads(config.export(environ))

    assert exported == {
        "api_token": "t" * 20,
        "provider_api_key": "k",
        "ai": {"enabled": True},
        "stt": {"daily_limit": 100},
    }
    loaded: dict = {config.ENV_NAME: json.dumps(exported)}
    config.load(loaded)
    assert loaded["MEDIVOZ_STT_API_KEY"] == "k" and loaded["MEDIVOZ_AI_ENABLED"] == "true"
