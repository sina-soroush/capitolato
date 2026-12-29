"""Measures how good the answers are: python -m evals.run search topics questions

Uses the text of real tender documents and the tenders of 29 December 2026. It always is that day
here, so the right answers never change.

What is marked as held_out was added at the end. It must not be used to improve the answers, because
it shows how good they are with something new.
"""

import argparse
import json
import re
import sys
import time
from collections import Counter
from collections.abc import Callable
from datetime import UTC, datetime
from pathlib import Path
from uuid import UUID, uuid5

from alembic import command
from alembic.config import Config
from sqlalchemy import create_engine, insert, make_url, select, text
from sqlalchemy.orm import Session

from app import worker
from app.assistant import Assistant, PageSource, Question, SearchSource, TenderSource
from app.checklist import TOPICS, in_their_words, look_up
from app.config import settings
from app.db import connect
from app.models import Document, Lot, Tender
from app.passages import search

HERE = Path(__file__).parent
RESULTS = HERE / "results.json"
NOW = datetime(2026, 12, 29, 15, tzinfo=UTC)
IDS = UUID("5f0c4d2e-0000-4000-8000-000000000000")
LONGEST = 150  # Words. The assistant is asked for four sentences at most.

DOCUMENTS = json.loads((HERE / "documents.json").read_text())
QUESTIONS = json.loads((HERE / "questions.json").read_text())

NOT_FOUND = (
    r"\bnon (?:ho trovato|l'ho trovato|trovo|risulta|lo so|è possibile (?:determinare|stabilire)"
    r"|(?:è|sono|viene|vengono|c'è|ci sono) (?:\w+ )?(?:indicat|specificat|menzionat|riportat"
    r"|present|disponibil|informazion|trovat|scritt|definit)"
    r"|(?:contiene|contengono|specifica|specificano|indica|indicano|riporta|riportano|menziona"
    r"|menzionano|parla|parlano|dice|dicono|fornisce|forniscono))"
    r"|\bnessuna (?:informazione|indicazione)|\bno information"
    r"|\bnot (?:find|found|stated?|mention|specif|say|contain)"
)
LANGUAGE = {
    "it": re.compile(r"\b(?:il|lo|la|gli|di|che|è|per|una?|sono|del|della|nel|con)\b"),
    "en": re.compile(r"\b(?:the|is|of|and|to|are|in|by|with|must|at|you)\b"),
}


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    parser.add_argument("parts", nargs="*", help=", ".join(PARTS))
    parser.add_argument("--every", type=int, default=1, help="use only every nth question")
    parser.add_argument(
        "--save", action="store_true", help="write results.json, which the website shows"
    )
    parser.add_argument(
        "--at-least", type=float, default=0, help="fail when the search finds fewer pages, like 0.9"
    )
    options = parser.parse_args()
    parts = options.parts or list(PARTS)
    if not settings.embedding_model:
        sys.exit("Set LLM_URL, LLM_MODEL and EMBEDDING_MODEL first.")

    results = json.loads(RESULTS.read_text()) if RESULTS.exists() else {}
    with Session(prepare()) as db:
        documents = load(db)
        for part in parts:
            started = time.monotonic()
            results[part] = {
                "date": datetime.now(UTC).date().isoformat(),
                "model": settings.embedding_model if part == "search" else settings.llm_model,
                **PARTS[part](db, documents, options.every),
                "minutes": round((time.monotonic() - started) / 60, 1),
            }
            if options.save:
                RESULTS.write_text(json.dumps(results, ensure_ascii=False, indent=1) + "\n")
    print(summarise({part: results[part] for part in parts}))
    if "search" in parts and results["search"]["found"]["both"]["among_five"] < options.at_least:
        sys.exit(f"The right page is among the five in less than {options.at_least:.0%}.")


def prepare():
    """An empty database next to the usual one."""
    url = make_url(settings.database_url)
    server = create_engine(url.set(database="postgres"), isolation_level="AUTOCOMMIT")
    with server.connect() as connection:
        connection.execute(text(f'drop database if exists "{url.database}_evals" with (force)'))
        connection.execute(text(f'create database "{url.database}_evals"'))
    url = url.set(database=f"{url.database}_evals")
    settings.database_url = url.render_as_string(hide_password=False)
    command.upgrade(Config("alembic.ini"), "head")
    return connect(settings.database_url)


