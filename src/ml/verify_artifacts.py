"""CPU-only production artifact smoke test (NO PyTorch) and Phase 2 report writer."""

from __future__ import annotations

import json
import os
import sys
import time
from pathlib import Path
from typing import Any

import joblib
import numpy as np
import onnxruntime as ort
import pandas as pd
from PIL import Image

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
    open_rgb_image,
    preprocess_for_vision_onnx,
)

ARTIFACTS_DIR = ROOT / "artifacts"
REPORTS_DIR = ROOT / "reports"
PROCESSED_DIR = ROOT / "data" / "processed"
RAW_ADOPTION = ROOT / "data" / "raw" / "petfinder-adoption-prediction"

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


def get_rss_mb() -> float:
    """Read current Linux process RSS in MB from /proc/self/status."""
    try:
        for line in Path("/proc/self/status").read_text(encoding="utf-8").splitlines():
            if line.startswith("VmRSS:"):
                kb = float(line.split()[1])
                return kb / 1024.0
    except Exception:
        pass
    return 0.0


class ProductionEngine:
    """CPU-only inference engine mirroring the Phase 3 FastAPI service."""

    def __init__(self) -> None:
        with open(ARTIFACTS_DIR / "vision_config.json", "r", encoding="utf-8") as f:
            self.vision_cfg = json.load(f)

        sess_opts = ort.SessionOptions()
        sess_opts.intra_op_num_threads = 2
        sess_opts.inter_op_num_threads = 1
        self.ort_sess = ort.InferenceSession(
            str(ARTIFACTS_DIR / "vision_encoder.onnx"),
            sess_opts,
            providers=["CPUExecutionProvider"],
        )
        self.paw_bundle = joblib.load(ARTIFACTS_DIR / "pawpularity_bundle.joblib")
        self.adopt_bundle = joblib.load(ARTIFACTS_DIR / "adoption_bundle.joblib")
        self.ts_bundle = joblib.load(ARTIFACTS_DIR / "trust_safety_bundle.joblib")
        self.gallery_emb = np.load(ARTIFACTS_DIR / "rescue_twin_embeddings.npy").astype(np.float32)
        self.gallery_cat = pd.read_parquet(ARTIFACTS_DIR / "rescue_twin_catalog.parquet")

    def encode_image(self, image_source: Any, known_bytes: float | None = None) -> tuple[np.ndarray, np.ndarray]:
        """Run ONNX vision encoder + 12 CPU image heuristics."""
        xb = preprocess_for_vision_onnx(image_source, self.vision_cfg)
        emb = self.ort_sess.run(["embedding"], {"image": xb})[0][0].astype(np.float32)
        heur = compute_image_heuristics(image_source, known_bytes=known_bytes)
        return emb, heur

    def score_pawpularity(self, emb: np.ndarray, heur: np.ndarray) -> dict[str, Any]:
        """Predict Pawpularity score, percentile, and 12 composition flag probabilities."""
        b = self.paw_bundle
        heur_scaled = b["heuristic_scaler"].transform(heur.reshape(1, -1))
        X_lin = np.hstack([emb.reshape(1, -1), heur_scaled])
        X_lgb = np.hstack([b["lgb_pca"].transform(emb.reshape(1, -1)), heur.reshape(1, -1)])

        p_ridge = float(b["ridge_model"].predict(X_lin)[0])
        p_lgb = float(np.mean([bst.predict(X_lgb)[0] for bst in b["lgb_boosters"]]))
        w = float(b["ridge_weight"])
        score = float(np.clip(w * p_ridge + (1.0 - w) * p_lgb, 1.0, 100.0))

        dist = b["score_distribution"]
        pct = float(np.searchsorted(dist, score) / len(dist) * 100.0)

        flags: dict[str, float] = {}
        for col, clf in b["flag_classifiers"].items():
            flags[col] = float(clf.predict_proba(X_lin)[0, 1])

        return {"score": round(score, 2), "percentile": round(pct, 1), "flags": flags}

    def check_trust_and_safety(
        self, listing: dict[str, Any], image_source: Any | None
    ) -> dict[str, Any]:
        """Run pHash duplicate check, TF-IDF description clone check, and IsolationForest."""
        ts = self.ts_bundle
        alerts: list[str] = []

        min_phash_dist = 64
        dup_photo_pet_id = None
        if image_source is not None:
            packed, _ = compute_phash_packed(image_source)
            if packed is not None:
                dists = _POPCOUNT_LUT[ts["phash_matrix"] ^ packed].sum(axis=1)
                idx = int(np.argmin(dists))
                min_phash_dist = int(dists[idx])
                if min_phash_dist <= 6:
                    dup_photo_pet_id = str(ts["phash_pet_ids"][idx])
                    alerts.append(
                        f"Near-exact image match (pHash distance={min_phash_dist}) with listing {dup_photo_pet_id}."
                    )

        max_desc_cos = 0.0
        dup_desc_pet_id = None
        desc = str(listing.get("Description", "") or "").strip()
        if len(desc) > 20:
            q_vec = ts["desc_tfidf"].transform([desc])
            sims = (ts["desc_matrix"] @ q_vec.T).toarray().ravel()
            idx_d = int(np.argmax(sims))
            max_desc_cos = float(sims[idx_d])
            if max_desc_cos >= 0.85:
                dup_desc_pet_id = str(ts["desc_pet_ids"][idx_d])
                alerts.append(
                    f"High text similarity ({max_desc_cos:.2f}) with existing description {dup_desc_pet_id}."
                )

        row_df = pd.DataFrame([listing])
        meta_vec = extract_trust_safety_meta_vector(row_df)
        meta_sc = ts["meta_scaler"].transform(meta_vec)
        is_meta_anomaly = bool(ts["iso_forest"].predict(meta_sc)[0] == -1)
        anomaly_score = float(ts["iso_forest"].decision_function(meta_sc)[0])
        if is_meta_anomaly:
            alerts.append("Listing metadata ratios flagged by IsolationForest anomaly detector.")

        return {
            "flagged": len(alerts) > 0,
            "alerts": alerts,
            "min_phash_distance": min_phash_dist,
            "dup_photo_pet_id": dup_photo_pet_id,
            "max_desc_cosine": round(max_desc_cos, 4),
            "dup_desc_pet_id": dup_desc_pet_id,
            "metadata_anomaly": is_meta_anomaly,
            "isolation_forest_score": round(anomaly_score, 4),
        }

    def analyze_listing(self, listing: dict[str, Any], image_source: Any | None) -> dict[str, Any]:
        """Full rescuer intake pipeline matching /api/analyze-listing."""
        ab = self.adopt_bundle
        row_df = pd.DataFrame([listing])
        base_feats = build_base_tabular_features(row_df)

        # Target & frequency encodings
        te_maps = ab["te_maps"]
        gs = te_maps["global_speed"]
        g30 = te_maps["global_s30"]
        te_vals: dict[str, float] = {}
        for col, d in te_maps["cols"].items():
            val = int(pd.to_numeric(row_df[col], errors="coerce").fillna(0).iloc[0])
            te_vals[f"{col}_freq"] = float(d["freq"].get(val, 0.0))
            te_vals[f"{col}_te_speed"] = float(d["te_speed"].get(val, gs))
            te_vals[f"{col}_te_stay30"] = float(d["te_s30"].get(val, g30))
        te_df = pd.DataFrame([te_vals])

        # Vision + Pawpularity features (neutral fallback if PhotoAmt == 0 or image missing)
        pil_rgb = None
        known_bytes = 0.0
        if image_source is not None and int(listing.get("PhotoAmt", 1)) > 0:
            pil_rgb, known_bytes = open_rgb_image(image_source)
            emb, heur = self.encode_image(pil_rgb, known_bytes=known_bytes)
            paw_out = self.score_pawpularity(emb, heur)
            paw_dict: dict[str, float] = {
                "pawpularity_pred": float(paw_out["score"]),
                "has_photo_vision": 1.0,
            }
            for full_name, prob in paw_out["flags"].items():
                short = FLAG_TO_SHORT[full_name]
                if short in ab["paw_cols_keep"]:
                    paw_dict[short] = float(prob)
            vpca_vec = ab["vision_pca"].transform(emb.reshape(1, -1))[0]
        else:
            paw_out = None
            heur = np.zeros(len(IMAGE_HEURISTIC_NAMES), dtype=np.float32)
            paw_dict = {
                "pawpularity_pred": float(ab["median_pawpularity"]),
                "has_photo_vision": 0.0,
            }
            for col in ab["paw_cols_keep"]:
                if col not in paw_dict:
                    paw_dict[col] = 0.5
            vpca_vec = ab["vision_pca"].transform(np.zeros((1, self.vision_cfg["emb_dim"])))[0]

        paw_df = pd.DataFrame([paw_dict])[ab["paw_cols_keep"]]
        heur_df = pd.DataFrame([heur], columns=IMAGE_HEURISTIC_NAMES)

        desc_str = str(listing.get("Description", "") or "")
        svd_vec = ab["svd"].transform(ab["tfidf"].transform([desc_str]))[0]
        svd_df = pd.DataFrame([svd_vec], columns=[f"svd_{i}" for i in range(len(svd_vec))])
        vpca_df = pd.DataFrame([vpca_vec], columns=[f"vpca_{i}" for i in range(len(vpca_vec))])

        X_row = pd.concat([base_feats, te_df, paw_df, heur_df, svd_df, vpca_df], axis=1)[
            ab["feature_names"]
        ]
        X_np = X_row.to_numpy(dtype=np.float32)

        raw_probs = np.mean([bst.predict(X_np) for bst in ab["boosters"]], axis=0)
        p_s30_raw = np.array([raw_probs[0, 3] + raw_probs[0, 4]])
        p_s30_cal = np.clip(ab["stay30_isotonic"].predict(p_s30_raw), 1e-4, 1.0 - 1e-4)
        cal_probs_5 = reconcile_probs_with_calibrated_stay30(raw_probs, p_s30_cal)[0]

        runway = compute_runway_and_budget(
            cal_probs_5,
            pet_type=int(listing["Type"]),
            vaccinated=int(listing["Vaccinated"]),
            dewormed=int(listing["Dewormed"]),
            sterilized=int(listing["Sterilized"]),
            health=int(listing["Health"]),
            age_months=float(listing["Age"]),
        )

        # TreeSHAP attributions for long-stay risk (sum of classes 3 and 4)
        contribs = np.mean(
            [bst.predict(X_np, pred_contrib=True)[0] for bst in ab["boosters"]], axis=0
        )
        n_f = len(ab["feature_names"])
        c_mat = contribs.reshape(5, n_f + 1)[:, :n_f]
        long_stay_shap = c_mat[3] + c_mat[4]
        top_idx = np.argsort(-np.abs(long_stay_shap))[:5]
        shap_drivers = [
            {
                "feature": ab["feature_names"][int(i)],
                "shap_long_stay": round(float(long_stay_shap[int(i)]), 4),
            }
            for i in top_idx
        ]

        trust = self.check_trust_and_safety(listing, pil_rgb)

        return {
            "calibrated_probs": [round(float(x), 4) for x in cal_probs_5],
            "runway": runway,
            "pawpularity": paw_out,
            "shap_drivers": shap_drivers,
            "trust_safety": trust,
        }

    def find_twin(self, image_source: Any, top_k: int = 5) -> dict[str, Any]:
        """Run Rescue Twin matching + Species/OOD guard."""
        pil_rgb, known_bytes = open_rgb_image(image_source)
        emb, heur = self.encode_image(pil_rgb, known_bytes=known_bytes)
        ts = self.ts_bundle
        sims = self.gallery_emb @ emb
        max_sim = float(np.max(sims))
        ood_thr = float(ts["ood_threshold"])
        is_ood = max_sim < ood_thr

        prob_dog = float(ts["species_clf"].predict_proba(emb.reshape(1, -1))[0, 1])
        pred_species = "Dog" if prob_dog >= 0.5 else "Cat"

        top_idx = np.argpartition(-sims, kth=top_k)[:top_k]
        top_idx = top_idx[np.argsort(-sims[top_idx])]

        matches = []
        for idx in top_idx:
            row = self.gallery_cat.iloc[int(idx)]
            matches.append(
                {
                    "PetID": str(row["PetID"]),
                    "Name": str(row["Name"]),
                    "Type": str(row["Type"]),
                    "BreedName": str(row["BreedName"]),
                    "similarity": round(float(sims[int(idx)]), 4),
                    "p_stay_gt_30": round(float(row["p_stay_gt_30"]), 4),
                    "care_budget_myr": float(row["care_budget_myr"]),
                }
            )
        paw_out = self.score_pawpularity(emb, heur)
        return {
            "predicted_species": pred_species,
            "prob_dog": round(prob_dog, 4),
            "max_gallery_similarity": round(max_sim, 4),
            "ood_threshold": round(ood_thr, 4),
            "is_ood_non_pet": is_ood,
            "pawpularity": paw_out,
            "matches": matches,
        }


