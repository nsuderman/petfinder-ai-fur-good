"""SQLite persistence for simulated fundraising, published campaigns, and Shelter Ops ERP roster."""

from __future__ import annotations

import json
import sqlite3
import uuid
from datetime import datetime, timezone
from pathlib import Path
from typing import Any

import pandas as pd

from src.ml.adoption_features import compute_runway_and_budget

ROOT = Path(__file__).resolve().parents[1]
DEFAULT_DB_PATH = ROOT / "data" / "app_ledger.db"
MYR_PER_USD = 4.30

VALID_STAGES = ("intake", "medical", "fundraising", "funded", "adopted")

RESCUE_SQUADS: list[tuple[str, str]] = [
    ("KL Cat Crew", "Kuala Lumpur"),
    ("Selangor Dog Rescue", "Selangor"),
    ("Penang Paw Patrol", "Pulau Pinang"),
    ("Johor Foster Heroes", "Johor"),
    ("Global Fur Allies", "Worldwide"),
]
_VALID_SQUAD_NAMES = {name for name, _ in RESCUE_SQUADS}

SPONSOR_MATCH_POOL_CAP_MYR = 2500.0
WEEKLY_GOAL_MYR = 3500.0
SESSION_MATCH_VOTE_CAP = 15

_SEED_DONATIONS = [
    (
        "sim-seed-001",
        "cc8401c02",
        "Fei Chai",
        "untilhome_runway",
        ["2 Weeks Food & Care", "Spay / Neuter Readiness Grant"],
        250.0,
        "Aina R.",
        "Selangor Dog Rescue",
        "duitnow_sandbox",
        "2026-12-15T09:15:00Z",
    ),
    (
        "sim-seed-002",
        "5842f1ff5",
        "Miko",
        "medical_grant",
        ["Core Vaccination Booster", "Deworming & Flea Care"],
        85.0,
        "Daniel T.",
        "Selangor Dog Rescue",
        "stripe_sandbox",
        "2026-12-15T14:40:00Z",
    ),
    (
        "sim-seed-003",
        "1caa6fcdb",
        "BULAT",
        "rescue_twin_card",
        ["Rescue Twin Keepsake Card + 1 Week Kibble"],
        35.0,
        "Mei Ling W.",
        "KL Cat Crew",
        "duitnow_sandbox",
        "2026-12-16T02:10:00Z",
    ),
    (
        "sim-seed-004",
        "3422e4906",
        "Brisco",
        "untilhome_runway",
        ["1 Week Food & Care"],
        50.0,
        "Harith K.",
        "Penang Paw Patrol",
        "stripe_sandbox",
        "2026-12-16T06:05:00Z",
    ),
]

_SEED_COMMUNITY_DONATIONS = [
    (
        "sim-seed-005",
        "3bbbccce4",
        "Browny",
        "untilhome_runway",
        ["3 Weeks Food & Care", "Deworming & Flea Care"],
        185.0,
        "Aina R.",
        "Selangor Dog Rescue",
        "duitnow_sandbox",
        "2026-12-16T07:10:00Z",
    ),
    (
        "sim-seed-006",
        "3bbbccce4",
        "Browny",
        "untilhome_runway",
        ["3 Weeks Food & Care"],
        150.0,
        "Marcus L.",
        "Selangor Dog Rescue",
        "stripe_sandbox",
        "2026-12-16T07:45:00Z",
    ),
    (
        "sim-seed-007",
        "94b6d93ea",
        "Chloe",
        "untilhome_runway",
        ["4 Weeks Food & Care", "Spay / Neuter Readiness Grant"],
        250.0,
        "Nurul Izzah",
        "Johor Foster Heroes",
        "duitnow_sandbox",
        "2026-12-16T08:05:00Z",
    ),
    (
        "sim-seed-008",
        "01bcfcde8",
        "Coco",
        "untilhome_runway",
        ["4 Weeks Food & Care", "Core Vaccine Booster"],
        220.0,
        "Daniel T.",
        "Selangor Dog Rescue",
        "stripe_sandbox",
        "2026-12-16T08:25:00Z",
    ),
    (
        "sim-seed-009",
        "01bcfcde8",
        "Coco",
        "untilhome_runway",
        ["3 Weeks Food & Care"],
        170.0,
        "Mei Ling W.",
        "KL Cat Crew",
        "duitnow_sandbox",
        "2026-12-16T08:40:00Z",
    ),
    (
        "sim-seed-010",
        "5eacd0a22",
        "Sassy",
        "untilhome_runway",
        ["4 Weeks Food & Care", "Deworming Care"],
        165.0,
        "Priya N.",
        "KL Cat Crew",
        "duitnow_sandbox",
        "2026-12-16T08:50:00Z",
    ),
    (
        "sim-seed-011",
        "5eacd0a22",
        "Sassy",
        "untilhome_runway",
        ["3 Weeks Food & Care"],
        130.0,
        "Jason K.",
        "Penang Paw Patrol",
        "stripe_sandbox",
        "2026-12-16T09:00:00Z",
    ),
    (
        "sim-seed-012",
        "383e5b82e",
        "Bobby",
        "untilhome_runway",
        ["2 Weeks Food & Care", "Vet Skin Check"],
        140.0,
        "Sarah Chen",
        "Global Fur Allies",
        "stripe_sandbox",
        "2026-12-16T09:10:00Z",
    ),
]

