from datetime import UTC, date, datetime, timedelta
from uuid import uuid4

import pytest
from sqlalchemy import func, select, update

from app import checklist, worker
from app.checklist import TOPICS, day_in, find_quote, has_numbers_of, in_their_words
from app.config import settings
from app.models import Document, Finding, Passage
from app.passages import search
from tests.conftest import NOW
from tests.fakes import RULES, pdf


def nothing(_request=None):
    return {"quote": "", "excerpt": 0, "answer": ""}


def reply(answer, quote, excerpt=1):
    return {"quote": quote, "excerpt": excerpt, "answer": answer}


@pytest.fixture
def upload(client, add, model):
    def upload(content=RULES, name="disciplinare.pdf", tender=None):
        tender = tender or add().id
        address = f"/api/v1/tenders/{tender}/documents"
        return client.post(address, params={"name": name}, content=content)

    return upload


@pytest.fixture
def document(upload, db):
    return db.get(Document, upload().json()["id"])


@pytest.fixture
def read_document(document, db, model):
    model.replies = [nothing] * len(TOPICS)
    assert worker.read_next(db)
    return document


def test_a_new_document_waits_for_the_worker(upload, client):
    response = upload()
    assert response.status_code == 201
    assert response.json() | {"id": "", "tender_id": ""} == {
        "id": "",
        "tender_id": "",
        "name": "disciplinare.pdf",
        "status": "waiting",
        "problem": None,
        "pages": None,
        "findings": [],
        "other_deadline": None,
    }
    file = client.get(f"/api/v1/documents/{response.json()['id']}/file")
    assert file.content == RULES
    assert file.headers["content-type"] == "application/pdf"


def test_only_pdfs_for_a_tender_that_exists(upload):
    assert upload(b"PK\x03\x04 a Word file").status_code == 415
    assert upload(b"%PDF-" + b"0" * 20 * 1024 * 1024).status_code == 413
    assert upload(tender=uuid4()).status_code == 404


def test_without_a_model_there_is_no_upload(upload, monkeypatch):
    monkeypatch.setattr(settings, "llm_url", "")
    assert upload().status_code == 503


def test_the_worker_reads_a_document_and_answers_every_topic(document, db, model, client):
    answers = {
        "Quale fatturato": reply(
            "Almeno 120.000 euro negli ultimi tre anni.",
            "un fatturato globale di almeno 120.000,00 euro\nnegli ultimi tre anni",
        ),
        "È previsto un sopralluogo": reply("È facoltativo.", "Il sopralluogo è facoltativo."),
    }
    model.replies = [
        lambda request: next(
            (a for q, a in answers.items() if q in request["messages"][1]["content"]), nothing()
        )
    ] * len(TOPICS)

    assert worker.read_next(db)
    assert not worker.read_next(db)

    result = client.get(f"/api/v1/documents/{document.id}").json()
    assert (result["status"], result["pages"]) == ("ready", 4)
    assert [finding["topic"] for finding in result["findings"]] == [topic.key for topic in TOPICS]
    found = {f["topic"]: f for f in result["findings"] if f["answer"]}
    assert found == {
        "turnover": {
            "topic": "turnover",
            "answer": "Almeno 120.000 euro negli ultimi tre anni.",
            "page": 2,
            "quote": "un fatturato globale di almeno 120.000,00 euro negli ultimi tre anni.",
        },
        "visit": {
            "topic": "visit",
            "answer": "È facoltativo.",
            "page": 3,
            "quote": "Il sopralluogo è facoltativo.",
        },
    }


def test_the_model_only_sees_passages_that_fit_the_topic(read_document, model):
    turnover = next(r for r in model.requests if "Quale fatturato" in r["messages"][1]["content"])
    [excerpt, question] = turnover["messages"][1]["content"].split("\n\n")
    assert excerpt.startswith("[1] pagina 2, 2.1 FATTURATO")
    assert question.startswith("Domanda: Quale fatturato")
    assert turnover["response_format"]["json_schema"]["strict"] is True


@pytest.mark.parametrize(
    ("answer", "quote"),
    [
        ("Almeno 500.000 euro.", "un fatturato globale di almeno 500.000 euro"),  # Invented.
        ("Almeno 240.000 euro.", "un fatturato globale di almeno 120.000,00 euro"),  # Miscounted.
        ("Almeno 120.000 euro.", "euro"),  # Proves nothing.
    ],
)
def test_an_answer_without_proof_has_no_quote(read_document, db, model, answer, quote):
    turnover = next(topic for topic in TOPICS if topic.key == "turnover")
    model.replies = [reply(answer, quote)]
    finding = checklist.look_up(db, read_document.id, turnover)
    assert (finding.answer, finding.page, finding.quote) == (answer, 2, None)


