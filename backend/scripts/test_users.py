"""Create/refresh the two Clerk test accounts (preview only) and print short-lived tokens + sign-in tickets.
Usage: cd /app/backend && python scripts/test_users.py  → writes /tmp/crm_tokens.json"""

import asyncio
import json
import os
import sys
import urllib.error
import urllib.parse
import urllib.request

sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
from lib.db import db  # noqa: E402

SK = os.environ["CLERK_SECRET_KEY"]
USERS = {
    "admin": {"email": "admin+clerk_test@example.com", "first_name": "Anna", "last_name": "Admin"},
    "collab": {"email": "collab+clerk_test@example.com", "first_name": "Carlo", "last_name": "Collaboratore"},
}
# Test-account password comes from the environment (see memory/test_credentials.md).
PASSWORD = os.environ.get("TEST_USER_PASSWORD", "")
if not PASSWORD:
    raise SystemExit("Set TEST_USER_PASSWORD in backend/.env first")


def bapi(path, body=None, method="POST"):
    req = urllib.request.Request("https://api.clerk.com/v1" + path, method=method,
                                 data=json.dumps(body).encode() if body is not None else None,
                                 headers={"Authorization": "Bearer " + SK, "Content-Type": "application/json",
                                          "User-Agent": "emergent-test"})
    return json.load(urllib.request.urlopen(req))


async def main():
    out = {}
    for role, u in USERS.items():
        found = bapi("/users?email_address=" + urllib.parse.quote(u["email"]), method="GET")
        user = found[0] if found else bapi("/users", {"email_address": [u["email"]], "password": PASSWORD,
                                                      "first_name": u["first_name"], "last_name": u["last_name"],
                                                      "skip_password_checks": True})
        uid = user["id"]
        perms = {"is_admin": role == "admin", "is_active": True, "can_add_clients": role == "admin",
                 "can_delete_clients": role == "admin", "can_manage_offers": True, "can_write_notes": True}
        await db.users.update_one({"user_id": uid}, {"$set": {**perms, "email": u["email"],
                                  "name": f"{u['first_name']} {u['last_name']}", "env": "preview"},
                                  "$setOnInsert": {"user_id": uid, "created_at": "2025-01-01T00:00:00+00:00"}}, upsert=True)
        session = bapi("/sessions", {"user_id": uid})
        token = bapi(f"/sessions/{session['id']}/tokens", {"expires_in_seconds": 3600})["jwt"]
        ticket = bapi("/sign_in_tokens", {"user_id": uid, "expires_in_seconds": 3600})["token"]
        out[role] = {"user_id": uid, "token": token, "ticket": ticket}
    json.dump(out, open("/tmp/crm_tokens.json", "w"))
    print("ok", {k: v["user_id"] for k, v in out.items()})


asyncio.run(main())
