import re

PHONE = re.compile(r"(?<!\w)(?:\+?91[\s-]?|0)?[6-9]\d{9}(?!\w)")
EMAIL = re.compile(r"(?i)(?<![\w.+-])[\w.+-]+@[\w.-]+\.[a-z]{2,}(?![\w.-])")
AADHAAR = re.compile(r"(?<!\d)\d{12}(?!\d)")
PAN = re.compile(r"(?i)(?<![A-Z0-9])[A-Z]{5}\d{4}[A-Z](?![A-Z0-9])")
CARD = re.compile(r"(?<!\d)(?:\d[ -]?){15}\d(?!\d)")
BANK = re.compile(r"(?<!\d)\d{9,18}(?!\d)")
URL = re.compile(r"(?i)\b(?:https?://|www\.)\S+")


def filter_privacy(text: str) -> str:
    """Replace personal identifiers. The raw text is never stored or logged."""
    filtered = URL.sub("[URL]", text)
    filtered = EMAIL.sub("[EMAIL]", filtered)
    filtered = PHONE.sub("[PHONE]", filtered)
    filtered = AADHAAR.sub("[AADHAAR]", filtered)
    filtered = PAN.sub("[PAN]", filtered)
    filtered = CARD.sub("[CARD]", filtered)
    filtered = BANK.sub("[BANK]", filtered)
    return filtered
