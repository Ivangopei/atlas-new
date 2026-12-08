"""Tests for ATL-5 (track tasks): validation rules and the task routes."""

from datetime import date

import psycopg
import pytest
from fastapi.testclient import TestClient
from pydantic import ValidationError

from app import main, repositories
from app.routes import tasks as tasks_route
from app.schemas import TaskCreate, TaskStatusUpdate
from app.security import get_current_user


# validation

def test_valid_task_gets_defaults():
    task = TaskCreate(client_id=1, title="  Call John  ")
    assert task.title == "Call John"
    assert task.status == "todo"
    assert task.priority == "medium"
    assert task.due_date is None


def test_title_is_required():
    with pytest.raises(ValidationError, match="Task title is required"):
        TaskCreate(client_id=1, title="   ")


def test_title_too_long_is_rejected():
    with pytest.raises(ValidationError):
        TaskCreate(client_id=1, title="x" * 201)


def test_unknown_status_and_priority_are_rejected():
    with pytest.raises(ValidationError):
        TaskCreate(client_id=1, title="x", status="blocked")
    with pytest.raises(ValidationError):
        TaskCreate(client_id=1, title="x", priority="urgent")


def test_bad_due_date_is_rejected():
    with pytest.raises(ValidationError):
        TaskCreate(client_id=1, title="x", due_date="2026-02-31")


def test_waiting_task_needs_a_contact():
    with pytest.raises(ValidationError, match="waiting on"):
        TaskCreate(client_id=1, title="x", status="waiting")


def test_waiting_contact_is_dropped_for_other_statuses():
    task = TaskCreate(client_id=1, title="x", status="todo", waiting_on_contact_id=4)
    assert task.waiting_on_contact_id is None


def test_status_update_follows_the_same_waiting_rule():
    with pytest.raises(ValidationError):
        TaskStatusUpdate(status="waiting")
    assert TaskStatusUpdate(status="done", waiting_on_contact_id=3).waiting_on_contact_id is None


# routes

class FakeConnection:
    def __enter__(self):
        return self

    def __exit__(self, *exc):
        return False


TASK = {"id": 5, "title": "Call John", "status": "todo", "priority": "high", "due_date": "2026-12-10",
        "client_id": 1, "client": "ABC Manufacturing", "project_id": None, "project": None,
        "waiting_on_contact_id": None, "waiting_on": None, "overdue": False}


@pytest.fixture
def api(monkeypatch):
    monkeypatch.setenv("SKIP_DB_INIT", "1")
    monkeypatch.setattr(tasks_route, "get_connection", lambda: FakeConnection())
    main.app.dependency_overrides[get_current_user] = lambda: {"id": 1, "email": "demo@atlas.test"}
    yield TestClient(main.app)
    main.app.dependency_overrides.clear()


def test_list_can_filter_by_client(api, monkeypatch):
    calls = []
    monkeypatch.setattr(repositories, "list_tasks", lambda conn, client_id: calls.append(client_id) or [TASK])

    assert api.get("/api/tasks?client_id=1").json() == [TASK]
    assert api.get("/api/tasks").status_code == 200
    assert calls == [1, None]


def test_create_task_returns_201(api, monkeypatch):
    saved = []
    monkeypatch.setattr(repositories, "create_task", lambda conn, task: saved.append(task) or TASK)

    response = api.post("/api/tasks", json={"client_id": 1, "title": "Call John", "priority": "high",
                                            "due_date": "2026-12-10"})

    assert response.status_code == 201
    assert saved[0].due_date == date(2026, 12, 10)


def test_create_invalid_task_returns_422(api, monkeypatch):
    saved = []
    monkeypatch.setattr(repositories, "create_task", lambda conn, task: saved.append(task))

    response = api.post("/api/tasks", json={"client_id": 1, "title": "", "status": "waiting"})

    assert response.status_code == 422
    assert saved == []


def test_create_task_for_missing_client_returns_400(api, monkeypatch):
    def fake_create(conn, task):
        raise psycopg.errors.ForeignKeyViolation("insert violates foreign key")

    monkeypatch.setattr(repositories, "create_task", fake_create)

    response = api.post("/api/tasks", json={"client_id": 999, "title": "x"})

    assert response.status_code == 400
    assert "does not exist" in response.json()["detail"]


def test_move_task_to_done(api, monkeypatch):
    monkeypatch.setattr(repositories, "update_task_status",
                        lambda conn, task_id, update: {**TASK, "status": update.status})

    response = api.patch("/api/tasks/5", json={"status": "done"})

    assert response.status_code == 200
    assert response.json()["status"] == "done"


def test_update_missing_task_returns_404(api, monkeypatch):
    monkeypatch.setattr(repositories, "update_task_status", lambda conn, task_id, update: None)
    assert api.patch("/api/tasks/404", json={"status": "done"}).status_code == 404
