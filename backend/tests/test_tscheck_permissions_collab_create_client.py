"""Permissions: collaborator cannot create clients via the API (403)."""
import uuid


def test_collab_cannot_create_client(collab_client):
    name = f"TEST tscheck-perm-{uuid.uuid4().hex[:8]}"
    resp = collab_client.post("/clients", json={"company_name": name, "contact_person": "", "phone": "", "email": ""})
    assert resp.status_code == 403, resp.text


def test_admin_can_create_client(admin_client):
    name = f"TEST tscheck-perm-admin-{uuid.uuid4().hex[:8]}"
    resp = admin_client.post("/clients", json={"company_name": name, "contact_person": "", "phone": "", "email": ""})
    assert resp.status_code == 201, resp.text
    admin_client.delete(f"/clients/{resp.json()['id']}")
