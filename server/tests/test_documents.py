"""Tests for ATL-8 (upload and track documents)."""

import pytest
from fastapi.testclient import TestClient
from pydantic import ValidationError

from app import main, repositories
from app.routes import documents as documents_route
from app.schemas import DocumentCreate
from app.security import get_current_user

PDF = b"%PDF-1.4 fake pdf body"
PNG = b"\x89PNG\r\n\x1a\n fake png"


def test_checklist_item_defaults_to_missing():
    doc = DocumentCreate(client_id=1, name=" W-9 tax form ", category="Tax")
    assert doc.name == "W-9 tax form"
    assert doc.status == "missing"


def test_document_name_is_required():
    with pytest.raises(ValidationError):
        DocumentCreate(client_id=1, name=" ", category="Tax")


def test_expiring_is_not_a_status_you_can_set():
    # "expiring" is worked out from expires_on, it's never saved
    with pytest.raises(ValidationError):
        DocumentCreate(client_id=1, name="x", status="expiring")


class FakeConnection:
    def __enter__(self):
        return self

    def __exit__(self, *exc):
        return False


DOC = {"id": 4, "name": "Signed job descriptions", "category": "Form", "file_name": None,
       "file_size_bytes": None, "content_type": None, "has_file": False, "requested_on": "2026-11-01",
       "uploaded_on": None, "expires_on": None, "client_id": 2, "client": "XYZ Logistics", "status": "waiting"}


@pytest.fixture
def api(monkeypatch):
    monkeypatch.setenv("SKIP_DB_INIT", "1")
    monkeypatch.setattr(documents_route, "get_connection", lambda: FakeConnection())
    saved = []

    def fake_save(conn, document_id, file_name, content_type, data):
        if document_id != 4:
            return None
        saved.append((file_name, content_type, data))
        return {**DOC, "file_name": file_name, "file_size_bytes": len(data), "has_file": True, "status": "received"}

    monkeypatch.setattr(repositories, "save_document_file", fake_save)
    main.app.dependency_overrides[get_current_user] = lambda: {"id": 1, "email": "demo@atlas.test"}
    yield TestClient(main.app), saved
    main.app.dependency_overrides.clear()


def test_create_checklist_item(api, monkeypatch):
    http, _ = api
    monkeypatch.setattr(repositories, "create_document", lambda conn, doc: {**DOC, "name": doc.name})
    response = http.post("/api/documents", json={"client_id": 2, "name": "Signed job descriptions", "category": "Form"})
    assert response.status_code == 201


def test_upload_pdf_saves_name_size_and_marks_received(api):
    http, saved = api
    response = http.post("/api/documents/4/file", files={"file": ("job-descriptions.pdf", PDF, "application/pdf")})

    assert response.status_code == 200
    body = response.json()
    assert body["status"] == "received"
    assert body["file_name"] == "job-descriptions.pdf"
    assert body["file_size_bytes"] == len(PDF)
    assert saved == [("job-descriptions.pdf", "application/pdf", PDF)]


def test_upload_png_is_allowed(api):
    http, _ = api
    assert http.post("/api/documents/4/file", files={"file": ("id.png", PNG, "image/png")}).status_code == 200


def test_upload_rejects_other_file_types(api):
    http, saved = api
    response = http.post("/api/documents/4/file", files={"file": ("list.xlsx", b"PK\x03\x04", "application/vnd.ms-excel")})
    assert response.status_code == 415
    assert saved == []


def test_upload_rejects_a_file_pretending_to_be_a_pdf(api):
    http, saved = api
    response = http.post("/api/documents/4/file", files={"file": ("virus.pdf", b"MZ\x90\x00", "application/pdf")})
    assert response.status_code == 415
    assert saved == []


def test_upload_rejects_files_over_5mb(api):
    http, saved = api
    big = PDF + b"0" * (5 * 1024 * 1024)
    response = http.post("/api/documents/4/file", files={"file": ("big.pdf", big, "application/pdf")})
    assert response.status_code == 413
    assert saved == []


def test_upload_rejects_empty_file(api):
    http, _ = api
    assert http.post("/api/documents/4/file", files={"file": ("empty.pdf", b"", "application/pdf")}).status_code == 400


def test_upload_strips_folders_from_the_file_name(api):
    http, saved = api
    http.post("/api/documents/4/file", files={"file": ("../../etc/passwd.pdf", PDF, "application/pdf")})
    assert saved[0][0] == "passwd.pdf"


def test_upload_to_missing_document_returns_404(api):
    http, _ = api
    assert http.post("/api/documents/999/file", files={"file": ("a.pdf", PDF, "application/pdf")}).status_code == 404


def test_download_returns_the_file(api, monkeypatch):
    http, _ = api
    monkeypatch.setattr(repositories, "get_document_file",
                        lambda conn, document_id: {"file_name": "договор.pdf", "content_type": "application/pdf", "file_data": PDF})

    response = http.get("/api/documents/4/file")

    assert response.status_code == 200
    assert response.content == PDF
    assert response.headers["content-type"] == "application/pdf"
    assert "attachment" in response.headers["content-disposition"]
    assert "UTF-8''" in response.headers["content-disposition"]


def test_download_without_a_file_returns_404(api, monkeypatch):
    http, _ = api
    monkeypatch.setattr(repositories, "get_document_file", lambda conn, document_id: None)
    assert http.get("/api/documents/4/file").status_code == 404


def test_download_requires_sign_in():
    main.app.dependency_overrides.clear()
    response = TestClient(main.app).get("/api/documents/4/file")
    assert response.status_code == 401


def test_update_status(api, monkeypatch):
    http, _ = api
    monkeypatch.setattr(repositories, "update_document_status", lambda conn, document_id, update: {**DOC, "status": update.status})
    assert http.patch("/api/documents/4", json={"status": "missing"}).json()["status"] == "missing"
    assert http.patch("/api/documents/4", json={"status": "lost"}).status_code == 422
