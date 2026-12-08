from fastapi import APIRouter, HTTPException, status

from app import repositories
from app.db import get_connection
from app.schemas import ContactCreate

router = APIRouter(prefix="/api/contacts", tags=["contacts"])


@router.get("")
def list_contacts(client_id: int | None = None):
    with get_connection() as conn:
        return repositories.list_contacts(conn, client_id)


@router.post("", status_code=status.HTTP_201_CREATED)
def create_contact(contact: ContactCreate):
    with get_connection() as conn:
        return repositories.create_contact(conn, contact)


@router.post("/{contact_id}/primary")
def make_primary(contact_id: int):
    with get_connection() as conn:
        contact = repositories.make_primary_contact(conn, contact_id)
    if contact is None:
        raise HTTPException(status_code=404, detail="Contact not found.")
    return contact


# "I just talked to them" button, sets last contacted to today
@router.post("/{contact_id}/contacted")
def mark_contacted(contact_id: int):
    with get_connection() as conn:
        contact = repositories.mark_contacted_today(conn, contact_id)
    if contact is None:
        raise HTTPException(status_code=404, detail="Contact not found.")
    return contact
