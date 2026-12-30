
import re
from datetime import date, datetime, timezone


# ==========================================
# DATE HELPERS
# ==========================================


def get_valid_date(value):
    if not value:
        return None

    if isinstance(value, datetime):
        return value

    if isinstance(value, date):
        return datetime.combine(value, datetime.min.time())

    # Handle Firestore Timestamp serialized through JSON
    if isinstance(value, dict):
        seconds = value.get("seconds", value.get("_seconds"))
        nanoseconds = value.get(
            "nanoseconds",
            value.get("_nanoseconds", 0)
        )

        if seconds is not None:
            try:
                return datetime.fromtimestamp(
                    float(seconds) +
                    float(nanoseconds or 0) / 1_000_000_000,
                    tz=timezone.utc
                )
            except (TypeError, ValueError, OverflowError, OSError):
                return None

    if hasattr(value, "to_datetime"):
        try:
            return value.to_datetime()
        except Exception:
            return None

    if hasattr(value, "to_date"):
        try:
            return value.to_date()
        except Exception:
            return None

    if isinstance(value, str):
        try:
            return datetime.fromisoformat(
                value.replace("Z", "+00:00")
            )
        except ValueError:
            return None

    return None


def get_record_month(record):
    month = record.get("month")

    if isinstance(month, str) and re.fullmatch(
        r"\d{4}-\d{2}", month
    ):
        year, month_number = map(int, month.split("-"))

        if 1 <= month_number <= 12:
            return month

    record_date = get_valid_date(
        record.get("record_date") or
        record.get("timestamp")
    )

    if not record_date:
        return None

    return record_date.strftime("%Y-%m")


def get_numeric_value(value):
    if value is None or isinstance(value, bool):
        return None

    try:
        number = float(value)

        if number < 0:
            return None

        return number

    except (TypeError, ValueError):
        return None


# ==========================================
# MONTHLY ENERGY BASELINE
# ==========================================

def calculate_monthly_energy_baseline(
    energy_records,
    facility_id,
    selected_month,
):
    if not isinstance(energy_records, list):
        raise ValueError(
            "Energy records must be a list."
        )

    if not facility_id or not selected_month:
        raise ValueError(
            "Facility and reporting month are required."
        )

    matching_records = [
        record
        for record in energy_records
        if isinstance(record, dict)
        and str(record.get("facility_id")) == str(facility_id)
        and get_record_month(record) == selected_month
    ]

    # Remove duplicate records.
    unique_records = {}

    for index, record in enumerate(matching_records):
        record_id = (
            record.get("energy_id") or
            record.get("id")
        )

        unique_key = (
            str(record_id)
            if record_id
            else f"{selected_month}-{index}"
        )

        if unique_key not in unique_records:
            unique_records[unique_key] = record

    records = list(unique_records.values())

    if not records:
        return {
            "available": False,
            "facilityId": facility_id,
            "month": selected_month,
            "baselineKwh": 0,
            "recordCount": 0,
            "message": "No energy records found for this month.",
        }

    baseline_kwh = 0
    invalid_count = 0

    for record in records:
        consumption = get_numeric_value(
            record.get("electricity_consumption_kwh")
        )

        if consumption is None:
            invalid_count += 1
            continue

        baseline_kwh += consumption

    if baseline_kwh <= 0:
        return {
            "available": False,
            "facilityId": facility_id,
            "month": selected_month,
            "baselineKwh": 0,
            "recordCount": len(records),
            "invalidRecordCount": invalid_count,
            "message": "No valid energy consumption values found.",
        }

    return {
        "available": True,
        "facilityId": facility_id,
        "month": selected_month,
        "baselineKwh": baseline_kwh,
        "recordCount": len(records),
        "invalidRecordCount": invalid_count,
        "message": "Energy baseline calculated successfully.",
    }


# ==========================================
# MONTHLY COST BASELINE
# ==========================================

