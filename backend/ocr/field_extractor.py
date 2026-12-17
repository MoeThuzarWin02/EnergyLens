import re


def extract_energy_fields(text: str):
    """Extract explicitly labelled energy information."""

    result = {
        "customer_name": None,
        "meter_number": None,
        "billing_period": None,
        "consumption_kwh": None,
        "bill_amount_myr": None,
        "maximum_demand_kw": None,
        "missing_fields": [],
    }

    if not text or not text.strip():
        result["missing_fields"] = list(result.keys())[:-1]
        return result

    # Customer name
    match = re.search(
        r"(?:nama pelanggan|customer name)\s*[:\-]\s*(.+)",
        text,
        re.IGNORECASE
    )
    if match:
        result["customer_name"] = match.group(1).strip()

    # Meter number
    match = re.search(
        r"(?:nombor meter|meter number|meter no\.?)"
        r"\s*[:\-]\s*([A-Z0-9\-]+)",
        text,
        re.IGNORECASE
    )
    if match:
        result["meter_number"] = match.group(1).strip()

    # Billing period
    match = re.search(
        r"(?:tempoh bil|billing period)\s*[:\-]\s*"
        r"(.+)",
        text,
        re.IGNORECASE
    )
    if match:
        result["billing_period"] = match.group(1).strip()

    # Electricity consumption
    match = re.search(
        r"(?:penggunaan elektrik|electricity consumption|"
        r"electricity usage|energy consumption)"
        r"\s*[:\-]\s*([\d,]+(?:\.\d+)?)\s*kwh\b",
        text,
        re.IGNORECASE
    )
    if match:
        result["consumption_kwh"] = float(
            match.group(1).replace(",", "")
        )

    # Electricity bill amount
    match = re.search(
        r"(?:jumlah bil|total bill|bill amount|"
        r"total amount)\s*[:\-]\s*"
        r"(?:RM\s*)?([\d,]+\.\d{2})",
        text,
        re.IGNORECASE
    )
    if match:
        result["bill_amount_myr"] = float(
            match.group(1).replace(",", "")
        )

    # Maximum demand
    match = re.search(
        r"(?:maximum demand|max demand|"
        r"maksimum permintaan)"
        r"\s*[:\-]\s*([\d,]+(?:\.\d+)?)\s*kw\b",
        text,
        re.IGNORECASE
    )
    if match:
        result["maximum_demand_kw"] = float(
            match.group(1).replace(",", "")
        )

    # Identify missing fields
    result["missing_fields"] = [
        key for key, value in result.items()
        if key != "missing_fields" and value is None
    ]

    return result