def load(db: Session) -> dict[str, UUID]:
    for line in (HERE / "tenders.jsonl").read_text().splitlines():
        tender = json.loads(line)
        lots = tender.pop("lots") or []
        db.execute(insert(Tender).values(**tender))
        db.execute(insert(Lot), [{**lot, "tender_id": tender["id"]} for lot in lots])
    documents = {}
    for name, facts in DOCUMENTS.items():
        document = Document(
            id=uuid5(IDS, name),
            tender_id=notice_ids(db)[facts["tender"]],
            name=f"{name}.pdf",
            content=b"",
            sha256="",
        )
        db.add(document)
        worker.index(db, document, (HERE / "documents" / f"{name}.txt").read_text().split("\f"))
        documents[name] = document.id
    return documents


def notice_ids(db: Session) -> dict[str, UUID]:
    return dict(db.execute(select(Tender.publication_number, Tender.id)).all())


def measure_search(db: Session, documents: dict[str, UUID], every: int) -> dict:
    """Is a passage from the right page among the five that the model gets to see?"""
    queries = [
        (documents[name], [f"{topic.question} {topic.words}"], facts["topics"][topic.key]["pages"])
        for name, facts in DOCUMENTS.items()
        for topic in TOPICS
        if facts.get("topics", {}).get(topic.key)
    ]
    queries += [
        (
            documents[one["documents"][0]],
            [one["question"], in_their_words(one["question"])],
            one["pages"],
        )
        for one in QUESTIONS
        if one["about"] == "document"
    ]
    ways = {"words": ["words"], "meaning": ["meaning"], "both": ["words", "meaning"]}
    found = {}
    for way, by in ways.items():
        places = []
        for document, query, right in queries[::every]:
            pages = [one.page for one in search(db, [document], *query, by=by)]
            places.append(next((i for i, page in enumerate(pages) if page in right), None))
            if places[-1] is None:
                show(f"{way}: {query[0]}", "missed", f"pages {pages} instead of {right}")
        found[way] = {
            "first": places.count(0) / len(places),
            "among_five": 1 - places.count(None) / len(places),
        }
    return {"queries": len(queries[::every]), "found": found}


def measure_topics(db: Session, documents: dict[str, UUID], every: int) -> dict:
    cases = [
        (name, topic, facts["topics"][topic.key])
        for name, facts in DOCUMENTS.items()
        if "topics" in facts
        for topic in TOPICS
    ]
    answers = []
    for name, topic, expected in cases[::every]:
        finding = look_up(db, documents[name], topic)
        if finding.answer is None:
            verdict = "right" if expected is None or expected.get("or_nothing") else "missed"
        elif expected is None:
            verdict = "invented"
        else:
            fits = says(finding.answer, expected["has"]) or says(finding.quote, expected["has"])
            verdict = "right" if fits else "wrong"
        answers.append(
            {
                "document": name,
                "held_out": DOCUMENTS[name].get("held_out", False),
                "topic": topic.key,
                "verdict": verdict,
                "answer": finding.answer,
                "expected": expected and expected["answer"],
                "page": finding.page,
                "quote": finding.quote,
                "right_page": finding.page in expected["pages"] if expected else None,
            }
        )
        show(f"{name} {topic.key}", verdict, finding.answer)
    return {"answers": answers}


def measure_questions(db: Session, documents: dict[str, UUID], every: int) -> dict:
    notices = notice_ids(db)
    answers = []
    for one in QUESTIONS[::every]:
        question = Question(
            question=one["question"],
            language=one.get("language", "it"),
            tender=notices[one["tender"]] if "tender" in one else None,
            documents=[documents[name] for name in one.get("documents", [])],
        )
        started = time.monotonic()
        assistant = Assistant(db, NOW, question)
        answer, sources, looked_up = "", [], []
        for event in assistant.answer():
            match event["type"]:
                case "text":
                    answer += event["text"]
                case "restart":
                    answer = ""
                case "looking":
                    looked_up.append(f"{event['tool']} {event['arguments']}")
                case "sources":
                    sources = [s for s in assistant.sources if s in assistant.cited(answer)]
        missing = one.get("missing", False)
        right = says(answer, [NOT_FOUND] if missing else one["has"])
        answers.append(
            {
                "about": one["about"],
                "held_out": one.get("held_out", False),
                "question": one["question"],
                "document": one.get("documents", [None])[0],
                "answer": answer.strip(),
                "expected": one["answer"],
                "right": right,
                "right_source": None if missing else has_source(one, sources, notices),
                "right_language": speaks(answer, one.get("language", "it")),
                "looked_up": looked_up,
                "seconds": round(time.monotonic() - started, 1),
            }
        )
        show(one["question"], "right" if right else "wrong", answer)
        for call in looked_up:
            print(f"{'':8} {call}")
    return {"tenders": len(notices), "answers": answers}


