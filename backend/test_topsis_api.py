
import pytest

from fastapi.testclient import TestClient

from main import app
from services.auth_service import get_current_user
from routers import topsis_router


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
        "facilities": [],
        "energy_records": [],
        "tariff_records": [],
        "voltage_scenario": "LV",
    }


def test_topsis_endpoint_success(client, sample_payload, monkeypatch):
    expected_result = {
        "rankings": [],
        "weights": [],
        "excludedFacilities": [],
        "eligibleFacilityCount": 0,
        "criteriaCount": 3,
        "message": "Test calculation successful",
    }

    def mock_calculation(**kwargs):
        assert kwargs["voltage_scenario"] == "LV"
        return expected_result

    monkeypatch.setattr(
        topsis_router,
        "calculate_topsis",
        mock_calculation
    )

    response = client.post(
        "/api/analytics/topsis",
        json=sample_payload
    )

    assert response.status_code == 200
    assert response.json() == expected_result


def test_topsis_endpoint_manager_access(client, sample_payload, monkeypatch):
    app.dependency_overrides[get_current_user] = lambda: {
        "uid": "manager-user",
        "role": "manager",
        "profile": {"active": True},
    }

    monkeypatch.setattr(
        topsis_router,
        "calculate_topsis",
        lambda **kwargs: {"rankings": []}
    )

    response = client.post(
        "/api/analytics/topsis",
        json=sample_payload
    )

    assert response.status_code == 200


def test_topsis_endpoint_rejects_staff(client, sample_payload, monkeypatch):
    app.dependency_overrides[get_current_user] = lambda: {
        "uid": "staff-user",
        "role": "staff",
        "profile": {"active": True},
    }

    response = client.post(
        "/api/analytics/topsis",
        json=sample_payload
    )

    assert response.status_code == 403


def test_topsis_endpoint_invalid_voltage(client, sample_payload, monkeypatch):
    def mock_calculation(**kwargs):
        raise ValueError("Invalid voltage scenario.")

    monkeypatch.setattr(
        topsis_router,
        "calculate_topsis",
        mock_calculation
    )

    sample_payload["voltage_scenario"] = "INVALID"

    response = client.post(
        "/api/analytics/topsis",
        json=sample_payload
    )

    assert response.status_code == 422


def test_topsis_endpoint_missing_voltage(client):
    payload = {
        "facilities": [],
        "energy_records": [],
        "tariff_records": [],
    }

    response = client.post(
        "/api/analytics/topsis",
        json=payload
    )

    assert response.status_code == 422
