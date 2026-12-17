"""
EnergyLens balanced Firestore test-data seeder.

Default behaviour is DRY RUN.
It writes nothing unless --apply is supplied.

- Reuses existing facilities and equipment.
- Seeds 15 test-data collections.
- Uses deterministic TEST_ document IDs.
- Marks seeded documents with is_test_data=True.
- Generates monthly prediction fixtures across all facilities.
- Uses Firestore batches of 400 writes.
- Does not delete unflagged documents.
"""

from __future__ import annotations

import argparse
import os
import re
import zipfile

from datetime import datetime, timezone
from pathlib import Path

try:
    import pandas as pd
    import firebase_admin
    from firebase_admin import credentials, firestore

except ImportError as exc:
    raise SystemExit(
        f"Missing dependency: {exc}\n"
        "Install with: py -m pip install firebase-admin pandas"
    )


# ==========================================
# CONFIGURATION
# ==========================================

ROOT = Path(__file__).resolve().parent

DEFAULT_ZIP = (
    ROOT /
    "EnergyLens_Synthetic_Master-20261129T070815Z-1-001.zip"
)

DEFAULT_DATA_DIR = ROOT / "EnergyLens_Synthetic_Master"

BATCH_LIMIT = 400


TARGETS = {
    "energy_data": 500,
    "equipment_energy_data": 2500,
    "cost_data": 50,
    "tariff_data": 50,
    "environmental_data": 500,
    "operational_data": 500,
    "energy_prediction": 50,
    "energy_anomaly": 50,
    "features_importance": 50,
    "scenario_analysis": 50,
    "visualization_config": 10,
    "data_processing_log": 10,
    "equipment_analysis": 50,
    "correlation_result": 50,
    "consumption_statistics": 50,
}

MANAGED_COLLECTIONS = list(TARGETS)


# ==========================================
# HELPER FUNCTIONS
# ==========================================

def clean(value):
    """Convert pandas/numpy values to Firestore-safe values."""

    if value is None:
        return None

    try:
        if pd.isna(value):
            return None
    except (TypeError, ValueError):
        pass

    if hasattr(value, "item"):
        value = value.item()

    if isinstance(value, float):
        if pd.isna(value) or value in (
            float("inf"),
            float("-inf")
        ):
            return None

    return value


def number(value, default=0.0):

    value = clean(value)

    if value is None:
        return default

    try:
        result = float(value)

        if result != result:
            return default

        if result in (
            float("inf"),
            float("-inf")
        ):
            return default

        return result

    except (TypeError, ValueError):
        return default


def as_utc_datetime(value):

    parsed = pd.to_datetime(
        value,
        utc=True,
        errors="coerce"
    )

    if pd.isna(parsed):
        return None

    return parsed.to_pydatetime()


def stamp(dt):

    return dt.astimezone(
        timezone.utc
    ).strftime("%Y%m%dT%H%M%SZ")


# ==========================================
# DATASET EXTRACTION
# ==========================================

def extract_dataset(zip_path: Path):

    if DEFAULT_DATA_DIR.exists():
        return DEFAULT_DATA_DIR

    if not zip_path.exists():
        raise FileNotFoundError(
            "Dataset folder was not found and ZIP file "
            "does not exist:\n"
            f"{zip_path}"
        )

    with zipfile.ZipFile(zip_path) as archive:
        archive.extractall(ROOT)

    if DEFAULT_DATA_DIR.exists():
        return DEFAULT_DATA_DIR

    candidates = [
        p for p in ROOT.iterdir()
        if p.is_dir()
        and p.name.startswith(
            "EnergyLens_Synthetic_Master"
        )
    ]

    if len(candidates) == 1:
        return candidates[0]

    raise FileNotFoundError(
        "Could not identify the extracted dataset folder. "
        "Use --dataset-dir to specify it."
    )


def read_csv(data_dir: Path, filename: str):

    path = data_dir / filename

    if not path.exists():
        raise FileNotFoundError(
            f"Required dataset file not found: {path}"
        )

    return pd.read_csv(path)


# ==========================================
# DATA SELECTION
# ==========================================

def select_evenly(group: pd.DataFrame, count: int):

    group = (
        group
        .sort_values("date")
        .reset_index(drop=True)
    )

    if len(group) <= count:
        return group

    if count <= 1:
        return group.iloc[[0]].copy()

    indices = [
        round(
            i * (len(group) - 1) / (count - 1)
        )
        for i in range(count)
    ]

    return (
        group
        .iloc[indices]
        .drop_duplicates()
        .reset_index(drop=True)
    )


