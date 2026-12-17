
from pathlib import Path
import logging

from ocr.document_processor import process_image, process_pdf
from ocr.language_detector import detect_language
from ocr.translator import translate_text
from ocr.field_extractor import extract_energy_fields

from services.historical_estimation_service import (
    estimate_missing_energy_fields,
)


logger = logging.getLogger(__name__)


SUPPORTED_IMAGE_FORMATS = {
    ".png", ".jpg", ".jpeg",
    ".tif", ".tiff", ".bmp", ".webp"
}


def process_extracted_text(
    original_text,
    document_type,
    pages,
    facility_id=None,
    facility_data=None,
):
    # 1. Detect document language
    language_result = detect_language(original_text)

    # 2. Translate extracted text into English
    translation_result = translate_text(
        original_text,
        source_language=language_result["language"],
        target_language="en"
    )

    translated_text = translation_result["translated_text"]

    # 3. Extract original OCR fields
    extracted_fields = extract_energy_fields(
        translated_text,
        original_text=original_text,
    )
    # 4. Estimate missing values using facility history
    historical_estimation = {
        "status": "not_requested",
        "suggestions": {},
        "estimated_fields": [],
        "review_required": False,
        "auto_saved": False,
    }

    if facility_id and facility_data:

        try:
            historical_estimation = estimate_missing_energy_fields(
                facility_id=facility_id,
                extracted_fields=extracted_fields,
                facility_data=facility_data,
            )

            historical_estimation["status"] = "completed"

        except Exception:
            logger.exception(
                "Historical estimation failed for facility %s",
                facility_id,
            )

            historical_estimation = {
                "status": "unavailable",
                "suggestions": {},
                "estimated_fields": [],
                "review_required": True,
                "auto_saved": False,
                "message": (
                    "Historical estimation is unavailable. "
                    "Please review missing values manually."
                ),
            }

    return {
        "document_type": document_type,
        "page_count": len(pages),

        "language_detection": language_result,

        "original_text": original_text,
        "translated_text": translated_text,

        "translation_status": translation_result["translation_status"],

        # Original OCR extraction
        "extracted_fields": extracted_fields,

        # Separate historical estimates
        "historical_estimation": historical_estimation,

        "pages": pages,
    }


def process_document(
    file_bytes: bytes,
    filename: str,
    facility_id=None,
    facility_data=None,
):
    if not file_bytes:
        raise ValueError("Uploaded document is empty")

    extension = Path(filename).suffix.lower()

    if extension == ".pdf":
        document_result = process_pdf(file_bytes)

    elif extension in SUPPORTED_IMAGE_FORMATS:
        document_result = process_image(file_bytes)

    else:
        raise ValueError(
            f"Unsupported document format: {extension}"
        )

    return process_extracted_text(
        original_text=document_result["full_text"],
        document_type=document_result["document_type"],
        pages=document_result["pages"],
        facility_id=facility_id,
        facility_data=facility_data,
    )
