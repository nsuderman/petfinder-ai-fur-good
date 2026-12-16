"""Phase 2: Train, validate, and export Production Models 1-4 using the winning ONNX backbone."""

from __future__ import annotations

import json
import os
import sys
from concurrent.futures import ProcessPoolExecutor
from pathlib import Path
from typing import Any

# Hardware rule: NEVER touch GPU 1 (CPU-only script, but enforce defensively)
os.environ["CUDA_VISIBLE_DEVICES"] = "0"

import joblib
import lightgbm as lgb
import numpy as np
import pandas as pd
from scipy.optimize import minimize
from scipy.stats import spearmanr
from sklearn.decomposition import PCA, TruncatedSVD
from sklearn.ensemble import IsolationForest
from sklearn.feature_extraction.text import TfidfVectorizer
from sklearn.isotonic import IsotonicRegression
from sklearn.linear_model import LogisticRegression, Ridge
from sklearn.metrics import (
    accuracy_score,
    brier_score_loss,
    cohen_kappa_score,
    log_loss,
    mean_absolute_error,
    r2_score,
    roc_auc_score,
    root_mean_squared_error,
)
from sklearn.preprocessing import StandardScaler

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT))

from src.ml.adoption_features import (
    build_base_tabular_features,
    compute_runway_and_budget,
    extract_trust_safety_meta_vector,
    reconcile_probs_with_calibrated_stay30,
)
from src.ml.image_features import (
    IMAGE_HEURISTIC_NAMES,
    compute_image_heuristics,
    compute_phash_packed,
)

SEED = 42
RAW_ADOPTION = ROOT / "data" / "raw" / "petfinder-adoption-prediction"
RAW_PAWPULARITY = ROOT / "data" / "raw" / "petfinder-pawpularity-score"
PROCESSED_DIR = ROOT / "data" / "processed"
ARTIFACTS_DIR = ROOT / "artifacts"
REPORTS_DIR = ROOT / "reports"

_POPCOUNT_LUT = np.array([bin(i).count("1") for i in range(256)], dtype=np.uint8)

FLAG_TO_SHORT = {
    "Subject Focus": "p_focus",
    "Eyes": "p_eyes",
    "Face": "p_face",
    "Near": "p_near",
    "Action": "p_action",
    "Accessory": "p_accessory",
    "Group": "p_group",
    "Collage": "p_collage",
    "Human": "p_human",
    "Occlusion": "p_occlusion",
    "Info": "p_info",
    "Blur": "p_blur",
}
ADOPTION_PAW_FLAGS = [
    "p_blur",
    "p_eyes",
    "p_face",
    "p_near",
    "p_occlusion",
    "p_focus",
    "p_group",
    "p_collage",
]


def compute_ece(y_true: np.ndarray, y_prob: np.ndarray, n_bins: int = 10) -> float:
    """Compute Expected Calibration Error over uniform [0, 1] bins."""
    bins = np.linspace(0.0, 1.0, n_bins + 1)
    ece = 0.0
    n = len(y_true)
    if n == 0:
        return float("nan")
    for lo, hi in zip(bins[:-1], bins[1:]):
        mask = (y_prob >= lo) & (y_prob <= hi if hi == 1.0 else y_prob < hi)
        if np.any(mask):
            ece += (np.sum(mask) / n) * abs(float(np.mean(y_true[mask])) - float(np.mean(y_prob[mask])))
    return float(ece)


def safe_qwk(y_true: np.ndarray, y_pred: np.ndarray) -> float:
    """Compute Quadratic Weighted Kappa safely on subsets."""
    if len(np.unique(y_true)) < 2 or len(np.unique(y_pred)) < 2:
        return float("nan")
    return float(cohen_kappa_score(y_true, y_pred, weights="quadratic"))


def fit_qwk_thresholds(y_true: np.ndarray, expected_scores: np.ndarray) -> np.ndarray:
    """Fit 4 monotonic cutoffs maximizing QWK on expected continuous scores."""
    init = np.array([0.5, 1.5, 2.5, 3.5], dtype=float)

    def loss_fn(thresh: np.ndarray) -> float:
        preds = np.digitize(expected_scores, np.sort(thresh))
        return -cohen_kappa_score(y_true, preds, weights="quadratic")

    res = minimize(loss_fn, init, method="Nelder-Mead", options={"maxiter": 400})
    return np.sort(res.x)


def _heuristics_worker(path_str: str | None) -> np.ndarray:
    if path_str is None:
        return np.zeros(len(IMAGE_HEURISTIC_NAMES), dtype=np.float32)
    return compute_image_heuristics(path_str)


def _phash_worker(path_str: str | None) -> tuple[np.ndarray, str]:
    if path_str is None:
        return np.zeros(8, dtype=np.uint8), ""
    packed, hex_str = compute_phash_packed(path_str)
    if packed is None or hex_str is None:
        return np.zeros(8, dtype=np.uint8), ""
    return packed, hex_str


def extract_parallel_heuristics(paths: list[str | None]) -> np.ndarray:
    """Compute 12 lightweight CPU image heuristics in parallel."""
    mat = np.zeros((len(paths), len(IMAGE_HEURISTIC_NAMES)), dtype=np.float32)
    with ProcessPoolExecutor(max_workers=8) as ex:
        for i, vec in enumerate(ex.map(_heuristics_worker, paths, chunksize=250)):
            mat[i] = vec
    return mat


def extract_parallel_phashes(paths: list[str | None]) -> tuple[np.ndarray, list[str]]:
    """Compute packed uint8[8] phashes and hex strings in parallel."""
    mat = np.zeros((len(paths), 8), dtype=np.uint8)
    hexes: list[str] = [""] * len(paths)
    with ProcessPoolExecutor(max_workers=8) as ex:
        for i, (packed, hstr) in enumerate(ex.map(_phash_worker, paths, chunksize=250)):
            mat[i] = packed
            hexes[i] = hstr
    return mat, hexes


