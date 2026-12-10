"""Daily 9:00 digest of expiring offers, for users who switched it on (Member.email_digest)."""

import asyncio
import hmac
import logging
import os
import time
from html import escape

from fastapi import APIRouter, Depends, HTTPException, Request
from pymongo.errors import DuplicateKeyError

from lib.dates import today_iso
from lib.db import db
from lib.email import send_email
from lib.members import IN_ENV, active_member, effective
from models.crm import Client, Member, Offer, now_iso
from routers.clients import callbacks_for
from routers.offers import load_expiring
from routers.team import load_settings

router = APIRouter()
logger = logging.getLogger(__name__)
_tasks: set[asyncio.Task] = set()
_last_test: dict[str, float] = {}

STATUS_STYLE = {"expired": ("Scaduta", "#991B1B", "#FEE2E2"), "expiring": ("In scadenza", "#92400E", "#FEF3C7")}
DEAL_LABEL = {"sent": "Inviata", "negotiating": "In trattativa"}


def app_url(request: Request) -> str | None:
    host = (request.headers.get("x-forwarded-host") or request.headers.get("host") or "").split(",")[0].strip()
    if not host or host.startswith(("localhost", "127.", "0.0.0.0")):
        return None
    return f"https://{host}"


def _row(o: Offer, base: str | None) -> str:
    label, fg, bg = STATUS_STYLE.get(o.status, ("", "#334155", "#F1F5F9"))
    when = f"scaduta da {-o.days_left} gg" if o.days_left < 0 else "scade oggi" if o.days_left == 0 else f"tra {o.days_left} gg"
    client = escape(o.client_name or "")
    if base:
        client = f'<a href="{base}/clienti/{escape(o.client_id)}" style="color:#0284C7;text-decoration:none">{client}</a>'
    return (
        '<tr><td style="padding:12px 0;border-bottom:1px solid #E2E8F0">'
        f'<div style="font-size:12px;font-weight:bold;text-transform:uppercase;letter-spacing:1px">{client}</div>'
        f'<div style="font-size:15px;font-weight:bold;color:#0F172A;margin-top:2px">{escape(o.name)}</div>'
        f'<div style="font-size:13px;color:#475569;margin-top:4px">Scadenza {escape(o.expiry_date)} · {when} · '
        f'{DEAL_LABEL.get(o.deal_status, "")}</div></td>'
        f'<td align="right" style="padding:12px 0;border-bottom:1px solid #E2E8F0;vertical-align:top">'
        f'<span style="background:{bg};color:{fg};font-size:12px;font-weight:bold;padding:4px 10px;border-radius:12px">{label}</span>'
        '</td></tr>'
    )


def _callback_row(c: Client, today: str, base: str | None) -> str:
    name = escape(c.company_name)
    if base:
        name = f'<a href="{base}/clienti/{escape(c.id)}" style="color:#0284C7;text-decoration:none">{name}</a>'
    late = c.callback_date and c.callback_date < today
    when = f"in ritardo (dal {escape(c.callback_date or '')})" if late else "oggi"
    phone = f' · <a href="tel:{escape(c.phone)}" style="color:#047857;text-decoration:none">{escape(c.phone)}</a>' if c.phone else ""
    note = f'<div style="font-size:13px;color:#0F172A;margin-top:4px">{escape(c.callback_note)}</div>' if c.callback_note else ""
    return ('<tr><td style="padding:10px 0;border-bottom:1px solid #E2E8F0">'
            f'<div style="font-size:15px;font-weight:bold">{name}</div>'
            f'<div style="font-size:13px;color:{"#B91C1C" if late else "#475569"};margin-top:2px">Richiamare {when}'
            f'{" · " + escape(c.contact_person) if c.contact_person else ""}{phone}</div>{note}</td></tr>')


