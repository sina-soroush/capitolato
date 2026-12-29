"""Finds the passages of a document that answer a question."""

from collections.abc import Sequence
from uuid import UUID

from sqlalchemy import Text, cast, func, select, union_all
from sqlalchemy.dialects.postgresql import TSQUERY
from sqlalchemy.orm import Session

from app import llm
from app.models import Passage

POOL = 30
FIRST = 5  # The smaller, the more a first place counts compared to the places after it.


def search(
    db: Session,
    documents: Sequence[UUID],
    *questions: str,
    limit: int = 5,
    by: Sequence[str] = ("words", "meaning"),
) -> Sequence[Passage]:
    """Ranks by the same words and by a similar meaning, and adds up the places.

    Words find "art. 106" and "ISO 27001", meaning finds "turnover" when the text says "revenue".
    One question can be asked in several ways. Each way gets rankings of its own.
    """
    rankings = []
    if "words" in by:
        rankings += [_by_words(question) for question in questions]
    if "meaning" in by:
        rankings += [_by_meaning(vector) for vector in llm.embed(list(questions))]

    here = Passage.document_id.in_(documents)
    places = union_all(*(ranking.where(here) for ranking in rankings)).subquery()
    score = func.sum(1.0 / (FIRST + places.c.place))
    best = (
        select(places.c.id, score.label("score"))
        .group_by(places.c.id)
        .order_by(score.desc(), places.c.id)
        .limit(limit)
        .subquery()
    )
    return db.scalars(
        select(Passage).join(best, best.c.id == Passage.id).order_by(best.c.score.desc(), best.c.id)
    ).all()


def _by_words(question: str):
    every_word = cast(func.plainto_tsquery("italian", question), Text)
    any_word = cast(func.replace(every_word, "&", "|"), TSQUERY)
    rank = func.ts_rank(Passage.search, any_word, 1)  # 1: long passages count for less.
    return _ranked(rank.desc()).where(Passage.search.op("@@")(any_word))


def _by_meaning(vector: list[float]):
    # Vectors from another model, with another length, cannot be compared.
    same_length = func.vector_dims(Passage.embedding) == len(vector)
    return _ranked(Passage.embedding.cosine_distance(vector)).where(same_length)


def _ranked(order):
    place = func.row_number().over(order_by=(order, Passage.id)).label("place")
    return select(Passage.id, place).order_by(place).limit(POOL)
