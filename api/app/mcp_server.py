"""The tools of the assistant for any MCP client, at /mcp or with python -m app.mcp_server"""

from collections.abc import Callable
from functools import wraps
from inspect import signature
from typing import Any
from urllib.parse import urlsplit

from mcp.server import MCPServer
from mcp.server.transport_security import TransportSecuritySettings
from mcp.types import ToolAnnotations
from sqlalchemy.orm import Session

from app.config import settings
from app.db import engine
from app.desk import Desk
from app.tenders import get_now

server = MCPServer(
    "Capitolato",
    instructions="Open public IT tenders in Italy, from the EU's journal TED. "
    "Values are in euros without VAT, deadlines in Italian time. "
    "Only the original notice is official, so give people the link.",
)


def with_desk(method: Callable) -> Callable:
    """The same tool as a function that opens its own connection to the database."""

    @wraps(method)
    def tool(**arguments: Any) -> Any:
        with Session(engine) as db:
            return method(Desk(db, get_now()), **arguments)

    _, *parameters = signature(method).parameters.values()
    tool.__signature__ = signature(method).replace(parameters=parameters)
    return tool


for method in (Desk.search_tenders, Desk.read_tender):
    server.add_tool(with_desk(method), annotations=ToolAnnotations(read_only_hint=True))

http = server.streamable_http_app(
    stateless_http=True,
    json_response=True,
    # A page that somebody visits must not reach this server through their browser.
    transport_security=TransportSecuritySettings(
        allowed_hosts=["localhost:*", "127.0.0.1:*", urlsplit(settings.site_url).netloc]
    ),
)

if __name__ == "__main__":
    server.run()
