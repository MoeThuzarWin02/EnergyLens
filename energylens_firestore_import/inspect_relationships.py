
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
    "facilities",
    "equipment",
    "equipment_energy_data",
    "tariff_data",
    "energy_prediction",
    "energy_anomaly",
    "features_importance",
    "scenario_analysis",
    "equipment_analysis",
    "correlation_result",
    "consumption_statistics",
]

for name in collections:
    print("\n" + "=" * 65)
    print("COLLECTION:", name)

    docs = list(
        db.collection(name).limit(2).stream()
    )

    print("Sample documents:", len(docs))

    for document in docs:
        print("\nDOCUMENT ID:", document.id)

        for key, value in document.to_dict().items():
            if key in ["facilityRef", "equipmentRef", "energyRef"]:
                value = value.path if value else None

            print(f"{key}: {value}")
