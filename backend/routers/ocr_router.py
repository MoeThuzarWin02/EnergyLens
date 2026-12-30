import uuid
from io import BytesIO
from pathlib import Path
import logging
logger = logging.getLogger(__name__)

import pymupdf
from PIL import Image, UnidentifiedImageError

from fastapi import (
    APIRouter,
    Depends,
    File,
    Form,
    HTTPException,
    UploadFile,
    status,
)
from fastapi.responses import FileResponse

from firebase_admin import firestore

from services.firebase_service import db
from services.auth_service import (
    get_current_user,
    require_ocr_permission,
)
from services.ocr_storage_service import (
    save_document,
    resolve_document_path,
    delete_document,
)
from ocr.workflow import process_document


router = APIRouter(
    prefix="/api/ocr",
    tags=["OCR"]
)

MAX_FILE_SIZE = 8 * 1024 * 1024
MAX_PDF_PAGES = 20
MAX_IMAGE_PIXELS = 40_000_000
MAX_EXTRACTED_TEXT = 100_000

SUPPORTED_IMAGES = {
    ".jpg": ("JPEG", "image/jpeg"),
    ".jpeg": ("JPEG", "image/jpeg"),
    ".png": ("PNG", "image/png"),
    ".tif": ("TIFF", "image/tiff"),
    ".tiff": ("TIFF", "image/tiff"),
    ".bmp": ("BMP", "image/bmp"),
    ".webp": ("WEBP", "image/webp"),
}


def validate_document(file_bytes: bytes, filename: str):
    """Validate file extension, signature and document structure."""

    extension = Path(filename).suffix.lower()

    if extension == ".pdf":
        if not file_bytes.startswith(b"%PDF-"):
            raise HTTPException(
                status_code=400,
                detail="Invalid PDF file."
            )

        try:
            document = pymupdf.open(
                stream=file_bytes,
                filetype="pdf"
            )

            try:
                if document.page_count < 1:
                    raise HTTPException(
                        status_code=400,
                        detail="PDF contains no pages."
                    )

                if document.page_count > MAX_PDF_PAGES:
                    raise HTTPException(
                        status_code=413,
                        detail="PDF exceeds the 20-page limit."
                    )
            finally:
                document.close()

        except HTTPException:
            raise
        except Exception:
            raise HTTPException(
                status_code=400,
                detail="PDF could not be opened."
            )

        return "application/pdf"

    if extension not in SUPPORTED_IMAGES:
        raise HTTPException(
            status_code=415,
            detail="Unsupported file format."
        )

    expected_format, mime_type = SUPPORTED_IMAGES[extension]

    try:
        with Image.open(BytesIO(file_bytes)) as image:
            if image.format != expected_format:
                raise HTTPException(
                    status_code=400,
                    detail="Image format does not match its extension."
                )

            if image.width * image.height > MAX_IMAGE_PIXELS:
                raise HTTPException(
                    status_code=413,
                    detail="Image dimensions exceed the allowed limit."
                )

            image.verify()

    except HTTPException:
        raise
    except (UnidentifiedImageError, OSError, Image.DecompressionBombError):
        raise HTTPException(
            status_code=400,
            detail="Invalid or unsafe image file."
        )

    return mime_type


@router.get("/health")
def ocr_health():
    return {
        "status": "available",
        "module": "EnergyLens OCR",
        "supported_documents": [
            "PDF",
            "JPG",
            "JPEG",
            "PNG",
            "TIFF",
            "BMP",
            "WEBP",
        ],
        "storage": "local",
    }


