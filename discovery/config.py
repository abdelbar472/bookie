"""Settings for the standalone discovery service.

The shared root ``.env`` is read by default so MongoDB/Qdrant settings stay in
one place. Environment variables always win.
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

    # MongoDB: read the books stored by the catalogue service.
    MONGODB_URL: str = "mongodb://127.0.0.1:27017"
    MONGODB_DB: str = "bookiev2_catalogue"
    MONGODB_SERVER_SELECTION_TIMEOUT_MS: int = 3000

    # Kafka events consumed from catalogue and core
    KAFKA_ENABLED: bool = True
    KAFKA_BOOTSTRAP_SERVERS: str = "127.0.0.1:9092"
    KAFKA_TOPIC_PREFIX: str = "catalogue"
    KAFKA_CONSUMER_GROUP: str = "discovery-indexer"
    USER_INTERACTION_TOPIC: str = "core.user.interaction"

    # gRPC: RecommendationService server + BookService client to catalogue
    GRPC_ENABLED: bool = True
    GRPC_HOST: str = "0.0.0.0"
    GRPC_PORT: int = 50056
    GRPC_MAX_WORKERS: int = 8
    CATALOGUE_GRPC_HOST: str = "localhost"
    CATALOGUE_GRPC_PORT: int = 50057
    CATALOGUE_GRPC_TIMEOUT: float = 3.0

    # Qdrant / embeddings
    QDRANT_URL: str = "http://127.0.0.1:6333"
    QDRANT_API_KEY: str = ""
    QDRANT_BOOKS_COLLECTION: str = "catalogue_books"
    QDRANT_USERS_COLLECTION: str = "catalogue_users"
    EMBEDDING_MODEL: str = "sentence-transformers/paraphrase-multilingual-MiniLM-L12-v2"
    EMBEDDING_DIM: int = 384
    EMBEDDING_BATCH_SIZE: int = 64
    VECTOR_REINDEX_LIMIT: int = 5000

    # RAG answer generation. "auto" uses OpenAI when a key is configured,
    # otherwise it returns grounded extractive context.
    RAG_ANSWER_MODE: str = "auto"
    OPENAI_API_KEY: str = ""
    OPENAI_MODEL: str = "gpt-4o-mini"

    # HTTP
    HTTP_HOST: str = "0.0.0.0"
    HTTP_PORT: int = 8002
    LOG_LEVEL: str = "INFO"
    CORS_ORIGINS: list[str] = [
        "http://localhost:3000",
        "http://127.0.0.1:3000",
        "http://localhost:8080",
        "http://127.0.0.1:8080",
        "https://localhost:8080",
    ]


settings = Settings()
