"""Shared tabular, text, VADER sentiment, and care-budget logic for train & live serving."""

from __future__ import annotations

from typing import Any

import numpy as np
import pandas as pd
from vaderSentiment.vaderSentiment import SentimentIntensityAnalyzer

_ANALYZER = SentimentIntensityAnalyzer()

CAT_COLS = [
    "Type",
    "Breed1",
    "Breed2",
    "Gender",
    "Color1",
    "Color2",
    "Color3",
    "MaturitySize",
    "FurLength",
    "Vaccinated",
    "Dewormed",
    "Sterilized",
    "Health",
    "State",
]

NUM_COLS = ["Age", "Quantity", "Fee", "VideoAmt", "PhotoAmt"]

# Class midpoint shelter durations (days) corresponding to AdoptionSpeed 0..4
SPEED_MIDPOINTS_DAYS = np.array([0.5, 4.0, 19.0, 60.0, 120.0], dtype=float)
SPEED_LOW_DAYS = np.array([0.0, 1.0, 8.0, 31.0, 100.0], dtype=float)
SPEED_HIGH_DAYS = np.array([1.0, 7.0, 30.0, 90.0, 150.0], dtype=float)

# Malaysia shelter care & unmet medical micro-grant benchmarks (MYR, 1 USD = 4.30 MYR)
MYR_PER_USD = 4.30
WEEKLY_CARE_MYR = {1: 50.0, 2: 35.0}  # 1=Dog, 2=Cat


def compute_vader_text_features(descriptions: pd.Series | list[str]) -> pd.DataFrame:
    """Compute local VADER sentiment and lexical stats with zero external API calls."""
    rows: list[tuple[float, float, float, float, int, float]] = []
    for raw in descriptions:
        text = "" if raw is None or (isinstance(raw, float) and np.isnan(raw)) else str(raw).strip()
        if not text:
            rows.append((0.0, 1.0, 0.0, 0.0, 0, 0.0))
            continue
        scores = _ANALYZER.polarity_scores(text)
        excl = text.count("!")
        alpha_chars = [ch for ch in text if ch.isalpha()]
        upper_ratio = (
            sum(1 for ch in alpha_chars if ch.isupper()) / len(alpha_chars)
            if alpha_chars
            else 0.0
        )
        rows.append(
            (
                float(scores["neg"]),
                float(scores["neu"]),
                float(scores["pos"]),
                float(scores["compound"]),
                int(excl),
                float(upper_ratio),
            )
        )
    return pd.DataFrame(
        rows,
        columns=[
            "vader_neg",
            "vader_neu",
            "vader_pos",
            "vader_compound",
            "desc_excl_count",
            "desc_upper_ratio",
        ],
    )


def build_base_tabular_features(df: pd.DataFrame) -> pd.DataFrame:
    """Build deterministic tabular, engineered, and VADER features for train or live row."""
    feats = pd.DataFrame(index=df.index)
    for c in CAT_COLS + NUM_COLS:
        feats[c] = pd.to_numeric(df[c], errors="coerce").fillna(0)

    names = df["Name"].fillna("").astype(str).str.strip()
    descs = df["Description"].fillna("").astype(str).str.strip()

    feats["has_name"] = (names.str.len() > 0).astype(int)
    feats["is_mixed_breed"] = ((feats["Breed2"] > 0) | (feats["Breed1"] == 307)).astype(int)
    feats["is_free"] = (feats["Fee"] == 0).astype(int)
    feats["medical_score"] = (
        (feats["Vaccinated"] == 1).astype(int)
        + (feats["Dewormed"] == 1).astype(int)
        + (feats["Sterilized"] == 1).astype(int)
    )
    feats["desc_char_len"] = descs.str.len()
    feats["desc_word_len"] = descs.str.split().str.len()
    feats["desc_is_missing"] = (feats["desc_char_len"] == 0).astype(int)
    feats["photo_per_pet"] = feats["PhotoAmt"] / np.maximum(feats["Quantity"], 1.0)
    feats["age_log1p"] = np.log1p(np.maximum(feats["Age"], 0.0))
    feats["fee_log1p"] = np.log1p(np.maximum(feats["Fee"], 0.0))

    vader_df = compute_vader_text_features(descs)
    for col in vader_df.columns:
        feats[col] = vader_df[col].to_numpy()
    return feats


def reconcile_probs_with_calibrated_stay30(
    probs: np.ndarray, cal_p_stay30: np.ndarray
) -> np.ndarray:
    """Scale fast-vs-slow class probabilities so p3 + p4 matches calibrated P(Stay > 30d)."""
    probs = np.clip(probs, 1e-6, 1.0)
    probs = probs / probs.sum(axis=1, keepdims=True)
    raw_slow = np.clip(probs[:, 3] + probs[:, 4], 1e-6, 1.0 - 1e-6)
    raw_fast = np.clip(1.0 - raw_slow, 1e-6, 1.0 - 1e-6)

    target_slow = np.clip(cal_p_stay30, 1e-4, 1.0 - 1e-4)
    target_fast = 1.0 - target_slow

    out = probs.copy()
    scale_fast = target_fast / raw_fast
    scale_slow = target_slow / raw_slow
    out[:, :3] *= scale_fast[:, None]
    out[:, 3:] *= scale_slow[:, None]
    return out / out.sum(axis=1, keepdims=True)


