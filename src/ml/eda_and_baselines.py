"""Phase 1: Reproducible EDA, leakage-free CV folds, confounding audit, and progressive baselines."""

from __future__ import annotations

import json
import os
import warnings
from concurrent.futures import ProcessPoolExecutor
from pathlib import Path
from typing import Any

# Ensure GPU 1 is never visible even if any library probes CUDA
os.environ.setdefault("CUDA_VISIBLE_DEVICES", "0")

import imagehash
import lightgbm as lgb
import numpy as np
import pandas as pd
from PIL import Image
from scipy.optimize import minimize
from scipy.stats import pearsonr, spearmanr
from sklearn.compose import ColumnTransformer
from sklearn.decomposition import TruncatedSVD
from sklearn.feature_extraction.text import TfidfVectorizer
from sklearn.isotonic import IsotonicRegression
from sklearn.linear_model import LogisticRegression, Ridge
from sklearn.metrics import (
    brier_score_loss,
    cohen_kappa_score,
    log_loss,
    roc_auc_score,
    root_mean_squared_error,
)
from sklearn.model_selection import StratifiedGroupKFold, StratifiedKFold
from sklearn.pipeline import Pipeline
from sklearn.preprocessing import OneHotEncoder, StandardScaler

warnings.filterwarnings("ignore", category=UserWarning)

SEED = 42
ROOT = Path(__file__).resolve().parents[2]
RAW_ADOPTION = ROOT / "data" / "raw" / "petfinder-adoption-prediction"
RAW_PAWPULARITY = ROOT / "data" / "raw" / "petfinder-pawpularity-score"
PROCESSED_DIR = ROOT / "data" / "processed"
REPORTS_DIR = ROOT / "reports"

AGE_BINS = [-1, 3, 12, 36, 10_000]
AGE_LABELS = ["0-3m", "4-12m", "13-36m", "37m+"]

# Precomputed popcount lookup table for 8-bit integers
_POPCOUNT_LUT = np.array([bin(i).count("1") for i in range(256)], dtype=np.uint8)


def compute_ece(y_true: np.ndarray, y_prob: np.ndarray, n_bins: int = 10) -> float:
    """Compute Expected Calibration Error (ECE) over uniform [0, 1] bins."""
    bins = np.linspace(0.0, 1.0, n_bins + 1)
    ece = 0.0
    n = len(y_true)
    if n == 0:
        return float("nan")
    for lo, hi in zip(bins[:-1], bins[1:]):
        if hi == 1.0:
            mask = (y_prob >= lo) & (y_prob <= hi)
        else:
            mask = (y_prob >= lo) & (y_prob < hi)
        if np.any(mask):
            acc = float(np.mean(y_true[mask]))
            conf = float(np.mean(y_prob[mask]))
            ece += (np.sum(mask) / n) * abs(acc - conf)
    return float(ece)


def safe_qwk(y_true: np.ndarray, y_pred: np.ndarray) -> float:
    """Compute Quadratic Weighted Kappa safely on subsets."""
    if len(np.unique(y_true)) < 2 or len(np.unique(y_pred)) < 2:
        return float("nan")
    return float(cohen_kappa_score(y_true, y_pred, weights="quadratic"))


def _fit_thresholds(y_true: np.ndarray, expected_scores: np.ndarray) -> np.ndarray:
    """Fit 4 monotonic ordinal cutoffs optimizing QWK on expected continuous scores."""
    init = np.array([0.5, 1.5, 2.5, 3.5], dtype=float)

    def loss_fn(thresh: np.ndarray) -> float:
        t = np.sort(thresh)
        preds = np.digitize(expected_scores, t)
        return -cohen_kappa_score(y_true, preds, weights="quadratic")

    res = minimize(loss_fn, init, method="Nelder-Mead", options={"maxiter": 400})
    return np.sort(res.x)


def evaluate_adoption_predictions(
    y_true: np.ndarray, probs: np.ndarray, folds: np.ndarray
) -> dict[str, Any]:
    """Compute Log-Loss, raw & nested-threshold QWK, and raw & nested-isotonic binary metrics."""
    probs = np.clip(probs, 1e-7, 1.0 - 1e-7)
    probs = probs / probs.sum(axis=1, keepdims=True)

    ll = float(log_loss(y_true, probs, labels=[0, 1, 2, 3, 4]))
    raw_pred = np.argmax(probs, axis=1)
    qwk_raw = safe_qwk(y_true, raw_pred)

    expected_score = probs @ np.arange(5, dtype=float)
    qwk_opt_preds = np.zeros_like(y_true)
    for f in np.unique(folds):
        tr = folds != f
        va = folds == f
        t = _fit_thresholds(y_true[tr], expected_score[tr])
        qwk_opt_preds[va] = np.digitize(expected_score[va], t)
    qwk_opt = safe_qwk(y_true, qwk_opt_preds)

    # P(Stay > 30 days) == AdoptionSpeed in {3, 4}
    y_stay30 = (y_true >= 3).astype(int)
    p_stay30_raw = probs[:, 3] + probs[:, 4]
    p_stay30_cal = np.zeros_like(p_stay30_raw)
    for f in np.unique(folds):
        tr = folds != f
        va = folds == f
        iso = IsotonicRegression(out_of_bounds="clip")
        iso.fit(p_stay30_raw[tr], y_stay30[tr])
        p_stay30_cal[va] = np.clip(iso.predict(p_stay30_raw[va]), 1e-6, 1.0 - 1e-6)

    # P(Not Adopted at 100d) == AdoptionSpeed == 4
    y_100 = (y_true == 4).astype(int)
    p_100 = probs[:, 4]

    return {
        "log_loss": ll,
        "qwk_argmax": qwk_raw,
        "qwk_nested_opt": qwk_opt,
        "stay30_auc_raw": float(roc_auc_score(y_stay30, p_stay30_raw)),
        "stay30_brier_raw": float(brier_score_loss(y_stay30, p_stay30_raw)),
        "stay30_ece_raw": compute_ece(y_stay30, p_stay30_raw),
        "stay30_auc_cal": float(roc_auc_score(y_stay30, p_stay30_cal)),
        "stay30_brier_cal": float(brier_score_loss(y_stay30, p_stay30_cal)),
        "stay30_ece_cal": compute_ece(y_stay30, p_stay30_cal),
        "not_adopted_100d_auc": float(roc_auc_score(y_100, p_100)),
        "not_adopted_100d_brier": float(brier_score_loss(y_100, p_100)),
        "_oof_p_stay30_cal": p_stay30_cal,
        "_oof_qwk_preds": qwk_opt_preds,
    }


