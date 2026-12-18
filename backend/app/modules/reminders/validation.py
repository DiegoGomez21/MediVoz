"""Field rules shared by reminders and by the medication dosing schedule."""

import re


TIME_OF_DAY_PATTERN = re.compile(r"^([01]\d|2[0-3]):[0-5]\d$")
ALL_DAYS = [1, 2, 3, 4, 5, 6, 7]
MAX_DOSE_QUANTITY = 20


def validate_time_of_day(value: str) -> str:
    cleaned = value.strip()
    if not TIME_OF_DAY_PATTERN.match(cleaned):
        raise ValueError("time_of_day must use HH:MM 24-hour format")
    return cleaned


def validate_days_of_week(value: list[int]) -> list[int]:
    days = sorted(set(value))
    if not days or any(day < 1 or day > 7 for day in days):
        raise ValueError("days_of_week must contain ISO weekdays between 1 (Monday) and 7 (Sunday)")
    return days


def validate_dose_quantity(value: float) -> float:
    if value * 2 != int(value * 2):
        raise ValueError("dose_quantity must be whole or half units")
    return value


def clean_instructions(value: str | None) -> str | None:
    if value is None:
        return value
    return value.strip() or None
