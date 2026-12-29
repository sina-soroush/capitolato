import json
from uuid import uuid4

import pytest

from app import worker
from app.assistant import REMINDER, RULES
from app.checklist import TOPICS
from app.models import Document
from tests.fakes import RULES as RULES_PDF
from tests.fakes import call


@pytest.fixture
def ask(client, model):
    def ask(question="Quante gare ci sono?", **more):
        response = client.post("/api/v1/ask", json={"question": question, **more})
        assert response.status_code == 200
        return [json.loads(line) for line in response.text.splitlines()]

    return ask


@pytest.fixture
def document(client, add, model, db):
    address = f"/api/v1/tenders/{add().id}/documents?name=disciplinare.pdf"
    id = client.post(address, content=RULES_PDF).json()["id"]
    model.replies = [{"quote": "", "excerpt": 0, "answer": ""}] * len(TOPICS)
    worker.read_next(db)
    model.requests.clear()
    return db.get(Document, id)


def text(events):
    pieces = []
    for event in events:
        if event["type"] == "text":
            pieces.append(event["text"])
        elif event["type"] == "restart":
            pieces.clear()
    return "".join(pieces)


def results(model):
    messages = model.requests[-1]["messages"]
    return [m["content"].split(REMINDER[:20])[0] for m in messages if m["role"] == "tool"]


def test_looks_it_up_and_names_the_sources_it_used(ask, add, model):
    add(title="Portale", regions=["ITI4"], value=300_000, days=5)
    library = add(title="Biblioteca", regions=["ITI4"], value=700_000, days=9, buyer="ACI")
    add(regions=["ITC1"])
    model.replies = [
        call("search_tenders", region="Lazio"),
        "Nel Lazio ci sono 2 gare [1]. La più grande è Biblioteca [3].",
    ]

    events = ask("Quante gare ci sono nel Lazio?")

    assert events[0] == {
        "type": "looking",
        "tool": "search_tenders",
        "arguments": '{"region": "Lazio"}',
    }
    assert text(events) == "Nel Lazio ci sono 2 gare [1]. La più grande è Biblioteca [3]."
    assert events[-1] == {
        "type": "sources",
        "sources": [
            {"kind": "search", "number": 1, "total": 2, "address": "/?region=ITI4"},
            {
                "kind": "tender",
                "number": 3,
                "id": str(library.id),
                "title": "Biblioteca",
                "buyer": "ACI",
            },
        ],
    }
    [result] = results(model)
    assert result.startswith(
        "[1] 2 open tenders, together 1,000,000 EUR.\nThe next to close comes first:\n[2] Portale. "
    )
    assert "Lazio. Value: 700,000.00 EUR. Closes: Thursday 07 January 2027 at 16:00" in result


def test_counts_per_group(ask, add, model):
    add(kind="support", value=200_000)
    add(kind="support", value=100_000)
    add(kind="data", value=50_000)
    # The model names a kind, but then there would be nothing to compare.
    model.replies = [call("search_tenders", count_by="kind", kind="data"), "Assistenza [1]."]
    ask()
    assert results(model) == [
        "[1] 3 open tenders, together 350,000 EUR.\n"
        "support: 2 tenders, 300,000 EUR\n"
        "data: 1 tenders, 50,000 EUR"
    ]


@pytest.mark.parametrize(
    ("words", "result"),
    [
        ("gare Consip", "[1] 1 open tenders, together 100,000 EUR.\nThe next to close"),
        ("digital twin platform", "[1] 1 open tenders, together 100,000 EUR.\nNo open tender has"),
        ("cobol", "[1] 0 open tenders, together 0 EUR."),
        ("cobol mainframe", "[1] 0 open tenders, together 0 EUR.\nNo open tender has all"),
        ("bandi", "[1] 3 open tenders"),
    ],
)
def test_words_that_no_notice_has_do_not_spoil_a_search(ask, add, model, words, result):
    add(official_title="FORNITURA DI SERVER", buyer="Consip SPA")
    add(official_title="PIATTAFORMA DI DIGITAL TWIN", buyer="CDP")
    add(official_title="SOFTWARE COLLABORATION PLATFORM", buyer="RAI")
    model.replies = [call("search_tenders", words=words), "Ecco."]
    ask()
    assert results(model)[0].startswith(result)