def _phash_worker(args: tuple[int, str]) -> tuple[int, np.ndarray | None, bool]:
    """Compute 64-bit phash byte vector for a single primary image."""
    idx, path_str = args
    p = Path(path_str)
    if not p.exists():
        return idx, None, False
    try:
        with Image.open(p) as im:
            h = imagehash.phash(im.convert("RGB"))
        bits = h.hash.flatten().astype(np.uint8)
        packed = np.packbits(bits)
        return idx, packed, True
    except Exception:
        return idx, None, False


def audit_duplicates(df: pd.DataFrame) -> dict[str, Any]:
    """Audit perceptual image hashes (exact & near-duplicate) and duplicate descriptions."""
    img_dir = RAW_ADOPTION / "train_images"
    tasks = [(i, str(img_dir / f"{pid}-1.jpg")) for i, pid in enumerate(df["PetID"])]
    hashes = np.zeros((len(df), 8), dtype=np.uint8)
    valid_idx: list[int] = []

    with ProcessPoolExecutor(max_workers=8) as ex:
        for idx, packed, ok in ex.map(_phash_worker, tasks, chunksize=250):
            if ok and packed is not None:
                hashes[idx] = packed
                valid_idx.append(idx)

    valid_idx_arr = np.array(valid_idx, dtype=np.int32)
    valid_hashes = hashes[valid_idx_arr]
    n_valid = len(valid_idx_arr)

    # Vectorized chunked Hamming distance over 8 packed bytes
    exact_pairs = 0
    near_pairs = 0
    exact_cross_rescuer_pairs = 0
    near_cross_rescuer_pairs = 0

    parent_exact = list(range(n_valid))
    parent_near = list(range(n_valid))

    def find(parent: list[int], x: int) -> int:
        while parent[x] != x:
            parent[x] = parent[parent[x]]
            x = parent[x]
        return x

    def union(parent: list[int], a: int, b: int) -> None:
        ra, rb = find(parent, a), find(parent, b)
        if ra != rb:
            parent[rb] = ra

    rescuers = df["RescuerID"].to_numpy()
    block = 512
    for start in range(0, n_valid, block):
        end = min(start + block, n_valid)
        xor = valid_hashes[start:end, None, :] ^ valid_hashes[None, start:, :]
        dists = _POPCOUNT_LUT[xor].sum(axis=2)
        # Keep only upper-triangular pairs (global_i < global_j)
        rows, cols = np.where(dists <= 6)
        for r, c in zip(rows.tolist(), cols.tolist()):
            gi = start + r
            gj = start + c
            if gj <= gi:
                continue
            d = int(dists[r, c])
            same_rescuer = rescuers[valid_idx_arr[gi]] == rescuers[valid_idx_arr[gj]]
            near_pairs += 1
            if not same_rescuer:
                near_cross_rescuer_pairs += 1
            union(parent_near, gi, gj)
            if d == 0:
                exact_pairs += 1
                if not same_rescuer:
                    exact_cross_rescuer_pairs += 1
                union(parent_exact, gi, gj)

    def summarize_clusters(parent: list[int]) -> tuple[int, int]:
        comps: dict[int, list[int]] = {}
        for i in range(n_valid):
            r = find(parent, i)
            comps.setdefault(r, []).append(i)
        multi = [members for members in comps.values() if len(members) > 1]
        cross_resc = sum(
            1
            for members in multi
            if len({rescuers[valid_idx_arr[m]] for m in members}) > 1
        )
        return len(multi), cross_resc

    exact_clusters, exact_cross_clusters = summarize_clusters(parent_exact)
    near_clusters, near_cross_clusters = summarize_clusters(parent_near)

    # Description duplicates (non-empty normalized)
    desc_norm = df["Description"].fillna("").astype(str).str.strip().str.lower()
    non_empty = df[desc_norm.str.len() > 20].assign(desc_norm=desc_norm[desc_norm.str.len() > 20])
    grp = non_empty.groupby("desc_norm")["RescuerID"].agg(["count", "nunique"])
    dup_desc = grp[grp["count"] > 1]
    dup_desc_cross_resc = grp[(grp["count"] > 1) & (grp["nunique"] > 1)]

    return {
        "primary_images_hashed": int(n_valid),
        "primary_images_missing_or_corrupt": int(len(df) - n_valid),
        "exact_phash_pairs": int(exact_pairs),
        "exact_phash_cross_rescuer_pairs": int(exact_cross_rescuer_pairs),
        "exact_phash_clusters": int(exact_clusters),
        "exact_phash_cross_rescuer_clusters": int(exact_cross_clusters),
        "near_phash_d6_pairs": int(near_pairs),
        "near_phash_d6_cross_rescuer_pairs": int(near_cross_rescuer_pairs),
        "near_phash_d6_clusters": int(near_clusters),
        "near_phash_d6_cross_rescuer_clusters": int(near_cross_clusters),
        "duplicate_desc_groups_len_gt_20": int(len(dup_desc)),
        "duplicate_desc_cross_rescuer_groups": int(len(dup_desc_cross_resc)),
    }


