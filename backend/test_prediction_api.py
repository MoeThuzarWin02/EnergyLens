
import pytest

from fastapi.testclient import TestClient

from main import app
from services.auth_service import get_current_user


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
        "records": [
            {
                "prediction_id": "P001",
                "facility_id": "F001",
                "prediction_date": "2026-12-18T10:00:00Z",
                "predicted_energy_kwh": 1200,
                "actual_energy_kwh": 1150,
            },
            {
                "prediction_id": "P002",
                "facility_id": "F002",
                "prediction_date": "2026-12-19T10:00:00Z",
                "predicted_energy_kwh": 1500,
                "actual_energy_kwh": None,
            },
        ]
    }


def test_prediction_endpoint_success(client, sample_payload):
    response = client.post(
        "/api/predictions",
        json=sample_payload
    )

    assert response.status_code == 200

    data = response.json()

    assert data["totalRecords"] == 2
    assert len(data["predictions"]) == 2


@pytest.mark.parametrize(
    "role",
    ["manager", "analyst"]
)
def test_prediction_all_facility_access(
    client,
    sample_payload,
    role
):
    app.dependency_overrides[get_current_user] = lambda: {
        "uid": f"{role}-user",
        "role": role,
        "profile": {"active": True},
    }

    response = client.post(
        "/api/predictions",
        json=sample_payload
    )

    assert response.status_code == 200
    assert response.json()["totalRecords"] == 2


@pytest.mark.parametrize(
    "role",
    ["staff", "stakeholder"]
)
def test_prediction_assigned_facility_access(
    client,
    sample_payload,
    role
):
    app.dependency_overrides[get_current_user] = lambda: {
        "uid": f"{role}-user",
        "role": role,
        "profile": {
            "active": True,
            "facilityIds": ["F001"],
        },
    }

    response = client.post(
        "/api/predictions",
        json=sample_payload
    )

    assert response.status_code == 200

    data = response.json()

    assert data["totalRecords"] == 1
    assert data["predictions"][0]["facility_id"] == "F001"


def test_prediction_empty_records(client):
    response = client.post(
        "/api/predictions",
        json={"records": []}
    )

    assert response.status_code == 200
    assert response.json()["totalRecords"] == 0


def test_prediction_missing_records(client):
    response = client.post(
        "/api/predictions",
        json={}
    )

    assert response.status_code == 200
    assert response.json()["totalRecords"] == 0


def test_prediction_invalid_records_type(client):
    response = client.post(
        "/api/predictions",
        json={"records": "invalid"}
    )

    assert response.status_code == 422


def test_prediction_invalid_role(client, sample_payload):
    app.dependency_overrides[get_current_user] = lambda: {
        "uid": "invalid-user",
        "role": "unknown",
        "profile": {},
    }

    response = client.post(
        "/api/predictions",
        json=sample_payload
    )

    assert response.status_code == 422