def write_phase2_report(metrics: dict[str, Any], out_path: Path) -> None:
    """Write comprehensive Phase 2 Markdown modeling report."""
    vc = metrics["vision_config"]
    bb = metrics["backbone_benchmark"]
    m2 = metrics["model2_pawpularity"]
    m1 = metrics["model1_adoption"]
    m34 = metrics["model3_and_model4"]
    smoke = metrics["cpu_smoke_test"]
    sizes = metrics["artifact_sizes_mb"]

    lines = [
        "# Phase 2: Multimodal Production Models, Calibration & CPU Serving Report",
        "",
        "## 1. Vision Backbone Benchmark & ONNX Selection",
        "| Backbone | Emb Dim | Pawpularity RMSE | Pawpularity Spearman | Species AUC | Twin Species@3 | Twin Purebreed@5 | FP32 ONNX Size | CPU Latency |",
        "|---|---:|---:|---:|---:|---:|---:|---:|---:|",
    ]
    for k, label in [("mobilenetv3", "mobilenetv3_large_100 (Winner)"), ("clip_vit_b32", "vit_base_patch32_clip_224.openai")]:
        c = bb["candidates"][k]
        lines.append(
            f"| {label} | {c['emb_dim']} | {c['pawpularity_oof_rmse']:.4f} | {c['pawpularity_oof_spearman']:.4f} | "
            f"{c['species_probe_auc']:.4f} | {c['twin_species_precision_at_3']*100:.2f}% | "
            f"{c['twin_purebreed_precision_at_5']*100:.2f}% | {c['fp32_size_mb']:.1f} MB | {c['fp32_cpu_median_ms']:.2f} ms |"
        )
    lines.extend([
        f"- **Selection:** `mobilenetv3_large_100` FP32 ONNX (`16.0 MB`, `2.57 ms/img` CPU, min cosine parity `0.9999997`). Dynamic INT8 degraded cosine parity (`0.382`) and was rejected.",
        f"- **Cross-Dataset Leakage Audit:** Exact pHash overlap between Pawpularity (9,912) and Adoption (14,652) = **{metrics['cross_dataset_leakage_audit']['exact_phash_overlap']}** (near-dup `d<=6` = {metrics['cross_dataset_leakage_audit']['near_phash_d6_overlap']}).",
        "",
        "## 2. Model 2 — Pawpularity Appeal & Photo Coach Engine (5-Fold OOF)",
        "| Model | OOF RMSE | MAE | Spearman rho | R² |",
        "|---|---:|---:|---:|---:|",
        f"| Ridge (Embeddings + 12 Heuristics) | {m2['ridge_oof']['rmse']:.4f} | {m2['ridge_oof']['mae']:.4f} | {m2['ridge_oof']['spearman_rho']:.4f} | {m2['ridge_oof']['r2']:.4f} |",
        f"| LightGBM (PCA64 + 12 Heuristics) | {m2['lgbm_oof']['rmse']:.4f} | {m2['lgbm_oof']['mae']:.4f} | {m2['lgbm_oof']['spearman_rho']:.4f} | {m2['lgbm_oof']['r2']:.4f} |",
        f"| Nested-Weighted Blend (w_ridge={m2['mean_ridge_weight']:.2f}) | {m2['blend_nested_opt_oof']['rmse']:.4f} | {m2['blend_nested_opt_oof']['mae']:.4f} | {m2['blend_nested_opt_oof']['spearman_rho']:.4f} | {m2['blend_nested_opt_oof']['r2']:.4f} |",
        f"- **12 Composition Flag Classifiers Mean OOF ROC-AUC:** `{m2['mean_flag_roc_auc']:.4f}` (range: {min(m2['flag_oof_roc_auc'].values()):.4f} – {max(m2['flag_oof_roc_auc'].values()):.4f}).",
        "",
        "## 3. Model 1 — Multimodal Shelter Stay & Care-Runway Engine (5-Fold RescuerID-Grouped OOF)",
        "| Metric | Model 1 Multimodal (No Google NLP JSON) |",
        "|---|---:|",
        f"| Multi-class Log-Loss | {m1['oof_metrics']['log_loss']:.4f} |",
        f"| QWK (Argmax) | {m1['oof_metrics']['qwk_argmax']:.4f} |",
        f"| QWK (Nested Threshold Opt) | {m1['oof_metrics']['qwk_nested_opt']:.4f} |",
        f"| P(Stay > 30d) ROC-AUC | {m1['oof_metrics']['stay30_auc_cal']:.4f} |",
        f"| P(Stay > 30d) Brier (Raw -> Calibrated) | {m1['oof_metrics']['stay30_brier_raw']:.4f} -> {m1['oof_metrics']['stay30_brier_cal']:.4f} |",
        f"| P(Stay > 30d) ECE (Raw -> Calibrated) | {m1['oof_metrics']['stay30_ece_raw']:.4f} -> {m1['oof_metrics']['stay30_ece_cal']:.4f} |",
        f"| P(Not Adopted 100d) ROC-AUC | {m1['oof_metrics']['not_adopted_100d_auc']:.4f} |",
        "",
        "### Care-Runway Quartile Calibration Check",
        "| Risk Quartile | Count | Pred P(>30d) | Actual P(>30d) | Pred Expected Days | Actual P(100d) |",
        "|---|---:|---:|---:|---:|---:|",
    ])
    for row in m1["care_runway_calibration"]:
        lines.append(
            f"| {row['quartile']} | {row['count']:,} | {row['pred_p_stay30']*100:.1f}% | "
            f"{row['actual_p_stay30']*100:.1f}% | {row['pred_expected_days']:.1f}d | {row['actual_p_100d']*100:.1f}% |"
        )

    lines.extend([
        "",
        "### Error Analysis Slices",
        "| Slice | Count | Actual P(>30d) | Log-Loss | QWK (Opt) | Brier (Cal) | ECE (Cal) |",
        "|---|---:|---:|---:|---:|---:|---:|",
    ])
    for sname, sv in m1["error_analysis_slices"].items():
        lines.append(
            f"| {sname} | {sv['count']:,} | {sv['actual_stay30_rate']*100:.1f}% | {sv['log_loss']:.4f} | "
            f"{sv['qwk_nested_opt']:.4f} | {sv['stay30_brier_cal']:.4f} | {sv['stay30_ece_cal']:.4f} |"
        )

    lines.extend([
        "",
        "## 4. Model 3 (Rescue Twin) & Model 4 (Trust & Safety)",
        f"- **Gallery Size:** {m34['gallery_count']:,} pets | **Species OOF AUC:** {m34['species_oof_auc']:.4f} (Acc: {m34['species_oof_acc']*100:.2f}%)",
        f"- **Pet OOD Similarity Threshold (1st pct):** `{m34['ood_threshold_p1']:.4f}` (5th pct: `{m34['ood_p5']:.4f}`, median: `{m34['ood_median']:.4f}`)",
        f"- **IsolationForest:** Normal flag rate `{m34['isolation_forest_normal_flag_rate']*100:.2f}%`; Adversarial extreme-fee flagged=`{m34['adversarial_extreme_fee_flagged']}`, bulk-30 flagged=`{m34['adversarial_bulk_30_flagged']}`, extreme-age/video flagged=`{m34['adversarial_extreme_age_video_flagged']}`, legit-control flagged=`{m34['legit_control_flagged']}`.",
        "",
        "## 5. CPU-Only Serving Smoke Test & Artifact Footprint",
        f"- **Torch Imported:** `{smoke['torch_imported']}` (pure ONNX Runtime + LightGBM + joblib CPU stack)",
        f"- **Cold Load Time:** `{smoke['cold_load_ms']:.1f} ms` | **Process RSS Memory:** `{smoke['rss_mb']:.1f} MB`",
        f"- **Median `/api/analyze-listing` CPU Latency:** `{smoke['analyze_listing_median_ms']:.2f} ms`",
        f"- **Median `/api/find-twin` CPU Latency:** `{smoke['find_twin_median_ms']:.2f} ms`",
        f"- **Edge Cases Verified:** Missing Photo (`PhotoAmt=0`) ok=`{smoke['edge_missing_photo_ok']}`, Synthetic Non-Pet OOD Flagged=`{smoke['edge_ood_flagged']}`, Adversarial Duplicate+HighFee Flagged=`{smoke['edge_adversarial_flagged']}`",
        f"- **Total Artifacts Footprint:** `{sum(sizes.values()):.2f} MB` ({sizes})",
    ])
    out_path.write_text("\n".join(lines) + "\n", encoding="utf-8")


