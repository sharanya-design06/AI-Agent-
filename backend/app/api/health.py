from fastapi import APIRouter

router = APIRouter()


@router.get("/health")
def health() -> dict[str, str]:
    """Public liveness check (spec 12.4). Deliberately returns no details."""
    return {"status": "ok"}