def select_cost_rows(
    monthly_costs: pd.DataFrame,
    per_facility: int = 5
):

    required = {
        "facility_id",
        "month",
        "voltage_level",
        "tariff_type",
        "data_type"
    }

    missing = required - set(monthly_costs.columns)

    if missing:
        raise ValueError(
            "Monthly cost/tariff CSV is missing required columns: "
            + ", ".join(sorted(missing))
        )

    data = monthly_costs.copy()

    data["month_sort"] = pd.to_datetime(
        data["month"].astype(str) + "-01",
        errors="coerce"
    )

    sort_columns = [
        "facility_id",
        "month_sort",
        "voltage_level",
        "tariff_type",
        "data_type"
    ]

    data = data.sort_values(
        sort_columns,
        kind="stable"
    )

    selected = []

    for facility_id, group in data.groupby(
        "facility_id",
        sort=True
    ):

        group = group.reset_index(drop=True)

        if len(group) < per_facility:
            raise ValueError(
                f"Facility {facility_id} has only "
                f"{len(group)} monthly rows; "
                f"{per_facility} are required."
            )

        indices = [
            round(
                i * (len(group) - 1) /
                (per_facility - 1)
            )
            for i in range(per_facility)
        ]

        sample = group.iloc[indices].copy()

        sample["sample_number"] = range(
            1,
            per_facility + 1
        )

        selected.append(sample)

    result = pd.concat(
        selected,
        ignore_index=True
    )

    expected = (
        len(data["facility_id"].unique())
        * per_facility
    )

    if len(result) != expected:
        raise ValueError(
            f"Expected {expected} cost rows, "
            f"got {len(result)}."
        )

    return result


# ==========================================
# BUILD FIRESTORE DOCUMENTS
# ==========================================

