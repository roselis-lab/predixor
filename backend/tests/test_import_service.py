# threat-model-api/tests/test_import_service.py
"""Tests for import service."""
import pytest
from sqlalchemy import create_engine
from sqlalchemy.orm import sessionmaker

from app.database import Base
from app.models import Threat, ThreatCase, Control
from app.services.import_service import ImportService


