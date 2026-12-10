"""Callback set/clear on a client (API layer backing the UI flow)."""
import uuid
from datetime import date, timedelta


def test_callback_set_and_clear(admin_client):
    name = f"TEST tscheck-callback-{uuid.uuid4().hex[:8]}"
    resp = admin_client.post("/clients", json={"company_name": name, "contact_person": "", "phone": "", "email": ""})
    assert resp.status_code == 201, resp.text
    client_id = resp.json()["id"]
    try:
        tomorrow = (date.today() + timedelta(days=1)).isoformat()
        set_resp = admin_client.put(f"/clients/{client_id}/callback", json={"date": tomorrow, "note": "richiamare"})
        assert set_resp.status_code == 200, set_resp.text
        body = set_resp.json()
        assert body["callback_date"] == tomorrow
        assert body["callback_note"] == "richiamare"

        clear_resp = admin_client.delete(f"/clients/{client_id}/callback")
        assert clear_resp.status_code == 200, clear_resp.text
        assert clear_resp.json().get("callback_date") in (None, "")
    finally:
        admin_client.delete(f"/clients/{client_id}")
