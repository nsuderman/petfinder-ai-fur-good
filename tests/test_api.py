"""Automated FastAPI test suite for UntilHome + Rescue Twin & Shelter Ops ERP."""

from __future__ import annotations

import io
import os
from pathlib import Path

import numpy as np
import pytest
from fastapi.testclient import TestClient
from PIL import Image

os.environ["DISABLE_RATE_LIMIT"] = "1"

import backend.app as app_mod

RAW_IMAGES = Path(__file__).resolve().parents[1] / "data" / "raw" / "petfinder-adoption-prediction" / "train_images"


@pytest.fixture(scope="module")
def client(tmp_path_factory):
    tmp_db = tmp_path_factory.mktemp("db") / "test_ledger.db"
    orig_db = app_mod.DEFAULT_DB_PATH
    app_mod.DEFAULT_DB_PATH = tmp_db
    try:
        with TestClient(app_mod.app) as c:
            yield c
    finally:
        app_mod.DEFAULT_DB_PATH = orig_db


def test_health_no_torch(client: TestClient) -> None:
    resp = client.get("/api/health")
    assert resp.status_code == 200
    data = resp.json()
    assert data["status"] == "ok"
    assert data["torch_imported"] is False
    assert data["gallery_count"] == 14652
    assert data["vision_onnx_mb"] < 20.0


def test_pets_filtering_and_safe_image(client: TestClient) -> None:
    resp = client.get("/api/pets", params={"species": "Dog", "risk_tier": "urgent", "limit": 6})
    assert resp.status_code == 200
    body = resp.json()
    assert body["total"] > 100
    assert len(body["items"]) == 6
    for item in body["items"]:
        assert item["Type"] == "Dog"
        assert item["p_stay_gt_30"] >= 0.65

    first_id = body["items"][0]["PetID"]
    img_resp = client.get(f"/api/pet-image/{first_id}")
    assert img_resp.status_code == 200
    assert img_resp.headers["content-type"].startswith("image/jpeg")

    bad_resp = client.get("/api/pet-image/..%2Fetc%2Fpasswd")
    assert bad_resp.status_code == 404

    spot_resp = client.get("/api/spotlight")
    assert spot_resp.status_code == 200
    spot = spot_resp.json()["items"]
    assert len(spot) == 4
    assert any(p["Type"] == "Dog" for p in spot)
    assert any(p["Type"] == "Cat" for p in spot)


def test_find_twin_dog_ood_and_corrupt(client: TestClient) -> None:
    dog_bytes = (RAW_IMAGES / "3422e4906-1.jpg").read_bytes()
    resp = client.post(
        "/api/find-twin",
        files={"file": ("dog.jpg", dog_bytes, "image/jpeg")},
        data={"top_k": "5"},
    )
    assert resp.status_code == 200
    d = resp.json()
    assert d["predicted_species"] == "Dog"
    assert d["is_ood_non_pet"] is False
    assert len(d["matches"]) == 5
    assert d["latency_ms"] < 60.0

    rng = np.random.default_rng(42)
    noise = rng.integers(0, 255, size=(256, 256, 3), dtype=np.uint8)
    buf = io.BytesIO()
    Image.fromarray(noise, mode="RGB").save(buf, format="PNG")
    ood_resp = client.post(
        "/api/find-twin",
        files={"file": ("noise.png", buf.getvalue(), "image/png")},
    )
    assert ood_resp.status_code == 200
    assert ood_resp.json()["is_ood_non_pet"] is True

    bad_resp = client.post(
        "/api/find-twin",
        files={"file": ("bad.jpg", b"not-a-real-image", "image/jpeg")},
    )
    assert bad_resp.status_code == 400


def test_analyze_listing_variants(client: TestClient) -> None:
    dog_bytes = (RAW_IMAGES / "cc8401c02-1.jpg").read_bytes()
    resp_ok = client.post(
        "/api/analyze-listing",
        files={"file": ("fei.jpg", dog_bytes, "image/jpeg")},
        data={
            "Name": "Fei Chai",
            "Type": "1",
            "Age": "48",
            "Breed1": "307",
            "Vaccinated": "2",
            "Dewormed": "2",
            "Sterilized": "2",
            "Health": "2",
            "PhotoAmt": "2",
            "State": "41326",
            "Description": "Gentle 4-year-old mixed breed healing from a minor paw scrape and ready for foster care.",
            "allow_self_pet_id": "cc8401c02",
        },
    )
    assert resp_ok.status_code == 200
    a = resp_ok.json()
    assert a["latency_ms"] < 100.0
    assert len(a["shap_drivers"]) == 6
    assert 0.0 < a["runway"]["p_stay_gt_30"] < 1.0
    assert a["trust_safety"]["status"] == "verified"

    resp_nophoto = client.post(
        "/api/analyze-listing",
        data={
            "Name": "Mochi",
            "Type": "2",
            "Age": "2",
            "Breed1": "266",
            "PhotoAmt": "0",
            "Description": "Playful kitten.",
        },
    )
    assert resp_nophoto.status_code == 200
    np_data = resp_nophoto.json()
    assert np_data["pawpularity"] is None
    assert 0.0 < np_data["runway"]["p_stay_gt_30"] < 1.0

    dup_bytes = (RAW_IMAGES / "3422e4906-1.jpg").read_bytes()
    resp_adv = client.post(
        "/api/analyze-listing",
        files={"file": ("spam.jpg", dup_bytes, "image/jpeg")},
        data={
            "Name": "URGENT",
            "Type": "1",
            "Age": "24",
            "Quantity": "20",
            "Fee": "5000",
            "PhotoAmt": "1",
            "Description": "Urgent cash needed please transfer now.",
        },
    )
    assert resp_adv.status_code == 200
    adv = resp_adv.json()
    assert adv["trust_safety"]["flagged"] is True
    assert adv["trust_safety"]["status"] in ("review", "blocked")