@router.post("/extract")
def extract_ocr_document(
    file: UploadFile = File(...),
    facility_id: str = Form(...),
    facility_name: str = Form(""),
    user=Depends(require_ocr_permission("upload")),
):
    """
    Extract document information without saving OCR metadata
    or requiring a Firestore facility lookup.
    """

    filename = Path(file.filename or "").name

    if not filename or filename in {".", ".."}:
        raise HTTPException(
            status_code=400,
            detail="A valid filename is required."
        )

    facility_id = facility_id.strip()

    if not facility_id:
        raise HTTPException(
            status_code=400,
            detail="Facility ID is required."
        )

    file_bytes = file.file.read(MAX_FILE_SIZE + 1)

    if not file_bytes:
        raise HTTPException(
            status_code=400,
            detail="Uploaded document is empty."
        )

    if len(file_bytes) > MAX_FILE_SIZE:
        raise HTTPException(
            status_code=413,
            detail="Maximum upload size is 8 MB."
        )

    content_type = validate_document(file_bytes, filename)

        # Build facility information from the frontend session.
    # No Firestore lookup is required for extraction.
    facility_data = {
        "facilityId": facility_id,
        "facilityName": facility_name.strip(),
        "name": facility_name.strip(),
    }

    try:
        result = process_document(
            file_bytes,
            filename,
            facility_id=facility_id,
            facility_data=facility_data
        )

    except ValueError as error:
        raise HTTPException(
            status_code=400,
            detail=str(error)
        )

    except Exception:
        logger.exception(
            "OCR document processing failed for file: %s",
            filename
        )

        raise HTTPException(
            status_code=422,
            detail="Document processing failed. Check backend terminal logs."
        )

    original_text = result["original_text"]
    translated_text = result["translated_text"]

    if (
        len(original_text) > MAX_EXTRACTED_TEXT
        or len(translated_text) > MAX_EXTRACTED_TEXT
    ):
        raise HTTPException(
            status_code=413,
            detail="Extracted text exceeds the storage limit."
        )

    return {
        "success": True,
        "message": "Document extracted successfully.",
        "documentId": None,
        "fileName": filename,
        "facilityId": facility_id,
        "facilityName": facility_name.strip(),
        "contentType": content_type,
        "storageProvider": "none",
        "status": "extracted_not_saved",
        "ocr": result,
    }