def compute_confounding_tables(df: pd.DataFrame) -> dict[str, Any]:
    """Compute overall and age-stratified medical/profile vs AdoptionSpeed statistics."""
    work = df.copy()
    work["stay_gt_30"] = (work["AdoptionSpeed"] >= 3).astype(float)
    work["age_bracket"] = pd.cut(work["Age"], bins=AGE_BINS, labels=AGE_LABELS)

    medical_cols = ["Sterilized", "Vaccinated", "Dewormed", "Health"]
    code_maps = {
        "Sterilized": {1: "Yes", 2: "No", 3: "Not Sure"},
        "Vaccinated": {1: "Yes", 2: "No", 3: "Not Sure"},
        "Dewormed": {1: "Yes", 2: "No", 3: "Not Sure"},
        "Health": {1: "Healthy", 2: "Minor Injury", 3: "Serious Injury", 0: "Not Specified"},
    }

    medical_summary: dict[str, Any] = {}
    for col in medical_cols:
        overall = (
            work.groupby(col)
            .agg(
                count=("PetID", "count"),
                p_stay_gt_30=("stay_gt_30", "mean"),
                mean_speed=("AdoptionSpeed", "mean"),
                mean_age_months=("Age", "mean"),
            )
            .reset_index()
        )
        overall["label"] = overall[col].map(lambda x: code_maps[col].get(x, str(x)))

        by_age = (
            work.groupby(["age_bracket", col], observed=False)
            .agg(
                count=("PetID", "count"),
                p_stay_gt_30=("stay_gt_30", "mean"),
                mean_speed=("AdoptionSpeed", "mean"),
            )
            .reset_index()
        )
        by_age["label"] = by_age[col].map(lambda x: code_maps[col].get(x, str(x)))
        medical_summary[col] = {
            "overall": overall.to_dict(orient="records"),
            "by_age": by_age.to_dict(orient="records"),
        }

    # PhotoAmt buckets
    work["photo_bucket"] = pd.cut(
        work["PhotoAmt"], bins=[-1, 0, 1, 3, 5, 1000], labels=["0", "1", "2-3", "4-5", "6+"]
    )
    photo_stats = (
        work.groupby("photo_bucket", observed=False)
        .agg(
            count=("PetID", "count"),
            p_stay_gt_30=("stay_gt_30", "mean"),
            mean_speed=("AdoptionSpeed", "mean"),
        )
        .reset_index()
        .to_dict(orient="records")
    )

    # Description length buckets
    dlen = work["Description"].fillna("").astype(str).str.strip().str.len()
    work["desc_bucket"] = pd.cut(
        dlen,
        bins=[-1, 0, 50, 150, 350, 100_000],
        labels=["missing(0)", "1-50", "51-150", "151-350", "351+"],
    )
    desc_stats = (
        work.groupby("desc_bucket", observed=False)
        .agg(
            count=("PetID", "count"),
            p_stay_gt_30=("stay_gt_30", "mean"),
            mean_speed=("AdoptionSpeed", "mean"),
        )
        .reset_index()
        .to_dict(orient="records")
    )

    return {
        "medical": medical_summary,
        "photo_amt": photo_stats,
        "desc_len": desc_stats,
    }


def _load_sentiment_features(pet_ids: pd.Series) -> pd.DataFrame:
    """Parse Google NLP sentiment JSONs safely with missingness indicator."""
    sent_dir = RAW_ADOPTION / "train_sentiment"
    rows = []
    for pid in pet_ids:
        fp = sent_dir / f"{pid}.json"
        if not fp.exists():
            rows.append((0.0, 0.0, 1, 0))
            continue
        try:
            with open(fp, "r", encoding="utf-8") as f:
                data = json.load(f)
            doc = data.get("documentSentiment", {})
            score = float(doc.get("score", 0.0))
            mag = float(doc.get("magnitude", 0.0))
            n_sent = len(data.get("sentences", []))
            rows.append((score, mag, 0, n_sent))
        except Exception:
            rows.append((0.0, 0.0, 1, 0))
    return pd.DataFrame(
        rows,
        columns=["sent_score", "sent_magnitude", "sent_missing", "sent_n_sentences"],
    )


