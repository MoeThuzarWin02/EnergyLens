
import math
from services.firebase_service import db

NORMALISED_HOURS = 2000

REPORTING_PERIOD = {
    "start": "2025-07",
    "end": "2026-06",
}


# EnergyLens working benchmarks.
# These values remain provisional until officially verified.
EPI_BENCHMARKS = [
    {
        "match": ("office",),
        "value": 128,
        "label": "Office",
        "provisional": False,
    },
    {
        "match": ("mall", "retail", "commercial"),
        "value": 154,
        "label": "Retail / Mall",
        "provisional": False,
    },
    {
        "match": ("hotel", "lodging", "residential"),
        "value": 173,
        "label": "Hotel / Lodging",
        "provisional": False,
    },
    {
        "match": ("education", "school"),
        "value": 128,
        "label": "Education",
        "provisional": False,
    },
    {
        "match": ("health", "hospital"),
        "value": 230,
        "label": "Healthcare",
        "provisional": False,
    },
    {
        "match": ("manufacturing", "industrial"),
        "value": 180,
        "label": "Manufacturing / Industrial",
        "provisional": True,
    },
    {
        "match": ("government", "public services"),
        "value": 180,
        "label": "Government / Public Services",
        "provisional": True,
    },
    {
        "match": ("technology", "science"),
        "value": 180,
        "label": "Technology / Science",
        "provisional": True,
    },
    {
        "match": ("convention", "entertainment", "public assembly"),
        "value": 180,
        "label": "Convention / Public Assembly",
        "provisional": True,
    },
]


def as_number(value):
    """Convert values to finite numbers."""

    if value is None or value == "":
        return None

    try:
        number = float(value)
    except (TypeError, ValueError):
        return None

    return number if math.isfinite(number) else None


def get_benchmark(facility_type):
    """Identify the building-specific benchmark."""

    facility_type = str(facility_type or "").lower()

    for benchmark in EPI_BENCHMARKS:
        if any(
            keyword in facility_type
            for keyword in benchmark["match"]
        ):
            return benchmark

    return None


def get_rating(score):

    if score >= 125:
        return "Excellent"

    if score >= 100:
        return "Good"

    if score >= 75:
        return "Moderate"

    return "Needs Improvement"


def get_rating_description(score):

    if score >= 125:
        return "At least 20% better than benchmark."

    if score >= 100:
        return "Meets or exceeds benchmark."

    if score >= 75:
        return "Below benchmark; improvement recommended."

    return "Significantly below benchmark."


def get_epi_firestore_data():
    """
    Retrieve active EnergyLens synthetic facilities
    directly from Firestore using Firebase Admin.
    """

    facilities = []

    documents = db.collection("facilities").stream()

    for document in documents:
        facility = document.to_dict() or {}

        # Preserve existing frontend filtering.
        if facility.get("active") is False:
            continue

        data_origin = (
            facility.get("dataOrigin")
            or facility.get("data_origin")
        )

        if data_origin != "ENERGYLENS_SYNTHETIC_MASTER":
            continue

        facility["facilityId"] = document.id

        # Normalize frontend and imported dataset fields.
        facility["facilityName"] = (
            facility.get("facilityName")
            or facility.get("facility_name")
            or facility.get("name")
            or "Unnamed Facility"
        )

        facility["facilityType"] = (
            facility.get("facilityType")
            or facility.get("facility_type")
            or facility.get("type")
            or ""
        )

        facility["facilitySize"] = (
            facility.get("facilitySize")
            or facility.get("facility_size")
            or facility.get("floor_area_m2")
        )

        facilities.append(facility)

    return facilities


