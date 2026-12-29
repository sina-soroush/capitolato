import smtplib
import ssl
from email.message import EmailMessage
from email.utils import formatdate, make_msgid
from urllib.parse import unquote, urlsplit

from app.config import settings


def send(to: str, subject: str, text: str, headers: dict[str, str] | None = None) -> None:
    message = EmailMessage()
    message["From"] = settings.mail_from
    message["To"] = to
    message["Subject"] = subject
    message["Date"] = formatdate()
    message["Message-ID"] = make_msgid(domain="capitolato")
    message["Auto-Submitted"] = "auto-generated"  # Keeps "out of office" replies away.
    for name, value in (headers or {}).items():
        message[name] = value
    message.set_content(text)

    address = urlsplit(settings.smtp_url)
    connection = smtplib.SMTP_SSL if address.scheme == "smtps" else smtplib.SMTP
    with connection(address.hostname or "", address.port or 0, timeout=20) as server:
        if address.username:
            if address.scheme != "smtps":
                server.starttls(context=ssl.create_default_context())
            server.login(unquote(address.username), unquote(address.password or ""))
        server.send_message(message)