def build_seed_documents(db, data_dir: Path):

    facilities = read_csv(
        data_dir,
        "facility_reference.csv"
    )

    equipment = read_csv(
        data_dir,
        "facility_equipment_profiles.csv"
    )

    daily = read_csv(
        data_dir,
        "energylens_daily_synthetic.csv"
    )

    monthly_costs = read_csv(
        data_dir,
        "facility_monthly_tariff_costs.csv"
    )

    # --------------------------------------
    # VALIDATE MASTER DATA
    # --------------------------------------

    facility_ids = [
        str(x)
        for x in facilities["facility_id"].tolist()
    ]

    equipment_ids = [
        str(x)
        for x in equipment["equipment_id"].tolist()
    ]

    if not facility_ids or not equipment_ids:
        raise ValueError(
            "Facility or equipment master dataset is empty."
        )

    daily["date"] = pd.to_datetime(
        daily["date"],
        errors="coerce"
    )

    daily = daily.dropna(
        subset=["date", "facility_id"]
    )

    sampled_parts = [
        select_evenly(group, 50)
        for _, group in daily.groupby(
            "facility_id",
            sort=True
        )
    ]

    if not sampled_parts:
        raise ValueError(
            "No valid daily energy rows were found."
        )

    sampled_daily = pd.concat(
        sampled_parts,
        ignore_index=True
    )

    daily_counts = (
        sampled_daily
        .groupby("facility_id")
        .size()
    )

    if (
        len(daily_counts) != len(facility_ids)
        or not (daily_counts == 50).all()
    ):
        raise ValueError(
            "Expected exactly 50 daily records "
            "for each facility. "
            f"Actual counts: {daily_counts.to_dict()}"
        )

    equipment_by_id = {
        str(row["equipment_id"]): row
        for row in equipment.to_dict("records")
    }

    facility_by_id = {
        str(row["facility_id"]): row
        for row in facilities.to_dict("records")
    }

    facility_set = set(facility_ids)
    equipment_set = set(equipment_ids)

    docs = []
    energy_rows_for_analytics = []

    # --------------------------------------
    # 1. ENERGY AND ENVIRONMENTAL RECORDS
    # --------------------------------------

    equipment_columns = [
        column
        for column in sampled_daily.columns
        if re.fullmatch(
            r"F\d{3}-EQ\d{2}",
            str(column)
        )
    ]

    for row in sampled_daily.to_dict("records"):

        fid = str(row["facility_id"])

        if fid not in facility_set:
            raise ValueError(
                f"Unknown facility: {fid}"
            )

        dt = as_utc_datetime(row["date"])

        if dt is None:
            continue

        energy_id = (
            f"TEST_{fid}_{stamp(dt)}"
        )

        facility_ref = (
            db.collection("facilities")
            .document(fid)
        )

        energy_ref = (
            db.collection("energy_data")
            .document(energy_id)
        )

        energy_payload = {
            "energy_id": energy_id,
            "facility_id": fid,
            "facilityRef": facility_ref,
            "timestamp": dt,
            "record_date": dt,
            "period": "daily",
            "facility_type": clean(
                row.get("facility_type")
            ),
            "facility_energy_kwh": number(
                row.get("facility_energy_kwh")
            ),
            "electricity_consumption_kwh": number(
                row.get("facility_energy_kwh")
            ),
            "historical_consumption": number(
                row.get("facility_energy_kwh")
            ),
            "is_test_data": True,
            "dataOrigin": "ENERGYLENS_SYNTHETIC_MASTER",
            "sourceFile": "energylens_daily_synthetic.csv",
        }

        docs.append((
            "energy_data",
            energy_id,
            energy_payload
        ))

        energy_rows_for_analytics.append(
            energy_payload
        )

        env_id = (
            f"TEST_ENV_{fid}_{stamp(dt)}"
        )

        docs.append((
            "environmental_data",
            env_id,
            {
                "environmental_id": env_id,
                "facility_id": fid,
                "facilityRef": facility_ref,
                "timestamp": dt,
                "temperature": number(
                    row.get("temperature")
                ),
                "humidity": number(
                    row.get("humidity")
                ),
                "dew_point": number(
                    row.get("dew_point")
                ),
                "pressure": number(
                    row.get("pressure")
                ),
                "wind_speed": number(
                    row.get("wind_speed")
                ),
                "wind_chill": number(
                    row.get("wind_chill")
                ),
                "uv_index": number(
                    row.get("uv_index")
                ),
                "feels_like_temperature": number(
                    row.get("feels_like_temperature")
                ),
                "visibility": number(
                    row.get("visibility")
                ),
                "precipitation_rate": number(
                    row.get("precipitation_rate")
                ),
                "is_test_data": True,
                "dataOrigin": "ENERGYLENS_SYNTHETIC_MASTER",
                "sourceFile": "energylens_daily_synthetic.csv",
            }
        ))

        # EQUIPMENT ENERGY

        for column in equipment_columns:

            if not column.startswith(fid + "-"):
                continue

            equipment_value = clean(
                row.get(column)
            )

            if equipment_value is None:
                continue

            if column not in equipment_set:
                raise ValueError(
                    f"Equipment column {column} "
                    "has no matching master record."
                )

            equipment_energy_id = (
                f"TEST_{column}_{stamp(dt)}"
            )

            docs.append((
                "equipment_energy_data",
                equipment_energy_id,
                {
                    "equipment_energy_id": equipment_energy_id,
                    "equipment_id": column,
                    "equipmentRef": (
                        db.collection("equipment")
                        .document(column)
                    ),
                    "energy_id": energy_id,
                    "energyRef": energy_ref,
                    "facility_id": fid,
                    "facilityRef": facility_ref,
                    "timestamp": dt,
                    "period": "daily",
                    "energy_kwh": number(
                        equipment_value
                    ),
                    "is_test_data": True,
                    "dataOrigin": "ENERGYLENS_SYNTHETIC_MASTER",
                    "sourceFile": "energylens_daily_synthetic.csv",
                }
            ))

    # --------------------------------------
    # 2. COST AND TARIFF RECORDS
    # --------------------------------------

    cost_samples = select_cost_rows(
        monthly_costs,
        per_facility=5
    )

    for row in cost_samples.to_dict("records"):

        fid = str(row["facility_id"])

        if fid not in facility_set:
            raise ValueError(
                f"Unknown cost facility: {fid}"
            )

        month = str(row["month"])

        sample_number = int(
            row["sample_number"]
        )

        dt = (
            as_utc_datetime(
                row.get("effective_date")
            )
            or as_utc_datetime(month + "-01")
        )

        suffix = month.replace("-", "")

        record_key = (
            f"{fid}_{suffix}_S{sample_number:02d}"
        )

        facility_ref = (
            db.collection("facilities")
            .document(fid)
        )

        energy = number(
            row.get("monthly_energy_kwh")
        )

        total_cost = number(
            row.get("total_electricity_cost_rm")
        )

        facility_energy_rows = [
            item
            for item in energy_rows_for_analytics
            if item["facility_id"] == fid
        ]

        if not facility_energy_rows:
            raise ValueError(
                f"No energy record for facility {fid}."
            )

        linked_energy = min(
            facility_energy_rows,
            key=lambda item: abs(
                (
                    item["timestamp"] - dt
                ).total_seconds()
            )
        )

        linked_energy_id = linked_energy["energy_id"]

        linked_energy_ref = (
            db.collection("energy_data")
            .document(linked_energy_id)
        )

        cost_id = f"TEST_COST_{record_key}"

        docs.append((
            "cost_data",
            cost_id,
            {
                "cost_id": cost_id,
                "facility_id": fid,
                "facilityRef": facility_ref,
                "energy_id": linked_energy_id,
                "energyRef": linked_energy_ref,
                "record_date": dt,
                "month": month,
                "monthly_energy_kwh": energy,
                "electricity_cost": total_cost,
                "total_electricity_cost_rm": total_cost,
                "cost_per_kwh": (
                    total_cost / energy
                    if energy else 0
                ),
                "estimated_peak_kw": number(
                    row.get("estimated_peak_kw")
                ),
                "energy_charge_rm": number(
                    row.get("energy_charge_rm")
                ),
                "capacity_charge_rm": number(
                    row.get("capacity_charge_rm")
                ),
                "network_charge_rm": number(
                    row.get("network_charge_rm")
                ),
                "retail_charge_rm": number(
                    row.get("retail_charge_rm")
                ),
                "voltage_level": clean(
                    row.get("voltage_level")
                ),
                "tariff_type": clean(
                    row.get("tariff_type")
                ),
                "data_type": clean(
                    row.get("data_type")
                ),
                "sample_number": sample_number,
                "is_test_data": True,
                "sourceFile": "facility_monthly_tariff_costs.csv",
            }
        ))

        tariff_id = f"TEST_TARIFF_{record_key}"

        docs.append((
            "tariff_data",
            tariff_id,
            {
                "tariff_id": tariff_id,
                "facility_id": fid,
                "facilityRef": facility_ref,
                "effective_date": dt,
                "expiry_date": as_utc_datetime(
                    row.get("expiry_date")
                ),
                "month": month,
                "tariff_type": clean(
                    row.get("tariff_type")
                ),
                "voltage_level": clean(
                    row.get("voltage_level")
                ),
                "energy_charge_rm": number(
                    row.get("energy_charge_rm")
                ),
                "capacity_charge_rm": number(
                    row.get("capacity_charge_rm")
                ),
                "network_charge_rm": number(
                    row.get("network_charge_rm")
                ),
                "retail_charge_rm": number(
                    row.get("retail_charge_rm")
                ),
                "effective_energy_rate_rm_per_kwh": (
                    number(row.get("energy_charge_rm"))
                    / energy if energy else 0
                ),
                "demand_method": clean(
                    row.get("demand_method")
                ),
                "network_method": clean(
                    row.get("network_method")
                ),
                "data_type": clean(
                    row.get("data_type")
                ),
                "sample_number": sample_number,
                "is_test_data": True,
                "sourceFile": "facility_monthly_tariff_costs.csv",
            }
        ))

    # --------------------------------------
    # 3. OPERATIONAL RECORDS
    # --------------------------------------

    for eq in equipment.to_dict("records"):

        fid = str(eq["facility_id"])
        eid = str(eq["equipment_id"])

        if fid not in facility_set:
            raise ValueError(
                f"Equipment {eid} references "
                f"unknown facility {fid}."
            )

        facility_ref = (
            db.collection("facilities")
            .document(fid)
        )

        equipment_ref = (
            db.collection("equipment")
            .document(eid)
        )

        dates = (
            sampled_daily[
                sampled_daily["facility_id"].astype(str) == fid
            ]["date"]
            .head(10)
        )

        for date_value in dates:

            dt = as_utc_datetime(date_value)

            if dt is None:
                continue

            operation_id = (
                f"TEST_OP_{eid}_{stamp(dt)}"
            )

            docs.append((
                "operational_data",
                operation_id,
                {
                    "operation_id": operation_id,
                    "facility_id": fid,
                    "facilityRef": facility_ref,
                    "equipment_id": eid,
                    "equipmentRef": equipment_ref,
                    "record_date": dt,
                    "operating_hours": number(
                        eq.get("operating_hours_per_day")
                    ),
                    "operating_days_per_year": number(
                        eq.get("operating_days_per_year")
                    ),
                    "annual_operating_hours": number(
                        eq.get("annual_operating_hours")
                    ),
                    "load_factor": number(
                        eq.get("load_factor")
                    ),
                    "utilization_rate": number(
                        eq.get("load_factor")
                    ),
                    "is_test_data": True,
                    "dataOrigin": "DERIVED_TEST_FIXTURE",
                    "sourceFile": "facility_equipment_profiles.csv",
                }
            ))

    # --------------------------------------
    # 4. ANALYTICS / DEMO FIXTURES
    # --------------------------------------

    if not energy_rows_for_analytics:
        raise ValueError(
            "No energy records available for analytics fixtures."
        )

    for i in range(50):

        source_index = (
            i * len(energy_rows_for_analytics)
        ) // 50

        source_energy = (
            energy_rows_for_analytics[source_index]
        )

        fid = source_energy["facility_id"]
        dt = source_energy["timestamp"]

        base = number(
            source_energy.get("facility_energy_kwh")
        )

        facility_ref = (
            db.collection("facilities")
            .document(fid)
        )

        facility_equipment = [
            str(row["equipment_id"])
            for row in equipment.to_dict("records")
            if str(row["facility_id"]) == fid
        ]

        if not facility_equipment:
            raise ValueError(
                f"No equipment found for facility {fid}."
            )

        eqid = facility_equipment[
            i % len(facility_equipment)
        ]

        eq = equipment_by_id[eqid]

        equipment_ref = (
            db.collection("equipment")
            .document(eqid)
        )

        common = {
            "facility_id": fid,
            "facilityRef": facility_ref,
            "record_date": dt,
            "is_test_data": True,
            "dataOrigin": "DERIVED_TEST_FIXTURE",
        }

        # ENERGY ANOMALY

        anomaly_id = f"TEST_ANOM_{i+1:03d}"

        docs.append((
            "energy_anomaly",
            anomaly_id,
            {
                "anomaly_id": anomaly_id,
                **common,
                "detection_date": dt,
                "energy_kwh": base,
                "anomaly_score": round(
                    0.5 + (i % 10) * 0.04,
                    3
                ),
                "anomaly_status": (
                    "review_required"
                    if i % 5 == 0
                    else "normal"
                ),
                "anomaly_type": "synthetic_test_case",
            }
        ))

        # FEATURES IMPORTANCE

        feature_id = f"TEST_FEATURE_{i+1:03d}"

        docs.append((
            "features_importance",
            feature_id,
            {
                "features_id": feature_id,
                **common,
                "feature_name": [
                    "temperature",
                    "humidity",
                    "equipment_load",
                    "hour_of_day"
                ][i % 4],
                "importance_score": round(
                    0.15 + (i % 8) * 0.08,
                    4
                ),
                "importance_rank": (i % 4) + 1,
                "analysis_date": dt,
                "model_name": "frontend_test_fixture",
            }
        ))

        # SCENARIO ANALYSIS

        scenario_id = f"TEST_SCENARIO_{i+1:03d}"

        docs.append((
            "scenario_analysis",
            scenario_id,
            {
                "scenario_id": scenario_id,
                **common,
                "scenario_name": (
                    f"Test energy reduction scenario {i+1}"
                ),
                "parameter_changed": "energy_reduction_percent",
                "parameter_value": 5 + (i % 6) * 5,
                "estimated_energy_kwh": round(
                    base * 0.9,
                    4
                ),
                "estimated_cost_rm": round(
                    base * 0.9 * 0.55,
                    4
                ),
                "estimated_epi": round(
                    base * 0.9,
                    4
                ),
                "created_date": dt,
            }
        ))

        # EQUIPMENT ANALYSIS

        equipment_analysis_id = (
            f"TEST_EQAN_{i+1:03d}"
        )

        docs.append((
            "equipment_analysis",
            equipment_analysis_id,
            {
                "analysis_id": equipment_analysis_id,
                **common,
                "equipment_id": eqid,
                "equipmentRef": equipment_ref,
                "total_energy_kwh": number(
                    eq.get("allocated_annual_energy_kwh")
                ),
                "operating_hours": number(
                    eq.get("annual_operating_hours")
                ),
                "utilization_rate": number(
                    eq.get("load_factor")
                ),
                "analysis_type": "frontend_test_fixture",
            }
        ))

        # CORRELATION RESULT

        correlation_id = f"TEST_CORR_{i+1:03d}"

        docs.append((
            "correlation_result",
            correlation_id,
            {
                "correlation_id": correlation_id,
                **common,
                "variable_1": "temperature",
                "variable_2": "facility_energy_kwh",
                "correlation_coefficient": round(
                    -0.6 + (i % 13) * 0.1,
                    3
                ),
                "correlation_strength": "moderate",
                "analysis_date": dt,
            }
        ))

        # CONSUMPTION STATISTICS

        statistics_id = f"TEST_STATS_{i+1:03d}"

        floor_area = max(
            number(
                facility_by_id[fid].get("floor_area_m2"),
                1
            ),
            1
        )

        docs.append((
            "consumption_statistics",
            statistics_id,
            {
                "statistics_id": statistics_id,
                **common,
                "period": "daily",
                "total_energy_kwh": base,
                "average_energy_kwh": base,
                "eui": round(
                    base / floor_area,
                    6
                ),
                "record_count": 1,
            }
        ))

    # ==========================================
    # 4A. MONTHLY ENERGY PREDICTION TEST FIXTURES
    # ==========================================

    # IMPORTANT:
    # This section is OUTSIDE the analytics loop.
    #
    # prediction_date represents the TARGET MONTH.
    # These are test fixtures, not actual ML forecasts.

    prediction_source = daily.copy()

    prediction_source["facility_id"] = (
        prediction_source["facility_id"].astype(str)
    )

    prediction_source["month"] = (
        prediction_source["date"]
        .dt.to_period("M")
        .astype(str)
    )

    prediction_source["facility_energy_kwh"] = (
        pd.to_numeric(
            prediction_source["facility_energy_kwh"],
            errors="coerce"
        ).fillna(0)
    )

    # Calculate monthly actual consumption.

    monthly_predictions = (
        prediction_source
        .groupby(
            ["facility_id", "month"],
            as_index=False
        )
        .agg(
            actual_energy_kwh=(
                "facility_energy_kwh",
                "sum"
            )
        )
        .sort_values(
            ["facility_id", "month"]
        )
    )

    prediction_facility_ids = set(
        monthly_predictions["facility_id"].unique()
    )

    unknown_facilities = (
        prediction_facility_ids - facility_set
    )

    if unknown_facilities:
        raise ValueError(
            "Prediction data references unknown facilities: "
            f"{sorted(unknown_facilities)}"
        )

    prediction_count = TARGETS["energy_prediction"]

    prediction_facility_ids = sorted(
        facility_set
    )

    if not prediction_facility_ids:
        raise ValueError(
            "No facilities available for prediction fixtures."
        )

    per_facility, remainder = divmod(
        prediction_count,
        len(prediction_facility_ids)
    )

    prediction_number = 0

    predictions_by_facility = {}

    for facility_index, fid in enumerate(
        prediction_facility_ids
    ):

        required_count = (
            per_facility
            + (
                1
                if facility_index < remainder
                else 0
            )
        )

        facility_months = monthly_predictions[
            monthly_predictions["facility_id"] == fid
        ].copy()

        if len(facility_months) < required_count:
            raise ValueError(
                f"Facility {fid} has only "
                f"{len(facility_months)} distinct months. "
                f"{required_count} are required."
            )

        selection_data = facility_months.rename(
            columns={"month": "date"}
        )

        selected_months = select_evenly(
            selection_data,
            required_count
        )

        facility_ref = (
            db.collection("facilities")
            .document(fid)
        )

        for row in selected_months.to_dict("records"):

            prediction_number += 1

            predictions_by_facility[fid] = (
                predictions_by_facility.get(fid, 0) + 1
            )

            target_month = str(row["date"])

            target_date = datetime.strptime(
                target_month,
                "%Y-%m"
            ).replace(
                tzinfo=timezone.utc
            )

            actual = number(
                row["actual_energy_kwh"]
            )

            # Deterministic 3% demo forecast.
            # NOT an actual machine-learning prediction.

            predicted = round(
                actual * 1.03,
                4
            )

            prediction_error = round(
                predicted - actual,
                4
            )

            prediction_id = (
                f"TEST_PRED_{prediction_number:03d}"
            )

            docs.append((
                "energy_prediction",
                prediction_id,
                {
                    "prediction_id": prediction_id,

                    "facility_id": fid,
                    "facilityRef": facility_ref,

                    "record_date": target_date,
                    "prediction_date": target_date,
                    "target_month": target_month,

                    "actual_energy_kwh": actual,
                    "predicted_energy_kwh": predicted,
                    "prediction_error": prediction_error,

                    "prediction_horizon": "monthly",

                    "model_name": "frontend_test_fixture",

                    "is_test_data": True,
                    "dataOrigin": "DERIVED_TEST_FIXTURE",

                    "sourceFile": (
                        "energylens_daily_synthetic.csv"
                    ),
                }
            ))

    print(
        f"Prepared {prediction_number} monthly "
        "prediction fixtures."
    )

    print("Monthly prediction records by facility:")

    for facility_id, record_count in sorted(
        predictions_by_facility.items()
    ):
        print(
            f"  {facility_id}: {record_count}"
        )

    # ==========================================
    # 5. VISUALIZATION CONFIGURATION FIXTURES
    # ==========================================

    chart_types = [
        "line",
        "bar",
        "area",
        "pie",
        "scatter"
    ]

    chart_titles = [
        "Daily Energy Consumption",
        "Equipment Energy Breakdown",
        "Monthly Electricity Cost",
        "Environmental Trends",
        "Energy Prediction",
    ]

    for i in range(10):

        fid = facility_ids[
            i % len(facility_ids)
        ]

        visualization_id = (
            f"TEST_VIZ_{i+1:03d}"
        )

        docs.append((
            "visualization_config",
            visualization_id,
            {
                "visualization_id": visualization_id,
                "facility_id": fid,
                "facilityRef": (
                    db.collection("facilities")
                    .document(fid)
                ),
                "chart_type": chart_types[
                    i % len(chart_types)
                ],
                "chart_title": chart_titles[
                    i % len(chart_titles)
                ],
                "x_axis": "record_date",
                "y_axis": "facility_energy_kwh",
                "is_default": i < 5,
                "is_test_data": True,
                "dataOrigin": "DERIVED_TEST_FIXTURE",
            }
        ))

    # ==========================================
    # 6. DATA PROCESSING LOG FIXTURES
    # ==========================================

    for i in range(10):

        log_id = f"TEST_LOG_{i+1:03d}"

        docs.append((
            "data_processing_log",
            log_id,
            {
                "log_id": log_id,
                "processing_date": datetime.now(
                    timezone.utc
                ),
                "records_processed": 50 * (i + 1),
                "missing_values_handled": i,
                "processing_status": "success",
                "facility_id": facility_ids[
                    i % len(facility_ids)
                ],
                "is_test_data": True,
                "dataOrigin": "DERIVED_TEST_FIXTURE",
            }
        ))

    # ==========================================
    # 7. DUPLICATE DOCUMENT VALIDATION
    # ==========================================

    seen = set()
    duplicates = []

    for collection_name, document_id, _ in docs:

        key = (
            collection_name,
            document_id
        )

        if key in seen:
            duplicates.append(key)

        seen.add(key)

    if duplicates:
        raise ValueError(
            "Duplicate document IDs were generated: "
            + ", ".join(
                f"{c}/{d}"
                for c, d in duplicates[:10]
            )
        )

    # ==========================================
    # 8. TARGET COUNT VALIDATION
    # ==========================================

    actual_counts = {}

    for collection_name, _, _ in docs:

        actual_counts[collection_name] = (
            actual_counts.get(collection_name, 0) + 1
        )

    mismatches = {
        name: (
            TARGETS[name],
            actual_counts.get(name, 0)
        )
        for name in TARGETS
        if TARGETS[name] != actual_counts.get(name, 0)
    }

    if mismatches:
        raise ValueError(
            f"Prepared counts do not match targets: {mismatches}"
        )

    return docs


