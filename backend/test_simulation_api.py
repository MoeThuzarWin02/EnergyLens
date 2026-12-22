
import pytest

from fastapi.testclient import TestClient

from main import app
from services.auth_service import get_current_user
from routers import simulation_router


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
def simulation_payload():
    return {
        "facility_id": "F001",
        "selected_month": "2026-01",
        "energy_records": [
            {
                "id": "E001",
                "facility_id": "F001",
                "month": "2026-01",
                "electricity_consumption_kwh": 3000,
            }
        ],
        "cost_records": [
            {
                "id": "C001",
                "facility_id": "F001",
                "month": "2026-01",
                "total_electricity_cost_rm": 1500,
            }
        ],
        "reduction_percent": 10,
    }


# ==========================================
# ENERGY BASELINE API
# ==========================================

def test_energy_baseline_success(
    client,
    simulation_payload,
    monkeypatch,
):
    expected = {
        "available": True,
        "baselineKwh": 3000,
    }

    def mock_calculation(**kwargs):
        assert kwargs["facility_id"] == "F001"
        assert kwargs["selected_month"] == "2026-01"
        return expected

    monkeypatch.setattr(
        simulation_router,
        "calculate_monthly_energy_baseline",
        mock_calculation,
    )

    response = client.post(
        "/api/simulation/baseline",
        json={
            "facility_id": "F001",
            "selected_month": "2026-01",
            "energy_records": simulation_payload["energy_records"],
        },
    )

    assert response.status_code == 200
    assert response.json() == expected


# ==========================================
# COST BASELINE API
# ==========================================

def test_cost_baseline_success(
    client,
    monkeypatch,
):
    expected = {
        "available": True,
        "baselineCost": 1500,
    }

    def mock_calculation(**kwargs):
        assert kwargs["facility_id"] == "F001"
        return expected

    monkeypatch.setattr(
        simulation_router,
        "find_monthly_cost_baseline",
        mock_calculation,
    )

    response = client.post(
        "/api/simulation/cost-baseline",
        json={
            "facility_id": "F001",
            "selected_month": "2026-01",
            "cost_records": [],
        },
    )

    assert response.status_code == 200
    assert response.json() == expected


# ==========================================
# COMPLETE SIMULATION API
# ==========================================

def test_simulation_endpoint_success(
    client,
    simulation_payload,
    monkeypatch,
):
    expected = {
        "available": True,
        "baselineKwh": 3000,
        "energySavedKwh": 300,
        "projectedKwh": 2700,
        "baselineCost": 1500,
        "estimatedCostSaved": 150,
        "projectedCost": 1350,
    }

    def mock_calculation(**kwargs):
        assert kwargs["facility_id"] == "F001"
        assert kwargs["reduction_percent"] == 10
        return expected

    monkeypatch.setattr(
        simulation_router,
        "calculate_energy_simulation",
        mock_calculation,
    )

    response = client.post(
        "/api/simulation/run",
        json=simulation_payload,
    )

    assert response.status_code == 200
    assert response.json() == expected


# ==========================================
# ROLE ACCESS
# ==========================================

@pytest.mark.parametrize(
    "role",
    ["manager", "analyst"],
)
def test_simulation_allows_authorized_roles(
    client,
    simulation_payload,
    monkeypatch,
    role,
):
    app.dependency_overrides[get_current_user] = lambda: {
        "uid": "authorized-user",
        "role": role,
        "profile": {"active": True},
    }

    monkeypatch.setattr(
        simulation_router,
        "calculate_energy_simulation",
        lambda **kwargs: {"available": True},
    )

    response = client.post(
        "/api/simulation/run",
        json=simulation_payload,
    )

    assert response.status_code == 200


@pytest.mark.parametrize(
    "role",
    ["staff", "stakeholder"],
)
def test_simulation_rejects_unauthorized_roles(
    client,
    simulation_payload,
    role,
):
    app.dependency_overrides[get_current_user] = lambda: {
        "uid": "unauthorized-user",
        "role": role,
        "profile": {"active": True},
    }

    response = client.post(
        "/api/simulation/run",
        json=simulation_payload,
    )

    assert response.status_code == 403


# ==========================================
# VALIDATION
# ==========================================

def test_simulation_invalid_reduction(
    client,
    simulation_payload,
):
    simulation_payload["reduction_percent"] = 75

    response = client.post(
        "/api/simulation/run",
        json=simulation_payload,
    )

    assert response.status_code == 422


def test_simulation_missing_facility_id(
    client,
    simulation_payload,
):
    del simulation_payload["facility_id"]

    response = client.post(
        "/api/simulation/run",
        json=simulation_payload,
    )

    assert response.status_code == 422


def test_simulation_invalid_month(
    client,
    simulation_payload,
):
    simulation_payload["selected_month"] = "2026-15"

    response = client.post(
        "/api/simulation/run",
        json=simulation_payload,
    )

    assert response.status_code == 422


# ==========================================
# ERROR HANDLING
# ==========================================

def test_simulation_value_error_returns_422(
    client,
    simulation_payload,
    monkeypatch,
):
    def mock_calculation(**kwargs):
        raise ValueError("Invalid simulation data.")

    monkeypatch.setattr(
        simulation_router,
        "calculate_energy_simulation",
        mock_calculation,
    )

    response = client.post(
        "/api/simulation/run",
        json=simulation_payload,
    )

    assert response.status_code == 422
    assert response.json()["detail"] == "Invalid simulation data."


def test_simulation_unexpected_error_returns_500(
    client,
    simulation_payload,
    monkeypatch,
):
    def mock_calculation(**kwargs):
        raise RuntimeError("Unexpected failure.")

    monkeypatch.setattr(
        simulation_router,
        "calculate_energy_simulation",
        mock_calculation,
    )

    response = client.post(
        "/api/simulation/run",
        json=simulation_payload,
    )

    assert response.status_code == 500
    assert response.json()["detail"] == (
        "Unable to complete energy simulation."
    )