PARTS: dict[str, Callable[[Session, dict[str, UUID], int], dict]] = {
    "search": measure_search,
    "topics": measure_topics,
    "questions": measure_questions,
}


def says(answer: str | None, patterns: list[str]) -> bool:
    """An answer that is much longer than asked for is not an answer, whatever it contains."""
    if not answer or len(answer.split()) > LONGEST:
        return False
    return all(re.search(pattern, plain(answer)) for pattern in patterns)


def plain(answer: str) -> str:
    """Lower case, without source numbers, and 1.234.567,00 as 1234567."""
    answer = re.sub(r"\[[\d, ]+\]", " ", answer.casefold().replace("’", "'"))
    answer = re.sub(r"(?<=\d)[.,](?=\d{3}(?!\d))", "", answer)
    return " ".join(re.sub(r"(?<=\d)[.,]00?(?!\d)", "", answer).split())


def has_source(expected: dict, sources: list, notices: dict[str, UUID]) -> bool:
    tenders = {notices[number] for number in expected.get("tenders", [])}
    return any(
        (isinstance(one, PageSource) and one.page in expected.get("pages", []))
        or (isinstance(one, TenderSource) and one.id in tenders)
        or (isinstance(one, SearchSource) and one.total == expected.get("total"))
        for one in sources
    )


def speaks(answer: str, language: str) -> bool:
    words = {one: len(pattern.findall(answer.casefold())) for one, pattern in LANGUAGE.items()}
    return words[language] >= max(words.values())


def show(what: str, verdict: str, answer: str | None) -> None:
    print(f"{verdict:8} {what}: {' '.join((answer or '-').split())}", flush=True)


def summarise(results: dict) -> str:
    lines = []
    if part := results.get("search"):
        lines += [f"### Finding the right page ({part['queries']} searches, {part['model']})", ""]
        lines += ["| Search by | First | Among five |", "| --- | --- | --- |"]
        for way, found in part["found"].items():
            lines.append(f"| {way} | {found['first']:.0%} | {found['among_five']:.0%} |")
        lines.append("")
    if part := results.get("topics"):
        answers = part["answers"]
        verdicts = Counter(answer["verdict"] for answer in answers)
        given = [answer for answer in answers if answer["answer"]]
        proven = sum(answer["quote"] is not None for answer in given)
        lines += [f"### {len(answers)} topics in the documents ({part['model']})", ""]
        lines += ["| Right | Wrong | Missed | Invented | With a proven quote |"]
        lines += ["| --- | --- | --- | --- | --- |"]
        counts = " | ".join(str(verdicts[v]) for v in ("right", "wrong", "missed", "invented"))
        lines += [f"| {counts} | {proven} of {len(given)} |", ""]
        new = [answer["verdict"] == "right" for answer in answers if answer["held_out"]]
        lines += [f"Held out: {sum(new)} of {len(new)} are right.", ""]
    if part := results.get("questions"):
        lines += [f"### {len(part['answers'])} questions ({part['model']})", ""]
        lines += ["| About | Right | Right source | Right language |", "| --- | --- | --- | --- |"]
        for about in ("document", "tenders", "both", "missing", "planted"):
            some = [answer for answer in part["answers"] if answer["about"] == about]
            sourced = [
                answer["right_source"] for answer in some if answer["right_source"] is not None
            ]
            lines.append(
                f"| {about} | {sum(a['right'] for a in some)} of {len(some)} "
                f"| {sum(sourced)} of {len(sourced)} "
                f"| {sum(a['right_language'] for a in some)} of {len(some)} |"
            )
        seconds = sorted(answer["seconds"] for answer in part["answers"])
        new = [answer["right"] for answer in part["answers"] if answer["held_out"]]
        lines += ["", f"Held out: {sum(new)} of {len(new)} are right."]
        lines += [f"Half of the answers took less than {seconds[len(seconds) // 2]} seconds."]
    return "\n".join(lines)


if __name__ == "__main__":
    main()