_SEED_DUEL_VOTES = [
    ("duel-seed-001", "3bbbccce4", "Browny", "01bcfcde8", "seed-session-1", "seed-ip-1", 1, 1.0, "2026-12-16T07:15:00Z"),
    ("duel-seed-002", "3bbbccce4", "Browny", "383e5b82e", "seed-session-2", "seed-ip-2", 1, 1.0, "2026-12-16T07:25:00Z"),
    ("duel-seed-003", "3bbbccce4", "Browny", "26ceb4ba8", "seed-session-3", "seed-ip-3", 1, 1.0, "2026-12-16T07:35:00Z"),
    ("duel-seed-004", "94b6d93ea", "Chloe", "5eacd0a22", "seed-session-1", "seed-ip-1", 1, 1.0, "2026-12-16T07:50:00Z"),
    ("duel-seed-005", "94b6d93ea", "Chloe", "370fe2afb", "seed-session-2", "seed-ip-2", 1, 1.0, "2026-12-16T08:00:00Z"),
    ("duel-seed-006", "94b6d93ea", "Chloe", "267f0065c", "seed-session-4", "seed-ip-4", 1, 1.0, "2026-12-16T08:10:00Z"),
    ("duel-seed-007", "01bcfcde8", "Coco", "7a5091ca2", "seed-session-3", "seed-ip-3", 1, 1.0, "2026-12-16T08:15:00Z"),
    ("duel-seed-008", "01bcfcde8", "Coco", "ff05d4438", "seed-session-4", "seed-ip-4", 1, 1.0, "2026-12-16T08:20:00Z"),
    ("duel-seed-009", "01bcfcde8", "Coco", "383e5b82e", "seed-session-5", "seed-ip-5", 1, 1.0, "2026-12-16T08:30:00Z"),
    ("duel-seed-010", "5eacd0a22", "Sassy", "370fe2afb", "seed-session-5", "seed-ip-5", 1, 1.0, "2026-12-16T08:42:00Z"),
    ("duel-seed-011", "5eacd0a22", "Sassy", "4fb715361", "seed-session-6", "seed-ip-6", 1, 1.0, "2026-12-16T08:52:00Z"),
    ("duel-seed-012", "383e5b82e", "Bobby", "2f72b9f33", "seed-session-6", "seed-ip-6", 1, 1.0, "2026-12-16T09:02:00Z"),
    ("duel-seed-013", "383e5b82e", "Bobby", "f3778f601", "seed-session-7", "seed-ip-7", 1, 1.0, "2026-12-16T09:06:00Z"),
    ("duel-seed-014", "383e5b82e", "Bobby", "ff05d4438", "seed-session-7", "seed-ip-7", 1, 1.0, "2026-12-16T09:12:00Z"),
]


def compute_donor_badge(total_myr: float) -> dict[str, str]:
    """Return tier badge metadata for a cumulative MYR contribution."""
    if total_myr >= 300.0:
        return {"title": "Shelter Legend", "tier": "legend"}
    if total_myr >= 150.0:
        return {"title": "Vet Guardian", "tier": "guardian"}
    if total_myr >= 50.0:
        return {"title": "Kibble Champion", "tier": "champion"}
    return {"title": "First Bowl Hero", "tier": "starter"}


def _normalize_squad(squad: str | None) -> str:
    clean = (squad or "").strip()
    return clean if clean in _VALID_SQUAD_NAMES else RESCUE_SQUADS[0][0]


def _connect(db_path: Path) -> sqlite3.Connection:
    db_path.parent.mkdir(parents=True, exist_ok=True)
    conn = sqlite3.connect(str(db_path), check_same_thread=False)
    conn.row_factory = sqlite3.Row
    conn.execute("PRAGMA journal_mode=WAL;")
    return conn


def init_db(db_path: Path = DEFAULT_DB_PATH) -> None:
    """Create tables and seed initial simulated demo donations idempotently."""
    with _connect(db_path) as conn:
        conn.execute(
            """
            CREATE TABLE IF NOT EXISTS donations (
                id TEXT PRIMARY KEY,
                pet_id TEXT NOT NULL,
                pet_name TEXT NOT NULL,
                flow_type TEXT NOT NULL,
                items_json TEXT NOT NULL,
                amount_myr REAL NOT NULL,
                amount_usd REAL NOT NULL,
                donor_name TEXT NOT NULL,
                squad TEXT NOT NULL DEFAULT 'KL Cat Crew',
                payment_method TEXT NOT NULL,
                created_at TEXT NOT NULL
            )
            """
        )
        # Migrate legacy donations table if squad column is missing
        cols = {str(r["name"]) for r in conn.execute("PRAGMA table_info(donations)").fetchall()}
        if "squad" not in cols:
            conn.execute("ALTER TABLE donations ADD COLUMN squad TEXT NOT NULL DEFAULT 'KL Cat Crew'")

        conn.execute(
            """
            CREATE TABLE IF NOT EXISTS duel_votes (
                id TEXT PRIMARY KEY,
                winner_pet_id TEXT NOT NULL,
                winner_pet_name TEXT NOT NULL,
                loser_pet_id TEXT NOT NULL,
                session_id TEXT NOT NULL,
                ip_hash TEXT NOT NULL,
                agreed_with_ai INTEGER NOT NULL,
                sponsor_match_myr REAL NOT NULL,
                created_at TEXT NOT NULL
            )
            """
        )
        conn.execute(
            """
            CREATE TABLE IF NOT EXISTS campaigns (
                pet_id TEXT PRIMARY KEY,
                name TEXT NOT NULL,
                pet_type TEXT NOT NULL,
                breed_name TEXT NOT NULL,
                age INTEGER NOT NULL,
                gender TEXT NOT NULL,
                state_name TEXT NOT NULL,
                description TEXT NOT NULL,
                p_stay_gt_30 REAL NOT NULL,
                expected_days REAL NOT NULL,
                days_low REAL NOT NULL,
                days_high REAL NOT NULL,
                care_budget_myr REAL NOT NULL,
                care_budget_usd REAL NOT NULL,
                pawpularity_score REAL NOT NULL,
                vaccinated INTEGER NOT NULL,
                dewormed INTEGER NOT NULL,
                sterilized INTEGER NOT NULL,
                health INTEGER NOT NULL,
                photo_amt INTEGER NOT NULL,
                image_b64_thumb TEXT,
                created_at TEXT NOT NULL
            )
            """
        )
        conn.execute(
            """
            CREATE TABLE IF NOT EXISTS shelter_animals (
                pet_id TEXT PRIMARY KEY,
                name TEXT NOT NULL,
                pet_type TEXT NOT NULL,
                breed_name TEXT NOT NULL,
                age INTEGER NOT NULL,
                gender TEXT NOT NULL,
                state_name TEXT NOT NULL,
                description TEXT NOT NULL,
                stage TEXT NOT NULL,
                kennel_zone TEXT NOT NULL,
                assigned_staff TEXT NOT NULL,
                p_stay_gt_30 REAL NOT NULL,
                expected_days REAL NOT NULL,
                days_low REAL NOT NULL,
                days_high REAL NOT NULL,
                care_budget_myr REAL NOT NULL,
                care_budget_usd REAL NOT NULL,
                pawpularity_score REAL NOT NULL,
                vaccinated INTEGER NOT NULL,
                dewormed INTEGER NOT NULL,
                sterilized INTEGER NOT NULL,
                health INTEGER NOT NULL,
                photo_amt INTEGER NOT NULL,
                notes_json TEXT NOT NULL,
                is_published_campaign INTEGER NOT NULL DEFAULT 0,
                created_at TEXT NOT NULL,
                updated_at TEXT NOT NULL
            )
            """
        )
        cur = conn.execute("SELECT COUNT(*) FROM donations")
        if int(cur.fetchone()[0]) == 0:
            for did, pid, pname, flow, items, amt_myr, donor, squad, method, ts in _SEED_DONATIONS:
                conn.execute(
                    """
                    INSERT INTO donations (
                        id, pet_id, pet_name, flow_type, items_json,
                        amount_myr, amount_usd, donor_name, squad, payment_method, created_at
                    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                    """,
                    (
                        did,
                        pid,
                        pname,
                        flow,
                        json.dumps(items),
                        float(amt_myr),
                        round(float(amt_myr) / MYR_PER_USD, 2),
                        donor,
                        squad,
                        method,
                        ts,
                    ),
                )
        else:
            for did, _, _, _, _, _, _, squad, _, _ in _SEED_DONATIONS:
                conn.execute(
                    "UPDATE donations SET squad = ? WHERE id = ? AND (squad = '' OR squad = 'KL Cat Crew')",
                    (squad, did),
                )

        # Idempotently seed community almost-funded sprint pledges + duel votes
        for did, pid, pname, flow, items, amt_myr, donor, squad, method, ts in _SEED_COMMUNITY_DONATIONS:
            conn.execute(
                """
                INSERT OR IGNORE INTO donations (
                    id, pet_id, pet_name, flow_type, items_json,
                    amount_myr, amount_usd, donor_name, squad, payment_method, created_at
                ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                """,
                (
                    did,
                    pid,
                    pname,
                    flow,
                    json.dumps(items),
                    float(amt_myr),
                    round(float(amt_myr) / MYR_PER_USD, 2),
                    donor,
                    squad,
                    method,
                    ts,
                ),
            )

        for vid, wpid, wpname, lpid, sid, iph, agreed, match_myr, ts in _SEED_DUEL_VOTES:
            conn.execute(
                """
                INSERT OR IGNORE INTO duel_votes (
                    id, winner_pet_id, winner_pet_name, loser_pet_id, session_id,
                    ip_hash, agreed_with_ai, sponsor_match_myr, created_at
                ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
                """,
                (vid, wpid, wpname, lpid, sid, iph, agreed, float(match_myr), ts),
            )
        conn.commit()