def test_the_quote_decides_the_page_not_the_model(read_document, db, model):
    guarantee = next(topic for topic in TOPICS if topic.key == "guarantee")
    quote = "una garanzia provvisoria del 2 per cento"
    model.replies = [reply("Il 2 per cento.", quote, excerpt=5)]
    assert checklist.look_up(db, read_document.id, guarantee).page == 3


def test_the_model_is_not_asked_about_what_no_passage_mentions(read_document, db, model):
    payment = next(topic for topic in TOPICS if topic.key == "payment")
    model.requests.clear()
    finding = checklist.look_up(db, read_document.id, payment)
    assert (finding.answer, finding.page, finding.quote) == (None, None, None)
    assert model.requests == []


@pytest.mark.parametrize(
    ("text", "fits"),
    [
        ("Le richieste di chiarimenti vanno inoltrate 8 giorni prima della scadenza.", True),
        ("Termine ultimo per i quesiti: 30/12/2026 12:00", True),
        ("La stazione appaltante può sempre chiedere chiarimenti sull'offerta.", False),
        ("L'offerta deve pervenire entro il 30/12/2026.", False),
    ],
)
def test_a_passage_about_a_day_has_to_name_one(text, fits):
    questions = next(topic for topic in TOPICS if topic.key == "questions")
    assert questions.is_in(Passage(heading="", text=text)) == fits


def test_paid_invoices_for_earlier_work_are_not_about_payment():
    payment = next(topic for topic in TOPICS if topic.key == "payment")
    assert not payment.is_in(Passage(heading="", text="con copia delle fatture\nquietanzate"))
    assert payment.is_in(Passage(heading="", text="entro 30 giorni dalla fattura"))


def test_nonsense_from_the_model_is_no_answer(read_document, db, model):
    turnover = next(topic for topic in TOPICS if topic.key == "turnover")
    model.replies = ["Il fatturato", '{"quote": "Il fatturato']
    finding = checklist.look_up(db, read_document.id, turnover)
    assert (finding.answer, finding.page, finding.quote) == (None, None, None)
    assert model.replies == []


def test_a_quote_is_shown_as_the_document_has_it():
    text = """Prima della stipula del contratto
- l’aggiudicatario dovrà dimostrare di “possere” la qualifica di Cloud Solution Provider;
- e altro ancora."""
    quote = "l'aggiudicatario dovrà dimostrare di possedere la qualifica di Cloud Solution Provider"
    [_, line, _] = text.splitlines()
    assert find_quote(text, quote) == line.removeprefix("- ")


@pytest.mark.parametrize(
    "quote",
    [
        "L'offerta può pervenire entro le ore 13",  # Two words of seven are different.
        "le ore",  # Too short to prove anything.
        "L'offerta deve gare",  # From two places that are far apart.
        "",
    ],
)
def test_what_is_not_in_the_document_is_no_quote(quote):
    text = "L’offerta deve pervenire entro le ore 12 a pena di esclusione dalle gare"
    assert find_quote(text, quote) is None


def test_amounts_in_an_answer_have_to_be_in_the_passage():
    assert has_numbers_of("€ 900.000,00 il 11/01/2027, almeno tre anni", "900.000 €, 2027, 3 anni")
    assert not has_numbers_of("€ 900.000,00 il 11/01/2027", "Almeno 90.000 euro")


@pytest.mark.parametrize(
    ("text", "day"),
    [
        ("entro le ore 12:00 del giorno 11/01/2027.", date(2027, 1, 11)),
        ("entro il 1° Febbraio 2027 alle 13", date(2027, 2, 1)),
        ("ai sensi del d.lgs. 31.13.2023, entro il 9.2.2027", date(2027, 2, 9)),
        ("decreto legislativo 31 marzo 2023, n. 36, entro il 9 febbraio 2027", date(2027, 2, 9)),
        ("entro dieci giorni dal 2027", None),
    ],
)
def test_recognises_a_date(text, day):
    assert day_in(text) == day


def test_notices_when_the_deadline_was_moved(document, db, model, client):
    quote = "L'offerta deve pervenire entro e non oltre le ore 12:00 del giorno 11/01/2027"
    found = reply("L'11 gennaio 2027 alle 12.", quote)
    model.replies = [found, *[nothing] * (len(TOPICS) - 1)]
    assert worker.read_next(db)

    def other_deadline():
        return client.get(f"/api/v1/documents/{document.id}").json()["other_deadline"]

    assert other_deadline() == "2027-01-11"
    document.tender.last_deadline = datetime(2027, 1, 11, 11, tzinfo=UTC)
    db.commit()
    assert other_deadline() is None