# ==========================================
# FIRESTORE INITIALISATION
# ==========================================

def init_firestore():

    if not firebase_admin._apps:

        credential_path = os.environ.get(
            "GOOGLE_APPLICATION_CREDENTIALS"
        )

        if not credential_path:
            raise RuntimeError(
                "GOOGLE_APPLICATION_CREDENTIALS is not set. "
                "Set it to your Firebase service-account JSON path first."
            )

        if not Path(credential_path).exists():
            raise FileNotFoundError(
                f"Firebase service-account file not found: "
                f"{credential_path}"
            )

        firebase_admin.initialize_app(
            credentials.Certificate(credential_path)
        )

    return firestore.client()


# ==========================================
# CLEAR ONLY TEST DOCUMENTS
# ==========================================

def clear_only_test_documents(db, apply: bool):

    deleted = 0

    for collection_name in MANAGED_COLLECTIONS:

        query = (
            db.collection(collection_name)
            .where(
                filter=firestore.FieldFilter(
                    "is_test_data",
                    "==",
                    True
                )
            )
        )

        batch = db.batch()
        pending = 0

        for snapshot in query.stream():

            deleted += 1

            if apply:

                batch.delete(snapshot.reference)

                pending += 1

                if pending >= BATCH_LIMIT:

                    batch.commit()

                    batch = db.batch()
                    pending = 0

        if apply and pending:
            batch.commit()

    action = (
        "Deleted"
        if apply
        else "Would delete"
    )

    print(
        f"{action} {deleted:,} test documents."
    )

    return deleted


