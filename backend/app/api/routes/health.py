from fastapi import APIRouter, HTTPException
from sqlalchemy import text
from sqlalchemy.exc import SQLAlchemyError

from app.database.connection import engine

router = APIRouter()


@router.get("/health", tags=["health"])
def health() -> dict[str, str]:
    return {"status": "ok"}


@router.get("/health/ready", tags=["health"])
def readiness() -> dict[str, object]:
    dependencies: dict[str, dict[str, str]] = {}
    database_dependency = (
        "postgres" if engine.dialect.name == "postgresql" else "database"
    )
    try:
        with engine.connect() as connection:
            connection.execute(text("SELECT 1"))
        dependencies[database_dependency] = {"status": "ok"}
    except SQLAlchemyError:
        dependencies[database_dependency] = {"status": "unavailable"}

    dependencies["hindsight"] = {"status": "not_checked"}

    ready = dependencies[database_dependency]["status"] == "ok"
    if not ready:
        raise HTTPException(
            status_code=503,
            detail={"status": "not_ready", "dependencies": dependencies},
        )
    return {"status": "ready", "dependencies": dependencies}
