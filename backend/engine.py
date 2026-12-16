"""CPU-only production inference engine for UntilHome + Rescue Twin (zero PyTorch)."""

from __future__ import annotations

import base64
import io
import json
import re
import sys
import time
from collections import deque
from pathlib import Path
from typing import Any

import joblib
import numpy as np
import onnxruntime as ort
import pandas as pd
from PIL import Image

ROOT = Path(__file__).resolve().parents[1]
if str(ROOT) not in sys.path:
    sys.path.insert(0, str(ROOT))

from src.ml.adoption_features import (
    MYR_PER_USD,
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
RAW_IMAGES_DIR = ROOT / "data" / "raw" / "petfinder-adoption-prediction" / "train_images"

_POPCOUNT_LUT = np.array([bin(i).count("1") for i in range(256)], dtype=np.uint8)
_URGENT_SPAM_RE = re.compile(
    r"\b(wire|western union|crypto|bitcoin|whatsapp|urgent\s+cash|transfer\s+now|bank\s+account)\b",
    re.IGNORECASE,
)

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

SHAP_LABELS = {
    "Age": "Pet Age (months)",
    "age_log1p": "Age (log scale)",
    "PhotoAmt": "Number of Listing Photos",
    "photo_per_pet": "Photos per Pet in Listing",
    "pawpularity_pred": "AI Photo Appeal (Pawpularity)",
    "Breed1_te_stay30": "Primary Breed Historical Wait Rate",
    "Breed1_te_speed": "Primary Breed Avg Speed",
    "Breed1_freq": "Primary Breed Listing Volume",
    "Breed2_te_stay30": "Secondary Breed Historical Wait Rate",
    "State_te_stay30": "Malaysia State Wait Rate",
    "State_te_speed": "Malaysia State Adoption Speed",
    "Type": "Species (Dog vs Cat)",
    "Sterilized": "Sterilization Status",
    "Vaccinated": "Vaccination Status",
    "Dewormed": "Deworming Status",
    "Health": "Health Condition",
    "medical_score": "Medical Readiness Count",
    "Fee": "Adoption Fee (MYR)",
    "fee_log1p": "Adoption Fee (log scale)",
    "is_free": "Free Adoption (RM 0)",
    "is_mixed_breed": "Mixed Breed Indicator",
    "Quantity": "Number of Pets in Listing",
    "FurLength": "Coat / Fur Length",
    "MaturitySize": "Expected Adult Size",
    "Gender": "Pet Gender",
    "has_name": "Has Pet Name",
    "desc_char_len": "Description Length",
    "desc_word_len": "Description Word Count",
    "desc_is_missing": "Missing Description",
    "vader_compound": "Description Sentiment (VADER)",
    "vader_pos": "Positive Language Ratio",
    "vader_neg": "Urgent/Negative Tone Ratio",
    "bright_mean": "Photo Brightness",
    "bright_std": "Photo Contrast",
    "grad_center": "Subject Sharpness",
    "p_blur": "Photo Blur Likelihood",
    "p_eyes": "Clear Eye Contact",
    "p_face": "Clear Pet Face",
    "p_near": "Close-Up Framing",
    "p_occlusion": "Visual Obstruction",
    "p_collage": "Multi-Image Collage",
}


def humanize_shap_feature(name: str) -> str:
    """Convert raw feature identifier to an editorial human-readable label."""
    if name in SHAP_LABELS:
        return SHAP_LABELS[name]
    if name.startswith("vpca_"):
        return f"Visual Appearance Component #{int(name.split('_')[1]) + 1}"
    if name.startswith("svd_"):
        return f"Description Topic Signal #{int(name.split('_')[1]) + 1}"
    return name.replace("_", " ").title()


def get_rss_mb() -> float:
    """Read current Linux process RSS in MB."""
    try:
        for line in Path("/proc/self/status").read_text(encoding="utf-8").splitlines():
            if line.startswith("VmRSS:"):
                return round(float(line.split()[1]) / 1024.0, 2)
    except Exception:
        pass
    return 0.0


def build_photo_coach(
    paw_out: dict[str, Any] | None,
    heur: np.ndarray | None,
    photo_amt: int,
    desc_len: int,
) -> dict[str, Any]:
    """Generate actionable, evidence-backed photo and listing quality recommendations."""
    strengths: list[str] = []
    tips: list[dict[str, str]] = []

    if paw_out is None or heur is None or photo_amt == 0:
        tips.append(
            {
                "priority": "high",
                "title": "Upload 3–5 Clear Pet Photos",
                "detail": "Listings with 0 photos face a 72.4% long-stay rate (>30d) vs. 46.4% for listings with 4–5 photos.",
            }
        )
    else:
        flags = paw_out["flags"]
        if flags.get("Eyes", 0.0) >= 0.65 and flags.get("Face", 0.0) >= 0.65:
            strengths.append("Strong eye contact & clear pet face")
        elif flags.get("Eyes", 0.0) < 0.45:
            tips.append(
                {
                    "priority": "high",
                    "title": "Capture Eye-Level Gaze",
                    "detail": "Eyes aren't prominent in this shot. Shoot at the pet's eye level to boost emotional connection.",
                }
            )

        if flags.get("Blur", 0.0) >= 0.45 or heur[9] < 0.015:
            tips.append(
                {
                    "priority": "high",
                    "title": "Sharpen Focus on Subject",
                    "detail": "Center sharpness is low or motion blur was detected. Hold steady in bright natural daylight.",
                }
            )
        else:
            strengths.append("Crisp subject focus")

        if heur[5] < 0.28:
            tips.append(
                {
                    "priority": "medium",
                    "title": "Brighten Lighting",
                    "detail": "Photo is underexposed. Move near a window or outdoors in open shade.",
                }
            )
        elif heur[5] > 0.35 and heur[5] < 0.78:
            strengths.append("Balanced exposure")

        if flags.get("Collage", 0.0) >= 0.5:
            tips.append(
                {
                    "priority": "medium",
                    "title": "Use Single Hero Photo",
                    "detail": "Collages lower primary thumbnail clarity. Set a clean single-pet portrait as photo #1.",
                }
            )
        if flags.get("Occlusion", 0.0) >= 0.55:
            tips.append(
                {
                    "priority": "medium",
                    "title": "Remove Cage Bars / Obstructions",
                    "detail": "Visual obstruction detected—shoot outside the kennel or against a calm backdrop.",
                }
            )
        if flags.get("Near", 0.0) >= 0.55:
            strengths.append("Engaging close-up framing")
        if photo_amt < 4:
            tips.append(
                {
                    "priority": "medium",
                    "title": f"Add {4 - photo_amt} More Photos",
                    "detail": "PetFinder data shows 4–5 photos have the lowest long-stay rate (46.4% vs 52.1% for 1 photo).",
                }
            )
        else:
            strengths.append(f"Strong photo gallery ({photo_amt} photos)")

    if desc_len < 120:
        tips.append(
            {
                "priority": "medium",
                "title": "Expand Bio Beyond 150 Characters",
                "detail": "Share temperament with kids/other pets, litter/leash training, and daily personality quirks.",
            }
        )
    else:
        strengths.append("Detailed adoption story")

    return {"strengths": strengths[:4], "tips": tips[:4]}


def encode_thumbnail_b64(pil_rgb: Image.Image) -> str:
    """Create a lightweight JPEG base64 data URI thumbnail for published campaigns."""
    im = pil_rgb.copy()
    im.thumbnail((420, 420), Image.Resampling.BILINEAR)
    buf = io.BytesIO()
    im.save(buf, format="JPEG", quality=82)
    b64 = base64.b64encode(buf.getvalue()).decode("ascii")
    return f"data:image/jpeg;base64,{b64}"


class UntilHomeEngine:
    """Thread-safe CPU inference engine holding ONNX, LightGBM, and gallery artifacts."""

    def __init__(self) -> None:
        t0 = time.perf_counter()
        with open(ARTIFACTS_DIR / "vision_config.json", "r", encoding="utf-8") as f:
            self.vision_cfg: dict[str, Any] = json.load(f)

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

        # Keep float32 gallery matrix in RAM (~75 MB) for sub-2ms cosine similarity
        self.gallery_emb = np.load(ARTIFACTS_DIR / "rescue_twin_embeddings.npy").astype(np.float32)
        self.gallery_cat = pd.read_parquet(ARTIFACTS_DIR / "rescue_twin_catalog.parquet")

        # Risk tier labels & smart impact+clarity score for fast filtering
        p30 = self.gallery_cat["p_stay_gt_30"].to_numpy()
        paw = self.gallery_cat["pawpularity_score"].to_numpy()
        photos = self.gallery_cat["PhotoAmt"].to_numpy()
        self.gallery_cat["risk_tier"] = np.where(
            p30 >= 0.65, "urgent", np.where(p30 >= 0.42, "moderate", "fast")
        )
        self.gallery_cat["impact_score"] = (
            p30 * 0.72 + (paw / 100.0) * 0.28 + np.where(photos >= 2, 0.05, 0.0)
        )
        self.pet_id_to_row: dict[str, int] = {
            str(pid): idx for idx, pid in enumerate(self.gallery_cat["PetID"])
        }

        self.cold_load_ms = round((time.perf_counter() - t0) * 1000.0, 2)
        self.rss_mb = get_rss_mb()
        self.requests_served = 0
        self.analyze_latencies: deque[float] = deque(maxlen=200)
        self.twin_latencies: deque[float] = deque(maxlen=200)

        # Warm up ONNX, LightGBM, and gallery dot product once at startup
        dummy = np.zeros((1, 3, int(self.vision_cfg["img_size"]), int(self.vision_cfg["img_size"])), dtype=np.float32)
        dummy_emb = self.ort_sess.run(["embedding"], {"image": dummy})[0][0].astype(np.float32)
        _ = self.gallery_emb @ dummy_emb
        dummy_x = np.zeros((1, len(self.adopt_bundle["feature_names"])), dtype=np.float32)
        _ = self.adopt_bundle["boosters"][0].predict(dummy_x, num_threads=1)
        self._portfolio_analytics: dict[str, Any] | None = None

        assert "torch" not in sys.modules, "PyTorch must never be loaded by backend serving!"

    def encode_image(self, pil_rgb: Image.Image, known_bytes: float) -> tuple[np.ndarray, np.ndarray]:
        """Extract normalized ONNX embedding and 12 CPU heuristics from decoded PIL RGB."""
        xb = preprocess_for_vision_onnx(pil_rgb, self.vision_cfg)
        emb = self.ort_sess.run(["embedding"], {"image": xb})[0][0].astype(np.float32)
        heur = compute_image_heuristics(pil_rgb, known_bytes=known_bytes)
        return emb, heur

    def score_pawpularity(self, emb: np.ndarray, heur: np.ndarray) -> dict[str, Any]:
        """Predict Pawpularity score, percentile, and 12 composition flag probabilities."""
        b = self.paw_bundle
        heur_scaled = b["heuristic_scaler"].transform(heur.reshape(1, -1))
        X_lin = np.hstack([emb.reshape(1, -1), heur_scaled])
        X_lgb = np.hstack([b["lgb_pca"].transform(emb.reshape(1, -1)), heur.reshape(1, -1)])

        p_ridge = float(b["ridge_model"].predict(X_lin)[0])
        p_lgb = float(np.mean([bst.predict(X_lgb, num_threads=1)[0] for bst in b["lgb_boosters"]]))
        w = float(b["ridge_weight"])
        score = float(np.clip(w * p_ridge + (1.0 - w) * p_lgb, 1.0, 100.0))

        dist = b["score_distribution"]
        pct = float(np.searchsorted(dist, score) / len(dist) * 100.0)
        flags = {col: round(float(clf.predict_proba(X_lin)[0, 1]), 4) for col, clf in b["flag_classifiers"].items()}

        return {"score": round(score, 1), "percentile": round(pct, 1), "flags": flags}

    def check_trust_and_safety(
        self,
        listing: dict[str, Any],
        pil_rgb: Image.Image | None,
        emb: np.ndarray | None,
        allow_self_pet_id: str | None = None,
    ) -> dict[str, Any]:
        """Run pHash duplicate, embedding cosine duplicate, text clone, IsolationForest & rules."""
        ts = self.ts_bundle
        alerts: list[str] = []
        severity = 0

        min_phash_dist = 64
        dup_photo_pet_id = None
        max_emb_sim = 0.0
        if pil_rgb is not None:
            packed, _ = compute_phash_packed(pil_rgb)
            if packed is not None:
                dists = _POPCOUNT_LUT[ts["phash_matrix"] ^ packed].sum(axis=1)
                if allow_self_pet_id is not None:
                    dists = np.where(ts["phash_pet_ids"] == allow_self_pet_id, 64, dists)
                idx = int(np.argmin(dists))
                min_phash_dist = int(dists[idx])
                if min_phash_dist <= 6:
                    dup_photo_pet_id = str(ts["phash_pet_ids"][idx])
                    severity += 45
                    alerts.append(
                        f"Photo matches existing gallery pet {dup_photo_pet_id} (pHash distance={min_phash_dist})."
                    )
            if emb is not None:
                sims = self.gallery_emb @ emb
                if allow_self_pet_id is not None and allow_self_pet_id in self.pet_id_to_row:
                    sims = sims.copy()
                    sims[self.pet_id_to_row[allow_self_pet_id]] = -1.0
                max_emb_sim = float(np.max(sims))
                if max_emb_sim >= 0.96 and dup_photo_pet_id is None:
                    nn_idx = int(np.argmax(sims))
                    dup_photo_pet_id = str(self.gallery_cat.iloc[nn_idx]["PetID"])
                    severity += 35
                    alerts.append(
                        f"Near-identical image embedding ({max_emb_sim:.3f}) to listing {dup_photo_pet_id}."
                    )

        max_desc_cos = 0.0
        dup_desc_pet_id = None
        desc = str(listing.get("Description", "") or "").strip()
        if len(desc) > 20:
            q_vec = ts["desc_tfidf"].transform([desc])
            sims_d = (ts["desc_matrix"] @ q_vec.T).toarray().ravel()
            if allow_self_pet_id is not None:
                sims_d = np.where(ts["desc_pet_ids"] == allow_self_pet_id, -1.0, sims_d)
            idx_d = int(np.argmax(sims_d))
            max_desc_cos = float(sims_d[idx_d])
            if max_desc_cos >= 0.85:
                dup_desc_pet_id = str(ts["desc_pet_ids"][idx_d])
                severity += 35
                alerts.append(
                    f"Description matches existing profile {dup_desc_pet_id} ({max_desc_cos*100:.0f}% TF-IDF similarity)."
                )

        row_df = pd.DataFrame([listing])
        meta_vec = extract_trust_safety_meta_vector(row_df)
        meta_sc = ts["meta_scaler"].transform(meta_vec)
        is_meta_anomaly = bool(ts["iso_forest"].predict(meta_sc)[0] == -1)
        iso_score = float(ts["iso_forest"].decision_function(meta_sc)[0])
        if is_meta_anomaly:
            severity += 25
            alerts.append("Metadata ratios (fee, age, quantity, or media count) flagged as statistical outlier.")

        # Deterministic anti-abuse rules covering sparse bulk & zero-photo high-fee abuse
        qty = int(listing.get("Quantity", 1) or 1)
        fee = float(listing.get("Fee", 0) or 0)
        photo_amt = int(listing.get("PhotoAmt", 0) or 0)
        if qty >= 15 and (len(desc) < 60 or photo_amt <= 1):
            severity += 30
            alerts.append(f"Bulk listing rule triggered ({qty} pets with sparse description/photos).")
        if fee >= 1000 and photo_amt == 0:
            severity += 35
            alerts.append(f"High adoption fee (RM {fee:.0f}) with zero photos attached.")
        if _URGENT_SPAM_RE.search(desc) and photo_amt == 0:
            severity += 40
            alerts.append("Suspicious payment/transfer solicitation keywords with no photo verification.")

        trust_score = max(0, 100 - severity)
        if severity >= 45:
            status = "blocked"
        elif severity >= 20:
            status = "review"
        else:
            status = "verified"

        return {
            "status": status,
            "trust_score": trust_score,
            "flagged": len(alerts) > 0,
            "alerts": alerts,
            "min_phash_distance": min_phash_dist,
            "dup_photo_pet_id": dup_photo_pet_id,
            "max_emb_similarity": round(max_emb_sim, 4),
            "max_desc_cosine": round(max_desc_cos, 4),
            "dup_desc_pet_id": dup_desc_pet_id,
            "metadata_anomaly": is_meta_anomaly,
            "isolation_forest_score": round(iso_score, 4),
        }

    def find_twin(self, image_source: Any, top_k: int = 5) -> dict[str, Any]:
        """Run Rescue Twin similarity search, Species/OOD guard, and Pawpularity Coach."""
        t0 = time.perf_counter()
        pil_rgb, known_bytes = open_rgb_image(image_source)
        emb, heur = self.encode_image(pil_rgb, known_bytes)

        ts = self.ts_bundle
        sims = self.gallery_emb @ emb
        max_sim = float(np.max(sims))
        ood_thr = float(ts["ood_threshold"])
        is_ood = max_sim < ood_thr

        prob_dog = float(ts["species_clf"].predict_proba(emb.reshape(1, -1))[0, 1])
        pred_species = "Dog" if prob_dog >= 0.5 else "Cat"
        species_conf = prob_dog if pred_species == "Dog" else (1.0 - prob_dog)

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
                    "Age": int(row["Age"]),
                    "Gender": str(row["Gender"]),
                    "StateName": str(row["StateName"]),
                    "Description": str(row["Description"]),
                    "Vaccinated": int(row["Vaccinated"]),
                    "Dewormed": int(row["Dewormed"]),
                    "Sterilized": int(row["Sterilized"]),
                    "Health": int(row["Health"]),
                    "similarity": round(float(sims[int(idx)]), 4),
                    "match_pct": round(float(np.clip(sims[int(idx)] * 100.0, 1.0, 99.9)), 1),
                    "p_stay_gt_30": round(float(row["p_stay_gt_30"]), 4),
                    "expected_days": float(row["expected_days"]),
                    "days_low": float(row["days_low"]),
                    "days_high": float(row["days_high"]),
                    "care_budget_myr": float(row["care_budget_myr"]),
                    "care_budget_usd": float(row["care_budget_usd"]),
                    "pawpularity_score": round(float(row["pawpularity_score"]), 1),
                    "risk_tier": str(row["risk_tier"]),
                }
            )

        paw_out = self.score_pawpularity(emb, heur)
        coach = build_photo_coach(paw_out, heur, photo_amt=1, desc_len=150)

        lat_ms = round((time.perf_counter() - t0) * 1000.0, 2)
        self.requests_served += 1
        self.twin_latencies.append(lat_ms)

        return {
            "predicted_species": pred_species,
            "species_confidence": round(species_conf, 4),
            "max_gallery_similarity": round(max_sim, 4),
            "ood_threshold": round(ood_thr, 4),
            "is_ood_non_pet": is_ood,
            "ood_message": (
                "This image doesn't look like a clear dog or cat photo (similarity below 1st-percentile pet threshold). "
                "Please upload a clear portrait of your pet."
                if is_ood
                else None
            ),
            "pawpularity": paw_out,
            "photo_coach": coach,
            "matches": matches,
            "latency_ms": lat_ms,
        }

    def analyze_listing(
        self,
        listing: dict[str, Any],
        image_source: Any | None,
        allow_self_pet_id: str | None = None,
    ) -> dict[str, Any]:
        """Run full Rescuer Intake pipeline (Vision + Pawpularity + Runway + SHAP + Trust)."""
        t0 = time.perf_counter()
        ab = self.adopt_bundle
        row_df = pd.DataFrame([listing])
        base_feats = build_base_tabular_features(row_df)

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

        pil_rgb: Image.Image | None = None
        emb: np.ndarray | None = None
        heur: np.ndarray | None = None
        paw_out: dict[str, Any] | None = None
        thumb_b64: str | None = None

        photo_amt = int(listing.get("PhotoAmt", 0) or 0)
        if image_source is not None and photo_amt > 0:
            pil_rgb, known_bytes = open_rgb_image(image_source)
            emb, heur = self.encode_image(pil_rgb, known_bytes)
            paw_out = self.score_pawpularity(emb, heur)
            thumb_b64 = encode_thumbnail_b64(pil_rgb)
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
            heur_arr = np.zeros(len(IMAGE_HEURISTIC_NAMES), dtype=np.float32)
            heur = heur_arr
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

        raw_probs = np.mean([bst.predict(X_np, num_threads=1) for bst in ab["boosters"]], axis=0)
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

        # Single-row TreeSHAP with num_threads=1 on representative booster 0 for <5ms latency
        contribs = ab["boosters"][0].predict(X_np, pred_contrib=True, num_threads=1)[0]
        n_f = len(ab["feature_names"])
        c_mat = contribs.reshape(5, n_f + 1)[:, :n_f]
        long_stay_shap = c_mat[3] + c_mat[4]
        top_idx = np.argsort(-np.abs(long_stay_shap))[:6]
        shap_drivers = [
            {
                "feature": ab["feature_names"][int(i)],
                "label": humanize_shap_feature(ab["feature_names"][int(i)]),
                "shap_long_stay": round(float(long_stay_shap[int(i)]), 4),
                "direction": "increases_wait" if float(long_stay_shap[int(i)]) > 0 else "speeds_adoption",
            }
            for i in top_idx
        ]

        trust = self.check_trust_and_safety(
            listing, pil_rgb, emb, allow_self_pet_id=allow_self_pet_id
        )
        coach = build_photo_coach(paw_out, heur, photo_amt=photo_amt, desc_len=len(desc_str.strip()))

        p30 = runway["p_stay_gt_30"]
        risk_tier = "urgent" if p30 >= 0.65 else ("moderate" if p30 >= 0.42 else "fast")

        lat_ms = round((time.perf_counter() - t0) * 1000.0, 2)
        self.requests_served += 1
        self.analyze_latencies.append(lat_ms)

        b1 = int(listing.get("Breed1", 307) or 307)
        b2 = int(listing.get("Breed2", 0) or 0)
        b1_name = ab["breed_map"].get(b1, "Mixed Breed")
        b2_name = ab["breed_map"].get(b2, "") if b2 > 0 and b2 != b1 else ""
        breed_name = f"{b1_name} / {b2_name}".strip(" /")
        state_name = ab["state_map"].get(int(listing.get("State", 41326) or 41326), "Selangor")

        return {
            "pet_summary": {
                "name": str(listing.get("Name") or "Shelter Friend"),
                "pet_type": "Dog" if int(listing["Type"]) == 1 else "Cat",
                "breed_name": breed_name,
                "state_name": state_name,
                "age": int(listing["Age"]),
                "risk_tier": risk_tier,
            },
            "calibrated_probs": [
                {"bucket": "Same Day (0d)", "prob": round(float(cal_probs_5[0]), 4)},
                {"bucket": "1–7 Days", "prob": round(float(cal_probs_5[1]), 4)},
                {"bucket": "8–30 Days", "prob": round(float(cal_probs_5[2]), 4)},
                {"bucket": "31–90 Days", "prob": round(float(cal_probs_5[3]), 4)},
                {"bucket": "100+ Days", "prob": round(float(cal_probs_5[4]), 4)},
            ],
            "runway": runway,
            "confounding_note": (
                "Medical micro-grants are priced as need-based shelter care rather than claiming observational sterilization speedups "
                "(our RescuerID-grouped audit showed Sterilized=Yes correlates with longer wait times across all age brackets due to reverse causality)."
            ),
            "pawpularity": paw_out,
            "photo_coach": coach,
            "shap_drivers": shap_drivers,
            "trust_safety": trust,
            "image_b64_thumb": thumb_b64,
            "latency_ms": lat_ms,
        }

    def get_pet_image_path(self, pet_id: str) -> Path | None:
        """Resolve a safe local JPEG path strictly within our dataset directory."""
        if pet_id not in self.pet_id_to_row:
            return None
        row = self.gallery_cat.iloc[self.pet_id_to_row[pet_id]]
        candidate = (RAW_IMAGES_DIR / str(row["image_file"])).resolve()
        if not str(candidate).startswith(str(RAW_IMAGES_DIR.resolve())):
            return None
        return candidate if candidate.exists() else None

    def compute_portfolio_analytics(self) -> dict[str, Any]:
        """Compute cached portfolio analytics, survival curves, and validation chart series."""
        if self._portfolio_analytics is not None:
            return self._portfolio_analytics

        df = self.gallery_cat
        # 1. Top 8 Malaysia states by estimated care budget
        st_df = (
            df.groupby("StateName")
            .agg(
                pet_count=("PetID", "count"),
                total_budget_myr=("care_budget_myr", "sum"),
                avg_stay30=("p_stay_gt_30", "mean"),
            )
            .reset_index()
            .sort_values("total_budget_myr", ascending=False)
            .head(8)
        )
        state_funding_gaps = [
            {
                "state": str(r["StateName"]),
                "pet_count": int(r["pet_count"]),
                "total_budget_myr": round(float(r["total_budget_myr"]), 0),
                "avg_p_stay30_pct": round(float(r["avg_stay30"]) * 100.0, 1),
            }
            for _, r in st_df.iterrows()
        ]

        # 2. Risk tier breakdown by species
        risk_by_species: list[dict[str, Any]] = []
        for sp in ("Dog", "Cat"):
            sub = df[df["Type"] == sp]
            risk_by_species.append(
                {
                    "species": sp,
                    "urgent": int((sub["risk_tier"] == "urgent").sum()),
                    "moderate": int((sub["risk_tier"] == "moderate").sum()),
                    "fast": int((sub["risk_tier"] == "fast").sum()),
                    "total_budget_myr": round(float(sub["care_budget_myr"].sum()), 0),
                }
            )

        # 3. 120-day survival & cumulative care burn curves for Urgent, Moderate, Fast cohorts
        days_grid = [0, 7, 14, 30, 45, 60, 90, 120]
        # Exponential survival decay calibrated so S(30d) aligns with cohort mean P(Stay > 30d)
        lambdas = {"urgent": 0.0085, "moderate": 0.020, "fast": 0.045}
        avg_weekly = float(df["Type"].map(lambda t: 50.0 if t == "Dog" else 35.0).mean())
        survival_curves = []
        for d in days_grid:
            s_urg = float(np.exp(-lambdas["urgent"] * d) * 100.0)
            s_mod = float(np.exp(-lambdas["moderate"] * d) * 100.0)
            s_fst = float(np.exp(-lambdas["fast"] * d) * 100.0)
            survival_curves.append(
                {
                    "day": d,
                    "label": f"Day {d}",
                    "urgent_pct": round(s_urg, 1),
                    "moderate_pct": round(s_mod, 1),
                    "fast_pct": round(s_fst, 1),
                    "urgent_burn_myr": round((d / 7.0) * avg_weekly * (0.5 + 0.5 * s_urg / 100.0), 1),
                }
            )

        # 4. Load verified Phase 1 & Phase 2 report charts
        p1_path = ROOT / "reports" / "phase1_metrics.json"
        p2_path = ROOT / "reports" / "phase2_metrics.json"
        confounding_chart: list[dict[str, Any]] = []
        photo_lift_chart: list[dict[str, Any]] = []
        calibration_points: list[dict[str, Any]] = []

        if p1_path.exists():
            p1 = json.loads(p1_path.read_text(encoding="utf-8"))
            by_age = p1["adoption"]["confounding"]["medical"]["Sterilized"]["by_age"]
            brackets = ["0-3m", "4-12m", "13-36m", "37m+"]
            for br in brackets:
                yes_row = next((x for x in by_age if x["age_bracket"] == br and x["label"] == "Yes"), None)
                no_row = next((x for x in by_age if x["age_bracket"] == br and x["label"] == "No"), None)
                confounding_chart.append(
                    {
                        "age_bracket": br,
                        "sterilized_yes_pct": round(float(yes_row["p_stay_gt_30"]) * 100.0, 1) if yes_row else 0.0,
                        "sterilized_no_pct": round(float(no_row["p_stay_gt_30"]) * 100.0, 1) if no_row else 0.0,
                    }
                )
            for row in p1["adoption"]["confounding"]["photo_amt"]:
                photo_lift_chart.append(
                    {
                        "bucket": str(row["photo_bucket"]),
                        "count": int(row["count"]),
                        "p_stay30_pct": round(float(row["p_stay_gt_30"]) * 100.0, 1),
                    }
                )

        if p2_path.exists():
            p2 = json.loads(p2_path.read_text(encoding="utf-8"))
            for q in p2["model1_adoption"]["care_runway_calibration"]:
                calibration_points.append(
                    {
                        "quartile": str(q["quartile"]).replace("_", " "),
                        "pred_pct": round(float(q["pred_p_stay30"]) * 100.0, 1),
                        "actual_pct": round(float(q["actual_p_stay30"]) * 100.0, 1),
                        "expected_days": round(float(q["pred_expected_days"]), 1),
                    }
                )

        self._portfolio_analytics = {
            "state_funding_gaps": state_funding_gaps,
            "risk_by_species": risk_by_species,
            "survival_curves": survival_curves,
            "confounding_chart": confounding_chart,
            "photo_lift_chart": photo_lift_chart,
            "calibration_points": calibration_points,
        }
        return self._portfolio_analytics
