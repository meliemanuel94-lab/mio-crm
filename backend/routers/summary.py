"""AI summary of a client's notes (GPT 6 Luna via Emergent LLM key), streamed as SSE and cached."""

import json
import os
import uuid

from fastapi import APIRouter, Depends, HTTPException
from fastapi.responses import StreamingResponse
try:
    from emergentintegrations.llm.chat import LlmChat, StreamDone, TextDelta, UserMessage
    EMERGENT_AVAILABLE = True
except ImportError:
    LlmChat = StreamDone = TextDelta = UserMessage = None
    EMERGENT_AVAILABLE = False

from lib.db import db
from lib.members import active_member
from lib.realtime import emit
from models.crm import ClientSummary, Member, now_iso

router = APIRouter()

SYSTEM = (
    "Sei l'assistente di un CRM commerciale italiano. Ricevi le note scritte dal team su un cliente "
    "e le offerte aperte. Scrivi in italiano un riassunto da leggere in 20 secondi prima di una telefonata: "
    "massimo 5 punti elenco brevi (inizia ogni riga con '- '), coprendo situazione attuale, richieste o "
    "problemi del cliente, impegni presi, prossima azione consigliata. Usa solo le informazioni fornite, "
    "niente invenzioni, niente introduzioni o conclusioni."
)


@router.get("/clients/{client_id}/summary", response_model=ClientSummary | None)
async def get_summary(client_id: str, _: Member = Depends(active_member)):
    doc = await db.client_summaries.find_one({"client_id": client_id}, {"_id": 0, "client_id": 0})
    return ClientSummary(**doc) if doc else None


@router.post("/clients/{client_id}/summary")
async def create_summary(client_id: str, m: Member = Depends(active_member)):
    client = await db.clients.find_one({"id": client_id, "is_deleted": {"$ne": True}}, {"_id": 0})
    if not client:
        raise HTTPException(status_code=404, detail="Cliente non trovato")
    notes = await db.notes.find({"client_id": client_id}, {"_id": 0}).sort("created_at", 1).to_list(300)
    if not notes:
        raise HTTPException(status_code=422, detail="Nessuna nota da riassumere")
    offers = await db.offers.find({"client_id": client_id, "is_deleted": False}, {"_id": 0}).to_list(100)

    lines = [f"Cliente: {client['company_name']} (contatto: {client.get('contact_person') or '-'})", "", "NOTE (dalla più vecchia):"]
    lines += [f"[{n['created_at'][:16].replace('T', ' ')}] {n['author_name']}: {n['text']}" for n in notes]
    if offers:
        lines += ["", "OFFERTE:"]
        lines += [f"- {o['name']} · stato {o.get('deal_status', 'sent')} · scadenza {o['expiry_date']}" for o in offers]
    prompt = "\n".join(lines)[-24000:]

    chat = LlmChat(api_key=os.environ["EMERGENT_LLM_KEY"], session_id=f"summary-{uuid.uuid4()}",
                   system_message=SYSTEM).with_model("openai", "gpt-6-luna")

    async def events():
        text = ""
        try:
            async for ev in chat.stream_message(UserMessage(text=prompt)):
                if isinstance(ev, TextDelta):
                    text += ev.content
                    yield f"data: {json.dumps({'delta': ev.content})}\n\n"
                elif isinstance(ev, StreamDone):
                    break
        except Exception:
            yield f"data: {json.dumps({'error': 'Riassunto non disponibile, riprova tra poco'})}\n\n"
            return
        summary = ClientSummary(text=text.strip(), notes_count=len(notes), created_at=now_iso(), created_by_name=m.name)
        await db.client_summaries.update_one({"client_id": client_id},
                                             {"$set": {"client_id": client_id, **summary.model_dump()}}, upsert=True)
        await emit("summary", client_id)
        yield f"data: {json.dumps({'done': True, 'summary': summary.model_dump()})}\n\n"

    return StreamingResponse(events(), media_type="text/event-stream",
                             headers={"Cache-Control": "no-cache", "X-Accel-Buffering": "no"})
