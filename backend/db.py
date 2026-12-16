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

_SEED_DONATIONS = [
    (
        "sim-seed-001",
        "cc8401c02",
        "Fei Chai",
        "untilhome_runway",
        ["2 Weeks Food & Care", "Spay / Neuter Readiness Grant"],
        250.0,
        "Aina R.",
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
        "stripe_sandbox",
        "2026-12-16T06:05:00Z",
    ),
]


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
                payment_method TEXT NOT NULL,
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
            for did, pid, pname, flow, items, amt_myr, donor, method, ts in _SEED_DONATIONS:
                conn.execute(
                    """
                    INSERT INTO donations (
                        id, pet_id, pet_name, flow_type, items_json,
                        amount_myr, amount_usd, donor_name, payment_method, created_at
                    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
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
                        method,
                        ts,
                    ),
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
    db_path: Path = DEFAULT_DB_PATH,
) -> dict[str, Any]:
    """Insert a simulated donation and return receipt + updated pet raised amount."""
    receipt_id = f"SIM-{uuid.uuid4().hex[:8].upper()}"
    amount_usd = round(float(amount_myr) / MYR_PER_USD, 2)
    now_iso = datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")
    clean_donor = (donor_name or "Kind Pet Lover").strip()[:80] or "Kind Pet Lover"

    with _connect(db_path) as conn:
        conn.execute(
            """
            INSERT INTO donations (
                id, pet_id, pet_name, flow_type, items_json,
                amount_myr, amount_usd, donor_name, payment_method, created_at
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
            """,
            (
                receipt_id,
                pet_id,
                pet_name,
                flow_type,
                json.dumps(items),
                round(float(amount_myr), 2),
                amount_usd,
                clean_donor,
                payment_method,
                now_iso,
            ),
        )
        row = conn.execute(
            "SELECT COALESCE(SUM(amount_myr), 0.0) AS raised FROM donations WHERE pet_id = ?",
            (pet_id,),
        ).fetchone()
        pet_raised = float(row["raised"]) if row else float(amount_myr)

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
        "amount_myr": round(float(amount_myr), 2),
        "amount_usd": amount_usd,
        "donor_name": clean_donor,
        "payment_method": payment_method,
        "created_at": now_iso,
        "pet_raised_myr": round(pet_raised, 2),
        "pet_raised_usd": round(pet_raised / MYR_PER_USD, 2),
        "simulated_sandbox": True,
    }


def get_pet_raised_map(db_path: Path = DEFAULT_DB_PATH) -> dict[str, float]:
    """Return mapping of pet_id -> total simulated MYR raised."""
    with _connect(db_path) as conn:
        rows = conn.execute(
            "SELECT pet_id, COALESCE(SUM(amount_myr), 0.0) AS total_myr FROM donations GROUP BY pet_id"
        ).fetchall()
    return {str(r["pet_id"]): round(float(r["total_myr"]), 2) for r in rows}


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
                   amount_myr, amount_usd, donor_name, payment_method, created_at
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
