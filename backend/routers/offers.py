import math
import uuid
from datetime import date

from fastapi import APIRouter, Depends, File, Form, HTTPException, UploadFile
from fastapi.responses import Response
from starlette.concurrency import run_in_threadpool

from lib.dates import today_iso
from lib.db import db
from lib.members import active_member, require_perm
from lib.realtime import emit
from lib.storage import APP_NAME, get_object, put_object
from models.crm import (CLOSED_DEALS, DealStatus, Member, MonthStats, Offer, OfferNote, OfferNoteIn, OfferUpdate,
                        StatBucket, new_id, now_iso)
from routers.team import load_settings

router = APIRouter()


def _parse_date(value: str, label: str) -> str:
    try:
        return date.fromisoformat(value).isoformat()
    except ValueError:
        raise HTTPException(status_code=422, detail=f"{label} non valida")


def offer_status(doc: dict, warning_days: int, today: date) -> tuple[int, str]:
    """Won/lost deals are closed: they never raise expiry warnings."""
    days_left = (date.fromisoformat(doc["expiry_date"]) - today).days
    if doc.get("deal_status", "sent") in CLOSED_DEALS:
        return days_left, "closed"
    return days_left, "expired" if days_left < 0 else "expiring" if days_left <= warning_days else "active"


OPEN_DEAL = {"deal_status": {"$nin": list(CLOSED_DEALS)}}


def _legacy_notes(doc: dict) -> list[dict]:
    """Offers created before multi-notes kept a single `note` string — expose it as the first note."""
    if doc.get("notes") or not doc.get("note"):
        return doc.get("notes") or []
    return [OfferNote(id=f"legacy-{doc['id']}", text=doc["note"], author_name=doc.get("created_by_name", ""),
                      created_at=doc.get("created_at") or now_iso()).model_dump()]


def _offer(doc: dict, warning_days: int, today: date, client_name: str | None = None) -> Offer:
    days_left, status = offer_status(doc, warning_days, today)
    return Offer(**{**doc, "notes": _legacy_notes(doc), "days_left": days_left, "status": status, "client_name": client_name})


@router.get("/clients/{client_id}/offers", response_model=list[Offer])
async def list_offers(client_id: str, _: Member = Depends(active_member)):
    settings = await load_settings()
    today = date.fromisoformat(today_iso())
    docs = await db.offers.find({"client_id": client_id, "is_deleted": False}, {"_id": 0}) \
        .sort("expiry_date", 1).to_list(2000)
    return [_offer(d, settings.expiry_warning_days, today) for d in docs]


@router.get("/offers/expiring", response_model=list[Offer])
async def expiring_offers(_: Member = Depends(active_member)):
    return await load_expiring()


async def load_expiring() -> list[Offer]:
    """Open-deal offers expired or within the configured warning window, most urgent first."""
    settings = await load_settings()
    today = date.fromisoformat(today_iso())
    limit = date.fromordinal(today.toordinal() + settings.expiry_warning_days).isoformat()
    docs = await db.offers.find({"is_deleted": False, "expiry_date": {"$lte": limit}, **OPEN_DEAL}, {"_id": 0}) \
        .sort("expiry_date", 1).to_list(2000)
    ids = list({d["client_id"] for d in docs})
    names = {c["id"]: c["company_name"] async for c in db.clients.find({"id": {"$in": ids}, "is_deleted": {"$ne": True}}, {"id": 1, "company_name": 1})}
    return [_offer(d, settings.expiry_warning_days, today, names.get(d["client_id"])) for d in docs if d["client_id"] in names]


async def _store_pdf(client_id: str, file: UploadFile, max_mb: int) -> dict:
    is_pdf = (file.content_type == "application/pdf") or (file.filename or "").lower().endswith(".pdf")
    if not is_pdf:
        raise HTTPException(status_code=415, detail="Sono accettati solo file PDF")
    data = await file.read()
    if len(data) > max_mb * 1024 * 1024:
        raise HTTPException(status_code=413, detail=f"Il PDF supera il limite di {max_mb} MB")
    path = f"{APP_NAME}/offers/{client_id}/{uuid.uuid4()}.pdf"
    result = await run_in_threadpool(put_object, path, data, "application/pdf")
    return {"file_name": file.filename, "file_size": len(data), "storage_path": result["path"]}


