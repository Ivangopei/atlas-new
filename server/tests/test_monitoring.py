"""Request logging and the catch-all 500 handler."""

import logging

from fastapi.testclient import TestClient

from app import main


def test_every_response_gets_a_request_id(monkeypatch):
    monkeypatch.setenv("SKIP_DB_INIT", "1")
    response = TestClient(main.app).get("/api/health")
    assert len(response.headers["X-Request-ID"]) == 12


def test_request_id_from_the_caller_is_kept():
    response = TestClient(main.app).get("/api/health", headers={"X-Request-ID": "abc123"})
    assert response.headers["X-Request-ID"] == "abc123"


def test_requests_are_logged(caplog):
    with caplog.at_level(logging.INFO, logger="atlas"):
        TestClient(main.app).get("/api/health", headers={"X-Request-ID": "log-me"})
    assert any("request_id=log-me GET /api/health 200" in r.getMessage() for r in caplog.records)


def test_unexpected_error_returns_500_json_without_the_traceback(monkeypatch, caplog):
    def broken():
        raise ZeroDivisionError("secret internals")

    main.app.add_api_route("/api/test-crash", broken)
    try:
        with caplog.at_level(logging.ERROR, logger="atlas"):
            response = TestClient(main.app, raise_server_exceptions=False).get("/api/test-crash")
    finally:
        main.app.router.routes = [r for r in main.app.router.routes if getattr(r, "path", "") != "/api/test-crash"]

    assert response.status_code == 500
    assert response.json()["detail"] == "Something went wrong on the server."
    assert "secret internals" not in response.text
    # but it is in the logs so it can be debugged
    assert any("crashed" in r.getMessage() for r in caplog.records)
