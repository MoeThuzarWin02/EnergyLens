
import os
from pathlib import Path

import pytesseract
from PIL import Image, ImageOps


# Tesseract executable
TESSERACT_PATH = os.getenv(
    "TESSERACT_CMD",
    r"C:\Program Files\Tesseract-OCR\tesseract.exe"
)

pytesseract.pytesseract.tesseract_cmd = TESSERACT_PATH

# Project directories
BACKEND_DIR = Path(__file__).resolve().parents[1]
TESSDATA_DIR = BACKEND_DIR / "tessdata"

# Configure Tesseract language directory
os.environ["TESSDATA_PREFIX"] = str(TESSDATA_DIR)


def verify_ocr_engine():
    """Verify Tesseract and required language models."""

    if not Path(TESSERACT_PATH).is_file():
        raise FileNotFoundError(
            f"Tesseract executable not found: {TESSERACT_PATH}"
        )

    if not TESSDATA_DIR.is_dir():
        raise FileNotFoundError(
            f"Tessdata directory not found: {TESSDATA_DIR}"
        )

    # Verify individual language files
    required_languages = {"eng", "msa"}

    for language in required_languages:
        language_file = TESSDATA_DIR / f"{language}.traineddata"

        if not language_file.is_file():
            raise FileNotFoundError(
                f"Missing language file: {language_file}"
            )

    version = pytesseract.get_tesseract_version()

    # No manually quoted tessdata path
    languages = pytesseract.get_languages(config="")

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
    """Extract Malay and English text using Tesseract."""

    image = ImageOps.exif_transpose(image)
    image = image.convert("RGB")

    text = pytesseract.image_to_string(
        image,
        lang="eng+msa",
        config="--oem 3 --psm 3"
    )

    return {
        "text": text.strip(),
        "language_models": ["eng", "msa"]
    }
