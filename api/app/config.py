from pydantic_settings import BaseSettings


class Settings(BaseSettings):
    database_url: str = "postgresql://capitolato:capitolato@localhost/capitolato"


settings = Settings()