def test_donations_and_ledger(client: TestClient) -> None:
    before = client.get("/api/ledger").json()["ledger"]["total_myr"]
    res = client.post(
        "/api/donations",
        json={
            "pet_id": "3422e4906",
            "pet_name": "Brisco",
            "flow_type": "untilhome_runway",
            "items": ["1 Week Food & Care"],
            "amount_myr": 50.0,
            "donor_name": "Pytest Donor",
            "payment_method": "duitnow_sandbox",
        },
    )
    assert res.status_code == 200
    body = res.json()
    assert body["receipt"]["receipt_id"].startswith("SIM-")
    assert body["ledger"]["total_myr"] == pytest.approx(before + 50.0, abs=0.01)


def test_shelter_erp_roster_update_and_analytics(client: TestClient) -> None:
    roster_resp = client.get("/api/shelter/roster")
    assert roster_resp.status_code == 200
    roster = roster_resp.json()
    assert roster["total_tracked"] >= 18
    assert sum(roster["pipeline_counts"].values()) == roster["total_tracked"]

    target = roster["items"][0]
    pid = target["PetID"]
    patch_resp = client.patch(
        f"/api/shelter/roster/{pid}",
        json={
            "stage": "medical",
            "vaccinated": 1,
            "dewormed": 1,
            "sterilized": 1,
            "health": 1,
            "kennel_zone": "Vet Bay 3",
            "new_note": "Completed full vet readiness clearance.",
            "note_author": "Dr. Nurul H.",
        },
    )
    assert patch_resp.status_code == 200
    updated = patch_resp.json()["animal"]
    assert updated["stage"] == "medical"
    assert updated["kennel_zone"] == "Vet Bay 3"
    assert updated["Vaccinated"] == 1
    assert updated["Sterilized"] == 1
    assert updated["notes"][0]["text"] == "Completed full vet readiness clearance."

    analytics_resp = client.get("/api/shelter/analytics")
    assert analytics_resp.status_code == 200
    an = analytics_resp.json()
    assert len(an["state_funding_gaps"]) == 8
    assert len(an["risk_by_species"]) == 2
    assert len(an["survival_curves"]) == 8
    assert len(an["confounding_chart"]) == 4
    assert len(an["photo_lift_chart"]) == 5
    assert len(an["calibration_points"]) == 4


def test_community_hub_leaderboard_and_duel_antibot(client: TestClient) -> None:
    import time

    hub_resp = client.get("/api/community/hub")
    assert hub_resp.status_code == 200
    hub = hub_resp.json()
    assert len(hub["top_donors"]) >= 5
    assert len(hub["squad_standings"]) == 5
    assert len(hub["almost_funded"]) == 4
    assert len(hub["milestones"]) == 3
    assert hub["combined_impact_myr"] > hub["direct_raised_myr"]

    duel_resp = client.get("/api/community/duel")
    assert duel_resp.status_code == 200
    pair = duel_resp.json()
    assert pair["left"]["PetID"] != pair["right"]["PetID"]
    assert pair["issued_at_ms"] > 0

    now_ms = int(time.time() * 1000)

    # Layer 1 anti-bot honeypot rejection
    bot_honeypot = client.post(
        "/api/community/duel-vote",
        json={
            "winner_pet_id": pair["left"]["PetID"],
            "loser_pet_id": pair["right"]["PetID"],
            "session_id": "test-bot-hp",
            "issued_at_ms": now_ms - 3000,
            "honeypot": "http://spam.invalid",
        },
    )
    assert bot_honeypot.status_code == 400

    # Layer 2 anti-bot timing guard (< 250ms)
    bot_fast = client.post(
        "/api/community/duel-vote",
        json={
            "winner_pet_id": pair["left"]["PetID"],
            "loser_pet_id": pair["right"]["PetID"],
            "session_id": "test-bot-fast",
            "issued_at_ms": now_ms,
            "honeypot": "",
        },
    )
    assert bot_fast.status_code == 429

    # Valid human vote
    human_vote = client.post(
        "/api/community/duel-vote",
        json={
            "winner_pet_id": pair["left"]["PetID"],
            "loser_pet_id": pair["right"]["PetID"],
            "session_id": "test-human-session-1",
            "issued_at_ms": now_ms - 2500,
            "honeypot": "",
        },
    )
    assert human_vote.status_code == 200
    hv = human_vote.json()
    assert hv["anti_bot_status"] == "verified_human"
    assert hv["sponsor_match_myr"] == 1.0
    assert "next_pair" in hv

    # Squad donation + leaderboard update
    don = client.post(
        "/api/donations",
        json={
            "pet_id": "3bbbccce4",
            "pet_name": "Browny",
            "flow_type": "untilhome_runway",
            "items": ["Quick Care Boost"],
            "amount_myr": 500.0,
            "donor_name": "Leaderboard Champion Test",
            "squad": "Penang Paw Patrol",
            "payment_method": "duitnow_sandbox",
        },
    )
    assert don.status_code == 200
    rc = don.json()["receipt"]
    assert rc["squad"] == "Penang Paw Patrol"
    assert rc["donor_rank"] == 1
    assert rc["badge"]["tier"] == "legend"

    hub_after = client.get("/api/community/hub").json()
    assert hub_after["top_donors"][0]["donor_name"] == "Leaderboard Champion Test"