def seed_shelter_roster(gallery_cat: pd.DataFrame, db_path: Path = DEFAULT_DB_PATH) -> None:
    """Seed 18 realistic shelter animals across lifecycle stages idempotently."""
    with _connect(db_path) as conn:
        count = int(conn.execute("SELECT COUNT(*) FROM shelter_animals").fetchone()[0])
        if count > 0:
            return

        # Priority animals matching seeded donations + diverse selection across states/species/tiers
        priority_ids = ["cc8401c02", "5842f1ff5", "1caa6fcdb", "3422e4906", "850a43f90", "cf7d3eec0"]
        chosen_rows: list[pd.Series] = []
        seen: set[str] = set()

        for pid in priority_ids:
            sub = gallery_cat[gallery_cat["PetID"] == pid]
            if len(sub) > 0:
                chosen_rows.append(sub.iloc[0])
                seen.add(pid)

        # Fill remaining up to 18 with diverse species & risk tiers
        target_specs = [
            ("Dog", 0.68, 1.0, 4),
            ("Cat", 0.65, 1.0, 3),
            ("Dog", 0.42, 0.65, 3),
            ("Cat", 0.35, 0.65, 2),
        ]
        for sp, lo, hi, take_n in target_specs:
            pool = gallery_cat[
                (gallery_cat["Type"] == sp)
                & (gallery_cat["p_stay_gt_30"] >= lo)
                & (gallery_cat["p_stay_gt_30"] < hi)
                & (~gallery_cat["PetID"].isin(seen))
                & (gallery_cat["Description"].str.len() > 60)
            ].head(take_n)
            for _, r in pool.iterrows():
                chosen_rows.append(r)
                seen.add(str(r["PetID"]))

        while len(chosen_rows) < 18:
            extra = gallery_cat[~gallery_cat["PetID"].isin(seen)].iloc[0]
            chosen_rows.append(extra)
            seen.add(str(extra["PetID"]))

        # Assign 3 intake, 4 medical, 6 fundraising, 3 funded, 2 adopted
        stage_plan = (
            ["fundraising"] * 4  # first 4 include seeded pets
            + ["intake"] * 3
            + ["medical"] * 4
            + ["fundraising"] * 2
            + ["funded"] * 3
            + ["adopted"] * 2
        )
        zones_dog = ["Wing A-02", "Wing A-07", "Yard Foster KL", "Recovery Bay 1", "Kennel B-04"]
        zones_cat = ["Cat Pavilion C1", "Cat Pavilion C4", "Kitten Nursery 2", "Foster Home PJ"]
        staff_pool = ["Dr. Nurul H.", "Jason Lim", "Priya S.", "Farah Azman", "Kevin Tan"]

        now_iso = datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")
        for i, row in enumerate(chosen_rows[:18]):
            stage = stage_plan[i]
            sp = str(row["Type"])
            zone = zones_dog[i % len(zones_dog)] if sp == "Dog" else zones_cat[i % len(zones_cat)]
            staff = staff_pool[i % len(staff_pool)]
            note_text = {
                "intake": "Initial intake scan logged; awaiting full vet checkup and Pawpularity photo update.",
                "medical": "Scheduled for core vaccinations / deworming readiness before active runway launch.",
                "fundraising": "Calibrated runway campaign live on Sponsor Runway; monitoring weekly kibble support.",
                "funded": "Care runway goal met via community micro-sponsorships; preparing adoption showcase.",
                "adopted": "Successfully placed in forever home! Remaining medical grant rolled to shelter pool.",
            }[stage]
            notes = [
                {"ts": "2026-12-15T10:30:00Z", "author": staff, "text": note_text},
            ]
            if i < 4:
                notes.append(
                    {
                        "ts": "2026-12-16T06:30:00Z",
                        "author": "UntilHome Ledger",
                        "text": "Initial community micro-sponsorship pledged and logged.",
                    }
                )

            conn.execute(
                """
                INSERT INTO shelter_animals (
                    pet_id, name, pet_type, breed_name, age, gender, state_name,
                    description, stage, kennel_zone, assigned_staff,
                    p_stay_gt_30, expected_days, days_low, days_high,
                    care_budget_myr, care_budget_usd, pawpularity_score,
                    vaccinated, dewormed, sterilized, health, photo_amt,
                    notes_json, is_published_campaign, created_at, updated_at
                ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, ?, ?)
                """,
                (
                    str(row["PetID"]),
                    str(row["Name"]),
                    sp,
                    str(row["BreedName"]),
                    int(row["Age"]),
                    str(row["Gender"]),
                    str(row["StateName"]),
                    str(row["Description"]),
                    stage,
                    zone,
                    staff,
                    float(row["p_stay_gt_30"]),
                    float(row["expected_days"]),
                    float(row["days_low"]),
                    float(row["days_high"]),
                    float(row["care_budget_myr"]),
                    float(row["care_budget_usd"]),
                    float(row["pawpularity_score"]),
                    int(row["Vaccinated"]),
                    int(row["Dewormed"]),
                    int(row["Sterilized"]),
                    int(row["Health"]),
                    int(row["PhotoAmt"]),
                    json.dumps(notes),
                    now_iso,
                    now_iso,
                ),
            )
        conn.commit()


