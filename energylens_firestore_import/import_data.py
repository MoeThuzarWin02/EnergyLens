"""Idempotent EnergyLens dataset importer for Cloud Firestore.

Default is DRY RUN. Pass --apply to write. Existing documents are merged, not deleted.
"""
from __future__ import annotations
import argparse, csv, os, re, sys, zipfile
from datetime import datetime, timezone
from pathlib import Path
from typing import Any

try:
    import pandas as pd
    import firebase_admin
    from firebase_admin import credentials, firestore
except ImportError as exc:
    print(f"Missing dependency: {exc}. Run: pip install -r requirements.txt", file=sys.stderr)
    raise

ROOT = Path(__file__).resolve().parent
DEFAULT_ZIP = ROOT / "EnergyLens_Synthetic_Master-20261129T070815Z-1-001.zip"
DATA_DIR = ROOT / "EnergyLens_Synthetic_Master"
BATCH_LIMIT = 400  # safely below Firestore's 500-write batch limit


def parse_dt(value: Any) -> datetime | None:
    if value is None or pd.isna(value):
        return None
    dt = pd.to_datetime(value, utc=True).to_pydatetime()
    return dt


def safe_num(value: Any) -> int | float | None:
    if value is None or pd.isna(value):
        return None
    n = float(value)
    return int(n) if n.is_integer() else n


def clean(data: dict) -> dict:
    return {k: v for k, v in data.items() if v is not None and not (isinstance(v, float) and pd.isna(v))}


def doc_id_timestamp(dt: datetime) -> str:
    return dt.astimezone(timezone.utc).strftime("%Y%m%dT%H%M%SZ")


def extract_dataset(zip_path: Path) -> Path:
    if DATA_DIR.exists():
        return DATA_DIR
    if not zip_path.exists():
        raise FileNotFoundError(f"Dataset ZIP not found: {zip_path}")
    with zipfile.ZipFile(zip_path) as zf:
        zf.extractall(ROOT)
    if not DATA_DIR.exists():
        raise FileNotFoundError(f"Expected dataset folder not found after extraction: {DATA_DIR}")
    return DATA_DIR


def read_csv(data_dir: Path, filename: str) -> pd.DataFrame:
    path = data_dir / filename
    if not path.exists():
        raise FileNotFoundError(path)
    return pd.read_csv(path)


def make_facility_docs(db, data_dir):
    df = read_csv(data_dir, "facility_reference.csv")
    for row in df.to_dict("records"):
        fid = str(row["facility_id"])
        payload = {
            "facility_id": fid,
            "facility_name": row.get("facility_name"),
            "facility_type": row.get("facility_type"),
            "facility_size": safe_num(row.get("floor_area_m2")),
            "floor_area_m2": safe_num(row.get("floor_area_m2")),
            "floor_area_sqft": safe_num(row.get("floor_area_sqft")),
            "annual_energy_kwh": safe_num(row.get("annual_energy_kwh")),
            "average_hourly_kwh": safe_num(row.get("average_hourly_kwh")),
            "eui_kwh_m2_year": safe_num(row.get("eui_kwh_m2_year")),
            "reference_building_id": safe_num(row.get("reference_building_id")),
            "reference_site_id": safe_num(row.get("reference_site_id")),
            "calibration_percentile": safe_num(row.get("calibration_percentile")),
            "is_synthetic": bool(row.get("is_synthetic")),
            "dataOrigin": "ENERGYLENS_SYNTHETIC_MASTER",
            "sourceFile": "facility_reference.csv",
        }
        yield db.collection("facilities").document(fid), clean(payload)


