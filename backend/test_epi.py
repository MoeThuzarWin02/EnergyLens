
import pytest

from services.epi_service import calculate_epi, get_rating


@pytest.fixture
def sample_facilities():
    return [
        {
            "facilityId": "F001",
            "facilityName": "Office A",
            "facilityType": "Office",
            "floor_area_m2": 1000,
            "annual_energy_kwh": 128000,
            "eui_kwh_m2_year": 128,
            "operating_hours_per_year": 2000,
        },
        {
            "facilityId": "F002",
            "facilityName": "Office B",
            "facilityType": "Office",
            "floor_area_m2": 1000,
            "annual_energy_kwh": 100000,
            "eui_kwh_m2_year": 100,
            "operating_hours_per_year": 2000,
        },
    ]


def test_epi_calculation(sample_facilities):
    result = calculate_epi(sample_facilities)

    assert len(result["results"]) == 2
    assert result["results"][0]["facilityId"] == "F002"

    assert result["results"][0]["epiScore"] == pytest.approx(128)


def test_epi_ranking(sample_facilities):
    result = calculate_epi(sample_facilities)

    assert result["results"][0]["rank"] == 1
    assert result["results"][1]["rank"] == 2


def test_epi_missing_floor_area():
    result = calculate_epi([
        {
            "facilityId": "F003",
            "annual_energy_kwh": 100000,
            "eui_kwh_m2_year": 100,
            "facilityType": "Office",
        }
    ])

    assert len(result["results"]) == 0
    assert len(result["excluded"]) == 1


def test_epi_invalid_reference_eui():
    result = calculate_epi([
        {
            "facilityId": "F004",
            "facilityType": "Office",
            "floor_area_m2": 1000,
            "annual_energy_kwh": 100000,
            "eui_kwh_m2_year": 0,
        }
    ])

    assert len(result["excluded"]) == 1


def test_epi_unknown_building_type():
    result = calculate_epi([
        {
            "facilityId": "F005",
            "facilityType": "Unknown Building",
            "floor_area_m2": 1000,
            "annual_energy_kwh": 100000,
            "eui_kwh_m2_year": 100,
        }
    ])

    assert len(result["excluded"]) == 1
    assert "benchmark mapping" in result["excluded"][0]["reason"]


def test_epi_operating_hours_fallback():
    result = calculate_epi([
        {
            "facilityId": "F006",
            "facilityType": "Office",
            "floor_area_m2": 1000,
            "annual_energy_kwh": 128000,
            "eui_kwh_m2_year": 128,
            "operating_hours_per_year": 0,
        }
    ])

    item = result["results"][0]

    assert item["operatingHours"] == 2000
    assert item["operatingHoursAssumed"] is True


def test_epi_rating():
    assert get_rating(130) == "Excellent"
    assert get_rating(110) == "Good"
    assert get_rating(80) == "Moderate"
    assert get_rating(60) == "Needs Improvement"


def test_empty_facilities():
    result = calculate_epi([])

    assert result["results"] == []
    assert result["excluded"] == []
