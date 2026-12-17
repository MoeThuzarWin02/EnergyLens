import os
from pathlib import Path

import firebase_admin
from firebase_admin import credentials, firestore
from dotenv import load_dotenv


BACKEND_DIR = Path(__file__).resolve().parents[1]

load_dotenv(BACKEND_DIR / ".env")

SERVICE_ACCOUNT_PATH = Path(
    os.getenv(
        "FIREBASE_SERVICE_ACCOUNT_PATH",
        str(BACKEND_DIR / "firebase-service-account.json")
    )
)

if not SERVICE_ACCOUNT_PATH.is_file():
    raise FileNotFoundError(
        f"Firebase service account not found: {SERVICE_ACCOUNT_PATH}"
    )


def initialize_firebase():
    """Initialize Firebase Admin SDK exactly once."""

    try:
        app = firebase_admin.get_app()
    except ValueError:
        credential = credentials.Certificate(
            str(SERVICE_ACCOUNT_PATH)
        )

        options = {}

        storage_bucket = os.getenv("FIREBASE_STORAGE_BUCKET")

        if storage_bucket:
            options["storageBucket"] = storage_bucket

        app = firebase_admin.initialize_app(
            credential,
            options
        )

    return app


firebase_app = initialize_firebase()

db = firestore.client(firebase_app)