def list_shelter_roster(
    stage: str = "all",
    species: str = "all",
    search: str = "",
    db_path: Path = DEFAULT_DB_PATH,
) -> dict[str, Any]:
    """Return tracked shelter animals merged with live raised amounts and stage counts."""
    raised_map = get_pet_raised_map(db_path)
    with _connect(db_path) as conn:
        all_rows = conn.execute(
            "SELECT * FROM shelter_animals ORDER BY updated_at DESC, rowid DESC"
        ).fetchall()

    counts = {s: 0 for s in VALID_STAGES}
    total_budget = 0.0
    total_raised = 0.0
    items: list[dict[str, Any]] = []
    q = search.strip().lower()

    for r in all_rows:
        d = dict(r)
        st = str(d["stage"])
        if st in counts:
            counts[st] += 1
        pid = str(d["pet_id"])
        raised = raised_map.get(pid, 0.0)
        total_budget += float(d["care_budget_myr"])
        total_raised += raised

        if stage != "all" and st != stage:
            continue
        if species != "all" and d["pet_type"] != species:
            continue
        if q and q not in f"{d['name']} {d['breed_name']} {d['state_name']} {d['kennel_zone']} {pid}".lower():
            continue

        p30 = float(d["p_stay_gt_30"])
        risk_tier = "urgent" if p30 >= 0.65 else ("moderate" if p30 >= 0.42 else "fast")
        items.append(
            {
                "PetID": pid,
                "Name": d["name"],
                "Type": d["pet_type"],
                "BreedName": d["breed_name"],
                "Age": int(d["age"]),
                "Gender": d["gender"],
                "StateName": d["state_name"],
                "Description": d["description"],
                "stage": st,
                "kennel_zone": d["kennel_zone"],
                "assigned_staff": d["assigned_staff"],
                "p_stay_gt_30": round(p30, 4),
                "expected_days": float(d["expected_days"]),
                "days_low": float(d["days_low"]),
                "days_high": float(d["days_high"]),
                "care_budget_myr": float(d["care_budget_myr"]),
                "care_budget_usd": float(d["care_budget_usd"]),
                "pawpularity_score": round(float(d["pawpularity_score"]), 1),
                "Vaccinated": int(d["vaccinated"]),
                "Dewormed": int(d["dewormed"]),
                "Sterilized": int(d["sterilized"]),
                "Health": int(d["health"]),
                "PhotoAmt": int(d["photo_amt"]),
                "risk_tier": risk_tier,
                "raised_myr": raised,
                "raised_usd": round(raised / MYR_PER_USD, 2),
                "notes": json.loads(d["notes_json"]),
                "is_published_campaign": bool(d["is_published_campaign"]),
                "updated_at": d["updated_at"],
            }
        )

    return {
        "items": items,
        "pipeline_counts": counts,
        "total_tracked": sum(counts.values()),
        "total_budget_myr": round(total_budget, 2),
        "total_raised_myr": round(total_raised, 2),
    }


def update_shelter_animal(
    pet_id: str,
    updates: dict[str, Any],
    db_path: Path = DEFAULT_DB_PATH,
) -> dict[str, Any] | None:
    """Update lifecycle stage, kennel, staff, medical flags (recalculating care budget), and notes."""
    with _connect(db_path) as conn:
        row = conn.execute("SELECT * FROM shelter_animals WHERE pet_id = ?", (pet_id,)).fetchone()
        if not row:
            return None
        cur = dict(row)

        stage = updates.get("stage") or cur["stage"]
        kennel = updates.get("kennel_zone") or cur["kennel_zone"]
        staff = updates.get("assigned_staff") or cur["assigned_staff"]
        vac = int(updates["vaccinated"]) if updates.get("vaccinated") is not None else int(cur["vaccinated"])
        dew = int(updates["dewormed"]) if updates.get("dewormed") is not None else int(cur["dewormed"])
        ste = int(updates["sterilized"]) if updates.get("sterilized") is not None else int(cur["sterilized"])
        hlt = int(updates["health"]) if updates.get("health") is not None else int(cur["health"])

        # Recalculate care budget cleanly when medical flags change
        p30 = float(cur["p_stay_gt_30"])
        p_fast_rem = max(0.01, 1.0 - p30)
        probs = [0.05 * p_fast_rem, 0.35 * p_fast_rem, 0.60 * p_fast_rem, 0.55 * p30, 0.45 * p30]
        rb = compute_runway_and_budget(
            probs,
            pet_type=1 if cur["pet_type"] == "Dog" else 2,
            vaccinated=vac,
            dewormed=dew,
            sterilized=ste,
            health=hlt,
            age_months=float(cur["age"]),
        )
        # Keep food_care component anchored to stored expected_days so budget only shifts by unmet medical deltas
        weekly_rate = 50.0 if cur["pet_type"] == "Dog" else 35.0
        food_myr = round((float(cur["expected_days"]) / 7.0) * weekly_rate, 2)
        new_budget_myr = round(food_myr + rb["medical_total_myr"], 2)
        new_budget_usd = round(new_budget_myr / MYR_PER_USD, 2)

        notes = json.loads(cur["notes_json"])
        now_iso = datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")
        if updates.get("new_note") and str(updates["new_note"]).strip():
            notes.insert(
                0,
                {
                    "ts": now_iso,
                    "author": str(updates.get("note_author") or "Shelter Staff").strip()[:64],
                    "text": str(updates["new_note"]).strip()[:500],
                },
            )

        conn.execute(
            """
            UPDATE shelter_animals
            SET stage = ?, kennel_zone = ?, assigned_staff = ?,
                vaccinated = ?, dewormed = ?, sterilized = ?, health = ?,
                care_budget_myr = ?, care_budget_usd = ?, notes_json = ?, updated_at = ?
            WHERE pet_id = ?
            """,
            (
                stage,
                kennel,
                staff,
                vac,
                dew,
                ste,
                hlt,
                new_budget_myr,
                new_budget_usd,
                json.dumps(notes),
                now_iso,
                pet_id,
            ),
        )
        conn.commit()

    roster = list_shelter_roster(db_path=db_path)
    for item in roster["items"]:
        if item["PetID"] == pet_id:
            return item
    return None


