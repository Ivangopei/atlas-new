"""Tests for ATL-7 (schedule follow-ups)."""

import pytest
from fastapi.testclient import TestClient
from pydantic import ValidationError

from app import main, repositories
from app.routes import followups as followups_route
from app.schemas import FollowUpCreate
from app.security import get_current_user


def test_valid_follow_up():
    f = FollowUpCreate(contact_id=1, subject=" Weekly check-in ", method="call", due_at="2026-12-10T15:00:00Z")
    assert f.subject == "Weekly check-in"
    assert f.due_at.tzinfo is not None


def test_subject_is_required():
    with pytest.raises(ValidationError, match="Subject is required"):
        FollowUpCreate(contact_id=1, subject=" ", method="call", due_at="2026-12-10T15:00:00Z")


def test_unknown_method_is_rejected():
    with pytest.raises(ValidationError):
        FollowUpCreate(contact_id=1, subject="x", method="text", due_at="2026-12-10T15:00:00Z")


def test_due_date_without_timezone_is_rejected():
    with pytest.raises(ValidationError, match="timezone"):
        FollowUpCreate(contact_id=1, subject="x", method="call", due_at="2026-12-10T15:00:00")


def test_garbage_due_date_is_rejected():
    with pytest.raises(ValidationError):
        FollowUpCreate(contact_id=1, subject="x", method="call", due_at="tomorrow")


class FakeConnection:
    def __enter__(self):
        return self

    def __exit__(self, *exc):
        return False


FOLLOW_UP = {"id": 3, "subject": "Weekly check-in", "method": "call", "due_at": "2026-12-10T15:00:00Z",
             "completed_at": None, "contact_id": 1, "contact": "John Smith", "last_contacted_on": None,
             "client_id": 1, "company": "ABC Manufacturing"}


@pytest.fixture
def api(monkeypatch):
    monkeypatch.setenv("SKIP_DB_INIT", "1")
    monkeypatch.setattr(followups_route, "get_connection", lambda: FakeConnection())
    main.app.dependency_overrides[get_current_user] = lambda: {"id": 1, "email": "demo@atlas.test"}
    yield TestClient(main.app)
    main.app.dependency_overrides.clear()


def test_create_follow_up_returns_201(api, monkeypatch):
    monkeypatch.setattr(repositories, "create_follow_up", lambda conn, f: FOLLOW_UP)
    response = api.post("/api/followups", json={"contact_id": 1, "subject": "Weekly check-in",
                                                "method": "call", "due_at": "2026-12-10T15:00:00Z"})
    assert response.status_code == 201


def test_create_follow_up_missing_fields_returns_422(api):
    assert api.post("/api/followups", json={"contact_id": 1, "subject": "x"}).status_code == 422


def test_complete_follow_up(api, monkeypatch):
    monkeypatch.setattr(repositories, "complete_follow_up",
                        lambda conn, follow_up_id: {**FOLLOW_UP, "completed_at": "2026-12-08T10:00:00Z"})
    response = api.post("/api/followups/3/complete")
    assert response.status_code == 200
    assert response.json()["completed_at"] is not None


def test_complete_missing_follow_up_returns_404(api, monkeypatch):
    monkeypatch.setattr(repositories, "complete_follow_up", lambda conn, follow_up_id: None)
    assert api.post("/api/followups/999/complete").status_code == 404