def make_equipment_docs(db, data_dir):
    df = read_csv(data_dir, "facility_equipment_profiles.csv")
    for row in df.to_dict("records"):
        eid, fid = str(row["equipment_id"]), str(row["facility_id"])
        facility_ref = db.collection("facilities").document(fid)
        payload = {
            "equipment_id": eid,
            "facility_id": fid,
            "facilityRef": facility_ref,
            "facility_name": row.get("facility_name"),
            "facility_type": row.get("facility_type"),
            "equipment_type": row.get("equipment_type"),
            "allocation_percent": safe_num(row.get("allocation_percent")),
            "annual_energy_kwh": safe_num(row.get("annual_energy_kwh")),
            "allocated_annual_energy_kwh": safe_num(row.get("allocated_annual_energy_kwh")),
            "operating_hours_per_day": safe_num(row.get("operating_hours_per_day")),
            "operating_days_per_year": safe_num(row.get("operating_days_per_year")),
            "annual_operating_hours": safe_num(row.get("annual_operating_hours")),
            "load_factor": safe_num(row.get("load_factor")),
            "estimated_rated_power_kw": safe_num(row.get("estimated_rated_power_kw")),
            "floor_area_m2": safe_num(row.get("floor_area_m2")),
            "reference_building_id": safe_num(row.get("reference_building_id")),
            "is_synthetic": bool(row.get("is_synthetic")),
            "data_source": row.get("data_source"),
            "dataOrigin": "ENERGYLENS_SYNTHETIC_MASTER",
            "sourceFile": "facility_equipment_profiles.csv",
        }
        yield db.collection("equipment").document(eid), clean(payload)


def load_hourly(data_dir):
    path = data_dir / "energylens_hourly_synthetic.parquet"
    if not path.exists():
        raise FileNotFoundError(path)
    # Requires pyarrow or fastparquet, installed via requirements.txt
    return pd.read_parquet(path)


def make_hourly_docs(db, data_dir):
    df = load_hourly(data_dir)

    for row in df.to_dict("records"):
        fid = str(row["facility_id"])
        dt = parse_dt(row["timestamp"])

        if dt is None:
            continue

        eid = f"{fid}_{doc_id_timestamp(dt)}"

        facility_ref = db.collection("facilities").document(fid)

        payload = clean({
            "facility_id": fid,
            "facilityRef": facility_ref,
            "timestamp": dt,
            "record_date": dt,
            "facility_type": row.get("facility_type"),
            "facility_energy_kwh":
                safe_num(row.get("facility_energy_kwh")),
            "electricity_consumption_kwh":
                safe_num(row.get("facility_energy_kwh")),
            "dataOrigin": "ENERGYLENS_SYNTHETIC_MASTER",
            "sourceFile": "energylens_hourly_synthetic.parquet",
        })

        yield (
            db.collection("energy_data").document(eid),
            payload
        )


def make_equipment_energy_docs(db, data_dir):
    df = load_hourly(data_dir)

    equipment_cols = [
        c for c in df.columns
        if re.fullmatch(r"F\d{3}-EQ\d{2}", str(c))
    ]

    for row in df.to_dict("records"):
        fid = str(row["facility_id"])
        dt = parse_dt(row["timestamp"])

        if dt is None:
            continue

        facility_ref = db.collection("facilities").document(fid)

        eid = f"{fid}_{doc_id_timestamp(dt)}"

        energy_ref = (
            db.collection("energy_data").document(eid)
        )

        for col in equipment_cols:
            if not col.startswith(fid + "-"):
                continue

            value = safe_num(row.get(col))

            if value is None:
                continue

            eq_doc_id = f"{col}_{doc_id_timestamp(dt)}"

            payload = clean({
                "equipment_id": col,
                "equipmentRef": (
                    db.collection("equipment").document(col)
                ),
                "energy_id": eid,
                "energyRef": energy_ref,
                "facility_id": fid,
                "facilityRef": facility_ref,
                "timestamp": dt,
                "energy_kwh": value,
                "dataOrigin": "ENERGYLENS_SYNTHETIC_MASTER",
                "sourceFile": "energylens_hourly_synthetic.parquet",
            })

            yield (
                db.collection("equipment_energy_data").document(
                    eq_doc_id
                ),
                payload
            )

            
