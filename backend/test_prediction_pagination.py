
import pytest

from datetime import datetime, timezone

from fastapi.testclient import TestClient

from main import app
from services.auth_service import get_current_user
from services.prediction_service import (
    encode_prediction_cursor,
    decode_prediction_cursor,
)
from routers import prediction_router


@pytest.fixture
def client():
    app.dependency_overrides[get_current_user] = lambda: {
        "uid": "pagination-test-user",
        "role": "manager",
        "profile": {"active": True},
    }

    with TestClient(app) as test_client:
        yield test_client

    app.dependency_overrides.clear()


# ==========================================
# CURSOR TESTS
# ==========================================

def test_cursor_round_trip():
    positions = [
        {
            "date": "2026-12-20T10:00:00+00:00",
            "id": "prediction001",
        }
    ]

    encoded = encode_prediction_cursor(positions)
    decoded = decode_prediction_cursor(encoded)

    assert decoded == positions


def test_cursor_allows_empty_query_group():
    positions = [
        {"date": None, "id": None},
        {
            "date": "2026-12-20T10:00:00+00:00",
            "id": "prediction002",
        },
    ]

    encoded = encode_prediction_cursor(positions)
    decoded = decode_prediction_cursor(encoded)

    assert decoded == positions


def test_cursor_rejects_invalid_date():
    positions = [
        {
            "date": "not-a-date",
            "id": "prediction001",
        }
    ]

    encoded = encode_prediction_cursor(positions)

    with pytest.raises(ValueError):
        decode_prediction_cursor(encoded)


def test_cursor_rejects_incomplete_position():
    positions = [
        {
            "date": None,
            "id": "prediction001",
        }
    ]

    encoded = encode_prediction_cursor(positions)

    with pytest.raises(ValueError):
        decode_prediction_cursor(encoded)


def test_cursor_rejects_corrupted_data():
    with pytest.raises(ValueError):
        decode_prediction_cursor("invalid-cursor")


# ==========================================
# GET API TESTS
# ==========================================

def test_get_prediction_page_success(client, monkeypatch):

    expected = {
        "predictions": [],
        "totalRecords": 0,
        "pageSize": 20,
        "hasMore": True,
        "nextCursor": "test-cursor",
    }

    def mock_get_prediction_page(
        user,
        limit,
        cursor,
        facility_id=None
    ):
        assert user["uid"] == "pagination-test-user"
        assert limit == 20
        assert cursor is None

        return expected

    monkeypatch.setattr(
        prediction_router,
        "get_prediction_page",
        mock_get_prediction_page,
    )

    response = client.get(
        "/api/predictions?limit=20"
    )

    assert response.status_code == 200
    assert response.json() == expected


def test_get_prediction_page_with_cursor(client, monkeypatch):

    def mock_get_prediction_page(
        user,
        limit,
        cursor,
        facility_id=None
    ):
        assert limit == 10
        assert cursor == "next-page-token"

        return {
            "predictions": [],
            "totalRecords": 0,
            "pageSize": 10,
            "hasMore": False,
            "nextCursor": None,
        }

    monkeypatch.setattr(
        prediction_router,
        "get_prediction_page",
        mock_get_prediction_page,
    )

    response = client.get(
        "/api/predictions",
        params={
            "limit": 10,
            "cursor": "next-page-token",
        },
    )

    assert response.status_code == 200
    assert response.json()["hasMore"] is False


def test_get_prediction_page_rejects_invalid_cursor(
    client,
    monkeypatch,
):

    def mock_get_prediction_page(
        user,
        limit,
        cursor,
        facility_id=None
    ):
        raise ValueError("Invalid or corrupted pagination cursor.")

    monkeypatch.setattr(
        prediction_router,
        "get_prediction_page",
        mock_get_prediction_page,
    )

    response = client.get(
        "/api/predictions?cursor=invalid"
    )

    assert response.status_code == 422


def test_get_prediction_page_rejects_excessive_limit(client):

    response = client.get(
        "/api/predictions?limit=101"
    )

    assert response.status_code == 422


def test_get_prediction_page_rejects_zero_limit(client):

    response = client.get(
        "/api/predictions?limit=0"
    )

    assert response.status_code == 422
