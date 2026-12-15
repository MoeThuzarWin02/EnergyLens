import os
import uuid
from pathlib import Path

BACKEND_DIR = Path(__file__).resolve().parents[1]

STORAGE_DIR = Path(
    os.getenv(
        "OCR_LOCAL_STORAGE_DIR",
        str(BACKEND_DIR / ".local_storage" / "ocr_documents")
    )
).resolve()


def save_document(file_bytes: bytes, extension: str):
    """Save an uploaded document using a generated filename."""

    STORAGE_DIR.mkdir(parents=True, exist_ok=True)

    document_id = uuid.uuid4().hex
    filename = f"{document_id}{extension}"

    destination = STORAGE_DIR / filename

    destination.write_bytes(file_bytes)

    return {
        "document_id": document_id,
        "storage_path": f"ocr_documents/{filename}",
        "absolute_path": destination,
    }


def resolve_document_path(storage_path: str):
    """Resolve a stored relative path without allowing traversal."""

    prefix = "ocr_documents/"

    if not storage_path.startswith(prefix):
        raise ValueError("Invalid local storage reference.")

    filename = storage_path[len(prefix):]

    if not filename or Path(filename).name != filename:
        raise ValueError("Invalid local storage filename.")

    destination = (STORAGE_DIR / filename).resolve()

    if destination.parent != STORAGE_DIR:
        raise ValueError("Invalid storage location.")

    return destination


def delete_document(storage_path: str):
    """Delete an original locally stored document."""

    destination = resolve_document_path(storage_path)

    if destination.exists():
        destination.unlink()
