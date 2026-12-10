from fastapi import APIRouter, Depends, HTTPException, WebSocket, WebSocketDisconnect

from clerk_auth import verify_session_token
from lib.db import db
from lib.members import active_member, effective, require_perm
from lib.realtime import emit, hub
from models.crm import Member, Note, NoteIn

router = APIRouter()


@router.get("/clients/{client_id}/notes", response_model=list[Note])
async def list_notes(client_id: str, _: Member = Depends(active_member)):
    docs = await db.notes.find({"client_id": client_id}, {"_id": 0}).sort("created_at", -1).to_list(5000)
    return [Note(**d) for d in docs]


@router.post("/clients/{client_id}/notes", response_model=Note, status_code=201)
async def create_note(client_id: str, body: NoteIn, m: Member = Depends(require_perm("can_write_notes"))):
    if not await db.clients.find_one({"id": client_id, "is_deleted": {"$ne": True}}, {"_id": 1}):
        raise HTTPException(status_code=404, detail="Cliente non trovato")
    text = body.text.strip()
    if not text:
        raise HTTPException(status_code=422, detail="La nota è vuota")
    note = Note(client_id=client_id, text=text, via_voice=body.via_voice, author_id=m.user_id, author_name=m.name)
    await db.notes.insert_one(note.model_dump())
    await emit("notes", client_id)
    return note


@router.delete("/notes/{note_id}")
async def delete_note(note_id: str, m: Member = Depends(active_member)):
    scope = {} if m.is_admin else {"author_id": m.user_id}
    doc = await db.notes.find_one_and_delete({"id": note_id, **scope})
    if not doc:
        raise HTTPException(status_code=404, detail="Nota non trovata")
    await emit("notes", doc["client_id"])
    return {"ok": True}


@router.websocket("/ws")
async def realtime_ws(ws: WebSocket, token: str = ""):
    try:
        claims = verify_session_token(token)
    except Exception:
        await ws.close(code=4401)
        return
    doc = await db.users.find_one({"user_id": claims["sub"]}, {"_id": 0})
    if not doc or not effective(doc).is_active:
        await ws.close(code=4403)
        return
    await ws.accept()
    await hub.connect(ws)
    try:
        while True:
            await ws.receive_text()  # client pings; content ignored
    except WebSocketDisconnect:
        pass
    finally:
        await hub.disconnect(ws)
