# UntilHome + Rescue Twin — PetFinder.my AI Fur Good

**Live Demo:** [https://petfinder.sudcosolutions.com](https://petfinder.sudcosolutions.com)

A dual-workspace, near-zero-cost digital fundraising & Shelter Operations ERP platform built for the **PetFinder.my - AI Fur Good** Kaggle Research Hackathon.

## Two Workspaces, Four Integrated ML Engines
### 1. Donor & Twin Portal
- **Sponsor Runway:** Calibrated multimodal LightGBM survival model prices expected shelter stay into tangible kibble weeks and need-based medical micro-grants (DuitNow & Stripe sandbox checkout).
- **Rescue Twin Studio:** Pet owners upload a photo of their dog or cat; our 16 MB `mobilenetv3_large_100` ONNX encoder (~2.6 ms CPU) runs OOD screening, Model 2 Pawpularity appeal scoring, and cosine similarity search across 14,652 shelter pets, unlocking a shareable Keepsake PNG card via a simulated RM 12 micro-donation.

### 2. Shelter Ops ERP
- **Animal Tracker (Kanban + Roster Table):** Track rescue animals across `Intake → Vet Readiness → Active Runway → Funded → Adopted` with a slide-over Animal Dossier, interactive medical readiness checklist (auto-recalculates remaining care budget), 120-day survival & care-burn chart, and timestamped care logs persisted in SQLite.
- **Smart Intake Studio:** Runs Model 1 (calibrated survival), Model 2 (Photo & Listing Coach), TreeSHAP feature attribution, and Model 4 (pHash + cosine duplicate + TF-IDF clone + IsolationForest + rule-based Trust & Safety) before publishing directly to both the Shelter ERP and Donor Runway.
- **Ops Analytics & Economics:** Portfolio funding gaps by Malaysian state, 120-day cohort survival curves, our age-stratified `Sterilized` confounding audit, quartile reliability calibration, live CPU telemetry, interactive unit economics margin curve, and simulated fundraising ledger.

## Repository Structure
- `src/ml/` — Reproducible EDA, leakage-free `RescuerID`-grouped CV folds, vision backbone benchmarking & ONNX export, production model training, and CPU-only inference verification.
- `backend/` — Pure-CPU FastAPI inference service (`onnxruntime` + `lightgbm` + SQLite ledger & Shelter ERP). Zero `torch` dependency at serve time.
- `frontend/` — React + Vite + TypeScript + Tailwind + Recharts + Framer Motion web application.
- `deploy/` — `systemd` unit and Nginx reverse-proxy templates.
- `tests/` — Automated FastAPI `TestClient` integration tests.
- `reports/` — Quantitative Phase 1 & Phase 2 validation reports and metric JSONs.
- `artifacts/` — Exported `vision_config.json` (large binary `.onnx`, `.joblib`, `.npy`, `.parquet` artifacts and raw Kaggle `data/` are excluded from git; reproduce via `src/ml/`).

## Reproducing the ML Pipeline & Running Locally
```bash
uv venv --python 3.12
uv pip install -e .
.venv/bin/python src/ml/eda_and_baselines.py
CUDA_VISIBLE_DEVICES=0 .venv/bin/python src/ml/extract_vision_embeddings.py
.venv/bin/python src/ml/train_production_models.py
.venv/bin/python src/ml/verify_artifacts.py

cd frontend && npm install && npm run build && cd ..
.venv/bin/pytest -v tests/test_api.py
.venv/bin/uvicorn backend.app:app --host 127.0.0.1 --port 8088
```
