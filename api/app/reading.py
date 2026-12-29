"""From a PDF to short passages, each with its page and the heading above it."""

import re
from collections import Counter
from dataclasses import dataclass
from itertools import pairwise

import pypdfium2 as pdfium

MAX_PAGES = 300
PASSAGE = 1100  # Characters. Long enough for one clause, short enough to quote from.

NUMBER = r"\d{1,2}(?:\.\d{1,2}){0,4}"
HEADING = re.compile(rf"(?:(?i:art(?:icolo|\.)?)\s*)?{NUMBER}\.?\s*[-–]?\s*[A-ZÀ-Ý][^€;]{{3,120}}")
GLUED = re.compile(r"^([\d.]+)(?=[^\W\d])")
CONTENTS = re.compile(rf".+(?:\.{{4,}}|…{{2,}})\s*\d*|{NUMBER}\.?\s.+\s\d{{1,3}}")
LIST_ITEM = re.compile(r"(?:[-–•▪➢−]|[a-z]{1,2}[.)]|\d{1,2}[.)])\s")


class Unreadable(Exception):
    """A PDF that cannot be read. The reason is one of: broken, locked, scanned, long."""


@dataclass(frozen=True)
class Excerpt:
    page: int
    heading: str
    text: str


def read_pages(content: bytes) -> list[str]:
    try:
        pdf = pdfium.PdfDocument(content)
    except pdfium.PdfiumError as error:
        raise Unreadable("locked" if "password" in str(error).lower() else "broken") from error
    with pdf:
        if len(pdf) > MAX_PAGES:
            raise Unreadable("long")
        pages = [_readable(page.get_textpage().get_text_bounded()) for page in pdf]
    if sum(len(page.strip()) for page in pages) < 100 * len(pages):
        raise Unreadable("scanned")
    return pages


def _readable(text: str) -> str:
    # PDFium has a character of its own for some hyphens, and PostgreSQL cannot save a zero.
    return text.replace("\x02", "-").replace("\x00", "")


def split(pages: list[str]) -> list[Excerpt]:
    excerpts: list[Excerpt] = []
    heading = ""
    for number, lines in enumerate(_without_furniture(pages), 1):
        block: list[str] = []
        for line in lines:
            if _is_heading(line):
                excerpts += _pieces(number, heading, block)
                # "11.SOPRALLUOGO" would be one word for the search.
                heading, block = GLUED.sub(r"\1 ", line), []
            else:
                block.append(line)
        excerpts += _pieces(number, heading, block)
    return excerpts


def _without_furniture(pages: list[str]) -> list[list[str]]:
    """The lines of each page, without the letterhead, the page numbers and the contents."""
    lines = [
        [line for raw in page.splitlines() if (line := " ".join(raw.split()))] for page in pages
    ]
    edges = Counter(shape for page in lines for shape in {_shape(line) for line in _edges(page)})
    furniture = {shape for shape, times in edges.items() if times > max(2, len(pages) / 2)}
    clean = []
    for page in lines:
        edge = set(_edges(page))
        page = [line for line in page if not (line in edge and _shape(line) in furniture)]
        contents = [place for place, line in enumerate(page) if CONTENTS.fullmatch(line)]
        if len(contents) > 7:
            del page[contents[0] : contents[-1] + 1]
        clean.append(page)
    return clean


def _edges(page: list[str]) -> list[str]:
    return page[:6] + page[-4:]


def _shape(line: str) -> str:
    return re.sub(r"\d+", "#", line)


def _is_heading(line: str) -> bool:
    return bool(HEADING.fullmatch(line)) and not line.endswith((",", ".", ":"))


def _pieces(page: int, heading: str, lines: list[str]) -> list[Excerpt]:
    """Cuts a clause that is too long, at the start of a sentence or a list item."""
    pieces: list[list[str]] = [[]]
    size = 0
    for before, line in pairwise(["", *lines]):
        starts = LIST_ITEM.match(line) or before.endswith((".", ";", ":"))
        if size + len(line) > PASSAGE * (1 if starts else 1.3) and size:
            pieces.append([])
            size = 0
        pieces[-1].append(line)
        size += len(line) + 1
    return [Excerpt(page, heading, "\n".join(piece)) for piece in pieces if piece]
