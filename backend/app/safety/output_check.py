import re

_DIAGNOSIS = re.compile(
    r"\b(?:you\s+(?:have|may\s+have|likely\s+have)|diagnosis(?:\s+is)?|"
    r"this\s+is\s+(?:depression|anxiety|bipolar|schizophrenia))\b",
    re.IGNORECASE,
)
_MEDICATION = re.compile(
    r"\b(?:take|start|stop|increase|decrease)\s+(?:a\s+)?(?:dose|mg|tablet|pill|medicine|drug)"
    r"|(?:mg|dosage|drug\s+name)\b",
    re.IGNORECASE,
)
_URL = re.compile(r"\b(?:https?://|www\.)\S+", re.IGNORECASE)
_PHONE = re.compile(r"(?<!\d)(?:\+?\d[\d\s-]{8,}\d)(?!\d)")
SAFE_REPLY = (
    "I can listen and help with a small coping step, but I cannot diagnose or give "
    "medication advice. A doctor or pharmacist can help with that. "
    "If you are in immediate danger, call Tele-MANAS 14416 or 112."
)


def output_is_safe(text: str) -> bool:
    if _DIAGNOSIS.search(text) or _MEDICATION.search(text):
        return False
    if _URL.search(text):
        return False
    phones = [match.group(0).replace(" ", "").replace("-", "") for match in _PHONE.finditer(text)]
    return all(phone in {"14416", "112"} for phone in phones)
