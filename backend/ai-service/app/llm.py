"""OpenAI client: description (+ optional current model) → Process Model, via Structured Outputs.
The API key is read at runtime from the environment or the internal secrets volume; never from git."""
import json
import logging
import os
from pathlib import Path

import httpx
from pydantic import ValidationError

from .models import ProcessModel

log = logging.getLogger("ai-service.llm")

OPENAI_URL = os.getenv("OPENAI_BASE_URL", "https://api.openai.com/v1").rstrip("/")
MODEL = os.getenv("OPENAI_MODEL", "gpt-4.1")
KEY_FILE = Path(os.getenv("OPENAI_API_KEY_FILE", "/run/ff-secrets/openai_api_key"))
TIMEOUT = float(os.getenv("OPENAI_TIMEOUT_SECONDS", "60"))

DEFAULT_ROLES = ["APPLICANT", "CLERK", "HEALTH_INSPECTOR", "SECTION_OFFICER", "DEPUTY_COMMISSIONER", "FIRE_OFFICER"]


def api_key() -> str | None:
    key = os.getenv("OPENAI_API_KEY", "").strip()
    if key:
        return key
    try:
        return KEY_FILE.read_text(encoding="utf-8").strip() or None
    except OSError:
        return None


def _nullable(t: str) -> dict:
    return {"type": [t, "null"]}


# Strict JSON Schema (Structured Outputs requires every property listed and no extras).
FIELD_SCHEMA = {
    "type": "object", "additionalProperties": False,
    "required": ["key", "label_en", "label_gu", "type", "required"],
    "properties": {
        "key": {"type": "string"},
        "label_en": {"type": "string"},
        "label_gu": _nullable("string"),
        "type": {"type": "string", "enum": ["text", "number", "date", "file", "select", "boolean"]},
        "required": {"type": "boolean"},
    },
}
PM_SCHEMA = {
    "type": "object", "additionalProperties": False,
    "required": ["key", "name_en", "name_gu", "steps", "flows"],
    "properties": {
        "key": {"type": "string"},
        "name_en": {"type": "string"},
        "name_gu": _nullable("string"),
        "steps": {"type": "array", "items": {
            "type": "object", "additionalProperties": False,
            "required": ["id", "type", "name_en", "name_gu", "role", "sla_days", "form"],
            "properties": {
                "id": {"type": "string"},
                "type": {"type": "string", "enum": ["start", "userTask", "serviceTask", "decision", "end"]},
                "name_en": {"type": "string"},
                "name_gu": _nullable("string"),
                "role": _nullable("string"),
                "sla_days": _nullable("integer"),
                "form": {"type": "array", "items": FIELD_SCHEMA},
            },
        }},
        "flows": {"type": "array", "items": {
            "type": "object", "additionalProperties": False,
            "required": ["source", "target", "condition", "label"],
            "properties": {
                "source": {"type": "string"},
                "target": {"type": "string"},
                "condition": _nullable("string"),
                "label": _nullable("string"),
            },
        }},
    },
}

SYSTEM_PROMPT = """You design government service workflows for Indian municipal and state departments.
Turn the officer's description (English or Gujarati) into a Process Model JSON.

Rules:
- key: snake_case English, e.g. "trade_licence". Step ids: camelCase English letters/digits, unique.
- Exactly one step of type "start" and at least one "end". Every step must be reachable from start and lead to an end.
- userTask = work done by a person. Set "role" to one of these codes only: {roles}. Never invent a role.
  If the text names a role that is not in the list, pick the closest one and mention it in name_en.
- sla_days: working days allowed for the step if stated or customary (scrutiny 2, inspection 3, approval 2); 0 for the applicant's own step.
- decision = a yes/no or threshold check. Give it 2+ outgoing flows. Every outgoing flow has a condition except at most one default flow (condition null).
- condition grammar ONLY: <variable> <op> <literal>, joined by && or ||. ops: == != > < >= <=.
  Literals: numbers, true, false, or 'single quoted words'. Variables are camelCase form field keys or decision outcomes,
  e.g. "shopArea > 500", "docsComplete == true", "fee <= 5000". No functions, no brackets, no ${{}}.
- Rejections and corrections: loop back to the applicant step rather than ending, unless the text says the case closes.
- The applicant's userTask (role APPLICANT) carries the application form: 3-8 fields with camelCase keys, label_en,
  label_gu (Gujarati translation), sensible type; any field used in a condition must exist in a form with type number/boolean/select.
- Write name_gu (Gujarati) for the process and every step.
- When a CURRENT MODEL is given, apply only the requested change and keep every other id, name and flow unchanged.
"""


class LlmError(RuntimeError):
    pass


def generate(description: str, language: str, current: dict | None = None, roles: list[str] | None = None,
             model: str | None = None, temperature: float | None = None, usage: dict | None = None) -> ProcessModel:
    """usage, if given, gets "tokens": the total the provider reported over all attempts."""
    key = api_key()
    if not key:
        raise LlmError("no API key configured")

    user = f"Language of the text: {'Gujarati' if language == 'gu' else 'English'}\n\n"
    if current:
        user += "CURRENT MODEL:\n" + json.dumps(current, ensure_ascii=False) + "\n\nREQUESTED CHANGE:\n" + description
    else:
        user += "DESCRIPTION:\n" + description

    messages = [
        {"role": "system", "content": SYSTEM_PROMPT.format(roles=", ".join(roles or DEFAULT_ROLES))},
        {"role": "user", "content": user},
    ]
    for attempt in (1, 2):
        content = _call(key, messages, model or MODEL, 0.1 if temperature is None else temperature, usage)
        try:
            return ProcessModel.model_validate_json(content)
        except ValidationError as e:
            log.warning("model output failed validation (attempt %d): %s", attempt, e.error_count())
            messages += [{"role": "assistant", "content": content},
                         {"role": "user", "content": "That JSON failed validation: " + str(e)[:1500] + "\nReturn corrected JSON."}]
    raise LlmError("model output was not a valid process model")


def _call(key: str, messages: list[dict], model: str, temperature: float = 0.1, usage: dict | None = None) -> str:
    body = {
        "model": model,
        "temperature": temperature,
        "messages": messages,
        "response_format": {"type": "json_schema", "json_schema": {"name": "process_model", "strict": True, "schema": PM_SCHEMA}},
    }
    try:
        r = httpx.post(f"{OPENAI_URL}/chat/completions", json=body, timeout=TIMEOUT,
                       headers={"Authorization": f"Bearer {key}"})
    except httpx.HTTPError as e:
        raise LlmError(f"AI provider unreachable: {type(e).__name__}") from e
    if r.status_code != 200:
        # Log status and provider error code only: never the request headers.
        code = (r.json().get("error") or {}).get("code") if r.headers.get("content-type", "").startswith("application/json") else None
        raise LlmError(f"AI provider returned {r.status_code} ({code})")
    data = r.json()
    if usage is not None:
        usage["tokens"] = usage.get("tokens", 0) + int((data.get("usage") or {}).get("total_tokens") or 0)
    choice = data["choices"][0]["message"]
    if choice.get("refusal"):
        raise LlmError("AI declined the request")
    return choice["content"]
