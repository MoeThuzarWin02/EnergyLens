
from services.prediction_service import (
    get_predictions,
    validate_prediction,
    get_accessible_facility_ids,
)


def sample_records():
    return [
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
        {
            "prediction_id": "P003",
            "facility_id": "F003",
            "prediction_date": "2026-12-17T10:00:00Z",
            "predicted_energy_kwh": 900,
            "actual_energy_kwh": 920,
        },
    ]


def test_manager_can_access_all_facilities():
    user = {
        "uid": "manager1",
        "role": "manager",
        "profile": {},
    }

    result = get_predictions(sample_records(), user)

    assert result["totalRecords"] == 3
    assert result["accessibleFacilities"] is None


def test_analyst_can_access_all_facilities():
    user = {
        "uid": "analyst1",
        "role": "analyst",
        "profile": {},
    }

    result = get_predictions(sample_records(), user)

    assert result["totalRecords"] == 3


def test_staff_only_accesses_assigned_facilities():
    user = {
        "uid": "staff1",
        "role": "staff",
        "profile": {
            "facilityIds": ["F001", "F003"],
        },
    }

    result = get_predictions(sample_records(), user)

    assert result["totalRecords"] == 2

    returned_ids = {
        item["facility_id"]
        for item in result["predictions"]
    }

    assert returned_ids == {"F001", "F003"}


def test_stakeholder_only_accesses_assigned_facilities():
    user = {
        "uid": "stakeholder1",
        "role": "stakeholder",
        "profile": {
            "facilityIds": ["F002"],
        },
    }

    result = get_predictions(sample_records(), user)

    assert result["totalRecords"] == 1
    assert result["predictions"][0]["facility_id"] == "F002"


def test_predictions_sorted_newest_first():
    user = {
        "uid": "manager1",
        "role": "manager",
        "profile": {},
    }

    result = get_predictions(sample_records(), user)

    dates = [
        item["prediction_date"]
        for item in result["predictions"]
    ]

    assert dates == sorted(dates, reverse=True)


def test_invalid_prediction_is_excluded():
    records = sample_records()

    records.append({
        "prediction_id": "INVALID",
        "facility_id": "F001",
        "prediction_date": "invalid-date",
        "predicted_energy_kwh": 100,
    })

    user = {
        "uid": "manager1",
        "role": "manager",
        "profile": {},
    }

    result = get_predictions(records, user)

    assert result["totalRecords"] == 3


def test_negative_prediction_is_excluded():
    record = {
        "facility_id": "F001",
        "prediction_date": "2026-12-18",
        "predicted_energy_kwh": -100,
    }

    assert validate_prediction(record) is None


def test_missing_facility_id_is_excluded():
    record = {
        "prediction_date": "2026-12-18",
        "predicted_energy_kwh": 100,
    }

    assert validate_prediction(record) is None


def test_empty_facility_assignment_returns_empty():
    user = {
        "uid": "staff1",
        "role": "staff",
        "profile": {
            "facilityIds": [],
        },
    }

    result = get_predictions(sample_records(), user)

    assert result["totalRecords"] == 0


def test_invalid_role_is_rejected():
    user = {
        "uid": "unknown",
        "role": "unknown",
        "profile": {},
    }

    try:
        get_predictions(sample_records(), user)
        assert False, "Expected ValueError"
    except ValueError as error:
        assert "Invalid user role" in str(error)


def test_missing_user_is_rejected():
    try:
        get_predictions(sample_records(), {})
        assert False, "Expected ValueError"
    except ValueError as error:
        assert "authentication" in str(error).lower()


def test_empty_records():
    user = {
        "uid": "manager1",
        "role": "manager",
        "profile": {},
    }

    result = get_predictions([], user)

    assert result["predictions"] == []
    assert result["totalRecords"] == 0