def record_donation(
    pet_id: str,
    pet_name: str,
    flow_type: str,
    items: list[str],
    amount_myr: float,
    donor_name: str,
    payment_method: str,
    squad: str = "KL Cat Crew",
    db_path: Path = DEFAULT_DB_PATH,
) -> dict[str, Any]:
    """Insert a simulated donation and return receipt, donor rank/badge, match bonus, and updated totals."""
    receipt_id = f"SIM-{uuid.uuid4().hex[:8].upper()}"
    amt = round(float(amount_myr), 2)
    amount_usd = round(amt / MYR_PER_USD, 2)
    now_iso = datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")
    clean_donor = (donor_name or "Kind Pet Lover").strip()[:80] or "Kind Pet Lover"
    clean_squad = _normalize_squad(squad)

    with _connect(db_path) as conn:
        prior_direct = float(
            conn.execute("SELECT COALESCE(SUM(amount_myr), 0.0) AS s FROM donations").fetchone()["s"]
        )
        prior_duel = float(
            conn.execute("SELECT COALESCE(SUM(sponsor_match_myr), 0.0) AS s FROM duel_votes").fetchone()["s"]
        )
        pool_rem = max(0.0, SPONSOR_MATCH_POOL_CAP_MYR - prior_direct - prior_duel)
        sponsor_match_myr = round(min(amt, pool_rem), 2)

        conn.execute(
            """
            INSERT INTO donations (
                id, pet_id, pet_name, flow_type, items_json,
                amount_myr, amount_usd, donor_name, squad, payment_method, created_at
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
            """,
            (
                receipt_id,
                pet_id,
                pet_name,
                flow_type,
                json.dumps(items),
                amt,
                amount_usd,
                clean_donor,
                clean_squad,
                payment_method,
                now_iso,
            ),
        )
        don_row = conn.execute(
            "SELECT COALESCE(SUM(amount_myr), 0.0) AS raised FROM donations WHERE pet_id = ?",
            (pet_id,),
        ).fetchone()
        duel_row = conn.execute(
            "SELECT COALESCE(SUM(sponsor_match_myr), 0.0) AS m FROM duel_votes WHERE winner_pet_id = ?",
            (pet_id,),
        ).fetchone()
        pet_raised = float(don_row["raised"] if don_row else amt) + float(duel_row["m"] if duel_row else 0.0)

        # Compute live leaderboard rank & cumulative donor badge
        leaders = conn.execute(
            """
            SELECT donor_name, COALESCE(SUM(amount_myr), 0.0) AS total_myr
            FROM donations
            GROUP BY donor_name
            ORDER BY total_myr DESC, MAX(rowid) DESC
            """
        ).fetchall()
        donor_total_myr = amt
        donor_rank = len(leaders)
        for idx, ldr in enumerate(leaders, start=1):
            if str(ldr["donor_name"]) == clean_donor:
                donor_total_myr = round(float(ldr["total_myr"]), 2)
                donor_rank = idx
                break

        # Auto-advance shelter animal stage to 'funded' if care budget met
        sa = conn.execute(
            "SELECT care_budget_myr, stage FROM shelter_animals WHERE pet_id = ?", (pet_id,)
        ).fetchone()
        if sa and pet_raised >= float(sa["care_budget_myr"]) and sa["stage"] in ("intake", "medical", "fundraising"):
            conn.execute(
                "UPDATE shelter_animals SET stage = 'funded', updated_at = ? WHERE pet_id = ?",
                (now_iso, pet_id),
            )
        conn.commit()

    return {
        "receipt_id": receipt_id,
        "pet_id": pet_id,
        "pet_name": pet_name,
        "flow_type": flow_type,
        "items": items,
        "amount_myr": amt,
        "amount_usd": amount_usd,
        "donor_name": clean_donor,
        "squad": clean_squad,
        "donor_total_myr": donor_total_myr,
        "donor_rank": donor_rank,
        "badge": compute_donor_badge(donor_total_myr),
        "sponsor_match_myr": sponsor_match_myr,
        "total_impact_myr": round(amt + sponsor_match_myr, 2),
        "payment_method": payment_method,
        "created_at": now_iso,
        "pet_raised_myr": round(pet_raised, 2),
        "pet_raised_usd": round(pet_raised / MYR_PER_USD, 2),
        "simulated_sandbox": True,
    }


def get_pet_raised_map(db_path: Path = DEFAULT_DB_PATH) -> dict[str, float]:
    """Return mapping of pet_id -> total simulated MYR raised (donations + verified duel match)."""
    totals: dict[str, float] = {}
    with _connect(db_path) as conn:
        for r in conn.execute(
            "SELECT pet_id, COALESCE(SUM(amount_myr), 0.0) AS total_myr FROM donations GROUP BY pet_id"
        ).fetchall():
            totals[str(r["pet_id"])] = float(r["total_myr"])
        for r in conn.execute(
            "SELECT winner_pet_id, COALESCE(SUM(sponsor_match_myr), 0.0) AS match_myr FROM duel_votes GROUP BY winner_pet_id"
        ).fetchall():
            pid = str(r["winner_pet_id"])
            totals[pid] = totals.get(pid, 0.0) + float(r["match_myr"])
    return {k: round(v, 2) for k, v in totals.items()}