def run_adoption_pipeline() -> dict[str, Any]:
    """Run Adoption Prediction EDA, fold generation, confounding audit, and Baselines 0/1/2."""
    print("[Adoption] Loading train.csv...")
    df = pd.read_csv(RAW_ADOPTION / "train" / "train.csv")
    y = df["AdoptionSpeed"].to_numpy(dtype=int)

    # Audit stats
    missing_counts = {k: int(v) for k, v in df.isna().sum().items() if v > 0}
    class_dist = {int(k): int(v) for k, v in df["AdoptionSpeed"].value_counts().sort_index().items()}
    species_dist = {int(k): int(v) for k, v in df["Type"].value_counts().sort_index().items()}
    rescuer_counts = df["RescuerID"].value_counts()
    top10_share = float(rescuer_counts.head(10).sum() / len(df))
    pct_rescuers_gt1 = float((rescuer_counts > 1).mean())

    # Leakage-free CV folds grouped by RescuerID
    sgkf = StratifiedGroupKFold(n_splits=5)
    folds = np.zeros(len(df), dtype=int)
    for f, (_, va_idx) in enumerate(sgkf.split(df, y, groups=df["RescuerID"])):
        folds[va_idx] = f

    # Verify zero RescuerID overlap across folds
    fold_rescuers = [set(df.loc[folds == f, "RescuerID"]) for f in range(5)]
    overlap_count = sum(
        len(fold_rescuers[i] & fold_rescuers[j])
        for i in range(5)
        for j in range(i + 1, 5)
    )
    assert overlap_count == 0, f"RescuerID overlap detected across folds: {overlap_count}"

    folds_df = pd.DataFrame(
        {
            "PetID": df["PetID"],
            "RescuerID": df["RescuerID"],
            "AdoptionSpeed": y,
            "fold": folds,
        }
    )
    folds_df.to_parquet(PROCESSED_DIR / "adoption_folds.parquet", index=False)
    print(f"[Adoption] Saved adoption_folds.parquet (overlap={overlap_count})")

    print("[Adoption] Auditing confounding & duplicates...")
    confounding = compute_confounding_tables(df)
    duplicates = audit_duplicates(df)

    # Baseline 0: Fold training class priors
    print("[Adoption] Running Baseline 0 (Dummy Prior)...")
    oof_b0 = np.zeros((len(df), 5), dtype=float)
    for f in range(5):
        tr = folds != f
        va = folds == f
        priors = np.bincount(y[tr], minlength=5).astype(float) / np.sum(tr)
        oof_b0[va] = priors
    res_b0 = evaluate_adoption_predictions(y, oof_b0, folds)

    # Baseline 1: Logistic Regression on basic tabular metadata
    print("[Adoption] Running Baseline 1 (Logistic Regression)...")
    cat_cols = [
        "Type", "Breed1", "Breed2", "Gender", "Color1", "Color2", "Color3",
        "MaturitySize", "FurLength", "Vaccinated", "Dewormed", "Sterilized",
        "Health", "State",
    ]
    num_cols = ["Age", "Quantity", "Fee", "VideoAmt", "PhotoAmt"]
    oof_b1 = np.zeros((len(df), 5), dtype=float)
    for f in range(5):
        tr = folds != f
        va = folds == f
        pre = ColumnTransformer(
            transformers=[
                ("cat", OneHotEncoder(handle_unknown="ignore", min_frequency=5), cat_cols),
                ("num", StandardScaler(), num_cols),
            ]
        )
        clf = Pipeline(
            [
                ("pre", pre),
                ("lr", LogisticRegression(max_iter=1000, C=1.0, random_state=SEED)),
            ]
        )
        clf.fit(df.loc[tr, cat_cols + num_cols], y[tr])
        oof_b1[va] = clf.predict_proba(df.loc[va, cat_cols + num_cols])
    res_b1 = evaluate_adoption_predictions(y, oof_b1, folds)

    # Baseline 2: LightGBM Tabular + Text + Sentiment + In-Fold Encodings
    print("[Adoption] Preparing Baseline 2 features (sentiment + LightGBM)...")
    sent_df = _load_sentiment_features(df["PetID"])

    base_feats = pd.DataFrame(index=df.index)
    for c in cat_cols + num_cols:
        base_feats[c] = df[c]
    base_feats["has_name"] = (df["Name"].fillna("").astype(str).str.strip().str.len() > 0).astype(int)
    base_feats["is_mixed_breed"] = ((df["Breed2"] > 0) | (df["Breed1"] == 307)).astype(int)
    base_feats["is_free"] = (df["Fee"] == 0).astype(int)
    base_feats["medical_score"] = (
        (df["Vaccinated"] == 1).astype(int)
        + (df["Dewormed"] == 1).astype(int)
        + (df["Sterilized"] == 1).astype(int)
    )
    desc_series = df["Description"].fillna("").astype(str)
    base_feats["desc_char_len"] = desc_series.str.strip().str.len()
    base_feats["desc_word_len"] = desc_series.str.split().str.len()
    base_feats["desc_is_missing"] = (base_feats["desc_char_len"] == 0).astype(int)
    base_feats["photo_per_pet"] = df["PhotoAmt"] / np.maximum(df["Quantity"], 1)
    for col in sent_df.columns:
        base_feats[col] = sent_df[col].to_numpy()

    oof_b2 = np.zeros((len(df), 5), dtype=float)
    y_stay30_all = (y >= 3).astype(float)

    for f in range(5):
        tr = folds != f
        va = folds == f

        # Strict in-fold TF-IDF + SVD
        vec = TfidfVectorizer(max_features=3000, ngram_range=(1, 2), min_df=3)
        tfidf_tr = vec.fit_transform(desc_series.iloc[tr])
        tfidf_va = vec.transform(desc_series.iloc[va])
        svd = TruncatedSVD(n_components=32, random_state=SEED)
        svd_tr = svd.fit_transform(tfidf_tr)
        svd_va = svd.transform(tfidf_va)

        X_tr = base_feats.iloc[tr].copy()
        X_va = base_feats.iloc[va].copy()

        # Strict in-fold smoothed target & frequency encodings for Breed1 and State
        global_speed = float(np.mean(y[tr]))
        global_stay30 = float(np.mean(y_stay30_all[tr]))
        smooth = 20.0
        for te_col in ["Breed1", "State"]:
            grp_df = pd.DataFrame({"k": df.loc[tr, te_col], "y": y[tr], "s30": y_stay30_all[tr]})
            stats = grp_df.groupby("k").agg(cnt=("y", "count"), my=("y", "mean"), ms=("s30", "mean"))
            te_speed = (stats["cnt"] * stats["my"] + smooth * global_speed) / (stats["cnt"] + smooth)
            te_s30 = (stats["cnt"] * stats["ms"] + smooth * global_stay30) / (stats["cnt"] + smooth)
            X_tr[f"{te_col}_freq"] = df.loc[tr, te_col].map(stats["cnt"]).fillna(0).to_numpy()
            X_va[f"{te_col}_freq"] = df.loc[va, te_col].map(stats["cnt"]).fillna(0).to_numpy()
            X_tr[f"{te_col}_te_speed"] = df.loc[tr, te_col].map(te_speed).fillna(global_speed).to_numpy()
            X_va[f"{te_col}_te_speed"] = df.loc[va, te_col].map(te_speed).fillna(global_speed).to_numpy()
            X_tr[f"{te_col}_te_stay30"] = df.loc[tr, te_col].map(te_s30).fillna(global_stay30).to_numpy()
            X_va[f"{te_col}_te_stay30"] = df.loc[va, te_col].map(te_s30).fillna(global_stay30).to_numpy()

        for k in range(32):
            X_tr[f"svd_{k}"] = svd_tr[:, k]
            X_va[f"svd_{k}"] = svd_va[:, k]

        model = lgb.LGBMClassifier(
            objective="multiclass",
            num_class=5,
            n_estimators=1500,
            learning_rate=0.03,
            num_leaves=31,
            subsample_for_bin=50000,
            colsample_bytree=0.8,
            subsample=0.8,
            subsample_freq=1,
            min_child_samples=30,
            random_state=SEED + f,
            n_jobs=4,
            verbose=-1,
        )
        model.fit(
            X_tr,
            y[tr],
            eval_set=[(X_va, y[va])],
            callbacks=[lgb.early_stopping(stopping_rounds=75, verbose=False)],
        )
        oof_b2[va] = model.predict_proba(X_va)

    res_b2 = evaluate_adoption_predictions(y, oof_b2, folds)

    # Error analysis slices on Baseline 2
    p_stay30_cal = res_b2.pop("_oof_p_stay30_cal")
    qwk_preds = res_b2.pop("_oof_qwk_preds")
    for r in (res_b0, res_b1):
        r.pop("_oof_p_stay30_cal", None)
        r.pop("_oof_qwk_preds", None)

    probs_b2 = np.clip(oof_b2, 1e-7, 1.0 - 1e-7)
    probs_b2 = probs_b2 / probs_b2.sum(axis=1, keepdims=True)
    y_stay30 = (y >= 3).astype(int)

    slice_defs = {
        "species_dog": df["Type"].to_numpy() == 1,
        "species_cat": df["Type"].to_numpy() == 2,
        "age_0_3m": df["Age"].to_numpy() <= 3,
        "age_4_12m": (df["Age"].to_numpy() > 3) & (df["Age"].to_numpy() <= 12),
        "age_13_36m": (df["Age"].to_numpy() > 12) & (df["Age"].to_numpy() <= 36),
        "age_37m_plus": df["Age"].to_numpy() > 36,
        "desc_missing": base_feats["desc_is_missing"].to_numpy() == 1,
        "desc_present": base_feats["desc_is_missing"].to_numpy() == 0,
        "photo_amt_0": df["PhotoAmt"].to_numpy() == 0,
        "photo_amt_gt0": df["PhotoAmt"].to_numpy() > 0,
    }
    error_slices: dict[str, Any] = {}
    for name, mask in slice_defs.items():
        n_s = int(np.sum(mask))
        if n_s == 0:
            continue
        error_slices[name] = {
            "count": n_s,
            "log_loss": float(log_loss(y[mask], probs_b2[mask], labels=[0, 1, 2, 3, 4])),
            "qwk_nested_opt": safe_qwk(y[mask], qwk_preds[mask]),
            "stay30_brier_cal": float(brier_score_loss(y_stay30[mask], p_stay30_cal[mask])),
            "stay30_ece_cal": compute_ece(y_stay30[mask], p_stay30_cal[mask]),
            "actual_stay30_rate": float(np.mean(y_stay30[mask])),
        }

    return {
        "audit": {
            "n_rows": int(len(df)),
            "n_cols": int(df.shape[1]),
            "missing_counts": missing_counts,
            "class_distribution": class_dist,
            "species_distribution": species_dist,
            "n_unique_rescuers": int(df["RescuerID"].nunique()),
            "top10_rescuers_share": top10_share,
            "pct_rescuers_gt1_pet": pct_rescuers_gt1,
            "fold_rescuer_overlap": int(overlap_count),
        },
        "confounding": confounding,
        "duplicates": duplicates,
        "baselines": {
            "baseline0_prior": res_b0,
            "baseline1_logreg": res_b1,
            "baseline2_lgbm": res_b2,
        },
        "error_analysis_b2": error_slices,
    }


