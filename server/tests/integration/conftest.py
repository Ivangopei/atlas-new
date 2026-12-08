"""Integration tests run the real API against a real PostgreSQL database.

They're skipped unless TEST_DATABASE_URL is set. In CI it points at a postgres
service container (see .github/workflows/ci-cd.yml). Locally:

    createdb atlas_test
    TEST_DATABASE_URL=postgresql://user:pw@localhost:5432/atlas_test python -m pytest tests/integration

WARNING: the test database is wiped before every test.
"""

import os

import pytest
from fastapi.testclient import TestClient

from app import main
from app.init_db import init_db

TEST_DATABASE_URL = os.getenv("TEST_DATABASE_URL")

pytestmark = pytest.mark.skipif(not TEST_DATABASE_URL, reason="TEST_DATABASE_URL not set")


@pytest.fixture
def api(monkeypatch):
    if not TEST_DATABASE_URL:
        pytest.skip("TEST_DATABASE_URL not set")
    monkeypatch.setenv("DATABASE_URL", TEST_DATABASE_URL)
    monkeypatch.setenv("JWT_SECRET", "integration-test-secret-integration-test-secret")
    monkeypatch.setenv("SKIP_DB_INIT", "1")
    main.app.dependency_overrides.clear()
    init_db(reset=True)  # fresh schema + seed data for every test

    http = TestClient(main.app)
    token = http.post("/api/auth/login", json={"email": "demo@atlas.test", "password": "AtlasDemo2026!"}).json()["access_token"]
    http.headers["Authorization"] = f"Bearer {token}"
    return http