def get_ledger_summary(db_path: Path = DEFAULT_DB_PATH) -> dict[str, Any]:
    """Return global simulated fundraising totals and recent 25 transactions."""
    with _connect(db_path) as conn:
        agg = conn.execute(
            """
            SELECT
                COUNT(*) AS tx_count,
                COUNT(DISTINCT pet_id) AS pets_supported,
                COALESCE(SUM(amount_myr), 0.0) AS total_myr,
                COALESCE(SUM(amount_usd), 0.0) AS total_usd
            FROM donations
            """
        ).fetchone()
        recent_rows = conn.execute(
            """
            SELECT id, pet_id, pet_name, flow_type, items_json,
                   amount_myr, amount_usd, donor_name, squad, payment_method, created_at
            FROM donations
            ORDER BY created_at DESC, rowid DESC
            LIMIT 25
            """
        ).fetchall()

    recent = [
        {
            "id": r["id"],
            "pet_id": r["pet_id"],
            "pet_name": r["pet_name"],
            "flow_type": r["flow_type"],
            "items": json.loads(r["items_json"]),
            "amount_myr": round(float(r["amount_myr"]), 2),
            "amount_usd": round(float(r["amount_usd"]), 2),
            "donor_name": r["donor_name"],
            "squad": r["squad"],
            "payment_method": r["payment_method"],
            "created_at": r["created_at"],
        }
        for r in recent_rows
    ]

    return {
        "tx_count": int(agg["tx_count"]) if agg else 0,
        "pets_supported": int(agg["pets_supported"]) if agg else 0,
        "total_myr": round(float(agg["total_myr"]), 2) if agg else 0.0,
        "total_usd": round(float(agg["total_usd"]), 2) if agg else 0.0,
        "recent_donations": recent,
        "simulated_sandbox": True,
    }


def record_duel_vote(
    winner_pet_id: str,
    winner_pet_name: str,
    loser_pet_id: str,
    session_id: str,
    ip_hash: str,
    agreed_with_ai: bool,
    db_path: Path = DEFAULT_DB_PATH,
) -> dict[str, Any]:
    """Persist a verified Vote-to-Feed micro-action and unlock RM 1.00 from the Sponsor Match Pool."""
    vote_id = f"DUEL-{uuid.uuid4().hex[:8].upper()}"
    now_iso = datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")
    clean_session = (session_id or "anon-session").strip()[:80]

    with _connect(db_path) as conn:
        prior_votes = int(
            conn.execute(
                "SELECT COUNT(*) FROM duel_votes WHERE session_id = ? AND sponsor_match_myr > 0",
                (clean_session,),
            ).fetchone()[0]
        )
        direct_sum = float(
            conn.execute("SELECT COALESCE(SUM(amount_myr), 0.0) FROM donations").fetchone()[0]
        )
        duel_sum = float(
            conn.execute("SELECT COALESCE(SUM(sponsor_match_myr), 0.0) FROM duel_votes").fetchone()[0]
        )
        pool_rem = max(0.0, SPONSOR_MATCH_POOL_CAP_MYR - direct_sum - duel_sum)
        sponsor_match_myr = 1.0 if (prior_votes < SESSION_MATCH_VOTE_CAP and pool_rem >= 1.0) else 0.0

        conn.execute(
            """
            INSERT INTO duel_votes (
                id, winner_pet_id, winner_pet_name, loser_pet_id, session_id,
                ip_hash, agreed_with_ai, sponsor_match_myr, created_at
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
            """,
            (
                vote_id,
                winner_pet_id,
                winner_pet_name,
                loser_pet_id,
                clean_session,
                ip_hash,
                1 if agreed_with_ai else 0,
                sponsor_match_myr,
                now_iso,
            ),
        )
        agg = conn.execute(
            "SELECT COUNT(*) AS cnt, COALESCE(SUM(sponsor_match_myr), 0.0) AS tot FROM duel_votes"
        ).fetchone()
        session_used = int(
            conn.execute(
                "SELECT COUNT(*) FROM duel_votes WHERE session_id = ? AND sponsor_match_myr > 0",
                (clean_session,),
            ).fetchone()[0]
        )
        don_row = conn.execute(
            "SELECT COALESCE(SUM(amount_myr), 0.0) AS raised FROM donations WHERE pet_id = ?",
            (winner_pet_id,),
        ).fetchone()
        duel_row = conn.execute(
            "SELECT COALESCE(SUM(sponsor_match_myr), 0.0) AS m FROM duel_votes WHERE winner_pet_id = ?",
            (winner_pet_id,),
        ).fetchone()
        pet_raised = float(don_row["raised"] if don_row else 0.0) + float(duel_row["m"] if duel_row else 0.0)
        conn.commit()

    return {
        "vote_id": vote_id,
        "sponsor_match_myr": round(sponsor_match_myr, 2),
        "session_votes_used": session_used,
        "session_votes_cap": SESSION_MATCH_VOTE_CAP,
        "duel_total_votes": int(agg["cnt"]) if agg else 1,
        "duel_total_match_myr": round(float(agg["tot"]), 2) if agg else sponsor_match_myr,
        "pet_raised_myr": round(pet_raised, 2),
    }


def _build_unmet_needs(row: pd.Series) -> list[str]:
    needs: list[str] = []
    if int(row["Vaccinated"]) != 1:
        needs.append("Core Vaccine")
    if int(row["Dewormed"]) != 1:
        needs.append("Deworming")
    if int(row["Sterilized"]) != 1 and int(row["Age"]) >= 4:
        needs.append("Spay / Neuter")
    if int(row["Health"]) >= 2:
        needs.append("Vet Care")
    return needs


