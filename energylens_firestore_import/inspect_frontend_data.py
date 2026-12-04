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
    "cost_data",
    "operational_data",
    "equipment",
    "environmental_data",
]

for name in collections:
    print("\n" + "=" * 60)
    print("COLLECTION:", name)

    docs = (
        db.collection(name)
        .where("is_test_data", "==", True)
        .limit(2)
        .stream()
    )

    for doc in docs:
        print("\nDOCUMENT ID:", doc.id)

        for key, value in doc.to_dict().items():
            print(f"{key}: {value}")