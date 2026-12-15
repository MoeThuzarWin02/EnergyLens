
from ocr.translator import translate_text

sample = """
Penggunaan Elektrik: 1250 kWh
Jumlah Bil: RM 850.50
Nama Pelanggan: Ali
"""

result = translate_text(sample, "ms", "en")

print("=== ENERGYLENS TRANSLATION TEST ===")

print("\nOriginal:")
print(result["original_text"])

print("\nTranslated:")
print(result["translated_text"])

print("\nStatus:", result["translation_status"])

# Verify important terminology and values
assert "Electricity Consumption" in result["translated_text"]
assert "Total Bill" in result["translated_text"]
assert "Customer Name" in result["translated_text"]

assert "1250 kWh" in result["translated_text"]
assert "RM 850.50" in result["translated_text"]

assert result["original_text"] == sample
assert result["translation_status"] == "completed"

# Verify English passthrough
english = translate_text(
    "Electricity Consumption: 1250 kWh",
    "en",
    "en"
)

assert english["translated_text"] == english["original_text"]
assert english["translation_status"] == "not_required"

print("\nALL TRANSLATION TESTS PASSED!")
