from fastapi import APIRouter, Depends, HTTPException

from lib.db import db
from lib.members import IN_ENV, active_member, current_member, effective, require_admin
from lib.realtime import emit
from models.crm import Member, MemberUpdate, Preferences, Settings

router = APIRouter()


async def load_settings() -> Settings:
    doc = await db.settings.find_one({"id": "global"}, {"_id": 0, "id": 0})
    return Settings(**(doc or {}))


@router.get("/me", response_model=Member)
async def me(m: Member = Depends(current_member)):
    return m


@router.patch("/me/preferences", response_model=Member)
async def update_preferences(body: Preferences, m: Member = Depends(active_member)):
    await db.users.update_one({"user_id": m.user_id}, {"$set": body.model_dump()})
    await emit("users")
    return m.model_copy(update=body.model_dump())


@router.get("/users", response_model=list[Member])
async def list_users(_: Member = Depends(require_admin)):
    docs = await db.users.find(IN_ENV, {"_id": 0}).sort("created_at", 1).to_list(1000)
    return [effective(d) for d in docs]


@router.patch("/users/{user_id}", response_model=Member)
async def update_user(user_id: str, body: MemberUpdate, _: Member = Depends(require_admin)):
    target = await db.users.find_one({"user_id": user_id, **IN_ENV}, {"_id": 0})
    if target is None:
        raise HTTPException(status_code=404, detail="Utente non trovato")
    changes = body.model_dump(exclude_none=True)
    demoting = target.get("is_admin") and (changes.get("is_admin") is False or changes.get("is_active") is False)
    if demoting and await db.users.count_documents({"is_admin": True, **IN_ENV}) <= 1:
        raise HTTPException(status_code=409, detail="Deve restare almeno un amministratore")
    if changes:
        await db.users.update_one({"user_id": user_id}, {"$set": changes})
    await emit("users")
    return effective(await db.users.find_one({"user_id": user_id}, {"_id": 0}))


@router.get("/settings", response_model=Settings)
async def get_settings(_: Member = Depends(active_member)):
    return await load_settings()


@router.put("/settings", response_model=Settings)
async def put_settings(body: Settings, _: Member = Depends(require_admin)):
    await db.settings.update_one({"id": "global"}, {"$set": body.model_dump()}, upsert=True)
    await emit("settings")
    return body