async def _live_offer(offer_id: str) -> dict:
    doc = await db.offers.find_one({"id": offer_id, "is_deleted": False}, {"_id": 0})
    if not doc:
        raise HTTPException(status_code=404, detail="Offerta non trovata")
    return doc


async def _respond(offer_id: str) -> Offer:
    doc = await _live_offer(offer_id)
    await emit("offers", doc["client_id"])
    settings = await load_settings()
    return _offer(doc, settings.expiry_warning_days, date.fromisoformat(today_iso()))


@router.post("/clients/{client_id}/offers", response_model=Offer, status_code=201)
async def create_offer(
    client_id: str,
    name: str = Form(...),
    issue_date: str = Form(...),
    expiry_date: str = Form(...),
    deal_status: DealStatus = Form("sent"),
    amount: str = Form(""),
    note: str = Form("", max_length=2000),
    file: UploadFile | None = File(None),
    m: Member = Depends(require_perm("can_manage_offers")),
):
    if not await db.clients.find_one({"id": client_id, "is_deleted": {"$ne": True}}, {"_id": 1}):
        raise HTTPException(status_code=404, detail="Cliente non trovato")
    name = name.strip()
    if not name:
        raise HTTPException(status_code=422, detail="Nome offerta obbligatorio")
    issue = _parse_date(issue_date, "Data di emissione")
    expiry = _parse_date(expiry_date, "Data di scadenza")
    if expiry < issue:
        raise HTTPException(status_code=422, detail="La scadenza deve essere successiva all'emissione")
    try:
        amount_val = round(float(amount.replace(",", ".")), 2) if amount.strip() else None
    except ValueError:
        raise HTTPException(status_code=422, detail="Importo non valido")
    if amount_val is not None and (not math.isfinite(amount_val) or amount_val < 0 or amount_val > 1e9):
        raise HTTPException(status_code=422, detail="Importo non valido")
    settings = await load_settings()
    first = [OfferNote(text=note.strip(), author_id=m.user_id, author_name=m.name).model_dump()] if note.strip() else []
    doc = {"id": new_id(), "amount": amount_val, "notes": first, "client_id": client_id, "name": name, "issue_date": issue, "expiry_date": expiry,
           "deal_status": deal_status, "file_name": None, "file_size": None, "storage_path": None, "created_by_name": m.name,
           "created_at": now_iso(), "is_deleted": False}
    if file is not None and file.filename:
        doc.update(await _store_pdf(client_id, file, settings.max_pdf_mb))
    await db.offers.insert_one(dict(doc))
    await emit("offers", client_id)
    return _offer(doc, settings.expiry_warning_days, date.fromisoformat(today_iso()))


@router.patch("/offers/{offer_id}", response_model=Offer)
async def update_offer(offer_id: str, body: OfferUpdate, _: Member = Depends(require_perm("can_manage_offers"))):
    doc = await db.offers.find_one({"id": offer_id, "is_deleted": False}, {"_id": 0})
    if not doc:
        raise HTTPException(status_code=404, detail="Offerta non trovata")
    changes = body.model_dump(exclude_none=True)
    if "issue_date" in changes:
        changes["issue_date"] = _parse_date(changes["issue_date"], "Data di emissione")
    if "expiry_date" in changes:
        changes["expiry_date"] = _parse_date(changes["expiry_date"], "Data di scadenza")
    doc.update(changes)
    if doc["expiry_date"] < doc["issue_date"]:
        raise HTTPException(status_code=422, detail="La scadenza deve essere successiva all'emissione")
    await db.offers.update_one({"id": offer_id}, {"$set": changes})
    await emit("offers", doc["client_id"])
    settings = await load_settings()
    return _offer(doc, settings.expiry_warning_days, date.fromisoformat(today_iso()))


@router.delete("/offers/{offer_id}")
async def delete_offer(offer_id: str, _: Member = Depends(require_perm("can_manage_offers"))):
    doc = await db.offers.find_one_and_update({"id": offer_id, "is_deleted": False}, {"$set": {"is_deleted": True}})
    if not doc:
        raise HTTPException(status_code=404, detail="Offerta non trovata")
    await emit("offers", doc["client_id"])
    return {"ok": True}


