
import pymupdf

from ocr.document_processor import process_pdf


# Create a sample digital electricity bill PDF
document = pymupdf.open()

page = document.new_page()

page.insert_text(
    (50, 60),
    "BIL ELEKTRIK / ELECTRICITY BILL",
    fontsize=18
)

page.insert_text(
    (50, 110),
    "Penggunaan Elektrik: 1250 kWh",
    fontsize=12
)

page.insert_text(
    (50, 140),
    "Jumlah Bil: RM 850.50",
    fontsize=12
)

pdf_bytes = document.tobytes()
document.close()


# Process PDF
result = process_pdf(pdf_bytes)

print("=== PDF OCR TEST ===")
print("Document type:", result["document_type"])
print("Page count:", result["page_count"])
print("\nExtracted text:")
print(result["full_text"])

assert result["page_count"] == 1
assert "1250 kWh" in result["full_text"]
assert "850.50" in result["full_text"]

print("\nPDF processing test PASSED!")
