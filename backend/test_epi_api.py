
import pytest

from fastapi.testclient import TestClient

from main import app
from services.auth_service import get_current_user
from routers import epi_router


@pytest.fixture
def client():
    app.dependency_overrides[get_current_user] = lambda: {
        "uid": "test-user",
        "role": "analyst",
        "profile": {"active": True},
    }

    with TestClient(app) as test_client:
        yield test_client

    app.dependency_overrides.clear()


@pytest.fixture
def sample_payload():
    return {
        "facilities": [
            {
                "facilityId": "F001",
                "facilityName": "Office A",
                "facilityType": "Office",
                "floor_area_m2": 1000,
                "annual_energy_kwh": 128000,
                "eui_kwh_m2_year": 128,
                "operating_hours_per_year": 2000,
            }
        ]
    }


def test_epi_endpoint_success(client, sample_payload):
    response = client.post(
        "/api/analytics/epi",
        json=sample_payload
    )

    assert response.status_code == 200
    assert len(response.json()["results"]) == 1
    assert response.json()["results"][0]["facilityId"] == "F001"


def test_epi_endpoint_manager_access(client, sample_payload):
    app.dependency_overrides[get_current_user] = lambda: {
        "uid": "manager-user",
        "role": "manager",
        "profile": {"active": True},
    }

    response = client.post(
        "/api/analytics/epi",
        json=sample_payload
    )

    assert response.status_code == 200


def test_epi_endpoint_rejects_staff(client, sample_payload):
    app.dependency_overrides[get_current_user] = lambda: {
        "uid": "staff-user",
        "role": "staff",
        "profile": {"active": True},
    }

    response = client.post(
        "/api/analytics/epi",
        json=sample_payload
    )

    assert response.status_code == 403


def test_epi_endpoint_empty_facilities(client):
    response = client.post(
        "/api/analytics/epi",
        json={"facilities": []}
    )

    assert response.status_code == 200
    assert response.json()["results"] == []


def test_epi_endpoint_missing_facilities(client):
    response = client.post(
        "/api/analytics/epi",
        json={}
    )

    assert response.status_code == 200
    assert response.json()["results"] == []
