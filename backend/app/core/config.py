from typing import Literal
from zoneinfo import ZoneInfo

from pydantic import PositiveInt, SecretStr, model_validator
from pydantic_settings import BaseSettings, SettingsConfigDict
from sqlalchemy.engine import make_url


class Settings(BaseSettings):
    model_config = SettingsConfigDict(
        env_file=".env", extra="ignore", hide_input_in_errors=True
    )
    app_name: str = "CoachPlan"
    app_env: Literal["production", "development", "test"] = "production"
    seed_admin_username: str = ""
    seed_admin_password: SecretStr = SecretStr("")
    database_url: SecretStr
    jwt_secret_key: SecretStr
    access_token_expire_minutes: PositiveInt = 30
    refresh_token_expire_days: PositiveInt = 7
    frontend_url: str = "http://localhost:3000"
    ml_mode: Literal["module", "api", "mock", "rule_based", "disabled"] = "module"
    ml_service_url: str = ""
    ml_module: str = "ml:recommend"
    ml_adapter: Literal["contract", "aiml_service"] = "contract"
    ml_fallback_to_rules: bool = False
    gym_timezone: str = "Asia/Kolkata"

    @property
    def url(self):
        return make_url(self.database_url.get_secret_value()).set(
            drivername="postgresql+psycopg"
        )

    @property
    def production(self):
        return self.app_env == "production"

    @model_validator(mode="after")
    def validate_config(self):
        ZoneInfo(self.gym_timezone)
        if not self.database_url.get_secret_value().startswith(
            ("postgresql://", "postgresql+psycopg://")
        ):
            raise ValueError("PostgreSQL URL required")
        if len(self.jwt_secret_key.get_secret_value()) < 32:
            raise ValueError("Use a random JWT key of at least 32 characters")
        if self.production:
            if self.seed_admin_password.get_secret_value() or self.seed_admin_username:
                raise ValueError(
                    "Remove development seed credentials before production"
                )
            if self.ml_mode == "mock" or not self.frontend_url.startswith("https://"):
                raise ValueError(
                    "Production requires HTTPS and disables mock recommendations"
                )
            if self.url.query.get("sslmode") not in (
                "require",
                "verify-ca",
                "verify-full",
            ):
                raise ValueError("Require PostgreSQL TLS in production")
            if self.ml_mode == "api" and not self.ml_service_url.startswith("https://"):
                raise ValueError("Use HTTPS for ML")
        return self


settings = Settings()
