
# ==============================================
# ENERGYLENS HISTORICAL ESTIMATION SERVICE
# Monthly Electricity Bill Estimation
# ==============================================

import math
from statistics import mean, median

from google.cloud.firestore_v1 import FieldFilter

from services.firebase_service import db


ENERGY_COLLECTION = "energy_data"

MAX_HISTORY_RECORDS = 100
MIN_HISTORY_RECORDS = 3


# ==============================================
# NUMERIC VALIDATION
# ==============================================

def valid_number(value):
    """Return a valid non-negative number or None."""

    if value is None or isinstance(value, bool):
        return None

    try:
        number = float(value)

        if not math.isfinite(number) or number < 0:
            return None

        return number

    except (TypeError, ValueError):
        return None


# ==============================================
# HISTORICAL RECORD RETRIEVAL
# ==============================================

def get_facility_energy_history(facility_id):
    """
    Retrieve monthly bill records for one facility.

    Hourly records are explicitly excluded.
    """

    if not facility_id:
        raise ValueError("Facility ID is required.")

    query = (
        db.collection(ENERGY_COLLECTION)
        .where(
            filter=FieldFilter(
                "facility_id", "==", facility_id
            )
        )
        .where(
            filter=FieldFilter(
                "record_type", "==", "monthly_bill"
            )
        )
        .order_by("record_date", direction="DESCENDING")
        .limit(MAX_HISTORY_RECORDS)
    )

    documents = query.stream()

    return [
        {
            **document.to_dict(),
            "energy_id": document.id,
        }
        for document in documents
    ]


# ==============================================
# OUTLIER FILTERING
# ==============================================

def remove_outliers(values):
    """
    Remove extreme observations using the IQR method.

    Outlier filtering is only applied when at least
    four valid observations are available.
    """

    if len(values) < 4:
        return values, 0

    sorted_values = sorted(values)

    from statistics import quantiles

    quartiles = quantiles(
        sorted_values,
        n=4,
        method="inclusive"
    )

    q1 = quartiles[0]
    q3 = quartiles[2]

    iqr = q3 - q1

    lower_bound = q1 - (1.5 * iqr)
    upper_bound = q3 + (1.5 * iqr)

    filtered = [
        value
        for value in values
        if lower_bound <= value <= upper_bound
    ]

    return filtered, len(values) - len(filtered)


# ==============================================
# HISTORICAL STATISTICS
# ==============================================

def calculate_statistics(values):
    """Calculate mean, median and sample count."""

    valid_values = [
        number
        for value in values
        if (number := valid_number(value)) is not None
    ]

    filtered_values, outliers_removed = remove_outliers(
        valid_values
    )

    if not filtered_values:
        return {
            "mean": None,
            "median": None,
            "count": 0,
            "outliers_removed": outliers_removed,
        }

    return {
        "mean": round(mean(filtered_values), 4),
        "median": round(median(filtered_values), 4),
        "count": len(filtered_values),
        "outliers_removed": outliers_removed,
    }


# ==============================================
# ESTIMATION CONFIDENCE
# ==============================================

def get_confidence(sample_count):
    """
    Sample-count indicator, not a calibrated
    statistical probability.
    """

    if sample_count >= 10:
        return "high"

    if sample_count >= 5:
        return "medium"

    if sample_count >= MIN_HISTORY_RECORDS:
        return "low"

    return "insufficient"


# ==============================================
# ESTIMATION HELPER
# ==============================================

def create_estimate(field, value, stats, method):
    return {
        "field": field,
        "value": value,
        "method": method,
        "sample_count": stats["count"],
        "confidence": get_confidence(stats["count"]),
        "requires_approval": True,
        "auto_saved": False,
    }


# ==============================================
# ESTIMATE MISSING ENERGY VALUES
# ==============================================

