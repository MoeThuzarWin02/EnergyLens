
import re


# Accept Malaysian number formats such as:
# 744,747
# 2,065.28
# 383,378.75
NUMBER_PATTERN = (
    r"\d{1,3}(?:,\d{3})+(?:\.\d+)?"
    r"|\d+(?:\.\d+)?"
)


def find_number_after_label(text, labels):
    """Find the first numeric value after one of the supplied labels."""

    for label in labels:
        pattern = (
            rf"{label}"
            rf"\s*(?:\([^)]+\))?"
            rf"\s*[:\-]?\s*"
            rf"(?:RM\s*)?"
            rf"({NUMBER_PATTERN})"
        )

        match = re.search(pattern, text, re.IGNORECASE)

        if match:
            return float(match.group(1).replace(",", ""))

    return None


def extract_energy_fields(text: str, original_text: str = ""):
    """
    Extract energy information from Malaysian electricity bills.

    Supports Malay OCR text and English translations.
    Original Malay text is preferred for number extraction.
    """

    result = {
        "customer_name": None,
        "meter_number": None,
        "billing_period": None,

        "consumption_kwh": None,
        "peak_consumption_kwh": None,
        "off_peak_consumption_kwh": None,

        "bill_amount_myr": None,
        "current_charge_myr": None,
        "subtotal_myr": None,

        "maximum_demand_kw": None,

        "missing_fields": [],
    }

    if not text and not original_text:
        result["missing_fields"] = [
            key for key in result
            if key != "missing_fields"
        ]
        return result

    # Search original and translated text.
    # Original Malay text is searched first.
    source_text = "\n".join(
        part for part in [original_text, text]
        if part
    )

    # Normalize OCR whitespace.
    source_text = re.sub(r"[ \t]+", " ", source_text)

    # --------------------------------------------------
    # 1. CUSTOMER NAME
    # --------------------------------------------------

    match = re.search(
        r"(?:nama pelanggan|customer name)"
        r"\s*[:\-]\s*([^\n]+)",
        source_text,
        re.IGNORECASE,
    )

    if match:
        result["customer_name"] = match.group(1).strip()

    # --------------------------------------------------
    # 2. METER NUMBER
    # --------------------------------------------------

    # Find the first meter reading number after the meter
    # table heading. Avoid confusing it with account number.
    match = re.search(
        r"(?:no\.?\s*meter|nombor meter|meter number|meter no\.?)"
        r"[\s\S]{0,200}?"
        r"\b(\d{8,15})\b",
        source_text,
        re.IGNORECASE,
    )

    if match:
        result["meter_number"] = match.group(1)

    # --------------------------------------------------
    # 3. BILLING PERIOD
    # --------------------------------------------------

    match = re.search(
        r"(?:tempoh bil|billing period)"
        r"\s*[:\-]\s*"
        r"([^\n]+)",
        source_text,
        re.IGNORECASE,
    )

    if match:
        result["billing_period"] = match.group(1).strip()

    # --------------------------------------------------
    # 4. PEAK CONSUMPTION
    # --------------------------------------------------

    result["peak_consumption_kwh"] = find_number_after_label(
        source_text,
        [
            r"penggunaan\s+puncak",
            r"peak\s+consumption",
            r"peak\s+usage",
        ],
    )

    # --------------------------------------------------
    # 5. OFF-PEAK CONSUMPTION
    # --------------------------------------------------

    result["off_peak_consumption_kwh"] = find_number_after_label(
        source_text,
        [
            r"penggunaan\s+luar\s+puncak",
            r"off[\s-]*peak\s+consumption",
            r"off[\s-]*peak\s+usage",
        ],
    )

    # Calculate total consumption only when both
    # peak and off-peak values are available.
    peak = result["peak_consumption_kwh"]
    off_peak = result["off_peak_consumption_kwh"]

    if peak is not None and off_peak is not None:
        result["consumption_kwh"] = peak + off_peak

    else:
        # Generic total consumption labels.
        result["consumption_kwh"] = find_number_after_label(
            source_text,
            [
                r"jumlah\s+penggunaan(?:\s+elektrik)?",
                r"penggunaan\s+elektrik",
                r"electricity\s+consumption",
                r"total\s+consumption",
                r"energy\s+consumption",
            ],
        )

    # --------------------------------------------------
    # 6. MAXIMUM DEMAND
    # --------------------------------------------------

    result["maximum_demand_kw"] = find_number_after_label(
        source_text,
        [
            r"kehendak\s+maksima",
            r"maximum\s+demand",
            r"maximum\s+will",
            r"max\.?\s+demand",
        ],
    )

    # --------------------------------------------------
    # 7. CURRENT CHARGE
    # --------------------------------------------------

    result["current_charge_myr"] = find_number_after_label(
        source_text,
        [
            r"caj\s+semasa",
            r"current\s+charge",
        ],
    )

    # --------------------------------------------------
    # 8. BILL SUBTOTAL
    # --------------------------------------------------

    result["subtotal_myr"] = find_number_after_label(
        source_text,
        [
            r"jumlah(?!\s+bil)",
            r"subtotal",
        ],
    )

    # --------------------------------------------------
    # 9. FINAL BILL AMOUNT
    # --------------------------------------------------

    # Only accept an explicitly labelled amount payable.
    # Do not mistake a subtotal or current charge for
    # the final amount due.
    result["bill_amount_myr"] = find_number_after_label(
        source_text,
        [
            r"jumlah\s+bil",
            r"jumlah\s+perlu\s+dibayar",
            r"amaun\s+perlu\s+dibayar",
            r"amount\s+payable",
            r"total\s+bill",
            r"bill\s+amount",
            r"total\s+amount\s+due",
            r"amount\s+due",
        ],
    )

    # --------------------------------------------------
    # 10. IDENTIFY MISSING REQUIRED FIELDS
    # --------------------------------------------------

    required_fields = [
        "customer_name",
        "meter_number",
        "billing_period",
        "consumption_kwh",
        "bill_amount_myr",
        "maximum_demand_kw",
    ]

    result["missing_fields"] = [
        field
        for field in required_fields
        if result[field] is None
    ]

    return result
