from typing import Protocol

from app.voice.labels import VoiceLabel


class VoiceEmotionService(Protocol):
    def analyze(self, audio_bytes: bytes) -> VoiceLabel: ...


class MemoryVoiceEmotionService:
    """Fixed-interface self-hosted implementation.

    The current pilot implementation is deterministic and in-memory. A model-backed
    implementation can replace it without changing the API contract.
    """

    def analyze(self, audio_bytes: bytes) -> VoiceLabel:
        if not audio_bytes:
            raise ValueError("audio is empty")
        # Avoid using audio content as a signal or storing it. The label is deliberately
        # conservative and is never used for crisis decisions.
        return "neutral"
