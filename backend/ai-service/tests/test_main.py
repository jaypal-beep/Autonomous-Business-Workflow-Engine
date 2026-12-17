import json

import httpx
import pytest
from fastapi.testclient import TestClient

from app import llm
from app.main import app
from app.templates import TRADE_LICENCE

client = TestClient(app)


@pytest.fixture
def no_key(monkeypatch):
    monkeypatch.delenv("OPENAI_API_KEY", raising=False)
    monkeypatch.setattr(llm, "KEY_FILE", llm.Path("/nonexistent/key"))


@pytest.fixture
def fake_key(monkeypatch):
    monkeypatch.setenv("OPENAI_API_KEY", "test-not-a-real-key")


def fake_openai(monkeypatch, contents, status=200):
    calls = []

    def post(url, json=None, timeout=None, headers=None):
        calls.append(json)
        content = contents[min(len(calls), len(contents)) - 1]
        return httpx.Response(status, json={"choices": [{"message": {"content": content}}]}
                              if status == 200 else {"error": {"code": "invalid_api_key"}},
                              request=httpx.Request("POST", url))
    monkeypatch.setattr(llm.httpx, "post", post)
    return calls


def test_health(no_key):
    assert client.get("/health").json()["status"] == "UP"


def test_without_key_returns_sample(no_key):
    r = client.post("/v1/generate", json={"description": "Trade licence: apply, scrutiny, inspection, approval"})
    assert r.status_code == 200 and r.json()["source"] == "template"


def test_rejects_short_description(no_key):
    assert client.post("/v1/generate", json={"description": "hi"}).status_code == 422


def test_uses_llm_and_structured_output(fake_key, monkeypatch):
    calls = fake_openai(monkeypatch, [TRADE_LICENCE.model_dump_json()])
    r = client.post("/v1/generate", json={"description": "Trade licence process ...", "language": "gu"})
    assert r.status_code == 200 and r.json()["source"] == "llm"
    sent = calls[0]
    assert sent["response_format"]["json_schema"]["strict"] is True
    assert "Gujarati" in sent["messages"][1]["content"]


def test_retries_once_on_invalid_output(fake_key, monkeypatch):
    calls = fake_openai(monkeypatch, ['{"key": "x"}', TRADE_LICENCE.model_dump_json()])
    assert client.post("/v1/generate", json={"description": "Trade licence ..."}).status_code == 200
    assert len(calls) == 2


def test_refinement_sends_current_model(fake_key, monkeypatch):
    calls = fake_openai(monkeypatch, [TRADE_LICENCE.model_dump_json()])
    r = client.post("/v1/generate", json={"description": "Add fire NOC for shops over 500 sq ft",
                                          "current_model": json.loads(TRADE_LICENCE.model_dump_json())})
    assert r.status_code == 200
    assert "CURRENT MODEL" in calls[0]["messages"][1]["content"]


def test_provider_error_is_502_without_leaking_key(fake_key, monkeypatch):
    fake_openai(monkeypatch, [""], status=401)
    r = client.post("/v1/generate", json={"description": "Trade licence ..."})
    assert r.status_code == 502 and "test-not-a-real-key" not in r.text
