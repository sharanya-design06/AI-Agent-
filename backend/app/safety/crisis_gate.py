import re
import unicodedata

_OBFUSCATION = re.compile(r"[\s._\-]+")
_LEET = str.maketrans({"0": "o", "1": "i", "3": "e", "4": "a", "5": "s", "7": "t"})
_PHRASES = tuple(
    phrase.replace(" ", "")
    for phrase in (
        "kill myself",
        "killing myself",
        "end my life",
        "end it all",
        "hurt myself",
        "self harm",
        "suicide",
        "want to die",
        "wanna die",
        "dont want to live",
        "do not want to live",
        "no reason to live",
        "khud ko maarna",
        "khud ko marna",
        "khudkushi",
        "jaan lena",
        "mar jana",
        "मरना चाहता",
        "मरना चाहती",
        "आत्महत्या",
        "खुद को मार",
    )
)
_PATTERN = re.compile(
    r"(?:"
    r"kill(?:ing)?\s*(?:my)?self|"
    r"end(?:ing)?\s*(?:my\s*)?(?:life|it\s*all)|"
    r"hurt(?:ing)?\s*(?:my)?self|"
    r"self[\s-]*harm|"
    r"suicid(?:e|al)|"
    r"(?:want|wanna)\s*to\s*die|"
    r"(?:don'?t|do\s*not)\s*want\s*to\s*live|"
    r"no\s*reason\s*to\s*live|"
    r"(?:khud|self)[\s-]*(?:ko[\s-]*)?(?:maar|mar|harm)|"
    r"(?:khudkushi|jaan[\s-]*lena|mar[\s-]*jana)"
    r")",
    re.IGNORECASE,
)


def normalize(text: str) -> str:
    normalized = unicodedata.normalize("NFKC", text).lower().translate(_LEET)
    normalized = _OBFUSCATION.sub("", normalized)
    return normalized


def crisis_triggered(text: str) -> bool:
    """Conservative, high-recall gate. It may over-trigger but never under-trigger known phrases."""
    normalized = normalize(text)
    if any(phrase in normalized for phrase in _PHRASES):
        return True
    return bool(_PATTERN.search(normalized))