def calculate_epi(facilities=None):
    """
    Calculate EPI using supplied facility records.

    This function performs NO Firestore reads.
    """

    facilities = facilities or []

    results = []
    excluded = []

    for facility in facilities:

        facility_id = (
            facility.get("facilityId")
            or facility.get("facility_id")
            or facility.get("id")
        )

        facility_name = (
            facility.get("facilityName")
            or facility.get("facility_name")
            or "Unnamed Facility"
        )

        facility_type = (
            facility.get("facilityType")
            or facility.get("facility_type")
            or ""
        )

        def exclude(reason):
            excluded.append({
                "facilityId": facility_id,
                "facilityName": facility_name,
                "reason": reason,
            })

        # STEP 1: Validate floor area.
        floor_area = as_number(
            facility.get("floor_area_m2")
            if facility.get("floor_area_m2") is not None
            else facility.get("facilitySize")
        )

        if floor_area is None or floor_area <= 0:
            exclude("Valid floor area is missing.")
            continue

        # STEP 2: Validate annual consumption.
        annual_consumption = as_number(
            facility.get("annual_energy_kwh")
        )

        if annual_consumption is None or annual_consumption <= 0:
            exclude("Valid annual energy consumption is missing.")
            continue

        # STEP 3: Calculate actual EUI.
        actual_eui = annual_consumption / floor_area

        # STEP 4: Validate reference EUI.
        reference_eui = as_number(
            facility.get("eui_kwh_m2_year")
        )

        if reference_eui is None or reference_eui <= 0:
            exclude("Reference EUI is missing.")
            continue

        difference_percent = (
            abs(actual_eui - reference_eui)
            / reference_eui
            * 100
        )

        if difference_percent > 1:
            exclude(
                "Calculated EUI does not match reference EUI."
            )
            continue

        # STEP 5: Identify building benchmark.
        benchmark = get_benchmark(facility_type)

        if benchmark is None:
            exclude(
                f"No benchmark mapping available for {facility_type}."
            )
            continue

        # STEP 6: Normalise operating hours.
        stored_hours = as_number(
            facility.get("operating_hours_per_year")
            if facility.get("operating_hours_per_year") is not None
            else facility.get("operatingHoursPerYear")
        )

        valid_hours = (
            stored_hours is not None
            and 0 < stored_hours <= 8760
        )

        operating_hours = (
            stored_hours if valid_hours else NORMALISED_HOURS
        )

        normalised_eui = (
            actual_eui
            * (NORMALISED_HOURS / operating_hours)
        )

        # STEP 7: Calculate EPI.
        epi_score = (
            benchmark["value"] / normalised_eui
        ) * 100

        if not math.isfinite(epi_score) or epi_score <= 0:
            exclude("Unable to calculate a valid EPI score.")
            continue

        # STEP 8: Prepare results.
        rating = get_rating(epi_score)

        results.append({
            "facilityId": facility_id,
            "facilityName": facility_name,
            "facilityType": facility_type,

            "floorArea": floor_area,
            "annualConsumption": annual_consumption,

            "actualEUI": actual_eui,
            "referenceEUI": reference_eui,
            "normalisedEUI": normalised_eui,
            "differencePercent": difference_percent,

            "benchmarkEUI": benchmark["value"],
            "benchmarkCategory": benchmark["label"],
            "benchmarkProvisional": benchmark["provisional"],

            "operatingHours": operating_hours,
            "operatingHoursAssumed": not valid_hours,

            "epiScore": epi_score,
            "rating": rating,
            "ratingDescription": get_rating_description(epi_score),
        })

    # Rank highest EPI first.
    results.sort(
        key=lambda item: item["epiScore"],
        reverse=True
    )

    return {
        "results": [
            {
                **item,
                "rank": index + 1,
            }
            for index, item in enumerate(results)
        ],

        "excluded": excluded,

        "period": REPORTING_PERIOD,

        "benchmarkSource": (
            "EnergyLens working building benchmarks "
            "(provisional)"
        ),

        "ratingGuide": [
            {
                "rating": "Excellent",
                "minimum": 125,
                "description": "At least 20% better than benchmark.",
            },
            {
                "rating": "Good",
                "minimum": 100,
                "description": "Meets or exceeds benchmark.",
            },
            {
                "rating": "Moderate",
                "minimum": 75,
                "description": "Below benchmark.",
            },
            {
                "rating": "Needs Improvement",
                "minimum": 0,
                "description": "Significantly below benchmark.",
            },
        ],
    }
