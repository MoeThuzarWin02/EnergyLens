
import os
import re
import firebase_admin
from firebase_admin import credentials, firestore

if not firebase_admin._apps:
    cred = credentials.Certificate(
        os.environ["GOOGLE_APPLICATION_CREDENTIALS"]
    )
    firebase_admin.initialize_app(cred)

db = firestore.client()

patterns = {
    "cost_data": re.compile(r"^TEST_COST_F\d{3}_\d{6}$"),
    "tariff_data": re.compile(r"^TEST_TARIFF_F\d{3}_\d{6}$"),
}

to_delete = []

for collection_name, pattern in patterns.items():
    docs = db.collection(collection_name).stream()

    for doc in docs:
        data = doc.to_dict()

        if (
            pattern.fullmatch(doc.id)
            and data.get("is_test_data") is True
        ):
            to_delete.append(doc.reference)

print("\nOLD TEST DATA CLEANUP")
print("=" * 45)
print("Old cost records:", sum(
    ref.parent.id == "cost_data" for ref in to_delete
))
print("Old tariff records:", sum(
    ref.parent.id == "tariff_data" for ref in to_delete
))
print("Total to delete:", len(to_delete))

if len(to_delete) != 20:
    raise RuntimeError(
        "Expected exactly 20 old documents. "
        "No documents were deleted. Please inspect the IDs."
    )

if "--apply" not in os.sys.argv:
    print("\nDRY RUN: Nothing was deleted.")
    print("Run with --apply after reviewing the results.")
else:
    batch = db.batch()
    pending = 0
    deleted = 0

    for ref in to_delete:
        batch.delete(ref)
        pending += 1

        if pending >= 400:
            batch.commit()
            deleted += pending
            batch = db.batch()
            pending = 0

    if pending:
        batch.commit()
        deleted += pending

    print("\nSuccessfully deleted:", deleted)