@router.post("/upload", status_code=status.HTTP_201_CREATED)
def upload_ocr_document(
    file: UploadFile = File(...),
    facility_id: str = Form(...),
    facility_name: str = Form(""),
    user=Depends(require_ocr_permission("upload")),
):
    """Process and store an OCR document."""

    filename = Path(file.filename or "").name

    if not filename or filename in {".", ".."}:
        raise HTTPException(
            status_code=400,
            detail="A valid filename is required."
        )

    if not facility_id.strip():
        raise HTTPException(
            status_code=400,
            detail="Facility ID is required."
        )

    file_bytes = file.file.read(MAX_FILE_SIZE + 1)

    if not file_bytes:
        raise HTTPException(
            status_code=400,
            detail="Uploaded document is empty."
        )

    if len(file_bytes) > MAX_FILE_SIZE:
        raise HTTPException(
            status_code=413,
            detail="Maximum upload size is 8 MB."
        )

    content_type = validate_document(file_bytes, filename)

    facility_snapshot = (
        db.collection("facilities")
        .document(facility_id.strip())
        .get()
    )

    if not facility_snapshot.exists:
        raise HTTPException(
            status_code=404,
            detail="Facility not found."
        )

    facility_data = facility_snapshot.to_dict() or {}

    trusted_facility_name = (
        facility_data.get("facilityName")
        or facility_data.get("name")
        or facility_name.strip()
    )

    # Process using the existing OCR workflow.
        # Use facility information supplied by the frontend.
    # No Firestore facility lookup is required.
    facility_data = {
        "facilityId": facility_id,
        "facilityName": facility_name.strip(),
        "name": facility_name.strip(),
    }

    try:
        result = process_document(
            file_bytes,
            filename,
            facility_id=facility_id,
            facility_data=facility_data
        )

    except ValueError as error:
        raise HTTPException(
            status_code=400,
            detail=str(error)
        )


    except Exception:
        logger.exception(
            "OCR UPLOAD processing failed for file: %s",
            filename
        )

        raise HTTPException(
            status_code=422,
            detail="Document upload processing failed. Check backend terminal logs."
        )


    original_text = result["original_text"]
    translated_text = result["translated_text"]

    if (
        len(original_text) > MAX_EXTRACTED_TEXT
        or len(translated_text) > MAX_EXTRACTED_TEXT
    ):
        raise HTTPException(
            status_code=413,
            detail="Extracted text exceeds the storage limit."
        )

    stored_file = None
    document_ref = db.collection("ocrDocuments").document()

    try:
        stored_file = save_document(
            file_bytes,
            Path(filename).suffix.lower()
        )

        document_data = {
            "facilityId": facility_id.strip(),
            "facilityName": trusted_facility_name,

            "fileName": filename,
            "contentType": content_type,
            "fileSizeBytes": len(file_bytes),

            "storageProvider": "local",
            "storagePath": stored_file["storage_path"],
            "fileStatus": "stored_locally",

            "uploadedBy": user["uid"],

            "documentType": result["document_type"],
            "pageCount": result["page_count"],

            "originalText": original_text,
            "translatedText": translated_text,

            "languageDetection": result["language_detection"],
            "translationStatus": result["translation_status"],

            "extractedData": result["extracted_fields"],
            "correctedData": {},

            # Historical estimation results
            "historicalEstimation": result.get(
                "historical_estimation",
                {
                    "status": "not_requested",
                    "suggestions": {},
                    "estimated_fields": [],
                    "review_required": False,
                    "auto_saved": False,
                }
            ),

            "estimatedFields": result.get(
                "historical_estimation", {}
            ).get("estimated_fields", []),

            "extractionMethod": "Tesseract + PyMuPDF + Argos Translate",

            "missingFields": result["extracted_fields"]["missing_fields"],

            "reviewRequired": True,
            "reviewNotes": "",
            "status": "review_required",

            "createdAt": firestore.SERVER_TIMESTAMP,
            "updatedAt": firestore.SERVER_TIMESTAMP,
        }

        document_ref.set(document_data)

        audit_ref = db.collection("auditLogs").document()

        audit_ref.set({
            "userId": user["uid"],
            "userRole": user["role"],
            "action": "OCR_UPLOAD",
            "entityType": "ocrDocument",
            "entityId": document_ref.id,
            "details": {
                "fileName": filename,
                "facilityId": facility_id.strip(),
                "storageProvider": "local",
            },
            "createdAt": firestore.SERVER_TIMESTAMP,
        })

    except Exception:
        try:
            if stored_file:
                delete_document(stored_file["storage_path"])

            document_ref.delete()

        except Exception:
            pass

        raise HTTPException(
            status_code=500,
            detail="Could not save OCR document. Check backend storage and Firestore access."
        )

    return {
        "success": True,
        "message": "Document uploaded and processed successfully.",
        "documentId": document_ref.id,
        "fileName": filename,
        "storageProvider": "local",
        "status": "review_required",
        "ocr": result,
    }


@router.get("/documents/{document_id}/file")
def download_ocr_file(
    document_id: str,
    user=Depends(require_ocr_permission("view")),
):
    """Download a locally stored original document."""

    snapshot = (
        db.collection("ocrDocuments")
        .document(document_id)
        .get()
    )

    if not snapshot.exists:
        raise HTTPException(
            status_code=404,
            detail="OCR document not found."
        )

    data = snapshot.to_dict() or {}

    if data.get("storageProvider") != "local":
        raise HTTPException(
            status_code=404,
            detail="Original file is not stored locally."
        )

    try:
        file_path = resolve_document_path(
            data.get("storagePath", "")
        )
    except ValueError:
        raise HTTPException(
            status_code=400,
            detail="Invalid storage reference."
        )

    if not file_path.is_file():
        raise HTTPException(
            status_code=404,
            detail="Original document is no longer available on this server."
        )

    return FileResponse(
        path=file_path,
        media_type=data.get("contentType", "application/octet-stream"),
        filename=data.get("fileName", "document"),
    )
