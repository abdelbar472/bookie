"""Settings for the standalone catalogue service.

The root ``.env`` is read by default so the existing
``GOOGLE_BOOKS_API_KEY`` keeps working. Environment variables always win.
"""

from pathlib import Path

from pydantic_settings import BaseSettings, SettingsConfigDict

PACKAGE_DIR = Path(__file__).resolve().parent
PROJECT_ROOT = PACKAGE_DIR.parent
ENV_FILES = [
    path
    for path in (PROJECT_ROOT / ".env", PACKAGE_DIR / ".env")
    if path.exists()
]


class Settings(BaseSettings):
    model_config = SettingsConfigDict(
        env_file=[str(path) for path in ENV_FILES],
        env_file_encoding="utf-8",
        env_ignore_empty=True,
        extra="ignore",
        case_sensitive=False,
    )

    # External sources
    GOOGLE_BOOKS_API_KEY: str = ""

    # MongoDB
    MONGODB_URL: str = "mongodb://127.0.0.1:27017"
    MONGODB_DB: str = "bookiev2_catalogue"
    MONGODB_SERVER_SELECTION_TIMEOUT_MS: int = 3000

    # Kafka events published to discovery
    KAFKA_ENABLED: bool = True
    KAFKA_BOOTSTRAP_SERVERS: str = "127.0.0.1:9092"
    KAFKA_TOPIC_PREFIX: str = "catalogue"
    KAFKA_CLIENT_ID: str = "bookiev2-catalogue"

    # gRPC BookService (server) exposed to core and discovery
    GRPC_ENABLED: bool = True
    GRPC_HOST: str = "0.0.0.0"
    GRPC_PORT: int = 50057
    GRPC_MAX_WORKERS: int = 8

    # HTTP
    HTTP_HOST: str = "0.0.0.0"
    HTTP_PORT: int = 8001
    LOG_LEVEL: str = "INFO"
    CORS_ORIGINS: list[str] = [
        "http://localhost:3000",
        "http://127.0.0.1:3000",
        "http://localhost:8080",
        "http://127.0.0.1:8080",
        "https://localhost:8080",
    ]

    # Fetching / pagination
    EXTERNAL_REQUEST_TIMEOUT: float = 10.0
    EXTERNAL_MAX_RESULTS: int = 15
    DEFAULT_SEARCH_LIMIT: int = 20
    MAX_SEARCH_LIMIT: int = 50
    # Set to false only on machines with broken CA bundles / corporate proxies.
    HTTP_VERIFY_SSL: bool = True
    WIKIPEDIA_USER_AGENT: str = "Bookiev2Catalogue/1.0 (standalone catalogue service)"


settings = Settings()