def _paw_image_features_worker(args: tuple[int, str]) -> tuple[int, list[float]]:
    """Extract lightweight CPU image quality heuristics from a Pawpularity JPEG."""
    idx, path_str = args
    p = Path(path_str)
    fsize = float(p.stat().st_size) if p.exists() else 0.0
    try:
        with Image.open(p) as im:
            w, h = im.size
            rgb = im.convert("RGB")
            # Resize deterministically for fast gradient & color stats
            small = rgb.resize((128, 128), Image.Resampling.BILINEAR)
            arr = np.asarray(small, dtype=np.float32) / 255.0

        gray = 0.299 * arr[:, :, 0] + 0.587 * arr[:, :, 1] + 0.114 * arr[:, :, 2]
        bright_mean = float(np.mean(gray))
        bright_std = float(np.std(gray))
        max_c = np.max(arr, axis=2)
        min_c = np.min(arr, axis=2)
        sat_mean = float(np.mean((max_c - min_c) / (max_c + 1e-6)))

        # Gradient magnitude proxy for sharpness
        gx = np.abs(np.diff(gray, axis=1))
        gy = np.abs(np.diff(gray, axis=0))
        grad_all = 0.5 * (float(np.mean(gx)) + float(np.mean(gy)))

        # Center 50% crop vs border sharpness ratio
        c_gray = gray[32:96, 32:96]
        cgx = np.abs(np.diff(c_gray, axis=1))
        cgy = np.abs(np.diff(c_gray, axis=0))
        grad_center = 0.5 * (float(np.mean(cgx)) + float(np.mean(cgy)))
        center_ratio = grad_center / (grad_all + 1e-6)

        center_bright = float(np.mean(c_gray))
        return idx, [
            float(w),
            float(h),
            float(w) / max(float(h), 1.0),
            float(w * h),
            fsize,
            bright_mean,
            bright_std,
            sat_mean,
            grad_all,
            grad_center,
            center_ratio,
            center_bright,
        ]
    except Exception:
        return idx, [0.0] * 12


