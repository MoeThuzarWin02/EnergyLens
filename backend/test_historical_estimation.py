
import pytest

from services.historical_estimation_service import (
    estimate_missing_energy_fields,
    calculate_statistics,
    get_confidence,
)


@pytest.fixture
def history_records():
    return [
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
    ]


@pytest.fixture
def facility_data():
    return {
        "facilitySize": 1000,
    }


def test_missing_consumption_estimated(
    history_records,
    facility_data,
):
    result = estimate_missing_energy_fields(
        "F001",
        {},
        facility_data,
        history_records,
    )

    assert result["suggestions"]["consumption_kwh"] == 1200
    assert result["review_required"] is True
    assert result["auto_saved"] is False


def test_missing_demand_estimated(
    history_records,
    facility_data,
):
    result = estimate_missing_energy_fields(
        "F001",
        {},
        facility_data,
        history_records,
    )

    assert result["suggestions"]["maximum_demand_kw"] == 60


def test_existing_values_are_preserved(
    history_records,
    facility_data,
):
    result = estimate_missing_energy_fields(
        "F001",
        {
            "consumption_kwh": 2000,
            "maximum_demand_kw": 80,
            "bill_amount_myr": 500,
        },
        facility_data,
        history_records,
    )

    assert result["suggestions"]["consumption_kwh"] == 2000
    assert result["suggestions"]["maximum_demand_kw"] == 80
    assert result["suggestions"]["bill_amount_myr"] == 500


def test_eui_is_calculated(
    history_records,
    facility_data,
):
    result = estimate_missing_energy_fields(
        "F001",
        {"consumption_kwh": 2000},
        facility_data,
        history_records,
    )

    assert result["suggestions"]["energy_use_intensity"] == 2.0

    eui = next(
        item for item in result["estimated_fields"]
        if item["field"] == "energy_use_intensity"
    )

    assert eui["requires_approval"] is True
    assert eui["auto_saved"] is False


def test_hourly_records_are_excluded(
    history_records,
    facility_data,
):
    history_records.append({
        "facility_id": "F001",
        "record_type": "hourly",
        "electricity_consumption_kwh": 999999,
        "peak_demand_kw": 999999,
    })

    result = estimate_missing_energy_fields(
        "F001",
        {},
        facility_data,
        history_records,
    )

    assert result["history_record_count"] == 3
    assert result["suggestions"]["consumption_kwh"] == 1200


def test_other_facility_records_are_excluded(
    history_records,
    facility_data,
):
    history_records.append({
        "facility_id": "F002",
        "record_type": "monthly_bill",
        "electricity_consumption_kwh": 999999,
        "peak_demand_kw": 999999,
    })

    result = estimate_missing_energy_fields(
        "F001",
        {},
        facility_data,
        history_records,
    )

    assert result["history_record_count"] == 3
    assert result["suggestions"]["consumption_kwh"] == 1200


def test_insufficient_history_does_not_estimate(
    facility_data,
):
    history = [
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
    ]

    result = estimate_missing_energy_fields(
        "F001",
        {},
        facility_data,
        history,
    )

    assert "consumption_kwh" not in result["suggestions"]
    assert "maximum_demand_kw" not in result["suggestions"]


def test_bill_amount_is_never_invented(
    history_records,
    facility_data,
):
    result = estimate_missing_energy_fields(
        "F001",
        {},
        facility_data,
        history_records,
    )

    assert "bill_amount_myr" not in result["suggestions"]


def test_all_estimates_require_approval(
    history_records,
    facility_data,
):
    result = estimate_missing_energy_fields(
        "F001",
        {},
        facility_data,
        history_records,
    )

    for item in result["estimated_fields"]:
        assert item["requires_approval"] is True
        assert item["auto_saved"] is False


def test_statistics_calculation():
    result = calculate_statistics([100, 200, 300])

    assert result["mean"] == 200
    assert result["median"] == 200
    assert result["count"] == 3


def test_confidence_levels():
    assert get_confidence(2) == "insufficient"
    assert get_confidence(3) == "low"
    assert get_confidence(5) == "medium"
    assert get_confidence(10) == "high"


def test_invalid_facility_id_raises_error():
    with pytest.raises(ValueError):
        estimate_missing_energy_fields(
            "",
            {},
            {},
            [],
        )


def test_invalid_extracted_fields_raise_error():
    with pytest.raises(ValueError):
        estimate_missing_energy_fields(
            "F001",
            [],
            {},
            [],
        )


def test_invalid_facility_data_raises_error():
    with pytest.raises(ValueError):
        estimate_missing_energy_fields(
            "F001",
            {},
            [],
            [],
        )
