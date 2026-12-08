"""Request bodies and their validation rules (business logic for incoming data).

Pydantic checks every request against these models before the route code runs.
If a rule fails, FastAPI answers 422 with a message saying which field is wrong,
so bad data never reaches the database.
"""

from datetime import date, datetime
from typing import Literal

from pydantic import BaseModel, Field, field_validator, model_validator

Program = Literal["h2a", "h2b", "eb3"]
ClientType = Literal["business", "individual"]
ClientStatus = Literal["active", "waiting", "onboarding"]
TaskStatus = Literal["todo", "in-progress", "waiting", "done"]
TaskPriority = Literal["high", "medium", "low"]
FollowUpMethod = Literal["call", "email", "meeting"]
DocumentStatus = Literal["received", "waiting", "missing"]


def _clean(value: str | None) -> str | None:
    """Trim spaces; turn an empty string into None."""
    if value is None:
        return None
    value = value.strip()
    return value or None


class LoginRequest(BaseModel):
    email: str = Field(min_length=3, max_length=254)
    password: str = Field(min_length=1, max_length=200)

    @field_validator("email")
    @classmethod
    def normalize_email(cls, value: str) -> str:
        # Emails are compared lower-case so "Demo@Atlas.test" still signs in.
        return value.strip().lower()


class ClientCreate(BaseModel):
    """Rules for ATL-2 (add a client) and ATL-3 (put a client in programs)."""

    name: str = Field(max_length=200)
    type: ClientType
    industry: str | None = Field(default=None, max_length=200)
    location: str | None = Field(default=None, max_length=200)
    primary_contact: str | None = Field(default=None, max_length=200)
    status: ClientStatus = "onboarding"
    programs: list[Program] = Field(default_factory=list)

    @field_validator("name")
    @classmethod
    def name_required(cls, value: str) -> str:
        value = value.strip()
        if not value:
            raise ValueError("Name is required.")
        return value

    @field_validator("industry", "location", "primary_contact")
    @classmethod
    def trim_optional(cls, value: str | None) -> str | None:
        return _clean(value)

    @field_validator("programs")
    @classmethod
    def unique_programs(cls, value: list[str]) -> list[str]:
        # Keep the order the user picked, drop duplicates like ["h2a", "h2a"].
        return list(dict.fromkeys(value))

    @model_validator(mode="after")
    def industry_only_for_businesses(self) -> "ClientCreate":
        # ATL-2: industry only applies to businesses, so it is dropped for individuals.
        if self.type == "individual":
            self.industry = None
        return self


class TaskCreate(BaseModel):
    """ATL-5: a task for a client with a priority, due date and status."""

    client_id: int
    project_id: int | None = None
    title: str = Field(max_length=200)
    status: TaskStatus = "todo"
    priority: TaskPriority = "medium"
    due_date: date | None = None
    waiting_on_contact_id: int | None = None

    @field_validator("title")
    @classmethod
    def title_required(cls, value: str) -> str:
        value = value.strip()
        if not value:
            raise ValueError("Task title is required.")
        return value

    @model_validator(mode="after")
    def waiting_needs_contact(self) -> "TaskCreate":
        # same rule as the waiting_needs_contact check in schema.sql
        if self.status == "waiting" and self.waiting_on_contact_id is None:
            raise ValueError("A waiting task needs to say who it is waiting on.")
        if self.status != "waiting":
            self.waiting_on_contact_id = None
        return self


class TaskStatusUpdate(BaseModel):
    status: TaskStatus
    waiting_on_contact_id: int | None = None

    @model_validator(mode="after")
    def waiting_needs_contact(self) -> "TaskStatusUpdate":
        if self.status == "waiting" and self.waiting_on_contact_id is None:
            raise ValueError("A waiting task needs to say who it is waiting on.")
        if self.status != "waiting":
            self.waiting_on_contact_id = None
        return self


class ContactCreate(BaseModel):
    """ATL-6: a person at a client. One contact per client is the primary one."""

    client_id: int
    name: str = Field(max_length=200)
    role: str | None = Field(default=None, max_length=200)
    email: str | None = Field(default=None, max_length=254)
    phone: str | None = Field(default=None, max_length=50)
    is_primary: bool = False

    @field_validator("name")
    @classmethod
    def name_required(cls, value: str) -> str:
        value = value.strip()
        if not value:
            raise ValueError("Name is required.")
        return value

    @field_validator("role", "email", "phone")
    @classmethod
    def trim_optional(cls, value: str | None) -> str | None:
        return _clean(value)

    @field_validator("email")
    @classmethod
    def email_looks_valid(cls, value: str | None) -> str | None:
        if value and ("@" not in value or "." not in value.split("@")[-1]):
            raise ValueError("Email doesn't look valid.")
        return value


class FollowUpCreate(BaseModel):
    """ATL-7: a call, email or meeting with a contact, due at a certain time."""

    contact_id: int
    subject: str = Field(max_length=200)
    method: FollowUpMethod
    due_at: datetime

    @field_validator("subject")
    @classmethod
    def subject_required(cls, value: str) -> str:
        value = value.strip()
        if not value:
            raise ValueError("Subject is required.")
        return value

    @field_validator("due_at")
    @classmethod
    def needs_timezone(cls, value: datetime) -> datetime:
        # the browser sends UTC, a time without a zone would get saved as server time
        if value.tzinfo is None:
            raise ValueError("Due date needs a timezone.")
        return value


class DocumentCreate(BaseModel):
    """ATL-8: a document on a client's checklist. The file itself is uploaded separately."""

    client_id: int
    name: str = Field(max_length=200)
    category: str = Field(default="Other", max_length=50)
    status: DocumentStatus = "missing"
    expires_on: date | None = None

    @field_validator("name", "category")
    @classmethod
    def required(cls, value: str) -> str:
        value = value.strip()
        if not value:
            raise ValueError("Name and category are required.")
        return value


class DocumentStatusUpdate(BaseModel):
    status: DocumentStatus
