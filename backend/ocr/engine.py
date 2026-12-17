
import os

import pytesseract
from PIL import Image, ImageOps


# Configure Windows Tesseract installation
TESSERACT_PATH = os.getenv(
    "TESSERACT_CMD",
    r"C:\Program Files\Tesseract-OCR\tesseract.exe"
)

pytesseract.pytesseract.tesseract_cmd = TESSERACT_PATH


def verify_ocr_engine():
    """Verify Tesseract and required language models."""

    version = pytesseract.get_tesseract_version()
    languages = pytesseract.get_languages(config="")

    required_languages = {"eng", "msa"}
    missing = required_languages - set(languages)

    if missing:
        raise RuntimeError(
            f"Missing Tesseract languages: {missing}"
        )

    return {
        "version": str(version),
        "languages": languages,
        "status": "ready"
    }


def extract_text(image: Image.Image):
    """Extract Malay and English text from an image."""

    image = ImageOps.exif_transpose(image)
    image = image.convert("RGB")

    config = "--oem 3 --psm 3"

    text = pytesseract.image_to_string(
        image,
        lang="eng+msa",
        config=config
    )

    return {
        "text": text.strip(),
        "language_models": ["eng", "msa"]
    }