def audit_cross_dataset_phash(
    adopt_phashes: np.ndarray, adopt_has_img: np.ndarray, paw_phashes: np.ndarray
) -> dict[str, int]:
    """Audit exact (d==0) and near-duplicate (d<=6) overlap between Pawpularity and Adoption."""
    valid_ad = adopt_phashes[adopt_has_img == 1]
    exact_matches = 0
    near_matches = 0
    block = 512
    for start in range(0, len(paw_phashes), block):
        end = min(start + block, len(paw_phashes))
        xor = paw_phashes[start:end, None, :] ^ valid_ad[None, :, :]
        dists = _POPCOUNT_LUT[xor].sum(axis=2)
        min_d = dists.min(axis=1)
        exact_matches += int(np.sum(min_d == 0))
        near_matches += int(np.sum(min_d <= 6))
    return {
        "paw_images_checked": int(len(paw_phashes)),
        "adopt_images_checked": int(len(valid_ad)),
        "exact_phash_overlap": exact_matches,
        "near_phash_d6_overlap": near_matches,
    }


def train_model2_pawpularity(
    paw_df: pd.DataFrame,
    paw_folds: np.ndarray,
    emb_paw: np.ndarray,
    heur_paw: np.ndarray,
    emb_adopt: np.ndarray,
    heur_adopt: np.ndarray,
    has_img_adopt: np.ndarray,
) -> tuple[dict[str, Any], pd.DataFrame]:
    """Train Model 2 (Pawpularity Ridge+LGBM blend + 12 flag classifiers) and score Adoption pets."""
    print("[Model 2] Training Pawpularity Appeal & Photo Coach Engine...")
    y = paw_df["Pawpularity"].to_numpy(dtype=float)
    flag_cols = [c for c in paw_df.columns if c not in ("Id", "Pawpularity")]

    oof_ridge = np.zeros(len(paw_df), dtype=float)
    oof_lgbm = np.zeros(len(paw_df), dtype=float)
    alphas_chosen: list[float] = []

    for f in range(5):
        tr = paw_folds != f
        va = paw_folds == f

        scaler = StandardScaler()
        h_tr = scaler.fit_transform(heur_paw[tr])
        h_va = scaler.transform(heur_paw[va])
        X_tr = np.hstack([emb_paw[tr], h_tr])
        X_va = np.hstack([emb_paw[va], h_va])

        # Inner CV alpha selection on training folds
        inner_val = paw_folds == ((f + 1) % 5)
        inner_tr = tr & (~inner_val)
        sc_in = StandardScaler()
        Xin_tr = np.hstack([emb_paw[inner_tr], sc_in.fit_transform(heur_paw[inner_tr])])
        Xin_va = np.hstack([emb_paw[inner_val], sc_in.transform(heur_paw[inner_val])])

        best_alpha = 50.0
        best_rmse = 1e9
        for alpha in (1.0, 10.0, 50.0, 200.0):
            r_in = Ridge(alpha=alpha)
            r_in.fit(Xin_tr, y[inner_tr])
            score = float(root_mean_squared_error(y[inner_val], r_in.predict(Xin_va)))
            if score < best_rmse:
                best_rmse = score
                best_alpha = alpha
        alphas_chosen.append(best_alpha)

        ridge = Ridge(alpha=best_alpha)
        ridge.fit(X_tr, y[tr])
        oof_ridge[va] = ridge.predict(X_va)

        # LightGBM on PCA(64) of embeddings + 12 raw heuristics for speed & generalization
        pca_fold = PCA(n_components=64, random_state=SEED)
        e_tr = pca_fold.fit_transform(emb_paw[tr])
        e_va = pca_fold.transform(emb_paw[va])
        X_lgb_tr = np.hstack([e_tr, heur_paw[tr]])
        X_lgb_va = np.hstack([e_va, heur_paw[va]])

        reg = lgb.LGBMRegressor(
            objective="regression",
            n_estimators=1200,
            learning_rate=0.02,
            num_leaves=15,
            min_child_samples=40,
            colsample_bytree=0.7,
            subsample=0.8,
            subsample_freq=1,
            random_state=SEED + f,
            n_jobs=4,
            verbose=-1,
        )
        reg.fit(
            X_lgb_tr,
            y[tr],
            eval_set=[(X_lgb_va, y[va])],
            callbacks=[lgb.early_stopping(stopping_rounds=60, verbose=False)],
        )
        oof_lgbm[va] = reg.predict(X_lgb_va)

    # Evaluate 50/50 and nested-OOF weighted blend
    oof_blend_50 = 0.5 * oof_ridge + 0.5 * oof_lgbm
    oof_blend_opt = np.zeros(len(paw_df), dtype=float)
    weights_w: list[float] = []
    for f in range(5):
        tr = paw_folds != f
        va = paw_folds == f
        best_w = 0.5
        best_r = 1e9
        for w in np.linspace(0.0, 1.0, 21):
            r = float(root_mean_squared_error(y[tr], w * oof_ridge[tr] + (1.0 - w) * oof_lgbm[tr]))
            if r < best_r:
                best_r = r
                best_w = float(w)
        weights_w.append(best_w)
        oof_blend_opt[va] = best_w * oof_ridge[va] + (1.0 - best_w) * oof_lgbm[va]

    def reg_metrics(preds: np.ndarray) -> dict[str, float]:
        return {
            "rmse": float(root_mean_squared_error(y, preds)),
            "mae": float(mean_absolute_error(y, preds)),
            "spearman_rho": float(spearmanr(y, preds)[0]),
            "r2": float(r2_score(y, preds)),
        }

    # 12 Binary Flag Classifiers (5-fold OOF AUC)
    flag_aucs: dict[str, float] = {}
    for col in flag_cols:
        yf = paw_df[col].to_numpy(dtype=int)
        oof_f = np.zeros(len(paw_df), dtype=float)
        for f in range(5):
            tr = paw_folds != f
            va = paw_folds == f
            sc = StandardScaler()
            Xtr = np.hstack([emb_paw[tr], sc.fit_transform(heur_paw[tr])])
            Xva = np.hstack([emb_paw[va], sc.transform(heur_paw[va])])
            clf = LogisticRegression(max_iter=500, C=1.0, random_state=SEED)
            clf.fit(Xtr, yf[tr])
            oof_f[va] = clf.predict_proba(Xva)[:, 1]
        flag_aucs[col] = float(roc_auc_score(yf, oof_f))

    # Refit Production Artifacts on full Pawpularity dataset
    prod_scaler = StandardScaler()
    heur_paw_scaled = prod_scaler.fit_transform(heur_paw)
    X_full_linear = np.hstack([emb_paw, heur_paw_scaled])

    final_alpha = float(np.median(alphas_chosen))
    prod_ridge = Ridge(alpha=final_alpha)
    prod_ridge.fit(X_full_linear, y)

    prod_pca = PCA(n_components=64, random_state=SEED)
    emb_paw_pca = prod_pca.fit_transform(emb_paw)
    X_full_lgb = np.hstack([emb_paw_pca, heur_paw])

    prod_lgb_boosters: list[lgb.Booster] = []
    for f in range(5):
        tr = paw_folds != f
        va = paw_folds == f
        reg = lgb.LGBMRegressor(
            objective="regression",
            n_estimators=1200,
            learning_rate=0.02,
            num_leaves=15,
            min_child_samples=40,
            colsample_bytree=0.7,
            subsample=0.8,
            subsample_freq=1,
            random_state=SEED + f,
            n_jobs=4,
            verbose=-1,
        )
        reg.fit(
            X_full_lgb[tr],
            y[tr],
            eval_set=[(X_full_lgb[va], y[va])],
            callbacks=[lgb.early_stopping(stopping_rounds=60, verbose=False)],
        )
        prod_lgb_boosters.append(reg.booster_)

    prod_flag_clfs: dict[str, LogisticRegression] = {}
    for col in flag_cols:
        clf = LogisticRegression(max_iter=500, C=1.0, random_state=SEED)
        clf.fit(X_full_linear, paw_df[col].to_numpy(dtype=int))
        prod_flag_clfs[col] = clf

    ridge_weight = float(np.mean(weights_w))

    bundle = {
        "heuristic_scaler": prod_scaler,
        "ridge_model": prod_ridge,
        "ridge_alpha": final_alpha,
        "lgb_pca": prod_pca,
        "lgb_boosters": prod_lgb_boosters,
        "ridge_weight": ridge_weight,
        "flag_cols": flag_cols,
        "flag_classifiers": prod_flag_clfs,
        "score_distribution": np.sort(y.astype(np.float32)),
        "heuristic_names": IMAGE_HEURISTIC_NAMES,
    }
    joblib.dump(bundle, ARTIFACTS_DIR / "pawpularity_bundle.joblib", compress=3)
    print(f"[Model 2] Saved pawpularity_bundle.joblib (Blend OOF RMSE={reg_metrics(oof_blend_opt)['rmse']:.4f})")

    # Score all 14,993 Adoption pets cleanly
    heur_ad_scaled = prod_scaler.transform(heur_adopt)
    X_ad_linear = np.hstack([emb_adopt, heur_ad_scaled])
    X_ad_lgb = np.hstack([prod_pca.transform(emb_adopt), heur_adopt])

    pred_r = prod_ridge.predict(X_ad_linear)
    pred_l = np.mean([b.predict(X_ad_lgb) for b in prod_lgb_boosters], axis=0)
    paw_score_ad = np.clip(ridge_weight * pred_r + (1.0 - ridge_weight) * pred_l, 1.0, 100.0)

    ad_paw_df = pd.DataFrame({"pawpularity_pred": paw_score_ad})
    for col in flag_cols:
        short = FLAG_TO_SHORT[col]
        ad_paw_df[short] = prod_flag_clfs[col].predict_proba(X_ad_linear)[:, 1]

    # Neutralize missing-photo rows cleanly
    missing = has_img_adopt == 0
    ad_paw_df.loc[missing, "pawpularity_pred"] = float(np.median(y))
    for col in flag_cols:
        ad_paw_df.loc[missing, FLAG_TO_SHORT[col]] = 0.5
    ad_paw_df["has_photo_vision"] = has_img_adopt.astype(int)

    metrics = {
        "ridge_oof": reg_metrics(oof_ridge),
        "lgbm_oof": reg_metrics(oof_lgbm),
        "blend_50_50_oof": reg_metrics(oof_blend_50),
        "blend_nested_opt_oof": reg_metrics(oof_blend_opt),
        "mean_ridge_weight": ridge_weight,
        "chosen_alphas": alphas_chosen,
        "flag_oof_roc_auc": flag_aucs,
        "mean_flag_roc_auc": float(np.mean(list(flag_aucs.values()))),
    }
    return metrics, ad_paw_df


