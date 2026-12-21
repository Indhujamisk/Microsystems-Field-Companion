import os
from pathlib import Path
from functools import lru_cache
from pydantic_settings import BaseSettings, SettingsConfigDict


BASE_DIR = Path(__file__).resolve().parent.parent
PROJECT_ROOT = BASE_DIR.parent


class Settings(BaseSettings):
    model_config = SettingsConfigDict(
        env_file=str(BASE_DIR / ".env"),
        env_file_encoding="utf-8",
        extra="ignore",
    )

    DATABASE_URL: str = "postgresql+psycopg://postgres:postgres@localhost:5432/microsystems"
    JWT_SECRET: str = "dev-only-secret-change-in-production-microsystems-2026"
    JWT_ALGORITHM: str = "HS256"
    JWT_EXPIRE_MINUTES: int = 720
    CORS_ORIGINS: str = "http://localhost:5173,http://127.0.0.1:5173"
    DEMO_OTP_CODE: str = "246810"
    UPLOAD_DIR: str = "uploads"
    MAX_UPLOAD_SIZE_MB: int = 8
    OSRM_BASE_URL: str = "https://router.project-osrm.org"
    DEMO_USER_PASSWORD: str = "Demo@2026"
    DATA_CLEANED_DIR: str = str(PROJECT_ROOT / "data" / "cleaned")
    STATUS_RULE_VERSION: str = "prototype-v1"
    MAX_PLANNED_VISITS_PER_OUTLET_PER_MONTH: int = 1

    @property
    def cors_origin_list(self) -> list[str]:
        return [o.strip().rstrip("/") for o in self.CORS_ORIGINS.split(",") if o.strip()]

    @property
    def upload_path(self) -> Path:
        p = Path(self.UPLOAD_DIR)
        if not p.is_absolute():
            p = BASE_DIR / p
        p.mkdir(parents=True, exist_ok=True)
        return p

    @property
    def normalized_database_url(self) -> str:
        url = self.DATABASE_URL.strip()
        # Support Neon / Render postgres:// or postgresql:// URLs by selecting psycopg driver
        if url.startswith("postgres://"):
            return "postgresql+psycopg://" + url[len("postgres://"):]
        if url.startswith("postgresql://") and "+psycopg" not in url:
            return "postgresql+psycopg://" + url[len("postgresql://"):]
        return url


@lru_cache
def get_settings() -> Settings:
    return Settings()


def ensure_upload_dir() -> Path:
    return get_settings().upload_path
