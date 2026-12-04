import os
import firebase_admin
from firebase_admin import credentials, firestore
from google.cloud.firestore_v1 import FieldFilter

if not firebase_admin._apps:
    credential_path = os.environ.get("GOOGLE_APPLICATION_CREDENTIALS")
    if not credential_path:
        raise RuntimeError("GOOGLE_APPLICATION_CREDENTIALS is not set.")
    firebase_admin.initialize_app(credentials.Certificate(credential_path))

db = firestore.client()

# ERD entity -> (collection, PK field, FK fields)
ENTITY_MAP = {
    "facilities": ("facility_id", []),
    "equipment": ("equipment_id", ["facility_id"]),
    "energy_data": ("energy_id", ["facility_id"]),
    "equipment_energy_data": (None, ["equipment_id", "energy_id"]),  # composite PK
    "cost_data": ("cost_id", ["facility_id", "energy_id"]),
    "tariff_data": ("tariff_id", ["facility_id"]),
    "environmental_data": ("environmental_id", ["facility_id"]),
    "operational_data": ("operation_id", ["facility_id"]),
    "energy_prediction": ("prediction_id", ["facility_id"]),
    "energy_anomaly": ("anomaly_id", ["facility_id"]),
    "features_importance": ("features_id", ["facility_id"]),
    "scenario_analysis": ("scenario_id", ["facility_id"]),
    "visualization_config": ("viz_id", ["facility_id"]),
    "data_processing_log": ("log_id", ["facility_id"]),
    "equipment_analysis": ("analysis_id", ["facility_id"]),
    "correlation_result": ("correlation_id", ["facility_id"]),
    "consumption_statistics": ("log_id", ["facility_id"]),
}

print("\nENERGYLENS ERD / FIRESTORE VALIDATION")
print("=" * 72)

docs_by_collection = {}
all_ok = True
total_test_docs = 0

# Read master entities (all documents) and analytical entities (test docs only).
for collection_name, (pk_field, _) in ENTITY_MAP.items():
    if collection_name in ("facilities", "equipment"):
        snapshots = list(db.collection(collection_name).stream())
    else:
        snapshots = list(
            db.collection(collection_name)
            .where(filter=FieldFilter("is_test_data", "==", True))
            .stream()
        )
        total_test_docs += len(snapshots)

    docs_by_collection[collection_name] = {
        snap.id: snap.to_dict() or {} for snap in snapshots
    }

    print(f"{collection_name:30s} {len(snapshots):>6}")

print("-" * 72)
print(f"TOTAL TEST DOCUMENTS (15 collections): {total_test_docs:>6}")

# PK validation: scalar PK fields must exist and equal the Firestore document ID.
print("\nPRIMARY KEY VALIDATION")
print("=" * 72)
pk_errors = []

for collection_name, (pk_field, _) in ENTITY_MAP.items():
    if collection_name == "equipment_energy_data":
        continue
    for document_id, data in docs_by_collection[collection_name].items():
        # Preserve legacy app-created facility documents that predate the
        # dataset's snake_case ERD schema; they are not seeded test entities.
        if collection_name == "facilities" and not data.get("facility_id"):
            continue
        if not pk_field or not data.get(pk_field):
            pk_errors.append((collection_name, document_id, f"missing {pk_field}"))
        elif str(data[pk_field]) != document_id:
            pk_errors.append(
                (collection_name, document_id,
                 f"{pk_field}={data[pk_field]!r} does not match document ID")
            )

# Composite PK validation and FK checks.
composite_seen = {}
composite_errors = []
missing_facility = []
missing_equipment = []
missing_energy = []
cost_facility_mismatches = []
equipment_energy_facility_mismatches = []

facility_ids = set(docs_by_collection["facilities"])
equipment_docs = docs_by_collection["equipment"]
energy_docs = docs_by_collection["energy_data"]

