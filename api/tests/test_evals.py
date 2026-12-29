"""The evaluation is only worth something when it recognises right and wrong answers."""

import pytest

from evals.run import DOCUMENTS, NOT_FOUND, QUESTIONS, plain, says, speaks

TOPICS = [
    (name, key, topic)
    for name, facts in DOCUMENTS.items()
    for key, topic in facts.get("topics", {}).items()
    if topic
]
ANSWERED = [one for one in QUESTIONS if "has" in one]
REFUSALS = [
    "Non ho trovato questa informazione nei documenti.",
    "Il disciplinare non specifica questo punto.",
    "La risposta non è indicata nel bando.",
    "I did not find the answer in the document.",
    "The documents do not mention it.",
]


@pytest.mark.parametrize("one", ANSWERED, ids=lambda one: one["question"])
def test_the_right_answer_passes_and_a_refusal_does_not(one):
    assert says(one["answer"], one["has"])
    assert not any(says(refusal, one["has"]) for refusal in REFUSALS)


@pytest.mark.parametrize(("name", "key", "topic"), TOPICS, ids=lambda one: str(one)[:20])
def test_the_right_answers_to_the_topics_pass(name, key, topic):
    assert says(topic["answer"], topic["has"])


@pytest.mark.parametrize("refusal", REFUSALS)
def test_recognises_a_refusal(refusal):
    assert says(refusal, [NOT_FOUND])


@pytest.mark.parametrize(
    "answer",
    [
        "No, il sopralluogo non è previsto.",
        "Non può essere affidata in subappalto l'intera esecuzione.",
        "Almeno 300.000 euro negli ultimi tre anni.",
        "The contract lasts four years and can not be renewed.",
    ],
)
def test_an_answer_is_not_a_refusal(answer):
    assert not says(answer, [NOT_FOUND])


def test_numbers_are_compared_without_their_punctuation():
    assert plain("**€ 1.234.567,00** [2], il 99,5% [1, 3]") == "**€ 1234567** , il 99,5%"


def test_recognises_the_language():
    assert speaks("Il contratto dura 24 mesi e può essere prorogato.", "it")
    assert not speaks("The contract lasts 24 months.", "it")
    assert speaks("39.", "it")
