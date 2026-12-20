
import pytest

from services.topsis_service import (
    calculate_topsis,
    normalize_voltage_level,
    calculate_entropy_weights,
)


def make_tariffs(facility_id, monthly_cost, peak):
    records = []

    for month in range(1, 13):
        records.append({
            "facility_id": facility_id,
            "tariff_type": "General",
            "voltage_level": "Low Voltage",
            "month": f"2026-{month:02d}",
            "total_electricity_cost_rm": monthly_cost,
            "estimated_peak_kw": peak,
            "tariff_doc_id": f"{facility_id}_{month}",
        })

    return records


def make_facility(facility_id, area, eui):
    return {
        "facilityId": facility_id,
        "facilityName": f"Facility {facility_id}",
        "active": True,
        "floor_area_m2": area,
        "eui_kwh_m2_year": eui,
    }


def test_voltage_normalization():
    assert normalize_voltage_level("LV") == "Low Voltage"
    assert normalize_voltage_level("HV") == "High Voltage"
    assert normalize_voltage_level("MV") == "Medium Voltage"
    assert normalize_voltage_level("unknown") is None


def test_entropy_weights_sum_to_one():
    criteria = [
        {"key": "a", "direction": "cost"},
        {"key": "b", "direction": "cost"},
    ]

    matrix = [
        {"a": 10, "b": 20},
        {"a": 20, "b": 40},
        {"a": 30, "b": 60},
    ]

    weights = calculate_entropy_weights(matrix, criteria)

    assert len(weights) == 2
    assert sum(item["weight"] for item in weights) == pytest.approx(1.0)


def test_topsis_complete_calculation():
    facilities = [
        make_facility("F001", 1000, 150),
        make_facility("F002", 2000, 100),
    ]

    tariffs = (
        make_tariffs("F001", 500, 80)
        + make_tariffs("F002", 400, 60)
    )

    result = calculate_topsis(
        facilities=facilities,
        energy_records=[],
        tariff_records=tariffs,
        voltage_scenario="LV",
    )

    assert len(result["rankings"]) == 2
    assert result["eligibleFacilityCount"] == 2
    assert len(result["weights"]) == 3
    assert result["bestFacility"]["facilityId"] == "F002"
    assert sum(item["weight"] for item in result["weights"]) == pytest.approx(1.0)


def test_duplicate_tariff_month_excludes_facility():
    facilities = [
        make_facility("F001", 1000, 150),
        make_facility("F002", 2000, 100),
    ]

    tariffs = (
        make_tariffs("F001", 500, 80)
        + make_tariffs("F002", 400, 60)
    )

    tariffs.append({
        **tariffs[0],
        "tariff_doc_id": "DUPLICATE",
    })

    result = calculate_topsis(
        facilities=facilities,
        tariff_records=tariffs,
        voltage_scenario="LV",
    )

    assert result["eligibleFacilityCount"] == 1
    assert any(
        "Duplicate" in item["reason"]
        for item in result["excludedFacilities"]
    )


def test_insufficient_facilities():
    result = calculate_topsis(
        facilities=[make_facility("F001", 1000, 150)],
        tariff_records=make_tariffs("F001", 500, 80),
        voltage_scenario="LV",
    )

    assert result["rankings"] == []
    assert result["eligibleFacilityCount"] == 1
    assert "At least two" in result["message"]


def test_invalid_voltage_raises_error():
    with pytest.raises(ValueError):
        calculate_topsis(
            facilities=[],
            voltage_scenario="INVALID",
        )
