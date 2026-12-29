"""Stand-ins for what the tests must not depend on: a language model and a real PDF."""

import json
import re
from collections.abc import Callable
from zlib import crc32

import httpx2
from fpdf import FPDF
from openai import OpenAI


class FakeModel:
    """Answers the real OpenAI client over a pretend connection.

    Texts with the same words get similar vectors. Replies are given in the order of the list:
    a dict fills in a form, a string is written out, and call() asks for a tool.
    """

    def __init__(self) -> None:
        self.replies: list[dict | str | list | Callable[[dict], dict]] = []
        self.requests: list[dict] = []
        self.down = False

    def client(self) -> OpenAI:
        connection = httpx2.Client(transport=httpx2.MockTransport(self._respond))
        return OpenAI(
            base_url="http://model/v1", api_key="none", http_client=connection, max_retries=0
        )

    def _respond(self, request: httpx2.Request) -> httpx2.Response:
        if self.down:
            return httpx2.Response(503, json={"error": {"message": "overloaded"}})
        body = json.loads(request.content)
        if request.url.path.endswith("/embeddings"):
            data = [
                {"object": "embedding", "index": i, "embedding": vector(text)}
                for i, text in enumerate(body["input"])
            ]
            return httpx2.Response(200, json={"object": "list", "data": data, "model": "fake"})

        self.requests.append(body)
        reply = self.replies.pop(0)
        if callable(reply):
            reply = reply(body)
        if body.get("stream"):
            return httpx2.Response(
                200, text=_stream(reply), headers={"content-type": "text/event-stream"}
            )
        content = reply if isinstance(reply, str) else json.dumps(reply)
        choice = {"index": 0, "finish_reason": "stop"}
        choice["message"] = {"role": "assistant", "content": content}
        return httpx2.Response(200, json=_completion("chat.completion", [choice]))


def call(name: str, **arguments) -> list[dict]:
    function = {"name": name, "arguments": json.dumps(arguments)}
    return [{"index": 0, "id": f"call_{name}", "type": "function", "function": function}]


def vector(text: str) -> list[float]:
    values = [0.01] * 64
    for word in re.findall(r"\w{4,}", text.lower()):
        values[crc32(word[:6].encode()) % 64] += 1
    return values


def _stream(reply) -> str:
    if isinstance(reply, str):
        deltas = [{"content": piece} for piece in re.findall(r"\S+\s*", reply)]
    else:
        deltas = reply if "function" not in reply[0] else [{"tool_calls": reply}]
    chunks = [
        _completion("chat.completion.chunk", [{"index": 0, "delta": delta}]) for delta in deltas
    ]
    return "".join(f"data: {json.dumps(chunk)}\n\n" for chunk in chunks) + "data: [DONE]\n\n"


def _completion(kind: str, choices: list[dict]) -> dict:
    return {"id": "1", "object": kind, "created": 0, "model": "fake", "choices": choices}


def pdf(
    *pages: str, letterhead: str = "Comune di Pavia - Servizio Gare", password: str = ""
) -> bytes:
    file = FPDF()
    file.set_font("Helvetica", size=11)
    for number, text in enumerate(pages, 1):
        file.add_page()
        file.multi_cell(0, 6, f"{letterhead}\nPag. {number} di {len(pages)}\n{text}")
    if password:
        file.set_encryption(owner_password="owner", user_password=password)
    return bytes(file.output())


RULES = pdf(
    """Indice
1. OGGETTO DELL'APPALTO ........................................ 2
1.1 DURATA ..................................................... 2
2. REQUISITI ................................................... 2
2.1 FATTURATO .................................................. 2
2.2 ESPERIENZA ................................................. 2
3. GARANZIA PROVVISORIA ........................................ 3
4. SOPRALLUOGO ................................................. 3
5. PENALI ...................................................... 3""",
    """1. OGGETTO DELL'APPALTO
Il Comune affida la gestione del sito internet istituzionale.
1.1 DURATA
Il contratto dura 24 mesi e può essere prorogato per altri 12 mesi.
2.1 FATTURATO
Il concorrente deve avere un fatturato globale di almeno 120.000,00 euro
negli ultimi tre anni.""",
    """3. GARANZIA PROVVISORIA
L'offerta è corredata da una garanzia provvisoria del 2 per cento,
pari a 2.400,00 euro.
4. SOPRALLUOGO
Il sopralluogo è facoltativo.""",
    """12. TERMINE
L'offerta deve pervenire entro e non oltre le ore 12:00 del giorno 11/01/2027.""",
)
