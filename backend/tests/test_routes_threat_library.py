# threat-model-api/tests/test_routes_threat_library.py
"""Tests for threat library routes."""
import pytest
from sqlalchemy.ext.asyncio import AsyncSession, create_async_engine, async_sessionmaker

from fastapi.testclient import TestClient
from httpx import ASGITransport, AsyncClient

from app.main import app
from app.database import Base, get_session
from app.models import Threat, ThreatCase, Control, ObjectType, EdgeSchema


