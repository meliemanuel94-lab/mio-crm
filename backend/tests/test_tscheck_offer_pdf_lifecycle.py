"""Attach / replace / remove the PDF directly on an offer card (no edit dialog), plus validation + permissions."""
import uuid
from datetime import date


def _make_client(admin_client, suffix):
    name = f"TEST tscheck-offerpdf-{suffix}"
    resp = admin_client.post("/clients", json={"company_name": name, "contact_person": "", "phone": "", "email": ""})
    assert resp.status_code == 201, resp.text
    return resp.json()["id"]


def _make_offer(admin_client, client_id, name="tscheck pdf offer"):
    today = date.today().isoformat()
    resp = admin_client.post(
        f"/clients/{client_id}/offers",
        data={"name": name, "issue_date": today, "expiry_date": today},
    )
    assert resp.status_code == 201, resp.text
    return resp.json()


def test_attach_replace_remove_pdf_on_offer_card(admin_client, collab_client):
    client_id = _make_client(admin_client, uuid.uuid4().hex[:8])
    try:
        offer = _make_offer(admin_client, client_id)
        offer_id = offer["id"]
        assert offer["file_name"] is None

        # Attach a PDF straight from the card (no edit dialog touched) -> name/dates/notes unchanged
        files = {"file": ("preventivo.pdf", b"%PDF-1.4 fake pdf content", "application/pdf")}
        resp = admin_client.post(f"/offers/{offer_id}/file", files=files)
        assert resp.status_code == 200, resp.text
        updated = resp.json()
        assert updated["file_name"] == "preventivo.pdf"
        assert updated["name"] == offer["name"]
        assert updated["issue_date"] == offer["issue_date"]
        assert updated["expiry_date"] == offer["expiry_date"]
        assert updated["notes"] == []

        # Non-PDF upload rejected
        bad = {"file": ("note.txt", b"just text", "text/plain")}
        resp = admin_client.post(f"/offers/{offer_id}/file", files=bad)
        assert resp.status_code == 415, resp.text

        # Replace with a collaborator that has can_manage_offers
        files2 = {"file": ("revisione.pdf", b"%PDF-1.4 revised content", "application/pdf")}
        resp = collab_client.post(f"/offers/{offer_id}/file", files=files2)
        assert resp.status_code == 200, resp.text
        assert resp.json()["file_name"] == "revisione.pdf"

        # Remove -> detaches, offer loses file fields
        resp = admin_client.delete(f"/offers/{offer_id}/file")
        assert resp.status_code == 200, resp.text
        final = resp.json()
        assert final["file_name"] is None
        assert final["file_size"] is None
    finally:
        admin_client.delete(f"/clients/{client_id}")
