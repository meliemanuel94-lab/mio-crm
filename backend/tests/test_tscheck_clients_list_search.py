"""Clients list: creation shows up in list; nonsense search finds nothing (client-side filter,
but we verify the backing data: our fixture client is present in /api/clients, and a nonsense
substring query against the company names in the payload matches zero clients)."""
import uuid


def test_created_client_appears_in_list(admin_client):
    name = f"TEST tscheck-clients-{uuid.uuid4().hex[:8]}"
    resp = admin_client.post("/clients", json={"company_name": name, "contact_person": "", "phone": "", "email": ""})
    assert resp.status_code == 201, resp.text
    client_id = resp.json()["id"]

    try:
        listing = admin_client.get("/clients")
        assert listing.status_code == 200, listing.text
        names = [c["company_name"] for c in listing.json()]
        assert name in names
        nonsense = "zzqxv9999nonsense"
        assert not any(nonsense.lower() in n.lower() for n in names)
    finally:
        admin_client.delete(f"/clients/{client_id}")