def test_the_tender_on_the_screen_is_read_at_once(ask, add, model):
    tender = add(
        description="Un sito nuovo.", lots=[{"title": "Sito", "value": 1}, {"title": "App"}]
    )
    model.replies = ["Si tratta di un sito [1]."]
    events = ask("Di che cosa si tratta?", tender=str(tender.id))
    [result] = results(model)
    assert result.startswith("[1] Sviluppo del portale dei servizi. Published by Comune di Pavia.")
    assert result.endswith(
        "Lot 1: Sito, 1.00 EUR\nLot 2: App, not stated\nDescription: Un sito nuovo."
    )
    assert events[-1]["sources"][0]["id"] == str(tender.id)


def test_an_uploaded_document_is_searched_at_once(ask, document, model):
    model.replies = ["Dura 24 mesi [1]."]
    events = ask("Quanto dura il contratto?", documents=[str(document.id)])
    assert results(model)[0].startswith("[1] disciplinare.pdf, page 2, 1.1 DURATA\nIl contratto")
    source = events[-1]["sources"][0]
    assert (source["kind"], source["page"], source["name"]) == ("page", 2, "disciplinare.pdf")
    tools = [tool["function"]["name"] for tool in model.requests[0]["tools"]]
    assert tools == ["search_tenders", "read_tender", "search_documents"]


def test_a_document_that_is_gone_is_ignored(ask, model):
    model.replies = ["Non lo so."] * 2
    assert text(ask("Quanto dura?", documents=[str(uuid4())])) == "Non lo so."
    assert len(model.requests[0]["tools"]) == 2


@pytest.mark.parametrize(
    ("wrong", "problem"),
    [
        (call("search_tenders", region="Narnia"), "This did not work: 1 validation error"),
        (call("drop_tables"), "This did not work: 'drop_tables'"),
        (call("read_tender", id=str(uuid4())), "There is no such tender."),
    ],
)
def test_the_model_hears_what_went_wrong(ask, model, wrong, problem):
    model.replies = [wrong, "Non l'ho trovato."]
    assert text(ask()) == "Non l'ho trovato."
    assert results(model)[0].startswith(problem)


def test_stops_looking_things_up_at_some_point(ask, add, model):
    model.replies = [call("search_tenders", words="cloud")] * 4 + ["Non l'ho trovato."]
    events = ask()
    assert [event["type"] for event in events].count("looking") == 4
    assert "tools" not in model.requests[-1]
    assert text(events) == "Non l'ho trovato."


def test_text_before_a_search_is_taken_back(ask, add, model):
    both = [{"content": "Cerco subito. "}, {"tool_calls": call("search_tenders")}]
    model.replies = [both, "Ce n'è una [1]."]
    add()
    events = ask()
    assert {"type": "restart"} in events
    assert text(events) == "Ce n'è una [1]."


def test_answers_in_the_language_of_the_website(ask, add, model):
    add()
    model.replies = [call("search_tenders"), "One [1]."]
    ask("How many are there?", language="en")
    [system, *_, result] = model.requests[-1]["messages"]
    assert "in English" in system["content"]
    assert result["content"].endswith("Answer in English: How many are there?")


def test_an_answer_from_memory_does_not_count(ask, add, model):
    add()
    model.replies = ["Ne ricordo dieci.", call("search_tenders"), "Ce n'è una [1]."]
    events = ask()
    assert text(events) == "Ce n'è una [1]."
    assert model.requests[1]["messages"][-1]["content"] == "Look it up with the tools first."


def test_remembers_the_conversation_without_the_old_numbers(ask, model):
    model.replies = ["Sì."] * 2
    ask("E in Piemonte?", history=[{"question": "Quante nel Lazio?", "answer": "Due [1][2, 3]."}])
    [system, *conversation] = model.requests[0]["messages"]
    assert system["content"] == RULES.format(today="Tuesday 29 December 2026", language="Italian")
    assert conversation == [
        {"role": "user", "content": "Quante nel Lazio?"},
        {"role": "assistant", "content": "Due ."},
        {"role": "user", "content": "E in Piemonte?"},
    ]


def test_says_so_when_the_model_is_down(ask, model):
    model.down = True
    assert ask() == [{"type": "problem"}]


def test_without_a_model_there_are_no_answers(client):
    assert client.post("/api/v1/ask", json={"question": "Quante gare?"}).status_code == 503


def test_an_hour_has_a_limit(client, model):
    model.down = True
    codes = {
        client.post("/api/v1/ask", json={"question": "Quante?"}).status_code for _ in range(61)
    }
    assert codes == {200, 429}
