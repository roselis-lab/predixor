# threat-model-api/app/config.py
from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    """Application settings from environment variables."""

    # Database
    database_url: str = "postgresql+asyncpg://tm_user:tm_password@localhost:5432/threat_model"

    # API
    api_host: str = "0.0.0.0"
    api_port: int = 8000
    debug: bool = False

    # MCP
    mcp_server_name: str = "threat-model"
    mcp_server_version: str = "0.1.0"
    mcp_http_port: int = 8001
    mcp_http_host: str = "0.0.0.0"

    model_config = SettingsConfigDict(env_file=".env", env_file_encoding="utf-8")


settings = Settings()
