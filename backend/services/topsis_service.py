
import math
from collections import defaultdict
from services.firebase_service import db

EPSILON = 1e-12
REQUIRED_TARIFF_MONTHS = 12

def get_topsis_firestore_data():
    """
    Retrieve TOPSIS data using Firebase Admin SDK.

    Queries energy and tariff records separately
    for each facility to preserve scoped query behaviour.
    """

    facilities = []

    facility_docs = db.collection("facilities").stream()

    for document in facility_docs:
        facility = document.to_dict() or {}

        if facility.get("active") is False:
            continue

        facility["facilityId"] = document.id
        facilities.append(facility)

    energy_records = []
    tariff_records = []

    for facility in facilities:
        facility_id = facility["facilityId"]

        # Retrieve energy records for this facility.
        energy_docs = (
            db.collection("energy_data")
            .where("facility_id", "==", facility_id)
            .stream()
        )

        for document in energy_docs:
            record = document.to_dict() or {}
            record["_document_id"] = document.id
            record.setdefault("facility_id", facility_id)
            energy_records.append(record)

        # Retrieve General tariff records for this facility.
        tariff_docs = (
            db.collection("tariff_data")
            .where("facility_id", "==", facility_id)
            .where("tariff_type", "==", "General")
            .stream()
        )

        for document in tariff_docs:
            if document.id.startswith("TEST_TARIFF_"):
                continue

            record = document.to_dict() or {}
            record["tariff_doc_id"] = document.id
            tariff_records.append(record)

    return {
        "facilities": facilities,
        "energy_records": energy_records,
        "tariff_records": tariff_records,
    }

def as_number(value):
    if value is None or value == "":
        return None

    try:
        number = float(value)
        return number if math.isfinite(number) else None
    except (TypeError, ValueError):
        return None


def normalize_voltage_level(value):
    if not isinstance(value, str):
        return None

    normalized = " ".join(
        "".join(
            char if char.isalnum() else " "
            for char in value.strip().upper()
        ).split()
    )

    if normalized in {"HV", "HIGH"} or "HIGH VOLTAGE" in normalized:
        return "High Voltage"

    if normalized in {"MV", "MEDIUM"} or "MEDIUM VOLTAGE" in normalized:
        return "Medium Voltage"

    if normalized in {"LV", "LOW"} or "LOW VOLTAGE" in normalized:
        return "Low Voltage"

    return None


def get_facility_id(facility):
    return str(
        facility.get("facilityId")
        or facility.get("facility_id")
        or facility.get("id")
        or ""
    )


def get_facility_name(facility, facility_id):
    return (
        facility.get("facilityName")
        or facility.get("facility_name")
        or facility.get("name")
        or facility_id
    )


def get_floor_area(facility):
    return as_number(
        facility.get("floor_area_m2")
        or facility.get("floorAreaM2")
        or facility.get("facilitySize")
        or facility.get("facility_size")
    )


def get_eui(facility, floor_area):
    stored_eui = as_number(
        facility.get("eui_kwh_m2_year")
        or facility.get("euiKwhM2Year")
        or facility.get("energy_use_intensity")
        or facility.get("eui")
    )

    if stored_eui is not None and stored_eui > 0:
        return stored_eui

    annual_energy = as_number(
        facility.get("annual_energy_kwh")
        or facility.get("annualEnergyKwh")
    )

    if annual_energy and annual_energy > 0 and floor_area > 0:
        return annual_energy / floor_area

    return None


def get_monthly_tariff_cost(record):
    total = as_number(
        record.get("total_electricity_cost_rm")
        if record.get("total_electricity_cost_rm") is not None
        else record.get("totalElectricityCostRm")
    )

    if total is not None:
        return total

    components = [
        as_number(record.get("energy_charge_rm")),
        as_number(record.get("capacity_charge_rm")),
        as_number(record.get("network_charge_rm")),
        as_number(record.get("retail_charge_rm")),
    ]

    if all(value is None for value in components):
        return None

    return sum(value or 0 for value in components)