@router.post("/offers/{offer_id}/file", response_model=Offer)
async def replace_offer_file(offer_id: str, file: UploadFile = File(...),
                             _: Member = Depends(require_perm("can_manage_offers"))):
    """Attach or replace the PDF without touching the rest of the offer."""
    doc = await _live_offer(offer_id)
    settings = await load_settings()
    stored = await _store_pdf(doc["client_id"], file, settings.max_pdf_mb)
    await db.offers.update_one({"id": offer_id}, {"$set": stored})
    return await _respond(offer_id)


@router.delete("/offers/{offer_id}/file", response_model=Offer)
async def remove_offer_file(offer_id: str, _: Member = Depends(require_perm("can_manage_offers"))):
    await _live_offer(offer_id)
    await db.offers.update_one({"id": offer_id}, {"$set": {"file_name": None, "file_size": None, "storage_path": None}})
    return await _respond(offer_id)


@router.post("/offers/{offer_id}/notes", response_model=Offer, status_code=201)
async def add_offer_note(offer_id: str, body: OfferNoteIn, m: Member = Depends(require_perm("can_write_notes"))):
    doc = await _live_offer(offer_id)
    text = body.text.strip()
    if not text:
        raise HTTPException(status_code=422, detail="La nota è vuota")
    if doc.get("note") and not doc.get("notes"):  # fold the legacy single note into the list first
        await db.offers.update_one({"id": offer_id}, {"$set": {"notes": _legacy_notes(doc)}, "$unset": {"note": ""}})
    note = OfferNote(text=text, author_id=m.user_id, author_name=m.name)
    await db.offers.update_one({"id": offer_id}, {"$push": {"notes": note.model_dump()}})
    return await _respond(offer_id)


@router.delete("/offers/{offer_id}/notes/{note_id}", response_model=Offer)
async def delete_offer_note(offer_id: str, note_id: str, m: Member = Depends(active_member)):
    doc = await _live_offer(offer_id)
    note = next((n for n in _legacy_notes(doc) if n["id"] == note_id), None)
    if note is None:
        raise HTTPException(status_code=404, detail="Nota non trovata")
    if not m.is_admin and note.get("author_id") != m.user_id and not (note.get("author_id") is None and m.can_manage_offers):
        raise HTTPException(status_code=403, detail="Puoi eliminare solo le tue note")
    if note_id.startswith("legacy-"):
        await db.offers.update_one({"id": offer_id}, {"$unset": {"note": ""}})
    else:
        await db.offers.update_one({"id": offer_id}, {"$pull": {"notes": {"id": note_id}}})
    return await _respond(offer_id)


@router.get("/offers/{offer_id}/file")
async def offer_file(offer_id: str, _: Member = Depends(active_member)):
    doc = await db.offers.find_one({"id": offer_id, "is_deleted": False}, {"_id": 0})
    if not doc or not doc.get("storage_path"):
        raise HTTPException(status_code=404, detail="File non trovato")
    data, _ct = await run_in_threadpool(get_object, doc["storage_path"])
    safe = (doc.get("file_name") or "offerta.pdf").replace('"', "")
    return Response(content=data, media_type="application/pdf",
                    headers={"Content-Disposition": f'inline; filename="{safe}"'})


@router.get("/stats/month", response_model=MonthStats)
async def month_stats(month: str | None = None, _: Member = Depends(active_member)):
    """Offers issued in the month (YYYY-MM, default current), grouped by deal outcome."""
    month = month or today_iso()[:7]
    try:
        date.fromisoformat(month + "-01")
    except ValueError:
        raise HTTPException(status_code=422, detail="Mese non valido")
    buckets = {"won": StatBucket(), "lost": StatBucket(), "open": StatBucket()}
    async for o in db.offers.find({"is_deleted": False, "issue_date": {"$regex": f"^{month}-"}}, {"deal_status": 1, "amount": 1}):
        ds = o.get("deal_status", "sent")
        b = buckets[ds if ds in CLOSED_DEALS else "open"]
        b.count += 1
        b.total = round(b.total + (o.get("amount") or 0), 2)
    closed = buckets["won"].count + buckets["lost"].count
    return MonthStats(month=month, **buckets, win_rate=round(buckets["won"].count / closed, 4) if closed else None)