def run_pawpularity_pipeline() -> dict[str, Any]:
    """Run Pawpularity EDA, fold generation, image heuristics, and Baselines 0/1/2."""
    print("[Pawpularity] Loading train.csv...")
    df = pd.read_csv(RAW_PAWPULARITY / "train.csv")
    y = df["Pawpularity"].to_numpy(dtype=float)

    flag_cols = [c for c in df.columns if c not in ("Id", "Pawpularity")]
    flag_stats = []
    for col in flag_cols:
        vals = df[col].to_numpy(dtype=float)
        pr, _ = pearsonr(vals, y)
        sr, _ = spearmanr(vals, y)
        m1 = float(np.mean(y[vals == 1])) if np.any(vals == 1) else float("nan")
        m0 = float(np.mean(y[vals == 0])) if np.any(vals == 0) else float("nan")
        flag_stats.append(
            {
                "flag": col,
                "positive_rate": float(np.mean(vals)),
                "mean_if_1": m1,
                "mean_if_0": m0,
                "delta": m1 - m0,
                "pearson_r": float(pr),
                "spearman_rho": float(sr),
            }
        )

    # Quantile-binned StratifiedKFold
    bins = pd.qcut(df["Pawpularity"], q=10, labels=False, duplicates="drop")
    skf = StratifiedKFold(n_splits=5, shuffle=True, random_state=SEED)
    folds = np.zeros(len(df), dtype=int)
    for f, (_, va_idx) in enumerate(skf.split(df, bins)):
        folds[va_idx] = f

    folds_df = pd.DataFrame({"Id": df["Id"], "Pawpularity": y, "fold": folds})
    folds_df.to_parquet(PROCESSED_DIR / "pawpularity_folds.parquet", index=False)
    print("[Pawpularity] Saved pawpularity_folds.parquet")

    # Lightweight image quality features
    print("[Pawpularity] Extracting lightweight image heuristics...")
    img_dir = RAW_PAWPULARITY / "train"
    tasks = [(i, str(img_dir / f"{pid}.jpg")) for i, pid in enumerate(df["Id"])]
    img_feat_names = [
        "img_width", "img_height", "img_aspect", "img_area", "img_bytes",
        "bright_mean", "bright_std", "sat_mean", "grad_all",
        "grad_center", "center_sharpness_ratio", "center_bright",
    ]
    img_mat = np.zeros((len(df), len(img_feat_names)), dtype=np.float32)
    with ProcessPoolExecutor(max_workers=8) as ex:
        for idx, feats in ex.map(_paw_image_features_worker, tasks, chunksize=250):
            img_mat[idx] = feats

    img_df = pd.DataFrame(img_mat, columns=img_feat_names)

    # Baseline 0: Fold mean
    oof_b0 = np.zeros(len(df), dtype=float)
    for f in range(5):
        tr = folds != f
        va = folds == f
        oof_b0[va] = float(np.mean(y[tr]))

    # Baseline 1: Ridge on 12 binary flags
    oof_b1 = np.zeros(len(df), dtype=float)
    X_flags = df[flag_cols].to_numpy(dtype=float)
    for f in range(5):
        tr = folds != f
        va = folds == f
        reg = Ridge(alpha=10.0)
        reg.fit(X_flags[tr], y[tr])
        oof_b1[va] = reg.predict(X_flags[va])

    # Baseline 2: LightGBM on 12 flags + lightweight image heuristics
    X_full = pd.concat([df[flag_cols], img_df], axis=1)
    oof_b2 = np.zeros(len(df), dtype=float)
    importances = np.zeros(X_full.shape[1], dtype=float)
    for f in range(5):
        tr = folds != f
        va = folds == f
        reg = lgb.LGBMRegressor(
            objective="regression",
            n_estimators=1200,
            learning_rate=0.02,
            num_leaves=15,
            min_child_samples=40,
            colsample_bytree=0.8,
            subsample=0.8,
            subsample_freq=1,
            random_state=SEED + f,
            n_jobs=4,
            verbose=-1,
        )
        reg.fit(
            X_full.iloc[tr],
            y[tr],
            eval_set=[(X_full.iloc[va], y[va])],
            callbacks=[lgb.early_stopping(stopping_rounds=60, verbose=False)],
        )
        oof_b2[va] = reg.predict(X_full.iloc[va])
        importances += reg.booster_.feature_importance(importance_type="gain") / 5.0

    imp_pairs = sorted(
        zip(X_full.columns.tolist(), importances.tolist()),
        key=lambda x: x[1],
        reverse=True,
    )

    def eval_reg(preds: np.ndarray) -> dict[str, float]:
        rmse = float(root_mean_squared_error(y, preds))
        rho, _ = spearmanr(y, preds)
        return {"rmse": rmse, "spearman_rho": float(rho) if not np.isnan(rho) else 0.0}

    return {
        "audit": {
            "n_rows": int(len(df)),
            "mean": float(np.mean(y)),
            "std": float(np.std(y)),
            "median": float(np.median(y)),
            "min": float(np.min(y)),
            "max": float(np.max(y)),
            "pct_eq_100": float(np.mean(y == 100.0)),
            "flag_stats": flag_stats,
        },
        "baselines": {
            "baseline0_mean": eval_reg(oof_b0),
            "baseline1_ridge_flags": eval_reg(oof_b1),
            "baseline2_lgbm_flags_img": eval_reg(oof_b2),
        },
        "top_feature_importances_gain": [
            {"feature": k, "gain": float(v)} for k, v in imp_pairs[:12]
        ],
    }


