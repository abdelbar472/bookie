"""Single settings object shared by every module of the monolith."""

from pathlib import Path

from pydantic_settings import BaseSettings, SettingsConfigDict

BASE_DIR = Path(__file__).resolve().parent
DATA_DIR = BASE_DIR / "data"
DATA_DIR.mkdir(parents=True, exist_ok=True)
ENV_FILE = BASE_DIR / ".env"


class Settings(BaseSettings):
    model_config = SettingsConfigDict(
        env_file=str(ENV_FILE),
        env_ignore_empty=True,
        extra="ignore",
    )

    # One database for all modules. Tables remain module-owned by naming
    # convention (users, refresh_tokens, user_profiles, follows, ...).
    DATABASE_URL: str = f"sqlite+aiosqlite:///{DATA_DIR / 'bookiev2.db'}"

    # Auth / JWT (owned by the auth module, shared via core.security)
    SECRET_KEY: str = "change_me_in_production"
    ALGORITHM: str = "HS256"
    ACCESS_TOKEN_EXPIRE_MINUTES: int = 30
    REFRESH_TOKEN_EXPIRE_DAYS: int = 7

    # HTTP
    LOG_LEVEL: str = "INFO"
    HTTP_HOST: str = "0.0.0.0"
    HTTP_PORT: int = 8000
    CORS_ORIGINS: list[str] = [
        "http://localhost:3000",
        "http://127.0.0.1:3000",
        "http://localhost:8080",
        "http://127.0.0.1:8080",
        "https://localhost:8080",
    ]

    # Optional adapters for services that are NOT part of this monolith.
    # Disabled by default: the API works standalone. Set
    # EXTERNAL_SERVICES_ENABLED=true when those services are running.
    EXTERNAL_SERVICES_ENABLED: bool = False
    EXTERNAL_GRPC_TIMEOUT: float = 3.0
    BOOK_GRPC_HOST: str = "localhost"
    BOOK_GRPC_PORT: int = 50057

    # Kafka: social interactions are published asynchronously for discovery.
    KAFKA_ENABLED: bool = False
    KAFKA_BOOTSTRAP_SERVERS: str = "127.0.0.1:9092"
    KAFKA_CLIENT_ID: str = "bookiev2-core"
    USER_INTERACTION_TOPIC: str = "core.user.interaction"


settings = Settings()