def make_cost_docs(db, data_dir):
    df = read_csv(data_dir, "facility_monthly_tariff_costs.csv")
    for row in df.to_dict("records"):
        fid, month = str(row["facility_id"]), str(row["month"])
        voltage_key = re.sub(
            r"[^a-zA-Z0-9]+",
            "_",
            str(row.get("voltage_level", "")).strip()
        ).strip("_").upper()

        tariff_key = re.sub(
            r"[^a-zA-Z0-9]+",
            "_",
            str(row.get("tariff_type", "")).strip()
        ).strip("_").upper()

        docid = (
            f"COST_{fid}_{month.replace('-', '')}"
            f"_{voltage_key}_{tariff_key}"
        )
        energy = safe_num(row.get("monthly_energy_kwh"))
        cost = safe_num(row.get("total_electricity_cost_rm"))
        payload = clean({
            "cost_id": docid,
            "facility_id": fid,
            "facilityRef": db.collection("facilities").document(fid),
            "record_date": parse_dt(row.get("effective_date")) or parse_dt(month + "-01"),
            "month": month,
            "monthly_energy_kwh": energy,
            "electricity_cost": cost,
            "cost_per_kwh": (cost / energy) if cost is not None and energy else None,
            "estimated_peak_kw": safe_num(row.get("estimated_peak_kw")),
            "energy_charge_rm": safe_num(row.get("energy_charge_rm")),
            "capacity_charge_rm": safe_num(row.get("capacity_charge_rm")),
            "network_charge_rm": safe_num(row.get("network_charge_rm")),
            "retail_charge_rm": safe_num(row.get("retail_charge_rm")),
            "voltage_level": row.get("voltage_level"),
            "tariff_type": row.get("tariff_type"),
            "dataOrigin": "ENERGYLENS_SYNTHETIC_MASTER",
            "sourceFile": "facility_monthly_tariff_costs.csv",
        })
        yield db.collection("cost_data").document(docid), payload




def make_tariff_docs(db, data_dir):
    df = read_csv(data_dir, "facility_monthly_tariff_costs.csv")

    for row in df.to_dict("records"):
        fid = str(row["facility_id"])
        month = str(row["month"])

        # Normalize voltage level
        voltage_key = re.sub(
            r"[^a-zA-Z0-9]+",
            "_",
            str(row.get("voltage_level", "")).strip()
        ).strip("_").upper()

        # Normalize tariff type
        tariff_key = re.sub(
            r"[^a-zA-Z0-9]+",
            "_",
            str(row.get("tariff_type", "")).strip()
        ).strip("_").upper()

        # Generate unique document ID
        docid = (
            f"TARIFF_{fid}_{month.replace('-', '')}"
            f"_{voltage_key}_{tariff_key}"
        )

        energy = safe_num(row.get("monthly_energy_kwh"))
        charge = safe_num(row.get("energy_charge_rm"))

        payload = clean({
            "tariff_id": docid,
            "facility_id": fid,
            "facilityRef": db.collection("facilities").document(fid),
            "effective_date": parse_dt(row.get("effective_date")),
            "expiry_date": parse_dt(row.get("expiry_date")),
            "month": month,
            "tariff_type": row.get("tariff_type"),
            "voltage_level": row.get("voltage_level"),
            "energy_charge_rm": charge,
            "capacity_charge_rm": safe_num(row.get("capacity_charge_rm")),
            "network_charge_rm": safe_num(row.get("network_charge_rm")),
            "retail_charge_rm": safe_num(row.get("retail_charge_rm")),
            "effective_energy_rate_rm_per_kwh": (
                charge / energy
                if charge is not None and energy
                else None
            ),
            "demand_method": row.get("demand_method"),
            "network_method": row.get("network_method"),
            "data_type": row.get("data_type"),
            "dataOrigin": "ENERGYLENS_SYNTHETIC_MASTER",
            "sourceFile": "facility_monthly_tariff_costs.csv",
        })

        docid = (
            f"TARIFF_{fid}_{month.replace('-', '')}"
            f"_{voltage_key}_{tariff_key}"
)
        energy = safe_num(row.get("monthly_energy_kwh"))
        charge = safe_num(row.get("energy_charge_rm"))
        payload = clean({
            "tariff_id": docid,
            "facility_id": fid,
            "facilityRef": db.collection("facilities").document(fid),
            "effective_date": parse_dt(row.get("effective_date")),
            "expiry_date": parse_dt(row.get("expiry_date")),
            "month": month,
            "tariff_type": row.get("tariff_type"),
            "voltage_level": row.get("voltage_level"),
            "energy_charge_rm": charge,
            "capacity_charge_rm": safe_num(row.get("capacity_charge_rm")),
            "network_charge_rm": safe_num(row.get("network_charge_rm")),
            "retail_charge_rm": safe_num(row.get("retail_charge_rm")),
            # Derived effective energy charge only; not represented as peak/off-peak rates.
            "effective_energy_rate_rm_per_kwh": (charge / energy) if charge is not None and energy else None,
            "demand_method": row.get("demand_method"),
            "network_method": row.get("network_method"),
            "data_type": row.get("data_type"),
            "dataOrigin": "ENERGYLENS_SYNTHETIC_MASTER",
            "sourceFile": "facility_monthly_tariff_costs.csv",
        })
        yield db.collection("tariff_data").document(docid), payload


