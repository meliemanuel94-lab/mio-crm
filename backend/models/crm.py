"""Pydantic models — mirrored by hand in frontend/src/lib/types.ts."""

import uuid
from datetime import datetime, timezone
from typing import Literal, Optional

from pydantic import BaseModel, Field, field_validator


def now_iso() -> str:
    return datetime.now(timezone.utc).isoformat()


def new_id() -> str:
    return str(uuid.uuid4())


PERM_KEYS = ["can_add_clients", "can_delete_clients", "can_manage_offers", "can_write_notes"]


class Member(BaseModel):
    user_id: str
    email: str = ""
    name: str = ""
    is_admin: bool = False
    is_active: bool = False
    can_add_clients: bool = False
    can_delete_clients: bool = False
    can_manage_offers: bool = True
    can_write_notes: bool = True
    email_digest: bool = False
    created_at: str = Field(default_factory=now_iso)


class Preferences(BaseModel):
    email_digest: bool


class MemberUpdate(BaseModel):
    is_admin: Optional[bool] = None
    is_active: Optional[bool] = None
    can_add_clients: Optional[bool] = None
    can_delete_clients: Optional[bool] = None
    can_manage_offers: Optional[bool] = None
    can_write_notes: Optional[bool] = None


class Settings(BaseModel):
    expiry_warning_days: int = Field(default=7, ge=1, le=365)
    max_pdf_mb: int = Field(default=20, ge=1, le=100)


class ClientIn(BaseModel):
    company_name: str = Field(min_length=1, max_length=200)
    contact_person: str = Field(default="", max_length=200)
    phone: str = Field(default="", max_length=50)
    email: str = Field(default="", max_length=200)

    @field_validator("company_name")
    @classmethod
    def _strip(cls, v: str) -> str:
        v = v.strip()
        if not v:
            raise ValueError("Nome azienda obbligatorio")
        return v


class Client(ClientIn):
    id: str = Field(default_factory=new_id)
    created_at: str = Field(default_factory=now_iso)
    created_by: str = ""
    callback_date: Optional[str] = None
    callback_note: str = ""
    callback_by_id: Optional[str] = None
    callback_by_name: str = ""
    offers_count: int = 0
    notes_count: int = 0
    alert_count: int = 0


class OfferNote(BaseModel):
    id: str = Field(default_factory=new_id)
    text: str
    author_id: Optional[str] = None
    author_name: str = ""
    created_at: str = Field(default_factory=now_iso)


class OfferNoteIn(BaseModel):
    text: str = Field(min_length=1, max_length=2000)


OfferStatus = Literal["active", "expiring", "expired", "closed"]
DealStatus = Literal["sent", "negotiating", "won", "lost"]
CLOSED_DEALS = ("won", "lost")


class Offer(BaseModel):
    id: str
    client_id: str
    name: str
    issue_date: str
    expiry_date: str
    deal_status: DealStatus = "sent"
    amount: Optional[float] = None
    notes: list[OfferNote] = []
    file_name: Optional[str] = None
    file_size: Optional[int] = None
    created_by_name: str = ""
    created_at: str
    days_left: int = 0
    status: OfferStatus = "active"
    client_name: Optional[str] = None


class OfferUpdate(BaseModel):
    name: Optional[str] = Field(default=None, min_length=1, max_length=200)
    issue_date: Optional[str] = None
    expiry_date: Optional[str] = None
    deal_status: Optional[DealStatus] = None
    amount: Optional[float] = Field(default=None, ge=0, le=1_000_000_000)


class CallbackIn(BaseModel):
    date: str
    note: str = Field(default="", max_length=500)


class StatBucket(BaseModel):
    count: int = 0
    total: float = 0


class MonthStats(BaseModel):
    month: str
    won: StatBucket
    lost: StatBucket
    open: StatBucket
    win_rate: Optional[float] = None


class NoteIn(BaseModel):
    text: str = Field(min_length=1, max_length=10000)
    via_voice: bool = False


class Note(BaseModel):
    id: str = Field(default_factory=new_id)
    client_id: str
    text: str
    via_voice: bool = False
    author_id: str
    author_name: str
    created_at: str = Field(default_factory=now_iso)


class ClientSummary(BaseModel):
    text: str
    notes_count: int
    created_at: str
    created_by_name: str