def get_peak_demand_kw(tariff_rows, energy_records):
    tariff_peaks = [
        value
        for value in (
            as_number(row.get("estimated_peak_kw"))
            for row in tariff_rows
        )
        if value is not None and value > 0
    ]

    if tariff_peaks:
        return {
            "value": max(tariff_peaks),
            "source": "estimated_peak_kw from General tariff records",
        }

    hourly_peaks = [
        value
        for value in (
            as_number(
                record.get("peak_demand_kw")
                if record.get("peak_demand_kw") is not None
                else record.get("electricity_consumption_kwh")
                if record.get("electricity_consumption_kwh") is not None
                else record.get("facility_energy_kwh")
            )
            for record in energy_records
        )
        if value is not None and value > 0
    ]

    if hourly_peaks:
        return {
            "value": max(hourly_peaks),
            "source": "maximum hourly energy reading (kW proxy)",
        }

    return {"value": None, "source": None}


def calculate_entropy_weights(matrix, criteria):
    count = len(matrix)

    if count < 2:
        raise ValueError("At least two alternatives are required.")

    constant = 1 / math.log(count)
    divergences = []

    for criterion in criteria:
        values = [row[criterion["key"]] for row in matrix]
        total = sum(values)

        if total <= EPSILON:
            divergences.append(0.0)
            continue

        entropy = -constant * sum(
            (value / total) * math.log(value / total)
            for value in values
            if value / total > 0
        )

        divergences.append(max(0.0, 1 - entropy))

    divergence_total = sum(divergences)

    if divergence_total <= EPSILON:
        return [
            {
                **criterion,
                "weight": 1 / len(criteria),
                "divergence": 0,
                "weightingNote": (
                    "Equal weight: no meaningful variation across alternatives"
                ),
            }
            for criterion in criteria
        ]

    return [
        {
            **criterion,
            "weight": divergences[index] / divergence_total,
            "divergence": divergences[index],
            "weightingNote": "Entropy-derived objective weight",
        }
        for index, criterion in enumerate(criteria)
    ]


def run_topsis(matrix, weighted_criteria):
    denominators = {
        criterion["key"]: math.sqrt(
            sum(row[criterion["key"]] ** 2 for row in matrix)
        )
        for criterion in weighted_criteria
    }

    weighted_rows = []

    for row in matrix:
        weighted_row = {}

        for criterion in weighted_criteria:
            key = criterion["key"]
            denominator = denominators[key]

            normalized = (
                row[key] / denominator
                if denominator > EPSILON
                else 0
            )

            weighted_row[key] = normalized * criterion["weight"]

        weighted_rows.append(weighted_row)

    positive_ideal = {}
    negative_ideal = {}

    for criterion in weighted_criteria:
        key = criterion["key"]
        values = [row[key] for row in weighted_rows]

        if criterion["direction"] == "benefit":
            positive_ideal[key] = max(values)
            negative_ideal[key] = min(values)
        else:
            positive_ideal[key] = min(values)
            negative_ideal[key] = max(values)

    rankings = []

    for index, row in enumerate(matrix):
        positive_distance = math.sqrt(
            sum(
                (
                    weighted_rows[index][c["key"]]
                    - positive_ideal[c["key"]]
                ) ** 2
                for c in weighted_criteria
            )
        )

        negative_distance = math.sqrt(
            sum(
                (
                    weighted_rows[index][c["key"]]
                    - negative_ideal[c["key"]]
                ) ** 2
                for c in weighted_criteria
            )
        )

        total_distance = positive_distance + negative_distance

        rci = (
            negative_distance / total_distance
            if total_distance > EPSILON
            else 0.5
        )

        rankings.append({
            "facilityId": row["facilityId"],
            "facilityName": row["facilityName"],
            "voltageLevel": row["voltageLevel"],
            "voltageField": row["voltageField"],
            "floorAreaM2": row["floorAreaM2"],
            "euiKwhM2Year": row["eui_kwh_m2_year"],
            "generalTariffAnnualCostRm": row["general_tariff_annual_cost_rm"],
            "generalTariffCostRmM2Year": row["general_tariff_cost_rm_m2_year"],
            "peakDemandKw": row["peak_demand_kw"],
            "peakDemandIntensityKwM2": row["peak_demand_kw_m2"],
            "peakDemandSource": row["peakDemandSource"],
            "tariffMonths": row["tariffMonths"],
            "positiveDistance": positive_distance,
            "negativeDistance": negative_distance,
            "rci": rci,
            "score": rci,
        })

    return {
        "rankings": rankings,
        "positiveIdeal": positive_ideal,
        "negativeIdeal": negative_ideal,
    }