def write_markdown_report(metrics: dict[str, Any], out_path: Path) -> None:
    """Format a concise, human-readable Phase 1 EDA & Baseline report."""
    ad = metrics["adoption"]
    pw = metrics["pawpularity"]
    lines: list[str] = [
        "# Phase 1: EDA, Confounding Audit & Leakage-Free Baselines",
        "",
        "## 1. PetFinder Adoption Prediction Audit",
        f"- **Rows:** {ad['audit']['n_rows']:,} | **Unique Rescuers:** {ad['audit']['n_unique_rescuers']:,}",
        f"- **Rescuer Concentration:** Top 10 rescuers account for {ad['audit']['top10_rescuers_share']*100:.2f}% of listings; {ad['audit']['pct_rescuers_gt1_pet']*100:.2f}% of rescuers list >1 pet.",
        f"- **CV Split:** 5-fold `StratifiedGroupKFold` grouped by `RescuerID` (cross-fold `RescuerID` overlap = {ad['audit']['fold_rescuer_overlap']}).",
        f"- **Species:** Dogs={ad['audit']['species_distribution'].get(1, 0):,}, Cats={ad['audit']['species_distribution'].get(2, 0):,}",
        f"- **Class Distribution (`AdoptionSpeed` 0..4):** {ad['audit']['class_distribution']}",
        f"- **Missing Values:** {ad['audit']['missing_counts']}",
        "",
        "### Progressive AdoptionSpeed Baselines (5-Fold Rescuer-Grouped OOF)",
        "| Model | Log-Loss | QWK (Argmax) | QWK (Nested Opt) | P(>30d) AUC | P(>30d) Brier (Raw -> Cal) | P(>30d) ECE (Raw -> Cal) | P(100d) AUC |",
        "|---|---:|---:|---:|---:|---:|---:|---:|",
    ]
    for name, key in [
        ("Baseline 0 (Prior)", "baseline0_prior"),
        ("Baseline 1 (LogReg)", "baseline1_logreg"),
        ("Baseline 2 (LGBM Tab+Text+Sent)", "baseline2_lgbm"),
    ]:
        b = ad["baselines"][key]
        lines.append(
            f"| {name} | {b['log_loss']:.4f} | {b['qwk_argmax']:.4f} | {b['qwk_nested_opt']:.4f} | "
            f"{b['stay30_auc_cal']:.4f} | {b['stay30_brier_raw']:.4f} -> {b['stay30_brier_cal']:.4f} | "
            f"{b['stay30_ece_raw']:.4f} -> {b['stay30_ece_cal']:.4f} | {b['not_adopted_100d_auc']:.4f} |"
        )

    lines.extend([
        "",
        "### Confounding & Intervention Audit (`P(Stay > 30 days)` & `mean(AdoptionSpeed)`)",
        "**Sterilized Overall vs. Age-Stratified (Demonstrating Age Confounding):**",
        "| Stratum | Status | Count | P(Stay > 30d) | Mean AdoptionSpeed |",
        "|---|---|---:|---:|---:|",
    ])
    for row in ad["confounding"]["medical"]["Sterilized"]["overall"]:
        lines.append(
            f"| Overall (mean age {row['mean_age_months']:.1f}m) | {row['label']} | {row['count']:,} | {row['p_stay_gt_30']*100:.1f}% | {row['mean_speed']:.3f} |"
        )
    for row in ad["confounding"]["medical"]["Sterilized"]["by_age"]:
        lines.append(
            f"| Age {row['age_bracket']} | {row['label']} | {row['count']:,} | {row['p_stay_gt_30']*100:.1f}% | {row['mean_speed']:.3f} |"
        )

    lines.extend([
        "",
        "**PhotoAmt & Description Length Lifts:**",
        "| Feature | Bucket | Count | P(Stay > 30d) | Mean AdoptionSpeed |",
        "|---|---|---:|---:|---:|",
    ])
    for row in ad["confounding"]["photo_amt"]:
        lines.append(
            f"| PhotoAmt | {row['photo_bucket']} | {row['count']:,} | {row['p_stay_gt_30']*100:.1f}% | {row['mean_speed']:.3f} |"
        )
    for row in ad["confounding"]["desc_len"]:
        lines.append(
            f"| Desc Len | {row['desc_bucket']} | {row['count']:,} | {row['p_stay_gt_30']*100:.1f}% | {row['mean_speed']:.3f} |"
        )

    dup = ad["duplicates"]
    lines.extend([
        "",
        "### Duplicate & Trust/Safety Baseline Audit",
        f"- **Primary Images Hashed:** {dup['primary_images_hashed']:,} (missing/corrupt: {dup['primary_images_missing_or_corrupt']:,})",
        f"- **Exact pHash (`d == 0`):** {dup['exact_phash_pairs']:,} pairs across {dup['exact_phash_clusters']:,} clusters ({dup['exact_phash_cross_rescuer_pairs']:,} cross-rescuer pairs, {dup['exact_phash_cross_rescuer_clusters']:,} cross-rescuer clusters)",
        f"- **Near-Duplicate pHash (`d <= 6`):** {dup['near_phash_d6_pairs']:,} pairs across {dup['near_phash_d6_clusters']:,} clusters ({dup['near_phash_d6_cross_rescuer_pairs']:,} cross-rescuer pairs, {dup['near_phash_d6_cross_rescuer_clusters']:,} cross-rescuer clusters)",
        f"- **Duplicate Descriptions (>20 chars):** {dup['duplicate_desc_groups_len_gt_20']:,} exact groups ({dup['duplicate_desc_cross_rescuer_groups']:,} cross-rescuer groups)",
        "",
        "### Error Analysis Slices (Baseline 2 OOF)",
        "| Slice | Count | Actual P(>30d) | Log-Loss | QWK (Opt) | P(>30d) Brier (Cal) | P(>30d) ECE (Cal) |",
        "|---|---:|---:|---:|---:|---:|---:|",
    ])
    for sname, svals in ad["error_analysis_b2"].items():
        lines.append(
            f"| {sname} | {svals['count']:,} | {svals['actual_stay30_rate']*100:.1f}% | "
            f"{svals['log_loss']:.4f} | {svals['qwk_nested_opt']:.4f} | {svals['stay30_brier_cal']:.4f} | {svals['stay30_ece_cal']:.4f} |"
        )

    lines.extend([
        "",
        "## 2. PetFinder Pawpularity Audit",
        f"- **Rows:** {pw['audit']['n_rows']:,} | **Mean:** {pw['audit']['mean']:.2f} | **Std:** {pw['audit']['std']:.2f} | **Median:** {pw['audit']['median']:.1f} | **% == 100:** {pw['audit']['pct_eq_100']*100:.2f}%",
        "",
        "### Progressive Pawpularity Baselines (5-Fold Quantile-Stratified OOF)",
        "| Model | OOF RMSE | Spearman rho |",
        "|---|---:|---:|",
    ])
    for name, key in [
        ("Baseline 0 (Mean)", "baseline0_mean"),
        ("Baseline 1 (Ridge on 12 Flags)", "baseline1_ridge_flags"),
        ("Baseline 2 (LGBM Flags + Img Heuristics)", "baseline2_lgbm_flags_img"),
    ]:
        b = pw["baselines"][key]
        lines.append(f"| {name} | {b['rmse']:.4f} | {b['spearman_rho']:.4f} |")

    lines.extend([
        "",
        "### Top LightGBM Pawpularity Features (Gain)",
        "| Feature | Mean Gain |",
        "|---|---:|",
    ])
    for item in pw["top_feature_importances_gain"]:
        lines.append(f"| {item['feature']} | {item['gain']:.2f} |")

    out_path.write_text("\n".join(lines) + "\n", encoding="utf-8")


