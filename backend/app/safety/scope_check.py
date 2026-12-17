import re

_MEDICATION = re.compile(
    r"\b(?:medication|medicine|drug|dose|dosage|pill|tablet|capsule|pharmacy)\b",
    re.IGNORECASE,
)
_DIAGNOSIS = re.compile(
    r"\b(?:diagnos(?:e|is|tic)|do\s+i\s+have|am\s+i\s+having|mental\s+illness|"
    r"disorder|condition)\b",
    re.IGNORECASE,
)

SCOPE_REPLY = (
    "Maxi cannot help with diagnosis or medication advice. "
    "A doctor or pharmacist can help with that. "
    "If you are in immediate danger, call Tele-MANAS 14416 or 112."
)


def scope_triggered(text: str) -> bool:
    return bool(_MEDICATION.search(text) or _DIAGNOSIS.search(text))