# ==========================================
# MAIN FUNCTION
# ==========================================

def main():

    parser = argparse.ArgumentParser(
        description=(
            "Seed balanced EnergyLens frontend test data."
        )
    )

    parser.add_argument(
        "--zip",
        type=Path,
        default=DEFAULT_ZIP
    )

    parser.add_argument(
        "--dataset-dir",
        type=Path,
        default=None
    )

    parser.add_argument(
        "--apply",
        action="store_true",
        help=(
            "Write prepared test documents to Firestore. "
            "Default is dry-run."
        )
    )

    parser.add_argument(
        "--predictions-only",
        action="store_true",
        help="Seed only energy_prediction documents."
    )

    parser.add_argument(
        "--clear-test-data",
        action="store_true",
        help=(
            "Delete only documents marked "
            "is_test_data=True."
        )
    )

    args = parser.parse_args()

    db = init_firestore()

    if args.clear_test_data:

        clear_only_test_documents(
            db,
            args.apply
        )

        if not args.apply:
            print(
                "Dry-run only. "
                "Add --apply to perform the deletion."
            )

        return

    data_dir = args.dataset_dir or (
        DEFAULT_DATA_DIR
        if DEFAULT_DATA_DIR.exists()
        else extract_dataset(args.zip)
    )

    print(
        f"Using dataset folder: {data_dir}"
    )

    docs = build_seed_documents(
        db,
        data_dir
    )

    # ==========================================
    # PREDICTIONS ONLY MODE
    # ==========================================

    if args.predictions_only:

        docs = [
            item
            for item in docs
            if item[0] == "energy_prediction"
        ]

        if len(docs) != TARGETS["energy_prediction"]:
            raise ValueError(
                f"Expected {TARGETS['energy_prediction']} "
                f"prediction records, got {len(docs)}."
            )

        print("\nPREDICTIONS ONLY MODE")
        print("Other 14 collections will NOT be modified.")

    # ==========================================
    # DISPLAY SEED SUMMARY
    # ==========================================

    actual_counts = {}

    for collection_name, _, _ in docs:

        actual_counts[collection_name] = (
            actual_counts.get(collection_name, 0) + 1
        )

    print("\nENERGYLENS TEST DATA SEED SUMMARY")

    print(
        "Mode:",
        "APPLY" if args.apply else "DRY RUN"
    )

    print("-" * 52)

    for collection_name in MANAGED_COLLECTIONS:

        print(
            f"{collection_name:30s}"
            f"{actual_counts.get(collection_name, 0):>8,}"
        )

    print("-" * 52)

    print(
        f"{'TOTAL':30s}{len(docs):>8,}"
    )

    # ==========================================
    # DRY RUN PROTECTION
    # ==========================================

    if not args.apply:

        print("\nNo data was written.")

        print(
            "Review the counts, then rerun with --apply."
        )

        return

    # ==========================================
    # WRITE TO FIRESTORE
    # ==========================================

    batch = db.batch()

    pending = 0
    committed = 0

    for collection_name, document_id, payload in docs:

        document_ref = (
            db.collection(collection_name)
            .document(document_id)
        )

        batch.set(
            document_ref,
            payload,
            merge=True
        )

        pending += 1

        if pending >= BATCH_LIMIT:

            batch.commit()

            committed += pending

            print(
                f"Committed {committed:,}/{len(docs):,}"
            )

            batch = db.batch()
            pending = 0

    if pending:

        batch.commit()

        committed += pending

    print(
        f"\nSuccessfully wrote/merged "
        f"{committed:,} test documents."
    )

    print(
        "Existing facilities, equipment, users, "
        "and unflagged documents were not deleted "
        "or modified."
    )


# ==========================================
# EXECUTION
# ==========================================

if __name__ == "__main__":
    main()