def calculate_topsis(
    facilities=None,
    energy_records=None,
    tariff_records=None,
    voltage_scenario=None,
):
    facilities = [] if facilities is None else facilities
    energy_records = [] if energy_records is None else energy_records
    tariff_records = [] if tariff_records is None else tariff_records

    selected_voltage = normalize_voltage_level(voltage_scenario)

    if not selected_voltage:
        raise ValueError("A valid voltage scenario must be selected.")

    if not all(
        isinstance(value, list)
        for value in (facilities, energy_records, tariff_records)
    ):
        raise ValueError("TOPSIS inputs must be arrays.")

    energy_by_facility = defaultdict(list)

    for record in energy_records:
        facility_id = str(
            record.get("facility_id")
            or record.get("facilityId")
            or ""
        )

        if facility_id:
            energy_by_facility[facility_id].append(record)

    eligible_rows = []
    excluded_facilities = []

    for facility in facilities:
        facility_id = get_facility_id(facility)
        facility_name = get_facility_name(facility, facility_id)

        if not facility_id:
            excluded_facilities.append({
                "facilityId": "Unknown",
                "facilityName": facility_name,
                "reason": "Facility ID is missing.",
            })
            continue

        if facility.get("active") is False:
            continue

        area = get_floor_area(facility)

        if area is None or area <= 0:
            excluded_facilities.append({
                "facilityId": facility_id,
                "facilityName": facility_name,
                "reason": "Valid floor_area_m2 / facilitySize is missing.",
            })
            continue

        eui = get_eui(facility, area)

        if eui is None or eui <= 0:
            excluded_facilities.append({
                "facilityId": facility_id,
                "facilityName": facility_name,
                "reason": "Valid annual EUI is missing.",
            })
            continue

        selected_tariff_rows = [
            record
            for record in tariff_records
            if str(record.get("facility_id") or "") == facility_id
            and normalize_voltage_level(record.get("voltage_level"))
            == selected_voltage
            and str(record.get("tariff_type") or "").strip().lower()
            == "general"
        ]

        month_groups = defaultdict(list)

        for record in selected_tariff_rows:
            month = str(record.get("month") or "")[:7]

            if month:
                month_groups[month].append(record)

        duplicates = {
            month: rows
            for month, rows in month_groups.items()
            if len(rows) > 1
        }

        if duplicates:
            details = "; ".join(
                f"{month}: {', '.join(str(row.get('tariff_doc_id') or 'Unknown') for row in rows)}"
                for month, rows in duplicates.items()
            )

            excluded_facilities.append({
                "facilityId": facility_id,
                "facilityName": facility_name,
                "reason": (
                    f"Duplicate General tariff documents found for "
                    f"{selected_voltage}: {details}."
                ),
            })
            continue

        month_map = {
            month: rows[0]
            for month, rows in month_groups.items()
        }

        if len(month_map) != REQUIRED_TARIFF_MONTHS:
            excluded_facilities.append({
                "facilityId": facility_id,
                "facilityName": facility_name,
                "reason": (
                    f"Expected {REQUIRED_TARIFF_MONTHS} General tariff "
                    f"months for {selected_voltage}; found {len(month_map)}."
                ),
            })
            continue

        monthly_rows = [
            month_map[month]
            for month in sorted(month_map)
        ]

        monthly_costs = [
            get_monthly_tariff_cost(row)
            for row in monthly_rows
        ]

        if any(
            value is None or value < 0
            for value in monthly_costs
        ):
            excluded_facilities.append({
                "facilityId": facility_id,
                "facilityName": facility_name,
                "reason": (
                    "One or more General tariff months are missing "
                    "valid charge components."
                ),
            })
            continue

        annual_cost = sum(monthly_costs)

        if annual_cost <= 0:
            excluded_facilities.append({
                "facilityId": facility_id,
                "facilityName": facility_name,
                "reason": "Annual General tariff cost is zero or invalid.",
            })
            continue

        peak = get_peak_demand_kw(
            monthly_rows,
            energy_by_facility.get(facility_id, [])
        )

        if peak["value"] is None or peak["value"] <= 0:
            excluded_facilities.append({
                "facilityId": facility_id,
                "facilityName": facility_name,
                "reason": (
                    "Peak demand is unavailable in tariff and "
                    "hourly energy records."
                ),
            })
            continue

        eligible_rows.append({
            "facilityId": facility_id,
            "facilityName": facility_name,
            "voltageLevel": selected_voltage,
            "voltageField": "Selected tariff scenario",
            "floorAreaM2": area,
            "eui_kwh_m2_year": eui,
            "general_tariff_annual_cost_rm": annual_cost,
            "general_tariff_cost_rm_m2_year": annual_cost / area,
            "peak_demand_kw": peak["value"],
            "peak_demand_kw_m2": peak["value"] / area,
            "peakDemandSource": peak["source"],
            "tariffMonths": sorted(month_map),
        })

    if len(eligible_rows) < 2:
        return {
            "rankings": [],
            "weights": [],
            "excludedFacilities": excluded_facilities,
            "eligibleFacilityCount": len(eligible_rows),
            "voltageScenario": selected_voltage,
            "criteriaCount": 3,
            "period": None,
            "message": (
                "At least two eligible facilities with complete data "
                "are required to calculate TOPSIS."
            ),
        }

    criteria = [
        {
            "key": "eui_kwh_m2_year",
            "label": "Energy Use Intensity (EUI)",
            "unit": "kWh/m²/year",
            "direction": "cost",
        },
        {
            "key": "general_tariff_cost_rm_m2_year",
            "label": "General Tariff Cost Intensity",
            "unit": "RM/m²/year",
            "direction": "cost",
        },
        {
            "key": "peak_demand_kw_m2",
            "label": "Peak Demand Intensity",
            "unit": "kW/m²",
            "direction": "cost",
        },
    ]

    entropy_weights = calculate_entropy_weights(
        eligible_rows,
        criteria
    )

    result = run_topsis(eligible_rows, entropy_weights)

    rankings = sorted(
        result["rankings"],
        key=lambda row: row["rci"],
        reverse=True
    )

    for index, row in enumerate(rankings):
        row["rank"] = index + 1

    unique_months = sorted({
        month
        for row in eligible_rows
        for month in row["tariffMonths"]
    })

    return {
        "rankings": rankings,
        "weights": [
            {
                "key": item["key"],
                "label": item["label"],
                "unit": item["unit"],
                "direction": item["direction"],
                "weight": item["weight"],
                "weightPercent": item["weight"] * 100,
                "divergence": item["divergence"],
                "weightingNote": item["weightingNote"],
            }
            for item in entropy_weights
        ],
        "excludedFacilities": excluded_facilities,
        "eligibleFacilityCount": len(rankings),
        "criteriaCount": len(criteria),
        "averageRCI": sum(row["rci"] for row in rankings) / len(rankings),
        "bestFacility": rankings[0],
        "positiveIdeal": result["positiveIdeal"],
        "negativeIdeal": result["negativeIdeal"],
        "period": (
            f"{unique_months[0]} to {unique_months[-1]}"
            if unique_months else None
        ),
        "criteria": criteria,
        "decisionMatrix": [
            {
                "facilityId": row["facilityId"],
                "facilityName": row["facilityName"],
                "voltageLevel": row["voltageLevel"],
                "eui_kwh_m2_year": row["eui_kwh_m2_year"],
                "general_tariff_cost_rm_m2_year": row["general_tariff_cost_rm_m2_year"],
                "peak_demand_kw_m2": row["peak_demand_kw_m2"],
            }
            for row in eligible_rows
        ],
        "methodology": (
            "Entropy weighting + vector-normalized TOPSIS; "
            "all three criteria are cost criteria (lower is better)."
        ),
    }