def estimate_missing_energy_fields(
    facility_id,
    extracted_fields,
    facility_data,
    history_records=None,
):
    """
    Estimate missing monthly electricity bill fields.

    Only monthly_bill history is used.

    This function NEVER writes to Firestore.

    All estimated values require Staff approval.
    """

    if not facility_id:
        raise ValueError("Facility ID is required.")

    if not isinstance(extracted_fields, dict):
        raise ValueError(
            "Extracted fields must be a dictionary."
        )

    if not isinstance(facility_data, dict):
        raise ValueError(
            "Facility information is required."
        )

    # Allow injected history for automated tests.
    history = (
        get_facility_energy_history(facility_id)
        if history_records is None
        else history_records
    )

    # Never mix hourly observations with monthly bills.
    history = [
        record
        for record in history
        if record.get("record_type") == "monthly_bill"
        and record.get("facility_id") == facility_id
    ]

    # ------------------------------------------
    # HISTORICAL CONSUMPTION STATISTICS
    # ------------------------------------------

    consumption_stats = calculate_statistics([
        record.get("electricity_consumption_kwh")
        for record in history
    ])

    demand_stats = calculate_statistics([
        record.get("peak_demand_kw")
        for record in history
    ])

    suggestions = {}
    estimated_fields = []

    # ------------------------------------------
    # CURRENT ELECTRICITY CONSUMPTION
    # ------------------------------------------

    consumption = valid_number(
        extracted_fields.get("consumption_kwh")
    )

    if consumption is not None:

        suggestions["consumption_kwh"] = consumption

    elif consumption_stats["count"] >= MIN_HISTORY_RECORDS:

        recommended = consumption_stats["median"]

        suggestions["consumption_kwh"] = recommended

        estimated_fields.append(
            create_estimate(
                "consumption_kwh",
                recommended,
                consumption_stats,
                "historical_median",
            )
        )

    # ------------------------------------------
    # MAXIMUM DEMAND
    # ------------------------------------------

    demand = valid_number(
        extracted_fields.get("maximum_demand_kw")
    )

    if demand is not None:

        suggestions["maximum_demand_kw"] = demand

    elif demand_stats["count"] >= MIN_HISTORY_RECORDS:

        recommended = demand_stats["median"]

        suggestions["maximum_demand_kw"] = recommended

        estimated_fields.append(
            create_estimate(
                "maximum_demand_kw",
                recommended,
                demand_stats,
                "historical_median",
            )
        )

    # ------------------------------------------
    # HISTORICAL CONSUMPTION
    # ------------------------------------------

    if consumption_stats["count"] >= MIN_HISTORY_RECORDS:

        historical_value = consumption_stats["mean"]

        suggestions["historical_consumption"] = historical_value

        estimated_fields.append(
            create_estimate(
                "historical_consumption",
                historical_value,
                consumption_stats,
                "historical_mean",
            )
        )

    # ------------------------------------------
    # ENERGY USE INTENSITY
    # ------------------------------------------

    facility_size = valid_number(
        facility_data.get("facilitySize")
    )

    final_consumption = suggestions.get(
        "consumption_kwh"
    )

    if (
        final_consumption is not None
        and facility_size is not None
        and facility_size > 0
    ):

        eui = round(
            final_consumption / facility_size,
            4
        )

        suggestions["energy_use_intensity"] = eui

        estimated_fields.append({
            "field": "energy_use_intensity",
            "value": eui,
            "method": "derived_from_consumption",
            "sample_count": consumption_stats["count"],
            "confidence": get_confidence(
                consumption_stats["count"]
            ),
            "requires_approval": True,
            "auto_saved": False,
        })

    # ------------------------------------------
    # BILL AMOUNT
    # ------------------------------------------

    bill_amount = valid_number(
        extracted_fields.get("bill_amount_myr")
    )

    if bill_amount is not None:
        suggestions["bill_amount_myr"] = bill_amount

    # Missing bill amounts remain unresolved.
    # We do not invent monetary values.

    # ------------------------------------------
    # FINAL RESULT
    # ------------------------------------------

    return {
        "facility_id": facility_id,

        "record_type": "monthly_bill",

        "suggestions": suggestions,

        "estimated_fields": estimated_fields,

        "historical_statistics": {
            "electricity_consumption_kwh": consumption_stats,
            "peak_demand_kw": demand_stats,
        },

        "history_record_count": len(history),

        "review_required": bool(estimated_fields),

        "auto_saved": False,
    }