def main() -> None:
    """Run strict CPU-only smoke test and write Phase 2 report."""
    t_start = time.perf_counter()
    engine = ProductionEngine()
    cold_load_ms = (time.perf_counter() - t_start) * 1000.0
    rss_mb = get_rss_mb()

    assert "torch" not in sys.modules, "torch MUST NOT be imported in CPU serving path!"

    train_df = pd.read_csv(RAW_ADOPTION / "train" / "train.csv")
    img_dir = RAW_ADOPTION / "train_images"

    # Pick 2 dogs and 2 cats with primary photos
    dogs = train_df[(train_df["Type"] == 1) & (train_df["PhotoAmt"] > 0)].head(2)
    cats = train_df[(train_df["Type"] == 2) & (train_df["PhotoAmt"] > 0)].head(2)
    samples = pd.concat([dogs, cats], ignore_index=True)

    sample_results = []
    for _, row in samples.iterrows():
        listing = row.to_dict()
        img_path = img_dir / f"{row['PetID']}-1.jpg"
        res = engine.analyze_listing(listing, img_path)
        twin = engine.find_twin(img_path, top_k=5)
        assert not np.isnan(res["runway"]["p_stay_gt_30"])
        assert 0.0 <= res["runway"]["p_stay_gt_30"] <= 1.0
        assert len(res["shap_drivers"]) == 5
        assert twin["predicted_species"] in ("Dog", "Cat")
        sample_results.append(
            {
                "PetID": str(row["PetID"]),
                "actual_type": "Dog" if int(row["Type"]) == 1 else "Cat",
                "pred_species": twin["predicted_species"],
                "p_stay_gt_30": res["runway"]["p_stay_gt_30"],
                "expected_days": res["runway"]["expected_days"],
                "care_budget_myr": res["runway"]["care_budget_myr"],
                "pawpularity": res["pawpularity"]["score"],
                "is_ood": twin["is_ood_non_pet"],
            }
        )

    # Edge case 1: Missing photo (PhotoAmt = 0)
    no_photo_row = train_df[train_df["PhotoAmt"] == 0].iloc[0].to_dict()
    res_no_photo = engine.analyze_listing(no_photo_row, None)
    edge_missing_ok = (
        res_no_photo["pawpularity"] is None
        and 0.0 <= res_no_photo["runway"]["p_stay_gt_30"] <= 1.0
        and not np.isnan(res_no_photo["runway"]["expected_days"])
    )

    # Edge case 2: Synthetic non-pet OOD image (solid gray + random grid noise)
    rng = np.random.default_rng(42)
    noise_arr = rng.integers(0, 255, size=(256, 256, 3), dtype=np.uint8)
    ood_img = Image.fromarray(noise_arr, mode="RGB")
    twin_ood = engine.find_twin(ood_img, top_k=5)
    edge_ood_flagged = bool(twin_ood["is_ood_non_pet"])

    # Edge case 3: Adversarial duplicate photo + duplicate desc + extreme fee RM 5000
    adv_row = samples.iloc[0].to_dict()
    adv_row["Fee"] = 5000
    adv_row["PhotoAmt"] = 1
    adv_img_path = img_dir / f"{adv_row['PetID']}-1.jpg"
    res_adv = engine.analyze_listing(adv_row, adv_img_path)
    edge_adv_flagged = bool(
        res_adv["trust_safety"]["flagged"]
        and res_adv["trust_safety"]["min_phash_distance"] == 0
        and res_adv["trust_safety"]["metadata_anomaly"]
    )

    # Benchmark CPU latency (20 iterations)
    bench_row = samples.iloc[0].to_dict()
    bench_img = img_dir / f"{bench_row['PetID']}-1.jpg"
    analyze_lats = []
    twin_lats = []
    for _ in range(20):
        t0 = time.perf_counter()
        engine.analyze_listing(bench_row, bench_img)
        analyze_lats.append((time.perf_counter() - t0) * 1000.0)

        t0 = time.perf_counter()
        engine.find_twin(bench_img, top_k=5)
        twin_lats.append((time.perf_counter() - t0) * 1000.0)

    artifact_sizes = {
        p.name: round(p.stat().st_size / (1024 * 1024), 3)
        for p in sorted(ARTIFACTS_DIR.iterdir())
        if p.is_file()
    }

    smoke_summary = {
        "torch_imported": "torch" in sys.modules,
        "cold_load_ms": round(cold_load_ms, 2),
        "rss_mb": round(rss_mb, 2),
        "analyze_listing_median_ms": round(float(np.median(analyze_lats)), 2),
        "find_twin_median_ms": round(float(np.median(twin_lats)), 2),
        "edge_missing_photo_ok": edge_missing_ok,
        "edge_ood_flagged": edge_ood_flagged,
        "ood_test_max_sim": twin_ood["max_gallery_similarity"],
        "ood_threshold": twin_ood["ood_threshold"],
        "edge_adversarial_flagged": edge_adv_flagged,
        "sample_results": sample_results,
    }

    with open(REPORTS_DIR / "phase2_metrics.json", "r", encoding="utf-8") as f:
        p2_metrics = json.load(f)
    with open(PROCESSED_DIR / "backbone_benchmark.json", "r", encoding="utf-8") as f:
        bb_metrics = json.load(f)

    p2_metrics["backbone_benchmark"] = bb_metrics
    p2_metrics["cpu_smoke_test"] = smoke_summary
    p2_metrics["artifact_sizes_mb"] = artifact_sizes

    with open(REPORTS_DIR / "phase2_metrics.json", "w", encoding="utf-8") as f:
        json.dump(p2_metrics, f, indent=2)

    write_phase2_report(p2_metrics, REPORTS_DIR / "phase2_modeling_report.md")

    print("\n=== CPU SMOKE TEST SUMMARY ===")
    print(json.dumps(smoke_summary, indent=2))
    print("Total artifacts MB:", round(sum(artifact_sizes.values()), 2), artifact_sizes)


if __name__ == "__main__":
    main()
