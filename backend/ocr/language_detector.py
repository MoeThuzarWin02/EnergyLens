import re

MALAY_KEYWORDS = {
    "bil", "elektrik", "penggunaan", "tenaga",
    "jumlah", "pelanggan", "meter", "tarikh",
    "tempoh", "caj", "bayaran", "bulanan",
    "tunggakan", "bekalan", "maksimum",
    "penggunaan elektrik", "jumlah bil"
}

ENGLISH_KEYWORDS = {
    "electricity", "consumption", "customer",
    "total", "amount", "billing", "bill",
    "meter", "date", "period", "charges",
    "payment", "monthly", "outstanding",
    "supply", "maximum demand", "energy"
}


def detect_language(text: str):
    """Detect Malay, English or mixed document text."""

    if not text or not text.strip():
        return {
            "language": "unknown",
            "malay_score": 0,
            "english_score": 0,
            "translation_required": False
        }

    normalized = re.sub(
        r"[^a-zA-Z\s]",
        " ",
        text.lower()
    )

    malay_score = sum(
        len(re.findall(
            rf"\b{re.escape(word)}\b",
            normalized
        ))
        for word in MALAY_KEYWORDS
    )

    english_score = sum(
        len(re.findall(
            rf"\b{re.escape(word)}\b",
            normalized
        ))
        for word in ENGLISH_KEYWORDS
    )

    if malay_score == 0 and english_score == 0:
        language = "unknown"

    elif malay_score > 0 and english_score > 0:
        if malay_score >= english_score * 3:
            language = "ms"
        elif english_score >= malay_score * 3:
            language = "en"
        else:
            language = "mixed"

    elif malay_score > 0:
        language = "ms"

    else:
        language = "en"

    return {
        "language": language,
        "malay_score": malay_score,
        "english_score": english_score,
        "translation_required": language in {"ms", "mixed"}
    }
