"""The connection every AI module shares (voice agent, hearing, medical orders, rules fallback): request, headers and daily limit."""

import io
import urllib.error
import uuid
from datetime import date

import httpx

# One open connection for every call: a spoken phrase makes two or three, and opening each took about 0.2 s more.
_http = httpx.Client(limits=httpx.Limits(keepalive_expiry=120))


def take_daily_quota(usage: dict, limit: int, today: date) -> bool:
    if usage["day"] != today:
        usage.update(day=today, count=0)
    if usage["count"] >= limit:
        return False
    usage["count"] += 1
    return True


def openai_headers(api_key: str | None) -> dict:
    """Headers for an OpenAI-compatible server. MediVoz names itself honestly; OpenCode Go also asks for a session id."""
    headers = {"Content-Type": "application/json", "User-Agent": "MediVoz/1.0", "x-opencode-session": str(uuid.uuid4())}
    if api_key:
        headers["Authorization"] = f"Bearer {api_key}"
    return headers


def post_json(url: str, body: dict, headers: dict, timeout: float, files: dict | None = None) -> dict:
    """The body travels as JSON, or as a form when there are files."""
    if files:
        headers = {name: value for name, value in headers.items() if name != "Content-Type"}  # httpx writes the form's own
        response = _http.post(url, data=body, files=files, headers=headers, timeout=timeout)
    else:
        response = _http.post(url, json=body, headers=headers, timeout=timeout)
    if response.is_error:
        raise urllib.error.HTTPError(url, response.status_code, response.reason_phrase, response.headers, io.BytesIO(response.content))
    return response.json()
