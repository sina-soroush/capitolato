import pytest

from app.reading import PASSAGE, Unreadable, read_pages, split
from tests.fakes import RULES, pdf


@pytest.fixture(scope="module")
def excerpts():
    return split(read_pages(RULES))


def test_every_clause_keeps_its_page_and_heading(excerpts):
    assert [(one.page, one.heading) for one in excerpts] == [
        (1, ""),
        (2, "1. OGGETTO DELL'APPALTO"),
        (2, "1.1 DURATA"),
        (2, "2.1 FATTURATO"),
        (3, "3. GARANZIA PROVVISORIA"),
        (3, "4. SOPRALLUOGO"),
        (4, "12. TERMINE"),
    ]
    assert excerpts[3].text.startswith("Il concorrente deve avere un fatturato globale")


def test_letterhead_page_numbers_and_contents_are_left_out(excerpts):
    everything = "\n".join(one.text for one in excerpts)
    assert "Servizio Gare" not in everything
    assert "Pag." not in everything
    assert "...." not in everything


def test_a_clause_goes_on_over_the_page():
    first, second = split(["7. PENALI\nPer ogni giorno di ritardo", "si applicano 50 euro."])
    assert (first.page, second.page) == (1, 2)
    assert first.heading == second.heading == "7. PENALI"


def test_a_heading_glued_to_its_number_becomes_a_word():
    [visit] = split(["11.SOPRALLUOGO\nIl sopralluogo non è previsto."])
    assert visit.heading == "11. SOPRALLUOGO"


def test_long_clauses_are_cut_at_a_sentence():
    text = "\n".join(f"Obbligo numero {n} di chi vince questa gara d'appalto." for n in range(60))
    pieces = split([text])
    assert len(pieces) > 2
    assert all(len(one.text) <= PASSAGE * 1.3 + 60 for one in pieces)
    assert all(one.text.endswith(".") for one in pieces)
    assert "\n".join(one.text for one in pieces) == text


@pytest.mark.parametrize(
    "line",
    [
        "1) indicazione del referente",
        "1 Fornitura di risorse € 994.953,00",
        "Roma, 12 dicembre 2026",
        "2. Il concorrente presenta la domanda;",
        "3.500 Utenti attivi.",
    ],
)
def test_lines_that_are_not_headings(line):
    assert split([line])[0].heading == ""


@pytest.mark.parametrize(
    ("content", "reason"),
    [
        (b"%PDF-1.7 nothing", "broken"),
        (pdf("Un testo " * 40, password="secret"), "locked"),
        (pdf("", letterhead=""), "scanned"),
    ],
)
def test_files_that_cannot_be_read(content, reason):
    with pytest.raises(Unreadable, match=reason):
        read_pages(content)