def compute_runway_and_budget(
    probs_5: np.ndarray,
    pet_type: int,
    vaccinated: int,
    dewormed: int,
    sterilized: int,
    health: int,
    age_months: float,
) -> dict[str, Any]:
    """Convert calibrated 5-class probabilities and unmet medical flags into runway & care budget."""
    p = np.asarray(probs_5, dtype=float)
    p = p / np.sum(p)

    expected_days = float(np.dot(p, SPEED_MIDPOINTS_DAYS))
    cdf = np.cumsum(p)
    # 25th and 75th percentile bounds from discrete ordinal intervals
    idx_25 = int(np.searchsorted(cdf, 0.25))
    idx_75 = int(np.searchsorted(cdf, 0.75))
    idx_25 = min(max(idx_25, 0), 4)
    idx_75 = min(max(idx_75, 0), 4)
    days_low = float(SPEED_LOW_DAYS[idx_25])
    days_high = float(SPEED_HIGH_DAYS[idx_75])

    weekly_rate = WEEKLY_CARE_MYR.get(int(pet_type), 45.0)
    weeks = expected_days / 7.0
    food_care_myr = round(weeks * weekly_rate, 2)

    grants: list[dict[str, Any]] = []
    if int(dewormed) != 1:
        grants.append(
            {
                "id": "deworming",
                "label": "Deworming & Flea Care",
                "amount_myr": 25.0,
                "amount_usd": round(25.0 / MYR_PER_USD, 2),
                "reason": "Listing is not marked dewormed.",
            }
        )
    if int(vaccinated) != 1:
        grants.append(
            {
                "id": "vaccination",
                "label": "Core Vaccination Booster",
                "amount_myr": 60.0,
                "amount_usd": round(60.0 / MYR_PER_USD, 2),
                "reason": "Listing is not marked vaccinated.",
            }
        )
    if int(sterilized) != 1 and float(age_months) >= 4.0:
        grants.append(
            {
                "id": "sterilization",
                "label": "Spay / Neuter Readiness Grant",
                "amount_myr": 150.0,
                "amount_usd": round(150.0 / MYR_PER_USD, 2),
                "reason": "Adult/juvenile pet (>=4m) not marked sterilized.",
            }
        )
    if int(health) == 2:
        grants.append(
            {
                "id": "minor_vet",
                "label": "Minor Injury Vet Treatment",
                "amount_myr": 120.0,
                "amount_usd": round(120.0 / MYR_PER_USD, 2),
                "reason": "Health status indicates a minor injury.",
            }
        )
    elif int(health) == 3:
        grants.append(
            {
                "id": "serious_vet",
                "label": "Urgent Medical Care Fund",
                "amount_myr": 300.0,
                "amount_usd": round(300.0 / MYR_PER_USD, 2),
                "reason": "Health status indicates a serious injury.",
            }
        )

    medical_total_myr = float(sum(g["amount_myr"] for g in grants))
    total_myr = round(food_care_myr + medical_total_myr, 2)
    total_usd = round(total_myr / MYR_PER_USD, 2)

    return {
        "p_stay_gt_30": float(p[3] + p[4]),
        "p_not_adopted_100d": float(p[4]),
        "expected_days": round(expected_days, 1),
        "days_low": round(days_low, 0),
        "days_high": round(days_high, 0),
        "food_care_myr": food_care_myr,
        "medical_grants": grants,
        "medical_total_myr": medical_total_myr,
        "care_budget_myr": total_myr,
        "care_budget_usd": total_usd,
    }


def extract_trust_safety_meta_vector(df: pd.DataFrame) -> np.ndarray:
    """Build standardized metadata ratio matrix for IsolationForest anomaly detection."""
    age = pd.to_numeric(df["Age"], errors="coerce").fillna(0).to_numpy(dtype=float)
    fee = pd.to_numeric(df["Fee"], errors="coerce").fillna(0).to_numpy(dtype=float)
    qty = np.maximum(pd.to_numeric(df["Quantity"], errors="coerce").fillna(1).to_numpy(dtype=float), 1.0)
    photo = pd.to_numeric(df["PhotoAmt"], errors="coerce").fillna(0).to_numpy(dtype=float)
    video = pd.to_numeric(df["VideoAmt"], errors="coerce").fillna(0).to_numpy(dtype=float)
    dlen = df["Description"].fillna("").astype(str).str.strip().str.len().to_numpy(dtype=float)
    med = (
        (pd.to_numeric(df["Vaccinated"], errors="coerce").fillna(0).to_numpy() == 1).astype(float)
        + (pd.to_numeric(df["Dewormed"], errors="coerce").fillna(0).to_numpy() == 1).astype(float)
        + (pd.to_numeric(df["Sterilized"], errors="coerce").fillna(0).to_numpy() == 1).astype(float)
    )
    fee_per_pet = fee / qty
    photo_per_pet = photo / qty
    return np.column_stack(
        [age, fee, qty, photo, video, dlen, med, fee_per_pet, photo_per_pet]
    ).astype(np.float32)