def make_environment_docs(db, data_dir):
    df = load_hourly(data_dir)

    for row in df.to_dict("records"):
        fid = str(row["facility_id"])
        dt = parse_dt(row["timestamp"])

        if dt is None:
            continue

        docid = f"ENV_{fid}_{doc_id_timestamp(dt)}"

        payload = clean({
            "environmental_id": docid,
            "facility_id": fid,
            "facilityRef": db.collection("facilities").document(fid),
            "timestamp": dt,
            "temperature": safe_num(row.get("temperature")),
            "humidity": safe_num(row.get("humidity")),
            "dew_point": safe_num(row.get("dew_point")),
            "pressure": safe_num(row.get("pressure")),
            "wind_speed": safe_num(row.get("wind_speed")),
            "wind_chill": safe_num(row.get("wind_chill")),
            "uv_index": safe_num(row.get("uv_index")),
            "feels_like_temperature": safe_num(
                row.get("feels_like_temperature")
            ),
            "visibility": safe_num(row.get("visibility")),
            "precipitation_rate": safe_num(
                row.get("precipitation_rate")
            ),
            "dataOrigin": "ENERGYLENS_SYNTHETIC_MASTER",
            "sourceFile": "energylens_hourly_synthetic.parquet",
        })

        yield (
            db.collection("environmental_data").document(docid),
            payload
        )

BUILDERS = {
    "facilities": make_facility_docs,
    "equipment": make_equipment_docs,
    "energy_data": make_hourly_docs,
    "equipment_energy_data": make_equipment_energy_docs,
    "environmental_data": make_environment_docs,
    "cost_data": make_cost_docs,
    "tariff_data": make_tariff_docs,
}


def init_firestore():
    if not firebase_admin._apps:
        cred_path = os.environ.get("GOOGLE_APPLICATION_CREDENTIALS")
        if not cred_path:
            raise RuntimeError("Set GOOGLE_APPLICATION_CREDENTIALS to your Firebase service-account JSON path.")
        cred = credentials.Certificate(cred_path)
        firebase_admin.initialize_app(cred)
    return firestore.client()


def main():
    parser = argparse.ArgumentParser(description="Import EnergyLens dataset into Firestore (dry-run by default).")
    parser.add_argument("--dataset-dir", type=Path, default=None)
    parser.add_argument("--zip", type=Path, default=DEFAULT_ZIP)
    parser.add_argument("--collections", nargs="+", default=list(BUILDERS), choices=list(BUILDERS))
    parser.add_argument("--apply", action="store_true", help="Actually write documents. Without this flag, only counts are shown.")
    parser.add_argument("--skip-existing", action="store_true", help="Skip documents that already exist instead of merging them.")
    args = parser.parse_args()
    data_dir = args.dataset_dir or extract_dataset(args.zip)
    db = init_firestore()
    total = 0
    for name in args.collections:
        print(f"\n[{name}] preparing records...")
        builder = BUILDERS[name]
        iterator = builder(db, data_dir)
        count = 0
        batch = db.batch()
        pending = 0
        for ref, payload in iterator:
            count += 1
            if not args.apply:
                continue
            if args.skip_existing and ref.get().exists:
                continue
            batch.set(ref, payload, merge=True)
            pending += 1
            if pending >= BATCH_LIMIT:
                batch.commit()
                batch = db.batch()
                pending = 0
                print(f"  committed {count:,} prepared records...")
        if args.apply and pending:
            batch.commit()
        print(f"  {'WROTE' if args.apply else 'DRY RUN'}: {count:,} prepared documents")
        total += count
    print(f"\nTotal prepared documents: {total:,}")
    if not args.apply:
        print("No data was written. Re-run with --apply when the dry-run counts are verified.")

if __name__ == "__main__":
    main()