for doc_id, data in docs_by_collection["equipment_energy_data"].items():
    equipment_id = data.get("equipment_id")
    energy_id = data.get("energy_id")

    if not equipment_id or not energy_id:
        composite_errors.append((doc_id, "equipment_id or energy_id missing"))
        continue

    pair = (str(equipment_id), str(energy_id))
    if pair in composite_seen:
        composite_errors.append(
            (doc_id, f"duplicate composite pair; first seen in {composite_seen[pair]}")
        )
    else:
        composite_seen[pair] = doc_id

    if equipment_id not in equipment_docs:
        missing_equipment.append((doc_id, equipment_id))
    if energy_id not in energy_docs:
        missing_energy.append((doc_id, energy_id))

    if equipment_id in equipment_docs and energy_id in energy_docs:
        equipment_facility = equipment_docs[equipment_id].get("facility_id")
        energy_facility = energy_docs[energy_id].get("facility_id")
        if equipment_facility != energy_facility:
            equipment_energy_facility_mismatches.append(
                (doc_id, equipment_facility, energy_facility)
            )

# Validate all ordinary FK fields.
for collection_name, (_, fk_fields) in ENTITY_MAP.items():
    for document_id, data in docs_by_collection[collection_name].items():
        for fk_field in fk_fields:
            fk_value = data.get(fk_field)
            if fk_value is None or fk_value == "":
                if collection_name == "equipment_energy_data":
                    continue  # handled by composite validation above
                if fk_field == "facility_id":
                    missing_facility.append((collection_name, document_id, None))
                elif fk_field == "equipment_id":
                    missing_equipment.append((collection_name, document_id, None))
                elif fk_field == "energy_id":
                    missing_energy.append((collection_name, document_id, None))
                continue

            if fk_field == "facility_id" and str(fk_value) not in facility_ids:
                missing_facility.append((collection_name, document_id, fk_value))
            elif fk_field == "equipment_id" and str(fk_value) not in equipment_docs:
                missing_equipment.append((collection_name, document_id, fk_value))
            elif fk_field == "energy_id" and str(fk_value) not in energy_docs:
                missing_energy.append((collection_name, document_id, fk_value))

# COST_DATA must reference an energy record belonging to the same facility.
for document_id, data in docs_by_collection["cost_data"].items():
    energy_id = data.get("energy_id")
    facility_id = data.get("facility_id")
    energy = energy_docs.get(str(energy_id)) if energy_id else None
    if energy and str(energy.get("facility_id")) != str(facility_id):
        cost_facility_mismatches.append(
            (document_id, facility_id, energy.get("facility_id"))
        )

print("\nVALIDATION RESULTS")
print("=" * 72)
print("PK errors:", len(pk_errors))
print("Missing facility references:", len(missing_facility))
print("Missing equipment references:", len(missing_equipment))
print("Missing energy references:", len(missing_energy))
print("Duplicate composite PK pairs:", len(composite_errors))
print("Equipment/energy facility mismatches:", len(equipment_energy_facility_mismatches))
print("Cost/energy facility mismatches:", len(cost_facility_mismatches))

if pk_errors:
    print("\nPK ERROR SAMPLES:", pk_errors[:10])
if missing_facility:
    print("\nFACILITY FK ERROR SAMPLES:", missing_facility[:10])
if missing_equipment:
    print("\nEQUIPMENT FK ERROR SAMPLES:", missing_equipment[:10])
if missing_energy:
    print("\nENERGY FK ERROR SAMPLES:", missing_energy[:10])
if composite_errors:
    print("\nCOMPOSITE PK ERROR SAMPLES:", composite_errors[:10])
if equipment_energy_facility_mismatches:
    print("\nEQUIPMENT/ENERGY FACILITY MISMATCH SAMPLES:",
          equipment_energy_facility_mismatches[:10])
if cost_facility_mismatches:
    print("\nCOST/ENERGY FACILITY MISMATCH SAMPLES:",
          cost_facility_mismatches[:10])

all_ok = not any([
    pk_errors, missing_facility, missing_equipment, missing_energy,
    composite_errors, equipment_energy_facility_mismatches,
    cost_facility_mismatches
])

print("\nFINAL RESULT:", "PASS" if all_ok else "CHECK REQUIRED")
print("Note: Firestore does not enforce relational PK/FK constraints;")
print("this script validates the ERD relationships at application level.")