def main() -> None:
    """Run full Phase 1 EDA and baseline suite."""
    PROCESSED_DIR.mkdir(parents=True, exist_ok=True)
    REPORTS_DIR.mkdir(parents=True, exist_ok=True)

    adoption_res = run_adoption_pipeline()
    paw_res = run_pawpularity_pipeline()

    metrics = {"adoption": adoption_res, "pawpularity": paw_res}
    with open(REPORTS_DIR / "phase1_metrics.json", "w", encoding="utf-8") as f:
        json.dump(metrics, f, indent=2)

    write_markdown_report(metrics, REPORTS_DIR / "phase1_eda_baselines.md")

    print("\n=== PHASE 1 SUMMARY ===")
    for k, b in adoption_res["baselines"].items():
        print(
            f"Adoption {k}: log_loss={b['log_loss']:.4f}, qwk_opt={b['qwk_nested_opt']:.4f}, "
            f"stay30_auc={b['stay30_auc_cal']:.4f}, stay30_brier_cal={b['stay30_brier_cal']:.4f}, "
            f"stay30_ece_cal={b['stay30_ece_cal']:.4f}"
        )
    for k, b in paw_res["baselines"].items():
        print(f"Pawpularity {k}: rmse={b['rmse']:.4f}, spearman_rho={b['spearman_rho']:.4f}")
    print("Reports written to reports/phase1_metrics.json and reports/phase1_eda_baselines.md")


if __name__ == "__main__":
    main()
