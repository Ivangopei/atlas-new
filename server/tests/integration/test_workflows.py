"""End-to-end checks that the routes, repositories and database work together."""

import os

import pytest
from fastapi.testclient import TestClient

from app import main
from app.db import get_connection
from app.init_db import run_migrations

pytestmark = pytest.mark.skipif(not os.getenv("TEST_DATABASE_URL"), reason="TEST_DATABASE_URL not set")

PDF = b"%PDF-1.4 integration test"


def test_login_with_seeded_demo_user_and_list_clients(api):
    clients = api.get("/api/clients").json()
    assert len(clients) == 8
    abc = next(c for c in clients if c["name"] == "ABC Manufacturing")
    assert abc["programs"] == ["eb3", "h2b"]
    assert abc["primary_contact"] == "John Smith"


def test_wrong_password_against_real_hashes(api):
    response = TestClient(main.app).post("/api/auth/login", json={"email": "demo@atlas.test", "password": "nope"})
    assert response.status_code == 401


def test_client_lifecycle_create_edit_delete(api):
    created = api.post("/api/clients", json={
        "name": "Sunrise Dairy", "type": "business", "industry": "Dairy",
        "primary_contact": "Ann Lee", "programs": ["h2a", "eb3"],
    })
    assert created.status_code == 201
    client_id = created.json()["id"]
    assert created.json()["primary_contact"] == "Ann Lee"

    edited = api.put(f"/api/clients/{client_id}", json={"name": "Sunrise Dairy LLC", "type": "business", "programs": ["h2b"]})
    assert edited.json()["programs"] == ["h2b"]
    assert edited.json()["primary_contact"] == "Ann Lee"  # editing doesn't touch contacts

    api.post("/api/tasks", json={"client_id": client_id, "title": "Kickoff"})
    assert api.delete(f"/api/clients/{client_id}").status_code == 204
    assert api.get(f"/api/clients/{client_id}").status_code == 404
    # tasks went with it
    assert api.get(f"/api/tasks?client_id={client_id}").json() == []


def test_task_moves_through_every_status_and_counts_on_the_client(api):
    before = api.get("/api/clients/5").json()["open_tasks"]

    task = api.post("/api/tasks", json={"client_id": 5, "title": "Collect W-9", "due_date": "2020-01-01"}).json()
    assert task["overdue"] is True
    assert api.get("/api/clients/5").json()["open_tasks"] == before + 1

    assert api.patch(f"/api/tasks/{task['id']}", json={"status": "in-progress"}).json()["status"] == "in-progress"
    waiting = api.patch(f"/api/tasks/{task['id']}", json={"status": "waiting", "waiting_on_contact_id": 5}).json()
    assert waiting["waiting_on"] == "David Lee"
    done = api.patch(f"/api/tasks/{task['id']}", json={"status": "done"}).json()
    assert done["overdue"] is False
    assert done["waiting_on"] is None
    assert api.get("/api/clients/5").json()["open_tasks"] == before


def test_task_for_a_client_that_does_not_exist_is_a_400_not_a_500(api):
    response = api.post("/api/tasks", json={"client_id": 9999, "title": "x"})
    assert response.status_code == 400


def test_new_primary_contact_unmarks_the_old_one(api):
    linda = next(c for c in api.get("/api/contacts?client_id=1").json() if c["name"] == "Linda Park")
    assert linda["is_primary"] is False

    api.post(f"/api/contacts/{linda['id']}/primary")

    primaries = [c["name"] for c in api.get("/api/contacts?client_id=1").json() if c["is_primary"]]
    assert primaries == ["Linda Park"]
    assert api.get("/api/clients/1").json()["primary_contact"] == "Linda Park"


def test_first_contact_of_a_new_client_becomes_primary(api):
    client_id = api.post("/api/clients", json={"name": "No Contact Co", "type": "business"}).json()["id"]
    contact = api.post("/api/contacts", json={"client_id": client_id, "name": "Pat Doe"}).json()
    assert contact["is_primary"] is True


def test_completing_a_follow_up_moves_it_and_updates_last_contacted(api):
    created = api.post("/api/followups", json={
        "contact_id": 9, "subject": "Plant tour", "method": "meeting", "due_at": "2030-01-05T15:00:00Z",
    }).json()
    assert created["completed_at"] is None
    assert created["last_contacted_on"] is None

    done = api.post(f"/api/followups/{created['id']}/complete").json()
    assert done["completed_at"] is not None
    assert done["last_contacted_on"] is not None

    upcoming = [f["id"] for f in api.get("/api/followups").json() if f["completed_at"] is None]
    assert created["id"] not in upcoming


def test_upload_then_download_a_document(api):
    doc = api.post("/api/documents", json={"client_id": 5, "name": "W-9 tax form", "category": "Tax"}).json()
    assert doc["status"] == "missing"
    assert doc["has_file"] is False

    uploaded = api.post(f"/api/documents/{doc['id']}/file", files={"file": ("w9.pdf", PDF, "application/pdf")}).json()
    assert uploaded["status"] == "received"
    assert uploaded["file_size_bytes"] == len(PDF)
    assert uploaded["uploaded_on"] is not None

    download = api.get(f"/api/documents/{doc['id']}/file")
    assert download.content == PDF

    # and the list never sends the file bytes
    listed = next(d for d in api.get("/api/documents?client_id=5").json() if d["id"] == doc["id"])
    assert "file_data" not in listed
    assert listed["has_file"] is True


def test_download_needs_a_login(api):
    doc = api.post("/api/documents", json={"client_id": 1, "name": "Secret", "category": "ID"}).json()
    api.post(f"/api/documents/{doc['id']}/file", files={"file": ("id.pdf", PDF, "application/pdf")})

    assert TestClient(main.app).get(f"/api/documents/{doc['id']}/file").status_code == 401


def test_seed_document_expiring_soon_shows_as_expiring(api):
    statuses = {d["name"]: d["status"] for d in api.get("/api/documents?client_id=4").json()}
    assert statuses["Workers' comp certificate"] == "expiring"


def test_migrations_can_run_twice(api):
    with get_connection() as conn:
        run_migrations(conn)
        run_migrations(conn)
    assert api.get("/api/documents").status_code == 200


def test_bad_database_url_gives_503(api, monkeypatch):
    monkeypatch.setenv("DATABASE_URL", "postgresql://nobody:wrong@localhost:1/none")
    response = api.get("/api/clients")
    assert response.status_code == 503
    assert response.json() == {"detail": "Database is unavailable. Try again later."}