def _compute_te_maps(
    df_tr: pd.DataFrame, y_tr: np.ndarray, y_stay30_tr: np.ndarray, smooth: float = 20.0
) -> dict[str, Any]:
    """Fit smoothed target & frequency encoding lookup maps strictly on training rows."""
    global_speed = float(np.mean(y_tr))
    global_s30 = float(np.mean(y_stay30_tr))
    maps: dict[str, Any] = {
        "global_speed": global_speed,
        "global_s30": global_s30,
        "cols": {},
    }
    for col in ("Breed1", "Breed2", "State"):
        grp = pd.DataFrame({"k": df_tr[col].to_numpy(), "y": y_tr, "s30": y_stay30_tr})
        st = grp.groupby("k").agg(cnt=("y", "count"), my=("y", "mean"), ms=("s30", "mean"))
        te_speed = ((st["cnt"] * st["my"] + smooth * global_speed) / (st["cnt"] + smooth)).to_dict()
        te_s30 = ((st["cnt"] * st["ms"] + smooth * global_s30) / (st["cnt"] + smooth)).to_dict()
        freq = st["cnt"].to_dict()
        maps["cols"][col] = {"freq": freq, "te_speed": te_speed, "te_s30": te_s30}
    return maps


def _apply_te_maps(df_slice: pd.DataFrame, te_maps: dict[str, Any]) -> pd.DataFrame:
    """Apply pre-fitted smoothed target & frequency encodings."""
    out = pd.DataFrame(index=df_slice.index)
    gs = te_maps["global_speed"]
    g30 = te_maps["global_s30"]
    for col, d in te_maps["cols"].items():
        s = df_slice[col]
        out[f"{col}_freq"] = s.map(d["freq"]).fillna(0.0).to_numpy()
        out[f"{col}_te_speed"] = s.map(d["te_speed"]).fillna(gs).to_numpy()
        out[f"{col}_te_stay30"] = s.map(d["te_s30"]).fillna(g30).to_numpy()
    return out


