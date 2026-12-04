
import os
import firebase_admin
from firebase_admin import credentials, firestore

cred = credentials.Certificate(
    os.environ["GOOGLE_APPLICATION_CREDENTIALS"]
)

firebase_admin.initialize_app(cred)
db = firestore.client()

unexpected_ids = [
    "Fww0DBkHURQGrfPQ9sUY",
    "h8xupmEx3W36zBSrGPy6",
    "v2sd8of5P9zS0xR8qjzS",
    "yTCEvVsdi0Zf8JXaawHV"
]

for doc_id in unexpected_ids:
    doc = db.collection("facilities").document(doc_id).get()

    print("\n==============================")
    print("DOCUMENT:", doc_id)

    if doc.exists:
        data = doc.to_dict()

        print("FACILITY ID:", data.get("facility_id"))
        print("FACILITY NAME:", data.get("facility_name"))
        print("FACILITY TYPE:", data.get("facility_type"))
        print("CREATED BY:", data.get("createdBy"))
        print("ALL FIELD NAMES:", list(data.keys()))
    else:
        print("Document not found")

print("\nAUDIT COMPLETED")
