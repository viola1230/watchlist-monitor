from pydantic_settings import BaseSettings
from functools import lru_cache


class Settings(BaseSettings):
    database_url: str
    sync_database_url: str
    redis_url: str = "redis://localhost:6379/0"

    polygon_api_key: str = ""
    news_api_key: str = ""
    simfin_api_key: str = ""

    feishu_webhook_url: str = ""
    feishu_app_id: str = ""
    feishu_app_secret: str = ""

    environment: str = "development"
    daily_report_hour: int = 17
    daily_report_minute: int = 30

    class Config:
        env_file = ".env"


@lru_cache
def get_settings() -> Settings:
    return Settings()