def get_community_hub(gallery_cat: pd.DataFrame, db_path: Path = DEFAULT_DB_PATH) -> dict[str, Any]:
    """Return leaderboard, squad standings, 2x sponsor match progress, activity feed, and almost-funded sprints."""
    raised_map = get_pet_raised_map(db_path)

    with _connect(db_path) as conn:
        direct_row = conn.execute(
            "SELECT COALESCE(SUM(amount_myr), 0.0) AS total_myr, COUNT(*) AS tx_cnt FROM donations"
        ).fetchone()
        duel_row = conn.execute(
            "SELECT COUNT(*) AS votes, COALESCE(SUM(sponsor_match_myr), 0.0) AS match_myr FROM duel_votes"
        ).fetchone()
        donor_rows = conn.execute(
            """
            SELECT
                donor_name,
                MAX(squad) AS squad,
                COALESCE(SUM(amount_myr), 0.0) AS total_myr,
                COUNT(*) AS gifts_count,
                COUNT(DISTINCT pet_id) AS pets_helped
            FROM donations
            GROUP BY donor_name
            ORDER BY total_myr DESC, MAX(rowid) DESC
            LIMIT 10
            """
        ).fetchall()
        squad_rows = conn.execute(
            """
            SELECT
                squad,
                COALESCE(SUM(amount_myr), 0.0) AS total_myr,
                COUNT(DISTINCT donor_name) AS donor_count,
                COUNT(*) AS gifts_count
            FROM donations
            GROUP BY squad
            """
        ).fetchall()
        recent_don = conn.execute(
            """
            SELECT id, pet_id, pet_name, donor_name, squad, amount_myr, items_json, created_at
            FROM donations
            ORDER BY created_at DESC, rowid DESC
            LIMIT 8
            """
        ).fetchall()
        recent_duel = conn.execute(
            """
            SELECT id, winner_pet_id, winner_pet_name, sponsor_match_myr, agreed_with_ai, created_at
            FROM duel_votes
            ORDER BY created_at DESC, rowid DESC
            LIMIT 6
            """
        ).fetchall()

    direct_raised = round(float(direct_row["total_myr"]) if direct_row else 0.0, 2)
    duel_total_votes = int(duel_row["votes"]) if duel_row else 0
    duel_match_myr = round(float(duel_row["match_myr"]) if duel_row else 0.0, 2)
    sponsor_match_unlocked = round(min(SPONSOR_MATCH_POOL_CAP_MYR, direct_raised + duel_match_myr), 2)
    combined_impact = round(direct_raised + sponsor_match_unlocked, 2)
    meals_funded = int(round(combined_impact / 4.5))

    top_donors = []
    for idx, r in enumerate(donor_rows, start=1):
        tot = round(float(r["total_myr"]), 2)
        top_donors.append(
            {
                "rank": idx,
                "donor_name": str(r["donor_name"]),
                "squad": _normalize_squad(r["squad"]),
                "total_myr": tot,
                "total_usd": round(tot / MYR_PER_USD, 2),
                "gifts_count": int(r["gifts_count"]),
                "pets_helped": int(r["pets_helped"]),
                "badge": compute_donor_badge(tot),
            }
        )

    squad_by_name = {str(r["squad"]): dict(r) for r in squad_rows}
    squad_list = []
    for name, region in RESCUE_SQUADS:
        row = squad_by_name.get(name)
        tot = round(float(row["total_myr"]), 2) if row else 0.0
        squad_list.append(
            {
                "squad": name,
                "region": region,
                "total_myr": tot,
                "total_usd": round(tot / MYR_PER_USD, 2),
                "donor_count": int(row["donor_count"]) if row else 0,
                "gifts_count": int(row["gifts_count"]) if row else 0,
            }
        )
    squad_list.sort(key=lambda s: (-s["total_myr"], -s["gifts_count"], s["squad"]))
    for idx, sq in enumerate(squad_list, start=1):
        sq["rank"] = idx

    merged_events: list[dict[str, Any]] = []
    for r in recent_don:
        items = json.loads(r["items_json"])
        merged_events.append(
            {
                "id": str(r["id"]),
                "kind": "donation",
                "actor": str(r["donor_name"]),
                "squad": _normalize_squad(r["squad"]),
                "pet_id": str(r["pet_id"]),
                "pet_name": str(r["pet_name"]),
                "detail": items[0] if items else "Care Runway Gift",
                "amount_myr": round(float(r["amount_myr"]), 2),
                "created_at": str(r["created_at"]),
            }
        )
    for r in recent_duel:
        merged_events.append(
            {
                "id": str(r["id"]),
                "kind": "duel_match",
                "actor": "Verified Voter",
                "squad": "Sponsor Match Pool",
                "pet_id": str(r["winner_pet_id"]),
                "pet_name": str(r["winner_pet_name"]),
                "detail": "Photo Duel Match Unlock" + (" (Matched AI)" if int(r["agreed_with_ai"]) == 1 else ""),
                "amount_myr": round(float(r["sponsor_match_myr"]), 2),
                "created_at": str(r["created_at"]),
            }
        )
    merged_events.sort(key=lambda ev: ev["created_at"], reverse=True)

    # Almost-funded sprints (0.40 <= pct < 0.99 first, then top photogenic fallback)
    df = gallery_cat
    sprint_candidates: list[dict[str, Any]] = []
    near_ids = [pid for pid, amt in raised_map.items() if amt > 0]
    if near_ids:
        sub = df[df["PetID"].isin(near_ids)]
        for _, row in sub.iterrows():
            pid = str(row["PetID"])
            budget = float(row["care_budget_myr"])
            raised = raised_map.get(pid, 0.0)
            ratio = raised / max(budget, 1.0)
            if 0.35 <= ratio < 0.995:
                sprint_candidates.append(
                    {
                        "PetID": pid,
                        "Name": str(row["Name"]),
                        "Type": str(row["Type"]),
                        "BreedName": str(row["BreedName"]),
                        "Age": int(row["Age"]),
                        "StateName": str(row["StateName"]),
                        "Description": str(row["Description"]),
                        "care_budget_myr": round(budget, 2),
                        "care_budget_usd": round(budget / MYR_PER_USD, 2),
                        "raised_myr": round(raised, 2),
                        "raised_usd": round(raised / MYR_PER_USD, 2),
                        "remaining_myr": round(max(5.0, budget - raised), 2),
                        "pct_funded": min(99, int(round(ratio * 100))),
                        "p_stay_gt_30": round(float(row["p_stay_gt_30"]), 4),
                        "pawpularity_score": round(float(row["pawpularity_score"]), 1),
                        "days_low": float(row["days_low"]),
                        "days_high": float(row["days_high"]),
                        "unmet_needs": _build_unmet_needs(row),
                    }
                )
    sprint_candidates.sort(key=lambda x: (-x["pct_funded"], x["remaining_myr"]))
    almost_funded = sprint_candidates[:4]

    if len(almost_funded) < 4:
        seen_pids = {p["PetID"] for p in almost_funded}
        fallback_df = df[
            (~df["PetID"].isin(seen_pids))
            & (df["p_stay_gt_30"] >= 0.60)
            & (df["pawpularity_score"] >= 45.0)
            & (df["PhotoAmt"] >= 2)
            & (df["Name"].str.len().between(3, 20))
            & (
                ~df["Name"].str.contains(
                    "No |Unnamed|Friend #|30 Cats|Stray|To Be Named|TBA|TBC|Adopt|Please|Urgent|Rescued|Found|Puppy|Kitten|No Name|Unknown|Male|Female",
                    case=False,
                    na=False,
                )
            )
        ].sort_values(by="impact_score", ascending=False)
        for _, row in fallback_df.head(4 - len(almost_funded)).iterrows():
            pid = str(row["PetID"])
            budget = float(row["care_budget_myr"])
            raised = raised_map.get(pid, 0.0)
            ratio = raised / max(budget, 1.0)
            almost_funded.append(
                {
                    "PetID": pid,
                    "Name": str(row["Name"]),
                    "Type": str(row["Type"]),
                    "BreedName": str(row["BreedName"]),
                    "Age": int(row["Age"]),
                    "StateName": str(row["StateName"]),
                    "Description": str(row["Description"]),
                    "care_budget_myr": round(budget, 2),
                    "care_budget_usd": round(budget / MYR_PER_USD, 2),
                    "raised_myr": round(raised, 2),
                    "raised_usd": round(raised / MYR_PER_USD, 2),
                    "remaining_myr": round(max(5.0, budget - raised), 2),
                    "pct_funded": min(99, int(round(ratio * 100))),
                    "p_stay_gt_30": round(float(row["p_stay_gt_30"]), 4),
                    "pawpularity_score": round(float(row["pawpularity_score"]), 1),
                    "days_low": float(row["days_low"]),
                    "days_high": float(row["days_high"]),
                    "unmet_needs": _build_unmet_needs(row),
                }
            )

    milestones = [
        {
            "id": "m_250_bowls",
            "label": "250 Bowls & Kibble Weeks",
            "target_myr": 1000.0,
            "reached": combined_impact >= 1000.0,
        },
        {
            "id": "m_vet_grants",
            "label": "15 Vet Readiness Grants",
            "target_myr": 2500.0,
            "reached": combined_impact >= 2500.0,
        },
        {
            "id": "m_bonus_pool",
            "label": "Full Weekly Shelter Goal",
            "target_myr": WEEKLY_GOAL_MYR,
            "reached": combined_impact >= WEEKLY_GOAL_MYR,
        },
    ]

    return {
        "direct_raised_myr": direct_raised,
        "direct_raised_usd": round(direct_raised / MYR_PER_USD, 2),
        "duel_total_votes": duel_total_votes,
        "duel_match_myr": duel_match_myr,
        "sponsor_match_unlocked_myr": sponsor_match_unlocked,
        "sponsor_match_cap_myr": SPONSOR_MATCH_POOL_CAP_MYR,
        "weekly_goal_myr": WEEKLY_GOAL_MYR,
        "combined_impact_myr": combined_impact,
        "combined_impact_usd": round(combined_impact / MYR_PER_USD, 2),
        "meals_funded": meals_funded,
        "top_donors": top_donors,
        "squad_standings": squad_list,
        "recent_activity": merged_events[:10],
        "almost_funded": almost_funded,
        "milestones": milestones,
        "squads": [{"name": n, "region": rg} for n, rg in RESCUE_SQUADS],
    }


