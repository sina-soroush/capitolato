import asyncio
import json
from contextlib import nullcontext

import pytest
from fastapi.testclient import TestClient
from mcp import Client

from app import mcp_server
from app.main import app


@pytest.fixture
def use(engine, db, monkeypatch):
    """Uses a tool like an MCP client does."""
    monkeypatch.setattr(mcp_server, "Session", lambda _engine: nullcontext(db))

    def use(tool, **arguments):
        async def talk():
            async with Client(mcp_server.server) as client:
                return await client.call_tool(tool, arguments)

        return asyncio.run(talk())

    return use


def test_searches_and_reads_tenders(use, add):
    wanted = add(title="Portale", regions=["ITI4"], days=2000, description="Un sito nuovo.")
    add(regions=["ITC1"], days=2000)

    found = use("search_tenders", region="Lazio").structured_content

    assert (found["total"], found["url"]) == (1, "http://localhost:5173/?region=ITI4")
    assert found["tenders"][0]["title"] == "Portale"
    facts = use("read_tender", id=str(wanted.id)).structured_content
    assert facts["result"]["description"] == "Un sito nuovo."


def test_explains_a_wrong_argument(use):
    answer = use("search_tenders", region="Narnia")
    assert answer.is_error
    assert "Valle d'Aosta" in answer.content[0].text


def test_answers_over_http():
    request = {"jsonrpc": "2.0", "id": 1, "method": "tools/list", "params": {}}
    headers = {"Accept": "application/json, text/event-stream"}
    with TestClient(app, base_url="http://localhost:8000") as client:
        answer = client.post("/mcp", json=request, headers=headers)
        stranger = client.post("/mcp", json=request, headers={**headers, "Host": "evil.example"})
    tools = {tool["name"]: tool for tool in json.loads(answer.text)["result"]["tools"]}
    assert set(tools) == {"search_tenders", "read_tender"}
    assert tools["search_tenders"]["annotations"] == {"readOnlyHint": True}
    assert stranger.status_code == 421