def _evaluate_adoption_probs(
    y: np.ndarray, probs: np.ndarray, folds: np.ndarray
) -> tuple[dict[str, float], np.ndarray, np.ndarray, np.ndarray]:
    """Compute Log-Loss, QWK, and raw+nested-calibrated stay30 metrics."""
    probs = np.clip(probs, 1e-7, 1.0 - 1e-7)
    probs = probs / probs.sum(axis=1, keepdims=True)
    ll = float(log_loss(y, probs, labels=[0, 1, 2, 3, 4]))
    qwk_raw = safe_qwk(y, np.argmax(probs, axis=1))

    exp_score = probs @ np.arange(5, dtype=float)
    qwk_opt_preds = np.zeros_like(y)
    for f in range(5):
        tr = folds != f
        va = folds == f
        t = fit_qwk_thresholds(y[tr], exp_score[tr])
        qwk_opt_preds[va] = np.digitize(exp_score[va], t)
    qwk_opt = safe_qwk(y, qwk_opt_preds)

    y_s30 = (y >= 3).astype(int)
    p_s30_raw = probs[:, 3] + probs[:, 4]
    p_s30_cal = np.zeros_like(p_s30_raw)
    for f in range(5):
        tr = folds != f
        va = folds == f
        iso = IsotonicRegression(out_of_bounds="clip")
        iso.fit(p_s30_raw[tr], y_s30[tr])
        p_s30_cal[va] = np.clip(iso.predict(p_s30_raw[va]), 1e-5, 1.0 - 1e-5)

    y_100 = (y == 4).astype(int)
    p_100 = probs[:, 4]

    metrics = {
        "log_loss": ll,
        "qwk_argmax": qwk_raw,
        "qwk_nested_opt": qwk_opt,
        "stay30_auc_raw": float(roc_auc_score(y_s30, p_s30_raw)),
        "stay30_brier_raw": float(brier_score_loss(y_s30, p_s30_raw)),
        "stay30_ece_raw": compute_ece(y_s30, p_s30_raw),
        "stay30_auc_cal": float(roc_auc_score(y_s30, p_s30_cal)),
        "stay30_brier_cal": float(brier_score_loss(y_s30, p_s30_cal)),
        "stay30_ece_cal": compute_ece(y_s30, p_s30_cal),
        "not_adopted_100d_auc": float(roc_auc_score(y_100, p_100)),
        "not_adopted_100d_brier": float(brier_score_loss(y_100, p_100)),
    }
    return metrics, p_s30_cal, qwk_opt_preds, probs


