
import pytest

from fastapi.testclient import TestClient

from main import app
from services.auth_service import get_current_user
from routers import historical_estimation_router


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
def estimation_payload():
    return {
        "facility_id": "F001",
        "extracted_fields": {},
        "facility_data": {
            "facilitySize": 1000,
        },
        "history_records": [
            {
                "facility_id": "F001",
                "record_type": "monthly_bill",
                "electricity_consumption_kwh": 1000,
                "peak_demand_kw": 50,
            },
            {
                "facility_id": "F001",
                "record_type": "monthly_bill",
                "electricity_consumption_kwh": 1200,
                "peak_demand_kw": 60,
            },
            {
                "facility_id": "F001",
                "record_type": "monthly_bill",
                "electricity_consumption_kwh": 1400,
                "peak_demand_kw": 70,
            },
        ],
    }


# ==========================================
# SUCCESSFUL ESTIMATION
# ==========================================

def test_estimation_endpoint_success(
    client,
    estimation_payload,
    monkeypatch,
):
    expected = {
        "facility_id": "F001",
        "record_type": "monthly_bill",
        "suggestions": {
            "consumption_kwh": 1200,
            "maximum_demand_kw": 60,
        },
        "estimated_fields": [],
        "history_record_count": 3,
        "review_required": True,
        "auto_saved": False,
    }

    def mock_estimation(**kwargs):
        assert kwargs["facility_id"] == "F001"
        assert len(kwargs["history_records"]) == 3
        return expected

    monkeypatch.setattr(
        historical_estimation_router,
        "estimate_missing_energy_fields",
        mock_estimation,
    )

    response = client.post(
        "/api/ocr/estimate",
        json=estimation_payload,
    )

    assert response.status_code == 200
    assert response.json() == expected


# ==========================================
# AUTHORIZED ROLES
# ==========================================

@pytest.mark.parametrize(
    "role",
    ["manager", "analyst", "staff"],
)
def test_estimation_allows_authorized_roles(
    client,
    estimation_payload,
    monkeypatch,
    role,
):
    app.dependency_overrides[get_current_user] = lambda: {
        "uid": "authorized-user",
        "role": role,
        "profile": {"active": True},
    }

    monkeypatch.setattr(
        historical_estimation_router,
        "estimate_missing_energy_fields",
        lambda **kwargs: {"auto_saved": False},
    )

    response = client.post(
        "/api/ocr/estimate",
        json=estimation_payload,
    )

    assert response.status_code == 200


def test_estimation_rejects_stakeholder(
    client,
    estimation_payload,
):
    app.dependency_overrides[get_current_user] = lambda: {
        "uid": "stakeholder-user",
        "role": "stakeholder",
        "profile": {"active": True},
    }

    response = client.post(
        "/api/ocr/estimate",
        json=estimation_payload,
    )

    assert response.status_code == 403


# ==========================================
# INPUT VALIDATION
# ==========================================

def test_estimation_missing_facility_id(
    client,
    estimation_payload,
):
    del estimation_payload["facility_id"]

    response = client.post(
        "/api/ocr/estimate",
        json=estimation_payload,
    )

    assert response.status_code == 422


def test_estimation_empty_facility_id(
    client,
    estimation_payload,
):
    estimation_payload["facility_id"] = ""

    response = client.post(
        "/api/ocr/estimate",
        json=estimation_payload,
    )

    assert response.status_code == 422


def test_estimation_missing_facility_data(
    client,
    estimation_payload,
):
    del estimation_payload["facility_data"]

    response = client.post(
        "/api/ocr/estimate",
        json=estimation_payload,
    )

    assert response.status_code == 422


def test_estimation_invalid_extracted_fields(
    client,
    estimation_payload,
):
    estimation_payload["extracted_fields"] = []

    response = client.post(
        "/api/ocr/estimate",
        json=estimation_payload,
    )

    assert response.status_code == 422


# ==========================================
# EMPTY HISTORY
# ==========================================

def test_estimation_empty_history(
    client,
    estimation_payload,
    monkeypatch,
):
    expected = {
        "facility_id": "F001",
        "suggestions": {},
        "estimated_fields": [],
        "review_required": False,
        "auto_saved": False,
    }

    def mock_estimation(**kwargs):
        assert kwargs["history_records"] == []
        return expected

    monkeypatch.setattr(
        historical_estimation_router,
        "estimate_missing_energy_fields",
        mock_estimation,
    )

    estimation_payload["history_records"] = []

    response = client.post(
        "/api/ocr/estimate",
        json=estimation_payload,
    )

    assert response.status_code == 200
    assert response.json() == expected


# ==========================================
# ERROR HANDLING
# ==========================================

def test_estimation_value_error_returns_422(
    client,
    estimation_payload,
    monkeypatch,
):
    def mock_estimation(**kwargs):
        raise ValueError("Invalid estimation data.")

    monkeypatch.setattr(
        historical_estimation_router,
        "estimate_missing_energy_fields",
        mock_estimation,
    )

    response = client.post(
        "/api/ocr/estimate",
        json=estimation_payload,
    )

    assert response.status_code == 422
    assert response.json()["detail"] == "Invalid estimation data."


def test_estimation_unexpected_error_returns_500(
    client,
    estimation_payload,
    monkeypatch,
):
    def mock_estimation(**kwargs):
        raise RuntimeError("Unexpected failure.")

    monkeypatch.setattr(
        historical_estimation_router,
        "estimate_missing_energy_fields",
        mock_estimation,
    )

    response = client.post(
        "/api/ocr/estimate",
        json=estimation_payload,
    )

    assert response.status_code == 500
    assert response.json()["detail"] == (
        "Unable to complete historical estimation."
    )