def test_a_search_finds_words_and_meaning(read_document, db):
    def headings(question):
        return [one.heading for one in search(db, [read_document.id], question, limit=2)]

    assert headings("Quanto dura il contratto?")[0] == "1.1 DURATA"
    assert "3. GARANZIA PROVVISORIA" in headings("cauzione o garanzia")
    assert search(db, [uuid4()], "Quanto dura il contratto?") == []


def test_a_question_is_also_asked_in_the_words_of_the_documents(model):
    visit = "È previsto un sopralluogo? sopralluogo obbligatorio o facoltativo"
    assert in_their_words("Devo fare un sopralluogo negli uffici?") == visit
    asked = "Quando e come mi paga il comune?"
    assert in_their_words(asked) == f"{asked} fatturazione e pagamenti, rate, fattura"


def test_after_a_change_of_model_words_are_still_found(read_document, db):
    db.execute(update(Passage).values(embedding=[1.0, 0.0]))
    [first, *_] = search(db, [read_document.id], "Quanto dura il contratto?")
    assert first.heading == "1.1 DURATA"


def test_a_file_that_cannot_be_read_says_why(upload, db, client):
    document = upload(pdf("", letterhead="")).json()["id"]
    assert worker.read_next(db)
    result = client.get(f"/api/v1/documents/{document}").json()
    assert (result["status"], result["problem"]) == ("failed", "scanned")


def pass_time(document, db, **time):
    document.touched_at = func.now() - timedelta(**time)
    db.commit()


def test_the_worker_tries_again_later_when_the_model_is_down(document, db, model):
    model.down = True
    for minutes in range(1, worker.ATTEMPTS):
        assert worker.read_next(db)
        assert document.status == "waiting"
        pass_time(document, db, seconds=minutes * 60 - 1)
        assert not worker.read_next(db)
        pass_time(document, db, minutes=minutes)
    assert worker.read_next(db)
    assert (document.status, document.problem) == ("failed", "model")
    pass_time(document, db, days=1)
    assert not worker.read_next(db)


def test_a_document_that_breaks_the_worker_is_not_tried_again(document, db, monkeypatch):
    monkeypatch.setattr(worker, "read_pages", lambda _content: 1 / 0)
    assert worker.read_next(db)
    assert (document.status, document.problem) == ("failed", "broken")
    assert not worker.read_next(db)


def test_a_second_try_continues_where_the_first_stopped(document, db, model):
    def goes_down(_request):
        model.down = True
        return nothing()

    model.replies = [nothing, nothing, goes_down, *[nothing] * len(TOPICS)]
    assert worker.read_next(db)
    assert document.status == "waiting"
    passages = db.scalar(select(func.count(Passage.id)))

    model.down = False
    pass_time(document, db, minutes=1)
    assert worker.read_next(db)
    assert document.status == "ready"
    assert db.scalar(select(func.count()).select_from(Finding)) == len(TOPICS)
    assert db.scalar(select(func.count(Passage.id))) == passages


def test_the_same_file_is_read_only_once(upload, db, model, client):
    first = upload().json()["id"]
    quote = "Il sopralluogo è facoltativo."
    model.replies = [reply("È facoltativo.", quote), *[nothing] * (len(TOPICS) - 1)]
    assert worker.read_next(db)

    second = upload(name="copia.pdf").json()["id"]
    assert worker.read_next(db)  # Without another word from the model.

    first, second = (client.get(f"/api/v1/documents/{id}").json() for id in (first, second))
    assert (second["status"], second["pages"], second["name"]) == ("ready", 4, "copia.pdf")
    assert second["findings"] == first["findings"]
    passages = select(func.count(Passage.id)).group_by(Passage.document_id)
    assert len(set(db.scalars(passages))) == 1


def test_a_document_that_was_left_half_read_is_picked_up(document, db, model):
    document.status = "reading"
    db.commit()
    assert not worker.read_next(db)
    pass_time(document, db, minutes=11)
    model.replies = [nothing] * len(TOPICS)
    assert worker.read_next(db)


def test_documents_disappear_a_month_after_the_deadline(upload, add, db):
    old, recent = add(first_deadline=NOW, last_deadline=NOW - timedelta(days=400)), add()
    upload(tender=old.id)
    kept = upload(tender=recent.id).json()["id"]
    worker.forget_old_documents(db)
    assert [str(id) for id in db.scalars(select(Document.id))] == [kept]


def test_deleting_a_document_deletes_what_was_read(read_document, db, client):
    assert db.scalar(select(func.count(Passage.id))) > 0
    assert client.delete(f"/api/v1/documents/{read_document.id}").status_code == 204
    assert db.scalar(select(func.count(Passage.id))) == 0
    assert client.get(f"/api/v1/documents/{read_document.id}").status_code == 404
