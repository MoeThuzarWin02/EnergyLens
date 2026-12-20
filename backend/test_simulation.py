
import pytest

from services.simulation_service import (
    calculate_monthly_energy_baseline,
    find_monthly_cost_baseline,
    calculate_energy_simulation,
)


@pytest.fixture
def energy_records():
    return [
        {
            "id": "E001",
            "facility_id": "F001",
            "month": "2026-01",
            "electricity_consumption_kwh": 1000,
        },
        {
            "id": "E002",
            "facility_id": "F001",
            "month": "2026-01",
            "electricity_consumption_kwh": 2000,
        },
        {
            "id": "E003",
            "facility_id": "F001",
            "month": "2026-02",
            "electricity_consumption_kwh": 500,
        },
    ]


@pytest.fixture
def cost_records():
    return [
        {
            "id": "C001",
            "facility_id": "F001",
            "month": "2026-01",
            "total_electricity_cost_rm": 1500,
            "is_test_data": False,
            "tariff_type": "General",
        }
    ]


def test_monthly_energy_baseline(energy_records):
    result = calculate_monthly_energy_baseline(
        energy_records,
        "F001",
        "2026-01",
    )

    assert result["available"] is True
    assert result["baselineKwh"] == 3000
    assert result["recordCount"] == 2


def test_energy_baseline_filters_facility(energy_records):
    result = calculate_monthly_energy_baseline(
        energy_records,
        "F002",
        "2026-01",
    )

    assert result["available"] is False
    assert result["baselineKwh"] == 0


def test_energy_baseline_removes_duplicates():
    records = [
        {
            "id": "E001",
            "facility_id": "F001",
            "month": "2026-01",
            "electricity_consumption_kwh": 1000,
        },
        {
            "id": "E001",
            "facility_id": "F001",
            "month": "2026-01",
            "electricity_consumption_kwh": 1000,
        },
    ]

    result = calculate_monthly_energy_baseline(
        records,
        "F001",
        "2026-01",
    )

    assert result["baselineKwh"] == 1000
    assert result["recordCount"] == 1


def test_invalid_energy_values_are_excluded():
    records = [
        {
            "id": "E001",
            "facility_id": "F001",
            "month": "2026-01",
            "electricity_consumption_kwh": 1000,
        },
        {
            "id": "E002",
            "facility_id": "F001",
            "month": "2026-01",
            "electricity_consumption_kwh": "invalid",
        },
    ]

    result = calculate_monthly_energy_baseline(
        records,
        "F001",
        "2026-01",
    )

    assert result["baselineKwh"] == 1000
    assert result["invalidRecordCount"] == 1


def test_monthly_cost_baseline(cost_records):
    result = find_monthly_cost_baseline(
        cost_records,
        "F001",
        "2026-01",
    )

    assert result["available"] is True
    assert result["baselineCost"] == 1500


def test_multiple_cost_records_require_selection():
    records = [
        {
            "id": "C001",
            "facility_id": "F001",
            "month": "2026-01",
            "total_electricity_cost_rm": 1500,
        },
        {
            "id": "C002",
            "facility_id": "F001",
            "month": "2026-01",
            "total_electricity_cost_rm": 1800,
        },
    ]

    result = find_monthly_cost_baseline(
        records,
        "F001",
        "2026-01",
    )

    assert result["available"] is False
    assert result["requiresSelection"] is True
    assert len(result["candidates"]) == 2


def test_simulation_calculation(energy_records, cost_records):
    result = calculate_energy_simulation(
        energy_records=energy_records,
        cost_records=cost_records,
        facility_id="F001",
        selected_month="2026-01",
        reduction_percent=10,
    )

    assert result["available"] is True
    assert result["baselineKwh"] == 3000
    assert result["energySavedKwh"] == 300
    assert result["projectedKwh"] == 2700
    assert result["baselineCost"] == 1500
    assert result["estimatedCostSaved"] == 150
    assert result["projectedCost"] == 1350


@pytest.mark.parametrize(
    "reduction",
    [-1, 51, 100, "invalid"],
)
def test_invalid_reduction_percentage(
    energy_records,
    cost_records,
    reduction,
):
    with pytest.raises(ValueError):
        calculate_energy_simulation(
            energy_records,
            cost_records,
            "F001",
            "2026-01",
            reduction,
        )


def test_cost_selection(energy_records):
    records = [
        {
            "id": "C001",
            "facility_id": "F001",
            "month": "2026-01",
            "total_electricity_cost_rm": 1500,
        },
        {
            "id": "C002",
            "facility_id": "F001",
            "month": "2026-01",
            "total_electricity_cost_rm": 1800,
        },
    ]

    result = calculate_energy_simulation(
        energy_records,
        records,
        "F001",
        "2026-01",
        10,
        "C002",
    )

    assert result["available"] is True
    assert result["baselineCost"] == 1800
    assert result["estimatedCostSaved"] == 180


def test_missing_energy_returns_unavailable(cost_records):
    result = calculate_energy_simulation(
        [],
        cost_records,
        "F001",
        "2026-01",
        10,
    )

    assert result["available"] is False


def test_invalid_monthly_date_is_ignored():
    records = [
        {
            "id": "E001",
            "facility_id": "F001",
            "month": "invalid",
            "electricity_consumption_kwh": 1000,
        }
    ]

    result = calculate_monthly_energy_baseline(
        records,
        "F001",
        "2026-01",
    )

    assert result["available"] is False
