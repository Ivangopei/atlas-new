from fastapi import APIRouter, HTTPException, status

from app import repositories
from app.db import get_connection
from app.schemas import FollowUpCreate

router = APIRouter(prefix="/api/followups", tags=["followups"])


@router.get("")
def list_follow_ups(client_id: int | None = None):
    with get_connection() as conn:
        return repositories.list_follow_ups(conn, client_id)


@router.post("", status_code=status.HTTP_201_CREATED)
def create_follow_up(follow_up: FollowUpCreate):
    with get_connection() as conn:
        return repositories.create_follow_up(conn, follow_up)


@router.post("/{follow_up_id}/complete")
def complete_follow_up(follow_up_id: int):
    with get_connection() as conn:
        follow_up = repositories.complete_follow_up(conn, follow_up_id)
    if follow_up is None:
        raise HTTPException(status_code=404, detail="Follow-up not found.")
    return follow_up
