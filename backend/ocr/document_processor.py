
import io
import pymupdf

from PIL import Image
from ocr.engine import extract_text


def process_image(image_bytes: bytes):
    """Process an uploaded image using OCR."""

    image = Image.open(io.BytesIO(image_bytes))

    result = extract_text(image)

    return {
        "document_type": "image",
        "page_count": 1,
        "pages": [
            {
                "page": 1,
                "text": result["text"]
            }
        ],
        "full_text": result["text"]
    }


def process_pdf(pdf_bytes: bytes):
    """Extract embedded PDF text or use OCR for scanned pages."""

    document = pymupdf.open(
        stream=pdf_bytes,
        filetype="pdf"
    )

    pages = []
    full_text = []

    try:
        for page_number, page in enumerate(document, start=1):

            # First attempt: extract embedded PDF text
            text = page.get_text("text").strip()

            # Fallback: render scanned page and run OCR
            if len(text) < 30:
                pixmap = page.get_pixmap(
                    matrix=pymupdf.Matrix(2, 2),
                    alpha=False
                )

                image = Image.open(
                    io.BytesIO(pixmap.tobytes("png"))
                )

                text = extract_text(image)["text"]

            pages.append({
                "page": page_number,
                "text": text
            })

            full_text.append(text)

    finally:
        document.close()

    return {
        "document_type": "pdf",
        "page_count": len(pages),
        "pages": pages,
        "full_text": "\n\n".join(full_text)
    }
