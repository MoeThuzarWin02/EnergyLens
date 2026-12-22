

import os

os.environ["ARGOS_CHUNK_TYPE"] = "DEFAULT"
import re


from ocr.language_detector import detect_language


MALAY_GLOSSARY = {
    "penggunaan elektrik": "Electricity Consumption",
    "jumlah bil": "Total Bill",
    "nama pelanggan": "Customer Name",
    "nombor meter": "Meter Number",
    "tempoh bil": "Billing Period",
    "tarikh bil": "Bill Date",
    "maksimum permintaan": "Maximum Demand",
    "bekalan elektrik": "Electricity Supply",
    "caj elektrik": "Electricity Charges",
    "bayaran": "Payment",
    "tunggakan": "Outstanding Balance",
    "tenaga": "Energy",
    "elektrik": "Electricity",
}


def apply_glossary(text: str):
    """Protect important EnergyLens terminology."""

    for malay, english in sorted(
        MALAY_GLOSSARY.items(),
        key=lambda item: len(item[0]),
        reverse=True
    ):
        pattern = re.compile(
            rf"\b{re.escape(malay)}\b",
            re.IGNORECASE
        )

        text = pattern.sub(
            lambda match: english,
            text
        )

    return text



def translate_malay(text: str):
    """Translate Malay text into English."""

    protected_text = apply_glossary(text)

    try:
        import argostranslate.translate
    except ImportError as error:
        raise RuntimeError(
            "Malay translation is unavailable. "
            "Please install argostranslate."
        ) from error

    return argostranslate.translate.translate(
        protected_text,
        "ms",
        "en"
    )



def translate_text(
    text: str,
    source_language: str = "ms",
    target_language: str = "en"
):
    """Translate Malay, English and mixed-language documents."""

    if not text or not text.strip():
        return {
            "source_language": source_language,
            "target_language": target_language,
            "original_text": text,
            "translated_text": "",
            "translation_status": "empty"
        }

    original_text = text

    if source_language == target_language:
        translated = text
        status = "not_required"

    elif source_language == "unknown":
        translated = text
        status = "review_required"

    elif (
        source_language in ("ms", "mixed")
        and target_language == "en"
        and os.getenv(
            "OCR_TRANSLATION_MODE", "argos"
        ).strip().lower() == "glossary"
    ):
        # Lightweight translation for limited-memory hosting.
        # Avoid loading Argos Translate and PyTorch.
        translated = apply_glossary(text)
        status = "review_required"

    elif source_language == "ms":
        translated = translate_malay(text)
        status = "completed"

    elif source_language == "mixed":
        translated_lines = []

        for line in text.splitlines():
            if not line.strip():
                translated_lines.append(line)
                continue

            detected = detect_language(line)["language"]

            if detected == "ms":
                translated_lines.append(
                    translate_malay(line)
                )
            else:
                translated_lines.append(line)

        translated = "\n".join(translated_lines)
        status = "completed"

    else:
        raise ValueError(
            f"Unsupported source language: {source_language}"
        )

    return {
        "source_language": source_language,
        "target_language": target_language,
        "original_text": original_text,
        "translated_text": translated,
        "translation_status": status
    }
