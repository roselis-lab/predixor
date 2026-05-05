# threat-model-api/app/schemas/common.py
from datetime import datetime
from uuid import UUID

from pydantic import ConfigDict


class ORMModel:
    """Mixin for Pydantic models that work with ORM objects."""

    model_config = ConfigDict(from_attributes=True)