def save_campaign(payload: dict[str, Any], db_path: Path = DEFAULT_DB_PATH) -> dict[str, Any]:
    """Persist a user-analyzed rescuer listing to both Donor Runway and Shelter ERP Roster."""
    pet_id = f"camp-{uuid.uuid4().hex[:8]}"
    now_iso = datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")
    with _connect(db_path) as conn:
        conn.execute(
            """
            INSERT INTO campaigns (
                pet_id, name, pet_type, breed_name, age, gender, state_name,
                description, p_stay_gt_30, expected_days, days_low, days_high,
                care_budget_myr, care_budget_usd, pawpularity_score,
                vaccinated, dewormed, sterilized, health, photo_amt,
                image_b64_thumb, created_at
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
            """,
            (
                pet_id,
                payload["name"],
                payload["pet_type"],
                payload["breed_name"],
                int(payload["age"]),
                payload["gender"],
                payload["state_name"],
                payload["description"][:400],
                float(payload["p_stay_gt_30"]),
                float(payload["expected_days"]),
                float(payload["days_low"]),
                float(payload["days_high"]),
                float(payload["care_budget_myr"]),
                float(payload["care_budget_usd"]),
                float(payload["pawpularity_score"]),
                int(payload["vaccinated"]),
                int(payload["dewormed"]),
                int(payload["sterilized"]),
                int(payload["health"]),
                int(payload["photo_amt"]),
                payload.get("image_b64_thumb"),
                now_iso,
            ),
        )
        init_notes = [
            {
                "ts": now_iso,
                "author": "Smart Intake AI",
                "text": f"Published from Intake Studio (Est. {payload['days_low']:.0f}–{payload['days_high']:.0f}d wait, target RM {payload['care_budget_myr']:.2f}).",
            }
        ]
        conn.execute(
            """
            INSERT INTO shelter_animals (
                pet_id, name, pet_type, breed_name, age, gender, state_name,
                description, stage, kennel_zone, assigned_staff,
                p_stay_gt_30, expected_days, days_low, days_high,
                care_budget_myr, care_budget_usd, pawpularity_score,
                vaccinated, dewormed, sterilized, health, photo_amt,
                notes_json, is_published_campaign, created_at, updated_at
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'fundraising', 'New Intake', 'Intake Coordinator',
                      ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1, ?, ?)
            """,
            (
                pet_id,
                payload["name"],
                payload["pet_type"],
                payload["breed_name"],
                int(payload["age"]),
                payload["gender"],
                payload["state_name"],
                payload["description"][:400],
                float(payload["p_stay_gt_30"]),
                float(payload["expected_days"]),
                float(payload["days_low"]),
                float(payload["days_high"]),
                float(payload["care_budget_myr"]),
                float(payload["care_budget_usd"]),
                float(payload["pawpularity_score"]),
                int(payload["vaccinated"]),
                int(payload["dewormed"]),
                int(payload["sterilized"]),
                int(payload["health"]),
                int(payload["photo_amt"]),
                json.dumps(init_notes),
                now_iso,
                now_iso,
            ),
        )
        conn.commit()
    return {"pet_id": pet_id, "created_at": now_iso}


def list_published_campaigns(db_path: Path = DEFAULT_DB_PATH) -> list[dict[str, Any]]:
    """Return all user-published campaigns newest-first."""
    with _connect(db_path) as conn:
        rows = conn.execute("SELECT * FROM campaigns ORDER BY created_at DESC, rowid DESC").fetchall()
    return [dict(r) for r in rows]


def get_campaign_image_b64(pet_id: str, db_path: Path = DEFAULT_DB_PATH) -> str | None:
    """Fetch stored base64 thumbnail for a published campaign if present."""
    with _connect(db_path) as conn:
        row = conn.execute("SELECT image_b64_thumb FROM campaigns WHERE pet_id = ?", (pet_id,)).fetchone()
    return str(row["image_b64_thumb"]) if row and row["image_b64_thumb"] else None