def find_monthly_cost_baseline(
    cost_records,
    facility_id,
    selected_month,
    selected_cost_record_id=None,
):
    if not isinstance(cost_records, list):
        raise ValueError(
            "Cost records must be a list."
        )

    matching_records = [
        record
        for record in cost_records
        if isinstance(record, dict)
        and str(record.get("facility_id")) == str(facility_id)
        and get_record_month(record) == selected_month
    ]

    if selected_cost_record_id:
        matching_records = [
            record
            for record in matching_records
            if str(
                record.get("cost_id") or record.get("id")
            ) == str(selected_cost_record_id)
        ]

    if not matching_records:
        return {
            "available": False,
            "message": "No matching monthly cost record found.",
        }

    if len(matching_records) > 1:
        return {
            "available": False,
            "requiresSelection": True,
            "candidates": matching_records,
            "message": (
                "Multiple monthly cost records exist. "
                "Select the appropriate tariff scenario."
            ),
        }

    record = matching_records[0]

    cost = get_numeric_value(
        record.get("total_electricity_cost_rm")
        if record.get("total_electricity_cost_rm") is not None
        else record.get("electricity_cost")
    )

    if cost is None:
        return {
            "available": False,
            "message": "The monthly electricity cost is invalid.",
        }

    return {
        "available": True,
        "costRecord": record,
        "baselineCost": cost,
        "monthlyEnergyKwh": get_numeric_value(
            record.get("monthly_energy_kwh")
        ),
        "costPerKwh": get_numeric_value(
            record.get("cost_per_kwh")
        ),
        "isTestData": record.get("is_test_data") is True,
        "dataType": record.get("data_type") or "Unspecified",
        "tariffType": record.get("tariff_type") or "Unspecified",
        "message": "Monthly cost record retrieved successfully.",
    }


# ==========================================
# ENERGY SAVINGS SIMULATION
# ==========================================

def calculate_energy_simulation(
    energy_records,
    cost_records,
    facility_id,
    selected_month,
    reduction_percent,
    cost_record_id=None,
):
    try:
        reduction = float(reduction_percent)

        if isinstance(reduction_percent, bool):
            raise ValueError()

    except (TypeError, ValueError):
        raise ValueError(
            "Reduction target must be a valid number."
        )

    if not 0 <= reduction <= 50:
        raise ValueError(
            "Reduction target must be between 0% and 50%."
        )

    energy = calculate_monthly_energy_baseline(
        energy_records,
        facility_id,
        selected_month,
    )

    if not energy["available"]:
        return {
            "available": False,
            "message": energy["message"],
        }

    cost = find_monthly_cost_baseline(
        cost_records,
        facility_id,
        selected_month,
        cost_record_id,
    )

    if not cost["available"]:
        return {
            "available": False,
            "message": cost["message"],
            "requiresSelection": cost.get(
                "requiresSelection", False
            ),
            "costCandidates": cost.get("candidates", []),
        }

    rate = reduction / 100

    energy_saved = energy["baselineKwh"] * rate
    projected_energy = energy["baselineKwh"] - energy_saved

    # Proportional electricity cost estimate.
    # Fixed charges may not decrease with consumption.

    estimated_cost_saved = cost["baselineCost"] * rate
    projected_cost = cost["baselineCost"] - estimated_cost_saved

    warnings = []

    if cost["isTestData"]:
        warnings.append(
            "The selected electricity cost record is synthetic test data."
        )

    if energy.get("invalidRecordCount", 0) > 0:
        warnings.append(
            f'{energy["invalidRecordCount"]} energy records '
            "were excluded because their consumption values were invalid."
        )

    monthly_energy = cost["monthlyEnergyKwh"]

    if monthly_energy is not None:
        difference = abs(
            monthly_energy - energy["baselineKwh"]
        )

        tolerance = max(
            0.01,
            energy["baselineKwh"] * 0.01,
        )

        if difference > tolerance:
            warnings.append(
                "The monthly energy value in the cost record "
                "differs from aggregated hourly energy records."
            )

    selected_record = cost["costRecord"]

    return {
        "available": True,
        "facilityId": facility_id,
        "month": selected_month,
        "reductionPercent": reduction,
        "baselineKwh": energy["baselineKwh"],
        "energySavedKwh": energy_saved,
        "projectedKwh": projected_energy,
        "baselineCost": cost["baselineCost"],
        "estimatedCostSaved": estimated_cost_saved,
        "projectedCost": projected_cost,
        "recordCount": energy["recordCount"],
        "costRecordId": (
            selected_record.get("cost_id")
            or selected_record.get("id")
        ),
        "isTestData": cost["isTestData"],
        "dataType": cost["dataType"],
        "tariffType": cost["tariffType"],
        "costCalculationMethod": "Proportional estimate",
        "warnings": warnings,
        "message": "Simulation calculated successfully.",
    }
