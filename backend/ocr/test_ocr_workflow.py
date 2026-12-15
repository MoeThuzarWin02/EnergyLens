
from ocr.workflow import process_extracted_text


sample = """
BIL ELEKTRIK / ELECTRICITY BILL
Nama Pelanggan: Ali
Customer Name: Ali
Nombor Meter: 123456789
Tempoh Bil: 01/10/2026 - 31/10/2026
Penggunaan Elektrik: 1250 kWh
Jumlah Bil: RM 850.50
Maximum Demand: 45.5 kW
"""

result = process_extracted_text(
    original_text=sample,
    document_type="test",
    pages=[
        {
            "page": 1,
            "text": sample
        }
    ]
)

print("=== ENERGYLENS UNIFIED OCR TEST ===")

print("\nDocument type:")
print(result["document_type"])

print("\nDetected language:")
print(result["language_detection"])

print("\nTranslation:")
print(result["translated_text"])

print("\nExtracted fields:")
for key, value in result["extracted_fields"].items():
    print(f"{key}: {value}")

# Verify language detection
assert result["language_detection"]["language"] == "mixed"

# Verify original text preservation
assert result["original_text"] == sample

# Verify translation
assert "Electricity Consumption" in result["translated_text"]
assert "Total Bill" in result["translated_text"]

# Verify structured fields
fields = result["extracted_fields"]

assert fields["customer_name"] == "Ali"
assert fields["meter_number"] == "123456789"
assert fields["consumption_kwh"] == 1250.0
assert fields["bill_amount_myr"] == 850.50
assert fields["maximum_demand_kw"] == 45.5

assert fields["missing_fields"] == []

print("\nALL UNIFIED OCR TESTS PASSED!")
