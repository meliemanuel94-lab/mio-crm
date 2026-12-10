"""App-side members (Clerk owns identity; roles/permission flags live in db.users)."""

import os

import requests
from fastapi import Depends, HTTPException
from starlette.concurrency import run_in_threadpool

from clerk_auth import require_user
from lib.db import db
from models.crm import PERM_KEYS, Member

# Which Clerk instance signed the person in: the first publish copies preview users into Live's db.
ENV = "live" if os.environ.get("CLERK_PUBLISHABLE_KEY", "").startswith("pk_live_") else "preview"
IN_ENV = {"env": {"$in": [ENV, None]}}


def _clerk_user(user_id: str) -> dict:
    r = requests.get(f"https://api.clerk.com/v1/users/{user_id}", timeout=10,
                     headers={"Authorization": f"Bearer {os.environ['CLERK_SECRET_KEY']}", "User-Agent": "emergent-app"})
    r.raise_for_status()
    return r.json()


def effective(doc: dict) -> Member:
    m = Member(**{k: v for k, v in doc.items() if k in Member.model_fields})
    if m.is_admin:
        m.is_active = True
        for k in PERM_KEYS:
            setattr(m, k, True)
    return m


async def current_member(user: dict = Depends(require_user)) -> Member:
    uid = user["user_id"]
    doc = await db.users.find_one({"user_id": uid}, {"_id": 0})
    if doc is None:
        info = await run_in_threadpool(_clerk_user, uid)
        emails = info.get("email_addresses") or []
        primary = next((e for e in emails if e.get("id") == info.get("primary_email_address_id")), emails[0] if emails else {})
        email = (primary.get("email_address") or "").lower()
        name = " ".join(p for p in [info.get("first_name"), info.get("last_name")] if p) or email.split("@")[0]
        admins = {e.strip().lower() for e in os.environ.get("ADMIN_EMAIL", "").split(",") if e.strip()}
        verified_admin = any(e["email_address"].lower() in admins and (e.get("verification") or {}).get("status") == "verified"
                             for e in emails)
        # First person to sign in on this environment becomes the admin (user's choice).
        # Automated test accounts (+clerk_test emails) never count, so the real owner still claims admin.
        no_admin_yet = await db.users.count_documents(
            {"is_admin": True, "email": {"$not": {"$regex": r"\+clerk_test@"}}, **IN_ENV}) == 0
        is_admin = verified_admin or no_admin_yet
        new = Member(user_id=uid, email=email, name=name, is_admin=is_admin, is_active=is_admin).model_dump()
        new["env"] = ENV
        await db.users.update_one({"user_id": uid}, {"$setOnInsert": new}, upsert=True)
        doc = await db.users.find_one({"user_id": uid}, {"_id": 0})
    elif doc.get("env") != ENV:
        await db.users.update_one({"user_id": uid}, {"$set": {"env": ENV}})
    return effective(doc)


async def active_member(m: Member = Depends(current_member)) -> Member:
    if not m.is_active:
        raise HTTPException(status_code=403, detail="Account in attesa di approvazione")
    return m


def require_perm(key: str):
    async def check(m: Member = Depends(active_member)) -> Member:
        if not getattr(m, key):
            raise HTTPException(status_code=403, detail="Permesso negato")
        return m
    return check


async def require_admin(m: Member = Depends(active_member)) -> Member:
    if not m.is_admin:
        raise HTTPException(status_code=403, detail="Solo amministratori")
    return m
