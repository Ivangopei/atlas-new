"""Tests for ATL-6 (manage contacts)."""

import pytest
from fastapi.testclient import TestClient
from pydantic import ValidationError

from app import main, repositories
from app.routes import contacts as contacts_route
from app.schemas import ContactCreate
from app.security import get_current_user


def test_valid_contact_is_trimmed():
    contact = ContactCreate(client_id=1, name=" Linda Park ", role=" Plant Manager ", email="", phone=" ")
    assert contact.name == "Linda Park"
    assert contact.role == "Plant Manager"
    assert contact.email is None
    assert contact.phone is None
    assert contact.is_primary is False


def test_contact_name_is_required():
    with pytest.raises(ValidationError, match="Name is required"):
        ContactCreate(client_id=1, name="  ")


@pytest.mark.parametrize("email", ["linda", "linda@", "linda@company"])
def test_bad_email_is_rejected(email):
    with pytest.raises(ValidationError, match="Email"):
        ContactCreate(client_id=1, name="Linda", email=email)


class FakeConnection:
    def __enter__(self):
        return self

    def __exit__(self, *exc):
        return False


CONTACT = {"id": 9, "name": "Linda Park", "role": "Plant Manager", "email": None, "phone": None,
           "is_primary": True, "last_contacted_on": None, "client_id": 1, "company": "ABC Manufacturing"}


@pytest.fixture
def api(monkeypatch):
    monkeypatch.setenv("SKIP_DB_INIT", "1")
    monkeypatch.setattr(contacts_route, "get_connection", lambda: FakeConnection())
    main.app.dependency_overrides[get_current_user] = lambda: {"id": 1, "email": "demo@atlas.test"}
    yield TestClient(main.app)
    main.app.dependency_overrides.clear()


def test_create_contact_returns_201(api, monkeypatch):
    monkeypatch.setattr(repositories, "create_contact", lambda conn, contact: {**CONTACT, "name": contact.name})
    response = api.post("/api/contacts", json={"client_id": 1, "name": "Linda Park"})
    assert response.status_code == 201
    assert response.json()["name"] == "Linda Park"


def test_create_contact_without_name_returns_422(api):
    assert api.post("/api/contacts", json={"client_id": 1, "name": ""}).status_code == 422


def test_make_primary(api, monkeypatch):
    monkeypatch.setattr(repositories, "make_primary_contact", lambda conn, contact_id: CONTACT)
    response = api.post("/api/contacts/9/primary")
    assert response.status_code == 200
    assert response.json()["is_primary"] is True


def test_make_primary_on_missing_contact_returns_404(api, monkeypatch):
    monkeypatch.setattr(repositories, "make_primary_contact", lambda conn, contact_id: None)
    assert api.post("/api/contacts/999/primary").status_code == 404


def test_mark_contacted(api, monkeypatch):
    monkeypatch.setattr(repositories, "mark_contacted_today",
                        lambda conn, contact_id: {**CONTACT, "last_contacted_on": "2026-12-07"})
    assert api.post("/api/contacts/9/contacted").json()["last_contacted_on"] == "2026-12-07"


def test_mark_contacted_missing_contact_returns_404(api, monkeypatch):
    monkeypatch.setattr(repositories, "mark_contacted_today", lambda conn, contact_id: None)
    assert api.post("/api/contacts/999/contacted").status_code == 404
