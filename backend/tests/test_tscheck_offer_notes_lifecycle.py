"""Add/delete offer notes at any time (no edit) + author/admin delete permissions."""
import uuid
from datetime import date


def _make_client(admin_client, suffix):
    name = f"TEST tscheck-offernotes-{suffix}"
    resp = admin_client.post("/clients", json={"company_name": name, "contact_person": "", "phone": "", "email": ""})
    assert resp.status_code == 201, resp.text
    return resp.json()["id"]


def _make_offer(admin_client, client_id):
    today = date.today().isoformat()
    resp = admin_client.post(
        f"/clients/{client_id}/offers",
        data={"name": "tscheck notes offer", "issue_date": today, "expiry_date": today},
    )
    assert resp.status_code == 201, resp.text
    return resp.json()


def test_add_notes_accumulate_and_validate(admin_client):
    client_id = _make_client(admin_client, uuid.uuid4().hex[:8])
    try:
        offer_id = _make_offer(admin_client, client_id)["id"]

        resp = admin_client.post(f"/offers/{offer_id}/notes", json={"text": "Prima nota di prova"})
        assert resp.status_code == 201, resp.text
        assert len(resp.json()["notes"]) == 1

        resp = admin_client.post(f"/offers/{offer_id}/notes", json={"text": "Seconda nota di prova"})
        assert resp.status_code == 201, resp.text
        notes = resp.json()["notes"]
        assert len(notes) == 2  # accumulates, doesn't replace
        assert notes[0]["author_name"] == "Anna Admin"
        assert notes[0]["created_at"]

        # Empty note rejected
        resp = admin_client.post(f"/offers/{offer_id}/notes", json={"text": "   "})
        assert resp.status_code == 422, resp.text
    finally:
        admin_client.delete(f"/clients/{client_id}")


def test_delete_note_author_vs_collab_permission(admin_client, collab_client):
    client_id = _make_client(admin_client, uuid.uuid4().hex[:8])
    try:
        offer_id = _make_offer(admin_client, client_id)["id"]
        resp = admin_client.post(f"/offers/{offer_id}/notes", json={"text": "Nota dell'admin"})
        assert resp.status_code == 201, resp.text
        note_id = resp.json()["notes"][0]["id"]

        # Collaborator cannot delete the admin's note
        resp = collab_client.delete(f"/offers/{offer_id}/notes/{note_id}")
        assert resp.status_code == 403, resp.text

        # Author (admin) can delete their own note
        resp = admin_client.delete(f"/offers/{offer_id}/notes/{note_id}")
        assert resp.status_code == 200, resp.text
        assert resp.json()["notes"] == []
    finally:
        admin_client.delete(f"/clients/{client_id}")
