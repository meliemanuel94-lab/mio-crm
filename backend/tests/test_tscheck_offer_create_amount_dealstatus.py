"""Offer creation with amount + note + deal status: status computation (expiry badge helper logic)."""
import uuid
from datetime import date, timedelta


def _make_client(admin_client, suffix):
    name = f"TEST tscheck-offer-{suffix}"
    resp = admin_client.post("/clients", json={"company_name": name, "contact_person": "", "phone": "", "email": ""})
    assert resp.status_code == 201, resp.text
    return resp.json()["id"]


def test_create_offer_with_amount_note_dealstatus(admin_client):
    client_id = _make_client(admin_client, uuid.uuid4().hex[:8])
    try:
        today = date.today()
        expiry = (today + timedelta(days=3)).isoformat()  # within 7-day warning window
        resp = admin_client.post(
            f"/clients/{client_id}/offers",
            data={
                "name": "tscheck offer",
                "issue_date": today.isoformat(),
                "expiry_date": expiry,
                "deal_status": "negotiating",
                "amount": "2500,75",
                "note": "nota di prova",
            },
        )
        assert resp.status_code == 201, resp.text
        offer = resp.json()
        assert offer["amount"] == 2500.75
        assert offer["notes"][0]["text"] == "nota di prova"  # v5: multi-notes list, first note from creation
        assert offer["deal_status"] == "negotiating"
        assert offer["status"] == "expiring"  # within warning window, open deal

        # Switch to won -> expiry badge/status becomes "closed" (no more expiry warning)
        patch = admin_client.patch(f"/offers/{offer['id']}", json={"deal_status": "won"})
        assert patch.status_code == 200, patch.text
        assert patch.json()["status"] == "closed"
    finally:
        admin_client.delete(f"/clients/{client_id}")


def test_create_offer_rejects_invalid_amount(admin_client):
    client_id = _make_client(admin_client, uuid.uuid4().hex[:8])
    try:
        today = date.today()
        resp = admin_client.post(
            f"/clients/{client_id}/offers",
            data={
                "name": "tscheck bad amount",
                "issue_date": today.isoformat(),
                "expiry_date": today.isoformat(),
                "amount": "not-a-number",
            },
        )
        assert resp.status_code == 422, resp.text
    finally:
        admin_client.delete(f"/clients/{client_id}")