def train_model1_adoption(
    adopt_df: pd.DataFrame,
    adopt_folds: np.ndarray,
    emb_adopt: np.ndarray,
    heur_adopt: np.ndarray,
    ad_paw_df: pd.DataFrame,
) -> tuple[dict[str, Any], np.ndarray]:
    """Train Model 1 (Multimodal LightGBM + Calibrator) and export adoption_bundle.joblib."""
    print("[Model 1] Building shared tabular + VADER features...")
    y = adopt_df["AdoptionSpeed"].to_numpy(dtype=int)
    y_s30_all = (y >= 3).astype(float)
    descs = adopt_df["Description"].fillna("").astype(str)
    base_feats = build_base_tabular_features(adopt_df)

    heur_df = pd.DataFrame(heur_adopt, columns=IMAGE_HEURISTIC_NAMES, index=adopt_df.index)
    paw_cols_keep = ["pawpularity_pred", "has_photo_vision"] + ADOPTION_PAW_FLAGS
    paw_feats = ad_paw_df[paw_cols_keep].copy()
    paw_feats.index = adopt_df.index

    # Strict in-fold 5-fold OOF evaluation
    print("[Model 1] Running strict 5-fold RescuerID-grouped multimodal validation...")
    oof_probs = np.zeros((len(adopt_df), 5), dtype=float)
    for f in range(5):
        tr = adopt_folds != f
        va = adopt_folds == f

        vec = TfidfVectorizer(max_features=3000, ngram_range=(1, 2), min_df=3)
        svd = TruncatedSVD(n_components=32, random_state=SEED)
        svd_tr = svd.fit_transform(vec.fit_transform(descs.iloc[tr]))
        svd_va = svd.transform(vec.transform(descs.iloc[va]))

        vpca = PCA(n_components=32, random_state=SEED)
        vpca_tr = vpca.fit_transform(emb_adopt[tr])
        vpca_va = vpca.transform(emb_adopt[va])

        te_maps = _compute_te_maps(adopt_df.iloc[tr], y[tr], y_s30_all[tr], smooth=20.0)
        te_tr = _apply_te_maps(adopt_df.iloc[tr], te_maps)
        te_va = _apply_te_maps(adopt_df.iloc[va], te_maps)

        X_tr = pd.concat(
            [
                base_feats.iloc[tr].reset_index(drop=True),
                te_tr.reset_index(drop=True),
                paw_feats.iloc[tr].reset_index(drop=True),
                heur_df.iloc[tr].reset_index(drop=True),
                pd.DataFrame(svd_tr, columns=[f"svd_{i}" for i in range(32)]),
                pd.DataFrame(vpca_tr, columns=[f"vpca_{i}" for i in range(32)]),
            ],
            axis=1,
        )
        X_va = pd.concat(
            [
                base_feats.iloc[va].reset_index(drop=True),
                te_va.reset_index(drop=True),
                paw_feats.iloc[va].reset_index(drop=True),
                heur_df.iloc[va].reset_index(drop=True),
                pd.DataFrame(svd_va, columns=[f"svd_{i}" for i in range(32)]),
                pd.DataFrame(vpca_va, columns=[f"vpca_{i}" for i in range(32)]),
            ],
            axis=1,
        )

        model = lgb.LGBMClassifier(
            objective="multiclass",
            num_class=5,
            n_estimators=1500,
            learning_rate=0.03,
            num_leaves=31,
            colsample_bytree=0.75,
            subsample=0.8,
            subsample_freq=1,
            min_child_samples=35,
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
        oof_probs[va] = model.predict_proba(X_va)

    oof_metrics, p_s30_cal, qwk_preds, probs_norm = _evaluate_adoption_probs(y, oof_probs, adopt_folds)
    probs_cal_5 = reconcile_probs_with_calibrated_stay30(probs_norm, p_s30_cal)

    # Error analysis slices
    y_s30_int = (y >= 3).astype(int)
    slice_defs = {
        "species_dog": adopt_df["Type"].to_numpy() == 1,
        "species_cat": adopt_df["Type"].to_numpy() == 2,
        "age_0_3m": adopt_df["Age"].to_numpy() <= 3,
        "age_4_12m": (adopt_df["Age"].to_numpy() > 3) & (adopt_df["Age"].to_numpy() <= 12),
        "age_13_36m": (adopt_df["Age"].to_numpy() > 12) & (adopt_df["Age"].to_numpy() <= 36),
        "age_37m_plus": adopt_df["Age"].to_numpy() > 36,
        "desc_missing": base_feats["desc_is_missing"].to_numpy() == 1,
        "desc_present": base_feats["desc_is_missing"].to_numpy() == 0,
        "photo_amt_0": adopt_df["PhotoAmt"].to_numpy() == 0,
        "photo_amt_gt0": adopt_df["PhotoAmt"].to_numpy() > 0,
    }
    error_slices: dict[str, Any] = {}
    for sname, mask in slice_defs.items():
        if not np.any(mask):
            continue
        error_slices[sname] = {
            "count": int(np.sum(mask)),
            "actual_stay30_rate": float(np.mean(y_s30_int[mask])),
            "log_loss": float(log_loss(y[mask], probs_norm[mask], labels=[0, 1, 2, 3, 4])),
            "qwk_nested_opt": safe_qwk(y[mask], qwk_preds[mask]),
            "stay30_brier_cal": float(brier_score_loss(y_s30_int[mask], p_s30_cal[mask])),
            "stay30_ece_cal": compute_ece(y_s30_int[mask], p_s30_cal[mask]),
        }

    # Care-Runway Calibration Check across predicted risk quartiles
    exp_days_all = probs_cal_5 @ np.array([0.5, 4.0, 19.0, 60.0, 120.0])
    quartiles = pd.qcut(exp_days_all, q=4, labels=["Q1_Fastest", "Q2_Moderate", "Q3_Elevated", "Q4_Longest"])
    runway_cal = []
    for ql in ["Q1_Fastest", "Q2_Moderate", "Q3_Elevated", "Q4_Longest"]:
        m = np.asarray(quartiles == ql, dtype=bool)
        runway_cal.append(
            {
                "quartile": ql,
                "count": int(np.sum(m)),
                "pred_p_stay30": float(np.mean(p_s30_cal[m])),
                "actual_p_stay30": float(np.mean(y_s30_int[m])),
                "pred_expected_days": float(np.mean(exp_days_all[m])),
                "actual_p_100d": float(np.mean((y[m] == 4).astype(float))),
            }
        )

    # Fit Production Preprocessors & 5-Fold LightGBM Boosters
    print("[Model 1] Fitting production preprocessors, 5-fold boosters, and OOF calibrator...")
    prod_vec = TfidfVectorizer(max_features=3000, ngram_range=(1, 2), min_df=3)
    prod_svd = TruncatedSVD(n_components=32, random_state=SEED)
    svd_full = prod_svd.fit_transform(prod_vec.fit_transform(descs))

    prod_vpca = PCA(n_components=32, random_state=SEED)
    vpca_full = prod_vpca.fit_transform(emb_adopt)

    prod_te_maps = _compute_te_maps(adopt_df, y, y_s30_all, smooth=20.0)
    te_full = _apply_te_maps(adopt_df, prod_te_maps)

    X_prod = pd.concat(
        [
            base_feats.reset_index(drop=True),
            te_full.reset_index(drop=True),
            paw_feats.reset_index(drop=True),
            heur_df.reset_index(drop=True),
            pd.DataFrame(svd_full, columns=[f"svd_{i}" for i in range(32)]),
            pd.DataFrame(vpca_full, columns=[f"vpca_{i}" for i in range(32)]),
        ],
        axis=1,
    )
    feature_names = list(X_prod.columns)

    prod_boosters: list[lgb.Booster] = []
    importances = np.zeros(len(feature_names), dtype=float)
    for f in range(5):
        tr = adopt_folds != f
        va = adopt_folds == f
        m_f = lgb.LGBMClassifier(
            objective="multiclass",
            num_class=5,
            n_estimators=1500,
            learning_rate=0.03,
            num_leaves=31,
            colsample_bytree=0.75,
            subsample=0.8,
            subsample_freq=1,
            min_child_samples=35,
            random_state=SEED + f,
            n_jobs=4,
            verbose=-1,
        )
        m_f.fit(
            X_prod.iloc[tr],
            y[tr],
            eval_set=[(X_prod.iloc[va], y[va])],
            callbacks=[lgb.early_stopping(stopping_rounds=75, verbose=False)],
        )
        prod_boosters.append(m_f.booster_)
        importances += m_f.booster_.feature_importance(importance_type="gain") / 5.0

    # Verify TreeSHAP pred_contrib works cleanly on single row
    sample_contrib = prod_boosters[0].predict(X_prod.iloc[:1].to_numpy(), pred_contrib=True)
    assert sample_contrib.shape == (1, 5 * (len(feature_names) + 1))

    # Production Isotonic Calibrator & QWK thresholds fitted on STRICT OOF predictions
    prod_iso = IsotonicRegression(out_of_bounds="clip")
    prod_iso.fit(probs_norm[:, 3] + probs_norm[:, 4], y_s30_int)
    prod_thresholds = fit_qwk_thresholds(y, probs_norm @ np.arange(5, dtype=float))

    # Label lookup dictionaries for serving & catalog
    breeds_df = pd.read_csv(RAW_ADOPTION / "BreedLabels.csv")
    states_df = pd.read_csv(RAW_ADOPTION / "StateLabels.csv")
    colors_df = pd.read_csv(RAW_ADOPTION / "ColorLabels.csv")
    breed_map = dict(zip(breeds_df["BreedID"].astype(int), breeds_df["BreedName"].astype(str)))
    state_map = dict(zip(states_df["StateID"].astype(int), states_df["StateName"].astype(str)))
    color_map = dict(zip(colors_df["ColorID"].astype(int), colors_df["ColorName"].astype(str)))

    bundle = {
        "feature_names": feature_names,
        "tfidf": prod_vec,
        "svd": prod_svd,
        "vision_pca": prod_vpca,
        "te_maps": prod_te_maps,
        "boosters": prod_boosters,
        "stay30_isotonic": prod_iso,
        "qwk_thresholds": prod_thresholds,
        "paw_cols_keep": paw_cols_keep,
        "median_pawpularity": float(np.median(ad_paw_df["pawpularity_pred"])),
        "breed_map": breed_map,
        "state_map": state_map,
        "color_map": color_map,
        "breeds_list": breeds_df.to_dict(orient="records"),
        "states_list": states_df.to_dict(orient="records"),
        "colors_list": colors_df.to_dict(orient="records"),
    }
    joblib.dump(bundle, ARTIFACTS_DIR / "adoption_bundle.joblib", compress=3)
    print(
        f"[Model 1] Saved adoption_bundle.joblib "
        f"(LL={oof_metrics['log_loss']:.4f}, QWK={oof_metrics['qwk_nested_opt']:.4f}, "
        f"P(>30d) AUC={oof_metrics['stay30_auc_cal']:.4f})"
    )

    top_imp = sorted(zip(feature_names, importances.tolist()), key=lambda x: x[1], reverse=True)[:15]
    metrics_out = {
        "oof_metrics": oof_metrics,
        "error_analysis_slices": error_slices,
        "care_runway_calibration": runway_cal,
        "top_feature_importances_gain": [{"feature": k, "gain": float(v)} for k, v in top_imp],
    }
    return metrics_out, probs_cal_5


def build_model3_and_model4(
    adopt_df: pd.DataFrame,
    adopt_folds: np.ndarray,
    emb_adopt: np.ndarray,
    has_img_adopt: np.ndarray,
    adopt_phashes: np.ndarray,
    adopt_phash_hexes: list[str],
    probs_cal_5: np.ndarray,
    ad_paw_df: pd.DataFrame,
) -> dict[str, Any]:
    """Build Model 3 (Rescue Twin Gallery + Species/OOD Guard) and Model 4 (Trust & Safety)."""
    print("[Model 3 & 4] Building Rescue Twin gallery, Species/OOD guard, and Trust & Safety...")
    bundle_meta = joblib.load(ARTIFACTS_DIR / "adoption_bundle.joblib")
    breed_map = bundle_meta["breed_map"]
    state_map = bundle_meta["state_map"]

    valid_mask = has_img_adopt == 1
    valid_indices = np.where(valid_mask)[0]

    # 1. Species Classifier (Dog=1, Cat=0) + 5-fold OOF validation
    y_sp = (adopt_df["Type"].to_numpy() == 1).astype(int)
    oof_sp = np.zeros(len(adopt_df), dtype=float)
    for f in range(5):
        tr = (adopt_folds != f) & valid_mask
        va = (adopt_folds == f) & valid_mask
        clf = LogisticRegression(max_iter=500, random_state=SEED)
        clf.fit(emb_adopt[tr], y_sp[tr])
        oof_sp[va] = clf.predict_proba(emb_adopt[va])[:, 1]
    sp_auc = float(roc_auc_score(y_sp[valid_mask], oof_sp[valid_mask]))
    sp_acc = float(accuracy_score(y_sp[valid_mask], (oof_sp[valid_mask] >= 0.5).astype(int)))

    prod_species_clf = LogisticRegression(max_iter=500, random_state=SEED)
    prod_species_clf.fit(emb_adopt[valid_mask], y_sp[valid_mask])

    # 2. Pet OOD Threshold (1st percentile of max cosine similarity to 10-nearest gallery pets)
    max_nn_sims: list[np.ndarray] = []
    for f in range(5):
        tr = (adopt_folds != f) & valid_mask
        va = (adopt_folds == f) & valid_mask
        sims = emb_adopt[va] @ emb_adopt[tr].T
        max_nn_sims.append(np.max(sims, axis=1))
    all_max_sims = np.concatenate(max_nn_sims)
    ood_threshold = float(np.percentile(all_max_sims, 1.0))

    # 3. Rescue Twin Gallery Matrix (float16) & Catalog Parquet
    gal_embs = emb_adopt[valid_indices].astype(np.float16)
    np.save(ARTIFACTS_DIR / "rescue_twin_embeddings.npy", gal_embs)

    gender_map = {1: "Male", 2: "Female", 3: "Mixed / Group"}
    catalog_rows: list[dict[str, Any]] = []
    for idx in valid_indices:
        row = adopt_df.iloc[idx]
        p5 = probs_cal_5[idx]
        rb = compute_runway_and_budget(
            p5,
            pet_type=int(row["Type"]),
            vaccinated=int(row["Vaccinated"]),
            dewormed=int(row["Dewormed"]),
            sterilized=int(row["Sterilized"]),
            health=int(row["Health"]),
            age_months=float(row["Age"]),
        )
        b1 = int(row["Breed1"])
        b2 = int(row["Breed2"])
        b1_name = breed_map.get(b1, f"Breed {b1}")
        if b2 > 0 and b2 != b1:
            b2_name = breed_map.get(b2, "")
            breed_name = f"{b1_name} / {b2_name}".strip(" /")
        else:
            breed_name = b1_name
        raw_name = str(row["Name"]) if pd.notna(row["Name"]) and str(row["Name"]).strip() else f"Friend #{row['PetID']}"
        desc_trim = str(row["Description"]).strip()[:400] if pd.notna(row["Description"]) else ""
        catalog_rows.append(
            {
                "PetID": str(row["PetID"]),
                "Name": raw_name,
                "Type": "Dog" if int(row["Type"]) == 1 else "Cat",
                "BreedName": breed_name,
                "Breed1": b1,
                "Age": int(row["Age"]),
                "Gender": gender_map.get(int(row["Gender"]), "Unknown"),
                "StateName": state_map.get(int(row["State"]), "Malaysia"),
                "Fee": int(row["Fee"]),
                "Vaccinated": int(row["Vaccinated"]),
                "Dewormed": int(row["Dewormed"]),
                "Sterilized": int(row["Sterilized"]),
                "Health": int(row["Health"]),
                "PhotoAmt": int(row["PhotoAmt"]),
                "Description": desc_trim,
                "RescuerID": str(row["RescuerID"]),
                "image_file": f"{row['PetID']}-1.jpg",
                "p_stay_gt_30": float(rb["p_stay_gt_30"]),
                "expected_days": float(rb["expected_days"]),
                "days_low": float(rb["days_low"]),
                "days_high": float(rb["days_high"]),
                "care_budget_myr": float(rb["care_budget_myr"]),
                "care_budget_usd": float(rb["care_budget_usd"]),
                "pawpularity_score": float(ad_paw_df.iloc[idx]["pawpularity_pred"]),
                "adoption_speed_actual": int(row["AdoptionSpeed"]),
                "phash_hex": adopt_phash_hexes[idx],
            }
        )
    catalog_df = pd.DataFrame(catalog_rows)
    catalog_df.to_parquet(ARTIFACTS_DIR / "rescue_twin_catalog.parquet", index=False)

    # 4. Model 4: Trust & Safety Bundle
    # 4a. pHash matrix for valid images
    gal_phashes = adopt_phashes[valid_indices]
    gal_pet_ids = adopt_df.iloc[valid_indices]["PetID"].astype(str).to_numpy()
    gal_rescuers = adopt_df.iloc[valid_indices]["RescuerID"].astype(str).to_numpy()

    # 4b. TF-IDF matrix on non-empty descriptions (>20 chars)
    desc_series = adopt_df["Description"].fillna("").astype(str).str.strip()
    non_empty_mask = desc_series.str.len() > 20
    desc_corpus = desc_series[non_empty_mask]
    ts_tfidf = TfidfVectorizer(max_features=5000, ngram_range=(1, 2), min_df=2)
    desc_matrix = ts_tfidf.fit_transform(desc_corpus)
    desc_pet_ids = adopt_df.loc[non_empty_mask, "PetID"].astype(str).to_numpy()
    desc_rescuers = adopt_df.loc[non_empty_mask, "RescuerID"].astype(str).to_numpy()

    # 4c. IsolationForest on metadata ratios
    meta_X = extract_trust_safety_meta_vector(adopt_df)
    meta_scaler = StandardScaler()
    meta_scaled = meta_scaler.fit_transform(meta_X)
    iso_forest = IsolationForest(contamination=0.03, random_state=SEED, n_estimators=200)
    iso_forest.fit(meta_scaled)

    # Synthetic Adversarial Evaluation
    normal_pred = iso_forest.predict(meta_scaled) == -1
    normal_flag_rate = float(np.mean(normal_pred))

    adv_df = pd.DataFrame(
        [
            # Extreme fee RM 5000 with 0 photos & short desc
            {"Age": 24, "Fee": 5000, "Quantity": 1, "PhotoAmt": 0, "VideoAmt": 0, "Description": "Urgent vet help please", "Vaccinated": 2, "Dewormed": 2, "Sterilized": 2},
            # Bulk 30 pets with 1-word description
            {"Age": 12, "Fee": 0, "Quantity": 30, "PhotoAmt": 1, "VideoAmt": 0, "Description": "Dogs", "Vaccinated": 3, "Dewormed": 3, "Sterilized": 3},
            # Extreme age 240 months + RM 2500 fee + 0 photos + 5 videos
            {"Age": 240, "Fee": 2500, "Quantity": 1, "PhotoAmt": 0, "VideoAmt": 5, "Description": "Donate now", "Vaccinated": 2, "Dewormed": 2, "Sterilized": 2},
            # Normal legitimate listing (control case)
            {"Age": 6, "Fee": 0, "Quantity": 1, "PhotoAmt": 4, "VideoAmt": 0, "Description": "Friendly rescued kitten vaccinated and playful looking for a loving home.", "Vaccinated": 1, "Dewormed": 1, "Sterilized": 2},
        ]
    )
    adv_X = meta_scaler.transform(extract_trust_safety_meta_vector(adv_df))
    adv_preds = (iso_forest.predict(adv_X) == -1).tolist()

    # Duplicate photo & description probe using real gallery samples
    sample_ph = gal_phashes[0]
    d_min = int(np.min(_POPCOUNT_LUT[gal_phashes ^ sample_ph].sum(axis=1)))
    sample_desc = desc_corpus.iloc[0]
    desc_cos = float((desc_matrix @ ts_tfidf.transform([sample_desc]).T).toarray().max())

    ts_bundle = {
        "phash_matrix": gal_phashes,
        "phash_pet_ids": gal_pet_ids,
        "phash_rescuers": gal_rescuers,
        "desc_tfidf": ts_tfidf,
        "desc_matrix": desc_matrix,
        "desc_pet_ids": desc_pet_ids,
        "desc_rescuers": desc_rescuers,
        "meta_scaler": meta_scaler,
        "iso_forest": iso_forest,
        "species_clf": prod_species_clf,
        "ood_threshold": ood_threshold,
        "ood_p1_val": float(np.percentile(all_max_sims, 1.0)),
        "ood_p5_val": float(np.percentile(all_max_sims, 5.0)),
        "ood_median_val": float(np.median(all_max_sims)),
    }
    joblib.dump(ts_bundle, ARTIFACTS_DIR / "trust_safety_bundle.joblib", compress=3)
    print(f"[Model 3 & 4] Saved gallery ({len(catalog_df)} pets) + trust_safety_bundle.joblib (OOD thr={ood_threshold:.4f})")

    return {
        "gallery_count": int(len(catalog_df)),
        "species_oof_auc": sp_auc,
        "species_oof_acc": sp_acc,
        "ood_threshold_p1": ood_threshold,
        "ood_p5": float(np.percentile(all_max_sims, 5.0)),
        "ood_median": float(np.median(all_max_sims)),
        "isolation_forest_normal_flag_rate": normal_flag_rate,
        "adversarial_extreme_fee_flagged": bool(adv_preds[0]),
        "adversarial_bulk_30_flagged": bool(adv_preds[1]),
        "adversarial_extreme_age_video_flagged": bool(adv_preds[2]),
        "legit_control_flagged": bool(adv_preds[3]),
        "dup_phash_probe_min_dist": d_min,
        "dup_desc_probe_max_cos": desc_cos,
    }


def main() -> None:
    """Train and export all Phase 2 production models."""
    ARTIFACTS_DIR.mkdir(parents=True, exist_ok=True)
    REPORTS_DIR.mkdir(parents=True, exist_ok=True)

    with open(ARTIFACTS_DIR / "vision_config.json", "r", encoding="utf-8") as f:
        vision_cfg = json.load(f)
    winner = vision_cfg["short_name"]
    print(f"Training production models using winning backbone: {winner} ({vision_cfg['model_name']})")

    adopt_df = pd.read_csv(RAW_ADOPTION / "train" / "train.csv")
    adopt_folds = pd.read_parquet(PROCESSED_DIR / "adoption_folds.parquet")["fold"].to_numpy()
    paw_df = pd.read_csv(RAW_PAWPULARITY / "train.csv")
    paw_folds = pd.read_parquet(PROCESSED_DIR / "pawpularity_folds.parquet")["fold"].to_numpy()

    emb_adopt = np.load(PROCESSED_DIR / f"emb_{winner}_adoption.npy")
    has_img_adopt = np.load(PROCESSED_DIR / f"has_img_{winner}_adoption.npy")
    emb_paw = np.load(PROCESSED_DIR / f"emb_{winner}_pawpularity.npy")

    adopt_paths: list[str | None] = [
        str(RAW_ADOPTION / "train_images" / f"{pid}-1.jpg") if has_img_adopt[i] == 1 else None
        for i, pid in enumerate(adopt_df["PetID"])
    ]
    paw_paths: list[str | None] = [
        str(RAW_PAWPULARITY / "train" / f"{pid}.jpg") for pid in paw_df["Id"]
    ]

    print("[Shared] Extracting image heuristics & perceptual hashes...")
    heur_adopt = extract_parallel_heuristics(adopt_paths)
    heur_paw = extract_parallel_heuristics(paw_paths)
    adopt_phashes, adopt_phash_hexes = extract_parallel_phashes(adopt_paths)
    paw_phashes, _ = extract_parallel_phashes(paw_paths)

    cross_audit = audit_cross_dataset_phash(adopt_phashes, has_img_adopt, paw_phashes)
    print(f"[Audit] Cross-dataset phash overlap: {cross_audit}")

    m2_metrics, ad_paw_df = train_model2_pawpularity(
        paw_df, paw_folds, emb_paw, heur_paw, emb_adopt, heur_adopt, has_img_adopt
    )
    m1_metrics, probs_cal_5 = train_model1_adoption(
        adopt_df, adopt_folds, emb_adopt, heur_adopt, ad_paw_df
    )
    m3_m4_metrics = build_model3_and_model4(
        adopt_df, adopt_folds, emb_adopt, has_img_adopt, adopt_phashes, adopt_phash_hexes, probs_cal_5, ad_paw_df
    )

    out = {
        "vision_config": vision_cfg,
        "cross_dataset_leakage_audit": cross_audit,
        "model2_pawpularity": m2_metrics,
        "model1_adoption": m1_metrics,
        "model3_and_model4": m3_m4_metrics,
    }
    with open(REPORTS_DIR / "phase2_metrics.json", "w", encoding="utf-8") as f:
        json.dump(out, f, indent=2)
    print("Saved reports/phase2_metrics.json")


if __name__ == "__main__":
    main()