def build_digest(name: str, offers: list[Offer], warning_days: int, base: str | None,
                 callbacks: list[Client] | None = None) -> tuple[str, str]:
    from_name = os.environ["EMAIL_FROM_NAME"]
    callbacks = callbacks or []
    today = today_iso()
    expired = [o for o in offers if o.status == "expired"]
    soon = [o for o in offers if o.status == "expiring"]
    calls_html = ""
    if callbacks:
        rows = "".join(_callback_row(c, today, base) for c in callbacks)
        calls_html = ('<div style="font-size:12px;font-weight:bold;color:#0F172A;text-transform:uppercase;letter-spacing:1px;'
                      f'margin:4px 0 4px">I tuoi richiami di oggi ({len(callbacks)})</div>'
                      f'<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin-bottom:20px">{rows}</table>'
                      '<div style="font-size:12px;font-weight:bold;color:#0F172A;text-transform:uppercase;letter-spacing:1px">Offerte</div>')
    calls_subject = f"{len(callbacks)} richiami · " if callbacks else ""
    if offers:
        subject = f"{calls_subject}{len(soon)} offerte in scadenza, {len(expired)} scadute · {today}"
        rows = "".join(_row(o, base) for o in soon + expired)
        body = f'<table role="presentation" width="100%" cellpadding="0" cellspacing="0">{rows}</table>'
    else:
        subject = f"{calls_subject}Nessuna offerta in scadenza · {today}"
        body = (f'<p style="font-size:15px;color:#166534;background:#DCFCE7;padding:14px;border-radius:10px">'
                f'Tutto sotto controllo: nessuna offerta aperta scade nei prossimi {warning_days} giorni.</p>')
    button = (f'<p style="margin-top:24px"><a href="{base}/scadenze" style="background:#0284C7;color:#FFFFFF;'
              f'padding:12px 20px;border-radius:10px;text-decoration:none;font-weight:bold">Apri le scadenze</a></p>') if base else ""
    html = (
        '<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#F8FAFC">'
        '<tr><td align="center" style="padding:24px 12px">'
        '<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:560px;background:#FFFFFF;'
        'border:1px solid #E2E8F0;border-radius:14px"><tr><td style="padding:24px;font-family:Arial,Helvetica,sans-serif">'
        f'<div style="font-size:12px;color:#475569;text-transform:uppercase;letter-spacing:1px">{escape(from_name)} · Promemoria</div>'
        f'<h1 style="font-size:22px;color:#0F172A;margin:6px 0 4px">Buongiorno {escape(name)}</h1>'
        f'<p style="font-size:14px;color:#475569;margin:0 0 16px">Offerte aperte scadute o in scadenza nei prossimi {warning_days} giorni.</p>'
        f'{calls_html}{body}{button}'
        f'<p style="font-size:11px;color:#94A3B8;margin-top:24px">Inviata da {escape(from_name)}. Puoi disattivare questa email '
        'dalla pagina Scadenze dell\'app. Non ti chiederemo mai password via email.</p>'
        '</td></tr></table></td></tr></table>'
    )
    return subject, html


async def send_digests(base: str | None) -> None:
    try:
        offers = await load_expiring()
        settings = await load_settings()
        sent = 0
        async for doc in db.users.find({"email_digest": True, **IN_ENV}, {"_id": 0}):
            m = effective(doc)
            if not m.is_active or not m.email or m.email.endswith("@example.com"):
                continue
            calls = await callbacks_for(m.user_id, until=today_iso())
            subject, html = build_digest(m.name, offers, settings.expiry_warning_days, base, calls)
            try:
                await send_email(to=m.email, subject=subject, html=html)
                sent += 1
            except HTTPException as e:
                logger.warning(f"Digest to {m.user_id} failed: {e.detail}")
        logger.info(f"Daily digest sent to {sent} users")
    except Exception:
        logger.exception("Daily digest failed")


@router.post("/cron/digest", status_code=202)
async def cron_digest(request: Request):
    # Cron endpoints must ack 2xx immediately; enqueue/background the actual work.
    secret = os.environ.get("WEBHOOK_CRON_SECRET", "")
    auth = request.headers.get("authorization", "")
    token = auth[7:] if auth.lower().startswith("bearer ") else ""
    if not secret or not token or not hmac.compare_digest(token, secret):
        raise HTTPException(status_code=401, detail="Unauthorized")
    try:
        envelope = await request.json()
    except ValueError:
        raise HTTPException(status_code=400, detail="Invalid body")
    if not isinstance(envelope, dict):
        raise HTTPException(status_code=400, detail="Invalid body")
    run_id = request.headers.get("x-webhook-id") or envelope.get("run_id") or f"manual-{now_iso()}"
    try:
        await db.cron_runs.insert_one({"run_id": run_id, "name": "digest", "created_at": now_iso()})
    except DuplicateKeyError:
        return {"status": "duplicate"}
    task = asyncio.create_task(send_digests(app_url(request)))
    _tasks.add(task)
    task.add_done_callback(_tasks.discard)
    return {"status": "accepted"}


@router.post("/me/digest-test")
async def digest_test(request: Request, m: Member = Depends(active_member)):
    """Sends today's digest to the caller's own email, at most once a minute."""
    if time.time() - _last_test.get(m.user_id, 0) < 60:
        raise HTTPException(status_code=429, detail="Attendi un minuto prima di un nuovo invio di prova")
    if not m.email:
        raise HTTPException(status_code=400, detail="Nessuna email sul tuo account")
    _last_test[m.user_id] = time.time()
    settings = await load_settings()
    calls = await callbacks_for(m.user_id, until=today_iso())
    subject, html = build_digest(m.name, await load_expiring(), settings.expiry_warning_days, app_url(request), calls)
    await send_email(to=m.email, subject=subject, html=html)
    return {"ok": True, "to": m.email}
