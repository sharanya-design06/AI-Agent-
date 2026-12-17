from pydantic import BaseModel


class VoiceAnalyzeOut(BaseModel):
    label: str
    created_at: str
