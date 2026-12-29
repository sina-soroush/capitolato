from typing import Any

from pydantic_settings import BaseSettings


class Settings(BaseSettings):
    database_url: str = "postgresql://capitolato:capitolato@localhost/capitolato"
    site_url: str = "http://localhost:5173"

    # Any service that speaks the OpenAI API, also one on your own computer.
    # Without it the search still works, but nothing reads documents or answers questions.
    llm_url: str = ""
    llm_key: str = ""
    llm_model: str = ""
    llm_options: dict[str, Any] = {}
    embedding_model: str = ""

    # smtp://user:password@host:port
    smtp_url: str = ""
    mail_from: str = "Capitolato <avvisi@capitolato.example>"

    @property
    def has_model(self) -> bool:
        return bool(self.llm_url and self.llm_model and self.embedding_model)


settings = Settings()
