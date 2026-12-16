# Phase 2: Multimodal Production Models, Calibration & CPU Serving Report

## 1. Vision Backbone Benchmark & ONNX Selection
| Backbone | Emb Dim | Pawpularity RMSE | Pawpularity Spearman | Species AUC | Twin Species@3 | Twin Purebreed@5 | FP32 ONNX Size | CPU Latency |
|---|---:|---:|---:|---:|---:|---:|---:|---:|
| mobilenetv3_large_100 (Winner) | 1280 | 18.3788 | 0.4007 | 0.9987 | 97.42% | 39.67% | 16.0 MB | 2.57 ms |
| vit_base_patch32_clip_224.openai | 768 | 18.0085 | 0.4416 | 0.9991 | 98.71% | 35.71% | 333.8 MB | 38.09 ms |
- **Selection:** `mobilenetv3_large_100` FP32 ONNX (`16.0 MB`, `2.57 ms/img` CPU, min cosine parity `0.9999997`). Dynamic INT8 degraded cosine parity (`0.382`) and was rejected.
- **Cross-Dataset Leakage Audit:** Exact pHash overlap between Pawpularity (9,912) and Adoption (14,652) = **1525** (near-dup `d<=6` = 1654).

## 2. Model 2 — Pawpularity Appeal & Photo Coach Engine (5-Fold OOF)
| Model | OOF RMSE | MAE | Spearman rho | R² |
|---|---:|---:|---:|---:|
| Ridge (Embeddings + 12 Heuristics) | 18.3820 | 13.5700 | 0.4006 | 0.2030 |
| LightGBM (PCA64 + 12 Heuristics) | 18.3641 | 13.5053 | 0.3913 | 0.2046 |
| Nested-Weighted Blend (w_ridge=0.47) | 18.2679 | 13.4403 | 0.4092 | 0.2129 |
- **12 Composition Flag Classifiers Mean OOF ROC-AUC:** `0.8828` (range: 0.6509 – 0.9687).

## 3. Model 1 — Multimodal Shelter Stay & Care-Runway Engine (5-Fold RescuerID-Grouped OOF)
| Metric | Model 1 Multimodal (No Google NLP JSON) |
|---|---:|
| Multi-class Log-Loss | 1.3479 |
| QWK (Argmax) | 0.3687 |
| QWK (Nested Threshold Opt) | 0.4147 |
| P(Stay > 30d) ROC-AUC | 0.7091 |
| P(Stay > 30d) Brier (Raw -> Calibrated) | 0.2165 -> 0.2163 |
| P(Stay > 30d) ECE (Raw -> Calibrated) | 0.0198 -> 0.0054 |
| P(Not Adopted 100d) ROC-AUC | 0.7741 |

### Care-Runway Quartile Calibration Check
| Risk Quartile | Count | Pred P(>30d) | Actual P(>30d) | Pred Expected Days | Actual P(100d) |
|---|---:|---:|---:|---:|---:|
| Q1_Fastest | 3,749 | 28.1% | 27.2% | 30.4d | 7.1% |
| Q2_Moderate | 3,748 | 40.1% | 40.7% | 42.1d | 17.2% |
| Q3_Elevated | 3,748 | 56.5% | 56.8% | 58.7d | 31.1% |
| Q4_Longest | 3,748 | 74.4% | 74.2% | 82.0d | 56.5% |

### Error Analysis Slices
| Slice | Count | Actual P(>30d) | Log-Loss | QWK (Opt) | Brier (Cal) | ECE (Cal) |
|---|---:|---:|---:|---:|---:|---:|
| species_dog | 8,132 | 53.7% | 1.3133 | 0.4344 | 0.2128 | 0.0081 |
| species_cat | 6,861 | 45.1% | 1.3888 | 0.3728 | 0.2204 | 0.0110 |
| age_0_3m | 7,952 | 41.0% | 1.3884 | 0.3121 | 0.2216 | 0.0095 |
| age_4_12m | 4,259 | 59.5% | 1.3186 | 0.3514 | 0.2164 | 0.0173 |
| age_13_36m | 1,824 | 62.1% | 1.2583 | 0.4677 | 0.1960 | 0.0348 |
| age_37m_plus | 958 | 55.6% | 1.3121 | 0.4566 | 0.2100 | 0.0283 |
| desc_missing | 13 | 46.2% | 1.2700 | 0.5336 | 0.2103 | 0.1721 |
| desc_present | 14,980 | 49.7% | 1.3479 | 0.4146 | 0.2163 | 0.0053 |
| photo_amt_0 | 341 | 72.4% | 1.1408 | 0.1411 | 0.1885 | 0.0424 |
| photo_amt_gt0 | 14,652 | 49.2% | 1.3527 | 0.4131 | 0.2169 | 0.0056 |

## 4. Model 3 (Rescue Twin) & Model 4 (Trust & Safety)
- **Gallery Size:** 14,652 pets | **Species OOF AUC:** 0.9987 (Acc: 98.66%)
- **Pet OOD Similarity Threshold (1st pct):** `0.3488` (5th pct: `0.4107`, median: `0.5682`)
- **IsolationForest:** Normal flag rate `3.00%`; Adversarial extreme-fee flagged=`True`, bulk-30 flagged=`False`, extreme-age/video flagged=`True`, legit-control flagged=`False`.

## 5. CPU-Only Serving Smoke Test & Artifact Footprint
- **Torch Imported:** `False` (pure ONNX Runtime + LightGBM + joblib CPU stack)
- **Cold Load Time:** `786.2 ms` | **Process RSS Memory:** `537.0 MB`
- **Median `/api/analyze-listing` CPU Latency:** `98.57 ms`
- **Median `/api/find-twin` CPU Latency:** `29.85 ms`
- **Edge Cases Verified:** Missing Photo (`PhotoAmt=0`) ok=`True`, Synthetic Non-Pet OOD Flagged=`True`, Adversarial Duplicate+HighFee Flagged=`True`
- **Total Artifacts Footprint:** `72.42 MB` ({'adoption_bundle.joblib': 6.035, 'pawpularity_bundle.joblib': 1.812, 'rescue_twin_catalog.parquet': 3.471, 'rescue_twin_embeddings.npy': 35.772, 'trust_safety_bundle.joblib': 9.304, 'vision_config.json': 0.0, 'vision_encoder.onnx': 16.022})
