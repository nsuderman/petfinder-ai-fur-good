# UntilHome + Rescue Twin — PetFinder.my AI Fur Good

A dual-sided, near-zero-cost digital fundraising platform built for the **PetFinder.my - AI Fur Good** Kaggle Research Hackathon.

## Product Concept
1. **UntilHome (Rescuer & Donor Care-Runway Engine):** Uses a calibrated multimodal LightGBM survival model (tabular + VADER/TF-IDF text + MobileNetV3 ONNX vision embeddings + Pawpularity signals) to estimate expected shelter stay duration and package transparent, need-based care & medical micro-sponsorships (Food & Care runway, Deworming, Vaccination, Sterilization, Vet Care) alongside TreeSHAP explainability and an AI Photo Appeal Coach.
2. **Rescue Twin (Pet-Owner Matcher & Micro-Donations):** Pet owners upload a photo of their own dog or cat; our 16 MB `mobilenetv3_large_100` ONNX encoder (~2.6 ms CPU inference) matches them with visually similar rescue animals from the 14,652-pet shelter gallery and generates a shareable keepsake card unlocked via a simulated RM 12 ($2.79) micro-donation.
3. **Trust & Safety Screener:** Perceptual hashing (`pHash`), embedding cosine duplicate detection, description TF-IDF cosine similarity, IsolationForest metadata anomaly detection, deterministic anti-abuse rules, and a vision species/OOD guard protect donors from duplicate, scraped, or spam listings.

## Repository Structure
- `src/ml/` — Reproducible EDA, leakage-free `RescuerID`-grouped CV folds, vision backbone benchmarking & ONNX export, production model training, and CPU-only inference verification.
- `backend/` — Pure-CPU FastAPI inference service (`onnxruntime` + `lightgbm` + SQLite simulated fundraising ledger). Zero `torch` dependency at serve time.
- `frontend/` — React + Vite + TypeScript + Tailwind editorial web application (Sponsor Runway, Rescue Twin Studio, Rescuer Intake, Model & Economics).
- `tests/` — Automated FastAPI `TestClient` integration tests.
- `reports/` — Quantitative Phase 1 & Phase 2 validation reports and metric JSONs.
- `notebooks/` — Public Kaggle Notebook mirror.
- `artifacts/` — Exported `vision_config.json` (large binary `.onnx`, `.joblib`, `.npy`, `.parquet` artifacts and raw Kaggle `data/` are excluded from git; reproduce via `src/ml/`).

## Reproducing the ML Pipeline
Requires Python 3.12 (`uv`) and the `petfinder-ai-fur-good` Kaggle starter dataset in `data/raw/`:
```bash
uv venv --python 3.12
uv pip install -e .
.venv/bin/python src/ml/eda_and_baselines.py
CUDA_VISIBLE_DEVICES=0 .venv/bin/python src/ml/extract_vision_embeddings.py
.venv/bin/python src/ml/train_production_models.py
.venv/bin/python src/ml/verify_artifacts.py
```

## Running the Web App Locally
```bash
# 1. Build frontend production bundle
cd frontend && npm install && npm run build && cd ..

# 2. Run automated backend tests
.venv/bin/pytest -v tests/test_api.py

# 3. Start FastAPI CPU server (serves both /api/* and built React SPA)
.venv/bin/uvicorn backend.app:app --host 127.0.0.1 --port 8088
```
