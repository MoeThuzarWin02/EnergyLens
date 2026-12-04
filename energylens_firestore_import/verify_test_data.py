
import os
import firebase_admin
from firebase_admin import credentials, firestore

cred = credentials.Certificate(
    os.environ["GOOGLE_APPLICATION_CREDENTIALS"]
)

if not firebase_admin._apps:
    firebase_admin.initialize_app(cred)

db = firestore.client()

collections = [
    "energy_data",
    "equipment_energy_data",
    "cost_data",
    "tariff_data",
    "environmental_data",
    "operational_data",
    "energy_prediction",
    "energy_anomaly",
    "features_importance",
    "scenario_analysis",
    "visualization_config",
    "data_processing_log",
    "equipment_analysis",
    "correlation_result",
    "consumption_statistics",
]

print("\nENERGYLENS FIRESTORE VERIFICATION")
print("=" * 55)

test_docs = {}
total = 0
all_flagged = True

for name in collections:
    docs = list(
        db.collection(name)
        .where("is_test_data", "==", True)
        .stream()
    )

    count = len(docs)
    test_docs[name] = docs
    total += count

    print(f"{name:28s} {count:>6}")

    for doc in docs:
        if doc.to_dict().get("is_test_data") is not True:
            all_flagged = False

print("-" * 55)
print(f"{'TOTAL TEST DOCUMENTS':28s} {total:>6}")

# Collect valid master IDs
facility_ids = {
    doc.id for doc in db.collection("facilities").stream()
}

equipment_ids = {
    doc.id for doc in db.collection("equipment").stream()
}

energy_ids = {
    doc.id for doc in test_docs["energy_data"]
}

# Check facility relationships
missing_facilities = []

for collection_name in collections:
    for doc in test_docs[collection_name]:
        data = doc.to_dict()
        fid = data.get("facility_id")

        if fid and fid not in facility_ids:
            missing_facilities.append(
                (collection_name, doc.id, fid)
            )

# Check equipment relationships
missing_equipment = []
missing_energy = []

for doc in test_docs["equipment_energy_data"]:
    data = doc.to_dict()

    if data.get("equipment_id") not in equipment_ids:
        missing_equipment.append(doc.id)

    if data.get("energy_id") not in energy_ids:
        missing_energy.append(doc.id)

print("\nRELATIONSHIP VALIDATION")
print("=" * 55)

print("Missing facility references:", len(missing_facilities))
print("Missing equipment references:", len(missing_equipment))
print("Missing energy references:", len(missing_energy))

print("\nTEST DATA FLAG VALIDATION")
print("All test documents flagged:", all_flagged)

print("\nVERIFICATION FINISHED")
