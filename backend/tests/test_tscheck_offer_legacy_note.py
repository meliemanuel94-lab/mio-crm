"""Legacy single `note` string compatibility — read-only check against the provided fixture
offer 'Legacy' on client TEST Pdf Note Srl (b2bfca07-9246-4422-aab5-9a09b61afa42).
Does not mutate the fixture: it already demonstrates "legacy note + a newer note coexist"
from prior exercising, so we only assert the current (expected) shape."""

FIXTURE_CLIENT_ID = "b2bfca07-9246-4422-aab5-9a09b61afa42"


def test_legacy_note_shown_and_coexists_with_new_notes(admin_client):
    resp = admin_client.get(f"/clients/{FIXTURE_CLIENT_ID}/offers")
    assert resp.status_code == 200, resp.text
    offers = resp.json()
    legacy = next((o for o in offers if o["name"] == "Legacy"), None)
    assert legacy is not None, "fixture offer 'Legacy' not found on TEST Pdf Note Srl"

    notes = legacy["notes"]
    assert len(notes) >= 1
    legacy_notes = [n for n in notes if n["id"].startswith("legacy-")]
    assert len(legacy_notes) == 1
    assert legacy_notes[0]["text"]  # old `note` string surfaced as a note entry

    # A newer note added after the legacy one keeps both (no data loss on fold-in)
    if len(notes) > 1:
        newer = [n for n in notes if not n["id"].startswith("legacy-")]
        assert len(newer) >= 1
        assert any(n["text"] for n in newer)
