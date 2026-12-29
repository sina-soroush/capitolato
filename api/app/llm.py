"""The only module that talks to a language model."""

import logging
from collections.abc import Iterator
from functools import cache
from itertools import batched
from typing import Any

from openai import OpenAI
from openai.types.chat import ChatCompletionChunk
from pydantic import BaseModel, ValidationError

from app.config import settings

log = logging.getLogger(__name__)

Message = dict[str, Any]


@cache
def _client() -> OpenAI:
    return OpenAI(base_url=settings.llm_url, api_key=settings.llm_key or "none", timeout=300)


def embed(texts: list[str]) -> list[list[float]]:
    vectors = []
    for batch in batched(texts, 32, strict=False):
        answer = _client().embeddings.create(model=settings.embedding_model, input=list(batch))
        vectors += [item.embedding for item in answer.data]
    return vectors


def fill_in[Form: BaseModel](form: type[Form], messages: list[Message]) -> Form | None:
    """Has the model fill in a form instead of writing freely. None when it fails twice."""
    schema = {"name": form.__name__, "schema": form.model_json_schema(), "strict": True}
    for _ in range(2):
        answer = _client().chat.completions.create(
            model=settings.llm_model,
            messages=messages,
            response_format={"type": "json_schema", "json_schema": schema},
            **settings.llm_options,
        )
        try:
            return form.model_validate_json(answer.choices[0].message.content or "")
        except ValidationError as error:
            log.warning("The model did not fill in the form: %s", error)
    return None


def write(messages: list[Message], tools: list[dict] | None) -> Iterator[ChatCompletionChunk]:
    options = {"tools": tools} if tools else {}
    yield from _client().chat.completions.create(
        model=settings.llm_model,
        messages=messages,
        stream=True,
        **options,
        **settings.llm_options,
    )
