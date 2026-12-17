from sqlalchemy.orm import Session

from app.services.retention import run_retention


def run_once(session: Session) -> dict[str, int]:
    """Entry point for the Phase 5 scheduler to invoke the retention job."""
    return run_retention(session)
