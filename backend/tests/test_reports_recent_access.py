"""Authorization and log-minimization tests for the raw report list."""

from datetime import datetime, timezone
from uuid import uuid4

import httpx
import pytest

from app.core.database import get_db
from app.core.security import create_access_token


class _Result:
    def fetchall(self):
        return [
            (
                uuid4(),
                "CITIZEN_APP",
                "Private report text that must stay out of logs",
                25.5941,
                85.1376,
                "Patna",
                "Bihar",
                datetime.now(timezone.utc),
                None,
                None,
                {},
                None,
                datetime.now(timezone.utc),
                0.6,
                "gps",
                None,
            )
        ]


class _Session:
    def __init__(self):
        self.executed = False

    async def execute(self, *_args, **_kwargs):
        self.executed = True
        return _Result()


def _headers(role):
    token = create_access_token(
        {
            "sub": "test-operator",
            "role": role,
            "agency": "TEST",
            "operator_id": "OP-TEST-001",
        }
    )
    return {"Authorization": f"Bearer {token}"}


@pytest.fixture
def isolated_session(monkeypatch):
    from app.main import app

    session = _Session()

    async def _db():
        yield session

    monkeypatch.setitem(app.dependency_overrides, get_db, _db)
    return session


@pytest.fixture
def api(isolated_session, monkeypatch):
    import app.api.media as media_api
    from app.main import app

    async def no_media(_db, _ids):
        return {}

    monkeypatch.setattr(media_api, "media_counts", no_media)
    return httpx.AsyncClient(
        transport=httpx.ASGITransport(app=app), base_url="http://test"
    )


@pytest.mark.asyncio
async def test_recent_reports_rejects_anonymous_access_before_query(api, isolated_session):
    async with api as client:
        response = await client.get("/api/reports/recent")

    assert response.status_code == 401
    assert response.headers["www-authenticate"] == "Bearer"
    assert not isolated_session.executed
    assert "Private report text" not in response.text
    assert "25.5941" not in response.text
    assert "85.1376" not in response.text


@pytest.mark.asyncio
@pytest.mark.parametrize("role", ["CITIZEN", "FIELD_RESPONDER"])
async def test_recent_reports_rejects_roles_without_raw_report_permission(
    api, isolated_session, role
):
    async with api as client:
        response = await client.get(
            "/api/reports/recent", headers=_headers(role)
        )

    assert response.status_code == 403
    assert not isolated_session.executed


@pytest.mark.asyncio
@pytest.mark.parametrize("role", ["ANALYST", "COMMANDER", "ADMIN"])
async def test_recent_reports_preserves_authorized_operator_workflow(
    api, isolated_session, role, caplog
):
    with caplog.at_level("INFO", logger="indra.api.reports"):
        async with api as client:
            response = await client.get(
                "/api/reports/recent", headers=_headers(role)
            )

    assert response.status_code == 200
    assert isolated_session.executed
    report = response.json()[0]
    assert report["text"] == "Private report text that must stay out of logs"
    assert (report["lat"], report["lng"]) == (25.5941, 85.1376)
    assert "Authorized recent report list access" in caplog.text
    assert "Private report text" not in caplog.text
    assert "25.5941" not in caplog.text
    assert "85.1376" not in caplog.text
