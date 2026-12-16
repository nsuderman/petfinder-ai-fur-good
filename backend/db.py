"""SQLite persistence for simulated fundraising donations and published shelter campaigns."""

from __future__ import annotations

import json
import sqlite3
import uuid
from datetime import datetime, timezone
from pathlib import Path
from typing import Any

ROOT = Path(__file__).resolve().parents[1]
DEFAULT_DB_PATH = ROOT / "data" / "app_ledger.db"
MYR_PER_USD = 4.30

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
        cur = conn.execute("SELECT COUNT(*) FROM donations")
        count = int(cur.fetchone()[0])
        if count == 0:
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

    recent = []
    for r in recent_rows:
        recent.append(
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
        )

    return {
        "tx_count": int(agg["tx_count"]) if agg else 0,
        "pets_supported": int(agg["pets_supported"]) if agg else 0,
        "total_myr": round(float(agg["total_myr"]), 2) if agg else 0.0,
        "total_usd": round(float(agg["total_usd"]), 2) if agg else 0.0,
        "recent_donations": recent,
        "simulated_sandbox": True,
    }


def save_campaign(payload: dict[str, Any], db_path: Path = DEFAULT_DB_PATH) -> dict[str, Any]:
    """Persist a user-analyzed rescuer listing as a live campaign on the Sponsor Runway."""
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
