
# ==============================================
# ENERGYLENS HISTORICAL ESTIMATION SERVICE
# Facility-Specific Monthly Energy Estimation
# ==============================================

import calendar
import math

from collections import defaultdict
from datetime import datetime, timezone
from statistics import mean, median, quantiles

from google.cloud.firestore_v1 import FieldFilter

from services.firebase_service import db


# ==============================================
# CONFIGURATION
# ==============================================

ENERGY_COLLECTION = "energy_data"

HOURLY_SOURCE = "facility_hourly.parquet"

PAGE_SIZE = 100

MIN_HISTORY_MONTHS = 3

# Flag months where 50% or more hourly readings
# are zero.
ZERO_READING_RATIO_THRESHOLD = 0.50


# ==============================================
# NUMERIC VALIDATION
# ==============================================

def valid_number(value):
    """
    Return a valid non-negative finite number or None.
    """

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
    Retrieve hourly energy records for one facility.

    Only the hourly synthetic master dataset is used.

    Daily synthetic test observations are excluded.
    """

    if not facility_id:
        raise ValueError("Facility ID is required.")

    query = (
        db.collection(ENERGY_COLLECTION)
        .where(
            filter=FieldFilter(
                "facility_id",
                "==",
                facility_id
            )
        )
        .where(
            filter=FieldFilter(
                "sourceFile",
                "==",
                HOURLY_SOURCE
            )
        )
        .limit(PAGE_SIZE)
    )

    records = []
    last_document = None

    while True:

        page_query = query

        if last_document is not None:
            page_query = page_query.start_after(
                last_document
            )

        documents = list(
            page_query.stream(timeout=120)
        )

        if not documents:
            break

        for document in documents:

            data = document.to_dict() or {}

            records.append({
                **data,
                "energy_id": document.id,
            })

        last_document = documents[-1]

    return records


# ==============================================
# MONTHLY HISTORICAL AGGREGATION
# ==============================================

def aggregate_monthly_consumption(
    facility_id,
    history_records,
):
    """
    Aggregate hourly electricity consumption into
    complete calendar-month totals.

    Data-quality rules:

    1. Only the specified facility is accepted.
    2. Only hourly master dataset records are accepted.
    3. Duplicate timestamps are excluded.
    4. Invalid records are excluded.
    5. Incomplete calendar months are excluded.
    6. Months with suspicious zero-reading ratios
       are excluded from historical estimation.

    Suspicious and incomplete months are reported
    separately for manual review.
    """

    monthly_records = defaultdict(dict)

    duplicate_timestamps = 0
    invalid_records = 0

    # ------------------------------------------
    # 1. VALIDATE AND GROUP HOURLY RECORDS
    # ------------------------------------------

    for record in history_records:

        if record.get("facility_id") != facility_id:
            continue

        if record.get("sourceFile") != HOURLY_SOURCE:
            continue

        timestamp = record.get("timestamp")

        consumption = valid_number(
            record.get("electricity_consumption_kwh")
        )

        if not isinstance(timestamp, datetime):
            invalid_records += 1
            continue

        if consumption is None:
            invalid_records += 1
            continue

        if timestamp.tzinfo is None:
            timestamp = timestamp.replace(
                tzinfo=timezone.utc
            )

        timestamp = timestamp.astimezone(
            timezone.utc
        )

        # Hourly observations must align to an hour.
        if (
            timestamp.minute != 0
            or timestamp.second != 0
            or timestamp.microsecond != 0
        ):
            invalid_records += 1
            continue

        month = timestamp.strftime("%Y-%m")

        timestamp_key = timestamp.isoformat()

        # Exclude duplicate timestamps.
        if timestamp_key in monthly_records[month]:

            duplicate_timestamps += 1
            continue

        monthly_records[month][timestamp_key] = (
            consumption
        )

    # ------------------------------------------
    # 2. CHECK MONTHLY DATA QUALITY
    # ------------------------------------------

    complete_months = {}

    incomplete_months = {}

    suspicious_zero_months = {}

    accepted_hourly_records = 0

    for month, observations in sorted(
        monthly_records.items()
    ):

        year, month_number = map(
            int,
            month.split("-")
        )

        expected_hours = (
            calendar.monthrange(
                year,
                month_number
            )[1] * 24
        )

        values = list(observations.values())

        observed_hours = len(values)

        # --------------------------------------
        # Check calendar-month completeness
        # --------------------------------------

        if observed_hours != expected_hours:

            incomplete_months[month] = {
                "observed_hours": observed_hours,
                "expected_hours": expected_hours,
                "missing_hours": (
                    expected_hours - observed_hours
                ),
                "reason": "incomplete_calendar_month",
            }

            continue

        # --------------------------------------
        # Detect suspicious zero readings
        # --------------------------------------

        zero_count = sum(
            value == 0
            for value in values
        )

        positive_count = (
            observed_hours - zero_count
        )

        zero_ratio = (
            zero_count / observed_hours
        )

        if (
            zero_ratio >= ZERO_READING_RATIO_THRESHOLD
        ):

            suspicious_zero_months[month] = {
                "zero_readings": zero_count,
                "positive_readings": positive_count,
                "observed_hours": observed_hours,
                "zero_ratio": round(zero_ratio, 4),
                "zero_percentage": round(
                    zero_ratio * 100,
                    2
                ),
                "reason": "high_zero_reading_ratio",
            }

            continue

        # --------------------------------------
        # Accept valid complete months
        # --------------------------------------

        complete_months[month] = round(
            sum(values),
            4
        )

        accepted_hourly_records += observed_hours

    # ------------------------------------------
    # 3. RETURN AGGREGATION RESULTS
    # ------------------------------------------

    return {
        "monthly_consumption": complete_months,

        "incomplete_months": incomplete_months,

        "suspicious_zero_months": (
            suspicious_zero_months
        ),

        "duplicate_timestamps": duplicate_timestamps,

        "invalid_records": invalid_records,

        "hourly_records_used": (
            accepted_hourly_records
        ),

        "accepted_month_count": len(
            complete_months
        ),
    }


# ==============================================
# HISTORICAL STATISTICS
# ==============================================

def calculate_statistics(values):
    """
    Calculate historical monthly energy statistics.

    Statistics:
    - Ordinary mean
    - Median
    - IQR-filtered mean

    IQR filtering removes extreme statistical outliers
    before calculating the recommended mean.

    IQR filtering is applied only when at least
    four observations are available.
    """

    valid_values = [
        number
        for value in values
        if (
            number := valid_number(value)
        ) is not None
    ]

    if not valid_values:

        return {
            "mean": None,
            "median": None,
            "filtered_mean": None,
            "count": 0,
            "filtered_count": 0,
            "outliers_removed": 0,
            "outliers": [],
            "q1": None,
            "q3": None,
            "iqr": None,
        }

    filtered_values = valid_values.copy()

    outliers = []

    q1 = None
    q3 = None
    iqr = None

    # ------------------------------------------
    # IQR OUTLIER DETECTION
    # ------------------------------------------

    if len(valid_values) >= 4:

        q1, _, q3 = quantiles(
            valid_values,
            n=4,
            method="inclusive"
        )

        iqr = q3 - q1

        lower_bound = q1 - (1.5 * iqr)

        upper_bound = q3 + (1.5 * iqr)

        # Identify extreme values.
        outliers = [
            value
            for value in valid_values
            if (
                value < lower_bound
                or value > upper_bound
            )
        ]

        # Keep values inside the IQR boundaries.
        filtered_values = [
            value
            for value in valid_values
            if (
                lower_bound <= value <= upper_bound
            )
        ]

    # Safety fallback.
    if not filtered_values:
        filtered_values = valid_values.copy()
        outliers = []

    # ------------------------------------------
    # RETURN STATISTICS
    # ------------------------------------------

    return {
        "mean": round(
            mean(valid_values),
            4
        ),

        "median": round(
            median(valid_values),
            4
        ),

        "filtered_mean": round(
            mean(filtered_values),
            4
        ),

        "count": len(valid_values),

        "filtered_count": len(filtered_values),

        "outliers_removed": len(outliers),

        "outliers": [
            round(value, 4)
            for value in outliers
        ],

        "q1": (
            round(q1, 4)
            if q1 is not None
            else None
        ),

        "q3": (
            round(q3, 4)
            if q3 is not None
            else None
        ),

        "iqr": (
            round(iqr, 4)
            if iqr is not None
            else None
        ),
    }


# ==============================================
# ESTIMATION CONFIDENCE
# ==============================================

def get_confidence(sample_count):
    """
    Sample-count-based confidence indicator.

    This is not a calibrated statistical probability.
    """

    if sample_count >= 10:
        return "high"

    if sample_count >= 5:
        return "medium"

    if sample_count >= MIN_HISTORY_MONTHS:
        return "low"

    return "insufficient"


# ==============================================
# ESTIMATION RESULT
# ==============================================

def create_estimate(
    field,
    value,
    sample_count,
    method,
):
    """
    Create a historical estimation suggestion.

    All estimates require staff approval.
    Nothing is automatically saved.
    """

    return {
        "field": field,

        "value": value,

        "method": method,

        "sample_count": sample_count,

        "confidence": get_confidence(
            sample_count
        ),

        "data_origin": (
            "ENERGYLENS_SYNTHETIC_MASTER"
        ),

        "is_synthetic": True,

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
    Estimate missing electricity consumption using
    facility-specific complete historical hourly data.

    Historical estimation rules:

    - Uses facility-specific hourly records only.
    - Excludes sparse daily synthetic observations.
    - Excludes incomplete calendar months.
    - Excludes suspicious zero-reading months.
    - Uses IQR-filtered monthly mean.
    - Never estimates bill amount.
    - Never estimates maximum demand.
    - Never writes estimates to Firestore.
    - All estimates require staff approval.
    """

    if not facility_id:
        raise ValueError(
            "Facility ID is required."
        )

    if not isinstance(extracted_fields, dict):
        raise ValueError(
            "Extracted fields must be a dictionary."
        )

    if not isinstance(facility_data, dict):
        raise ValueError(
            "Facility information is required."
        )

    # ------------------------------------------
    # 1. RETRIEVE HISTORICAL DATA
    # ------------------------------------------

    history = (
        get_facility_energy_history(facility_id)
        if history_records is None
        else history_records
    )

    # ------------------------------------------
    # 2. AGGREGATE MONTHLY CONSUMPTION
    # ------------------------------------------

    aggregation = aggregate_monthly_consumption(
        facility_id,
        history
    )

    monthly_values = list(
        aggregation[
            "monthly_consumption"
        ].values()
    )

    # ------------------------------------------
    # 3. CALCULATE STATISTICS
    # ------------------------------------------

    consumption_stats = calculate_statistics(
        monthly_values
    )

    sample_count = consumption_stats["count"]

    suggestions = {}

    estimated_fields = []

    # ------------------------------------------
    # 4. CURRENT CONSUMPTION
    # ------------------------------------------

    consumption = valid_number(
        extracted_fields.get(
            "consumption_kwh"
        )
    )

    if consumption is not None:

        # Preserve actual OCR-extracted value.
        suggestions["consumption_kwh"] = (
            consumption
        )

    elif sample_count >= MIN_HISTORY_MONTHS:

        recommended = consumption_stats[
            "filtered_mean"
        ]

        suggestions["consumption_kwh"] = (
            recommended
        )

        estimated_fields.append(
            create_estimate(
                field="consumption_kwh",
                value=recommended,
                sample_count=sample_count,
                method="iqr_filtered_monthly_mean",
            )
        )

    # ------------------------------------------
    # 5. HISTORICAL CONSUMPTION
    # ------------------------------------------

    if sample_count >= MIN_HISTORY_MONTHS:

        historical_value = consumption_stats[
            "filtered_mean"
        ]

        suggestions["historical_consumption"] = (
            historical_value
        )

        estimated_fields.append(
            create_estimate(
                field="historical_consumption",
                value=historical_value,
                sample_count=sample_count,
                method="iqr_filtered_monthly_mean",
            )
        )

    # ------------------------------------------
    # 6. ENERGY USE INTENSITY (EUI)
    # ------------------------------------------

    facility_size = valid_number(
        facility_data.get("facilitySize")
        or facility_data.get("facility_size")
        or facility_data.get("floor_area_m2")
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

        suggestions[
            "energy_use_intensity"
        ] = eui

        estimated_fields.append(
            create_estimate(
                field="energy_use_intensity",
                value=eui,
                sample_count=sample_count,
                method=(
                    "derived_from_consumption_and_floor_area"
                ),
            )
        )

    # ------------------------------------------
    # 7. BILL AMOUNT
    # ------------------------------------------

    bill_amount = valid_number(
        extracted_fields.get(
            "bill_amount_myr"
        )
    )

    if bill_amount is not None:

        suggestions["bill_amount_myr"] = (
            bill_amount
        )

    # Missing bill amount remains unresolved.
    # Do not invent electricity tariff values.

    # ------------------------------------------
    # 8. MAXIMUM DEMAND
    # ------------------------------------------

    maximum_demand = valid_number(
        extracted_fields.get(
            "maximum_demand_kw"
        )
    )

    if maximum_demand is not None:

        suggestions["maximum_demand_kw"] = (
            maximum_demand
        )

    # Peak demand cannot be reliably derived
    # from hourly energy consumption alone.

    # ------------------------------------------
    # 9. DATA QUALITY REVIEW
    # ------------------------------------------

    has_incomplete_months = bool(
        aggregation["incomplete_months"]
    )

    has_suspicious_zero_months = bool(
        aggregation["suspicious_zero_months"]
    )

    has_insufficient_history = (
        sample_count < MIN_HISTORY_MONTHS
    )

    review_required = (
        bool(estimated_fields)
        or has_incomplete_months
        or has_suspicious_zero_months
        or has_insufficient_history
    )

    # ------------------------------------------
    # 10. FINAL RESULT
    # ------------------------------------------

    return {
        "facility_id": facility_id,

        "record_type": "monthly_bill",

        "suggestions": suggestions,

        "estimated_fields": estimated_fields,

        "historical_statistics": {

            "electricity_consumption_kwh": {
                **consumption_stats,
                "unit": "kWh/month",
            },

            "monthly_consumption": aggregation[
                "monthly_consumption"
            ],
        },

        "history_record_count": aggregation[
            "hourly_records_used"
        ],

        "complete_month_count": sample_count,

        "incomplete_months": aggregation[
            "incomplete_months"
        ],

        "suspicious_zero_months": aggregation[
            "suspicious_zero_months"
        ],

        "duplicate_timestamps": aggregation[
            "duplicate_timestamps"
        ],

        "invalid_records": aggregation[
            "invalid_records"
        ],

        "minimum_history_months": (
            MIN_HISTORY_MONTHS
        ),

        "zero_reading_ratio_threshold": (
            ZERO_READING_RATIO_THRESHOLD
        ),

        "data_origin": (
            "ENERGYLENS_SYNTHETIC_MASTER"
        ),

        "is_synthetic": True,

        "review_required": review_required,

        "auto_saved": False,
    }
