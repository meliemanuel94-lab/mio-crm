from collections import Counter
from datetime import date

from fastapi import APIRouter, Depends, HTTPException

from lib.dates import today_iso
from lib.db import db
from lib.members import active_member, require_perm
from lib.realtime import emit
from models.crm import CLOSED_DEALS, CallbackIn, Client, ClientIn, Member
from routers.team import load_settings

router = APIRouter()
LIVE = {"is_deleted": {"$ne": True}}


async def _counts() -> tuple[Counter, Counter, Counter]:
    settings = await load_settings()
    today = date.fromisoformat(today_iso())
    offers, alerts = Counter(), Counter()
    async for o in db.offers.find({"is_deleted": False}, {"client_id": 1, "expiry_date": 1, "deal_status": 1}):
        offers[o["client_id"]] += 1
        try:
            open_deal = o.get("deal_status", "sent") not in CLOSED_DEALS
            if open_deal and (date.fromisoformat(o["expiry_date"]) - today).days <= settings.expiry_warning_days:
                alerts[o["client_id"]] += 1
        except ValueError:
            pass
    notes = Counter()
    async for row in db.notes.aggregate([{"$group": {"_id": "$client_id", "n": {"$sum": 1}}}]):
        notes[row["_id"]] = row["n"]
    return offers, notes, alerts


def _client(doc: dict, offers: Counter, notes: Counter, alerts: Counter) -> Client:
    return Client(**{**doc, "offers_count": offers[doc["id"]], "notes_count": notes[doc["id"]],
                     "alert_count": alerts[doc["id"]]})


@router.get("/clients", response_model=list[Client])
async def list_clients(_: Member = Depends(active_member)):
    docs = await db.clients.find(LIVE, {"_id": 0, "is_deleted": 0}).sort("company_name", 1).collation({"locale": "it"}).to_list(5000)
    offers, notes, alerts = await _counts()
    return [_client(d, offers, notes, alerts) for d in docs]


@router.get("/clients/{client_id}", response_model=Client)
async def get_client(client_id: str, _: Member = Depends(active_member)):
    doc = await db.clients.find_one({"id": client_id, **LIVE}, {"_id": 0, "is_deleted": 0})
    if not doc:
        raise HTTPException(status_code=404, detail="Cliente non trovato")
    offers, notes, alerts = await _counts()
    return _client(doc, offers, notes, alerts)


@router.post("/clients", response_model=Client, status_code=201)
async def create_client(body: ClientIn, m: Member = Depends(require_perm("can_add_clients"))):
    client = Client(**body.model_dump(), created_by=m.name)
    data = client.model_dump(exclude={"offers_count", "notes_count", "alert_count"})
    await db.clients.insert_one(data)
    await emit("clients", client.id)
    return client


@router.put("/clients/{client_id}", response_model=Client)
async def update_client(client_id: str, body: ClientIn, _: Member = Depends(require_perm("can_add_clients"))):
    res = await db.clients.update_one({"id": client_id, **LIVE}, {"$set": body.model_dump()})
    if res.matched_count == 0:
        raise HTTPException(status_code=404, detail="Cliente non trovato")
    await emit("clients", client_id)
    return await get_client(client_id)


@router.delete("/clients/{client_id}")
async def delete_client(client_id: str, _: Member = Depends(require_perm("can_delete_clients"))):
    # Soft delete: the client and its offers disappear from every list, data stays recoverable.
    res = await db.clients.update_one({"id": client_id, **LIVE}, {"$set": {"is_deleted": True}})
    if res.matched_count == 0:
        raise HTTPException(status_code=404, detail="Cliente non trovato")
    await db.offers.update_many({"client_id": client_id}, {"$set": {"is_deleted": True}})
    await emit("clients", client_id)
    return {"ok": True}


@router.put("/clients/{client_id}/callback", response_model=Client)
async def set_callback(client_id: str, body: CallbackIn, m: Member = Depends(active_member)):
    try:
        day = date.fromisoformat(body.date).isoformat()
    except ValueError:
        raise HTTPException(status_code=422, detail="Data di richiamo non valida")
    res = await db.clients.update_one({"id": client_id, **LIVE}, {"$set": {
        "callback_date": day, "callback_note": body.note.strip(), "callback_by_id": m.user_id, "callback_by_name": m.name}})
    if res.matched_count == 0:
        raise HTTPException(status_code=404, detail="Cliente non trovato")
    await emit("clients", client_id)
    return await get_client(client_id)


@router.delete("/clients/{client_id}/callback", response_model=Client)
async def clear_callback(client_id: str, _: Member = Depends(active_member)):
    res = await db.clients.update_one({"id": client_id, **LIVE}, {"$set": {
        "callback_date": None, "callback_note": "", "callback_by_id": None, "callback_by_name": ""}})
    if res.matched_count == 0:
        raise HTTPException(status_code=404, detail="Cliente non trovato")
    await emit("clients", client_id)
    return await get_client(client_id)


async def callbacks_for(user_id: str, until: str | None = None) -> list[Client]:
    q: dict = {"callback_by_id": user_id, "callback_date": {"$ne": None}, **LIVE}
    if until:
        q["callback_date"] = {"$ne": None, "$lte": until}
    docs = await db.clients.find(q, {"_id": 0, "is_deleted": 0}).sort("callback_date", 1).to_list(500)
    return [Client(**d) for d in docs]


@router.get("/callbacks/mine", response_model=list[Client])
async def my_callbacks(m: Member = Depends(active_member)):
    return await callbacks_for(m.user_id)
