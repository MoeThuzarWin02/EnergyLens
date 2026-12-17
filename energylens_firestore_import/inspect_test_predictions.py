
from seed_test_data import init_firestore

db = init_firestore()

collection = db.collection("energy_prediction")

print("\nChecking TEST prediction records...\n")

count = 0

for doc in collection.stream():
    if doc.id.startswith("TEST_PRED_"):
        data = doc.to_dict() or {}

        print("Document:", doc.id)
        print("Facility:", data.get("facility_id"))
        print("Test data:", data.get("is_test_data"))
        print("Origin:", data.get("dataOrigin"))
        print("Fields:", list(data.keys()))
        print("-" * 50)

        count += 1

print(f"\nTotal TEST_PRED documents found: {count}")
