# Phase 1: EDA, Confounding Audit & Leakage-Free Baselines

## 1. PetFinder Adoption Prediction Audit
- **Rows:** 14,993 | **Unique Rescuers:** 5,595
- **Rescuer Concentration:** Top 10 rescuers account for 12.72% of listings; 32.39% of rescuers list >1 pet.
- **CV Split:** 5-fold `StratifiedGroupKFold` grouped by `RescuerID` (cross-fold `RescuerID` overlap = 0).
- **Species:** Dogs=8,132, Cats=6,861
- **Class Distribution (`AdoptionSpeed` 0..4):** {0: 410, 1: 3090, 2: 4037, 3: 3259, 4: 4197}
- **Missing Values:** {'Name': 1265, 'Description': 13}

### Progressive AdoptionSpeed Baselines (5-Fold Rescuer-Grouped OOF)
| Model | Log-Loss | QWK (Argmax) | QWK (Nested Opt) | P(>30d) AUC | P(>30d) Brier (Raw -> Cal) | P(>30d) ECE (Raw -> Cal) | P(100d) AUC |
|---|---:|---:|---:|---:|---:|---:|---:|
| Baseline 0 (Prior) | 1.4654 | nan | nan | 0.4997 | 0.2500 -> 0.2500 | 0.0000 -> 0.0000 | 0.4997 |
| Baseline 1 (LogReg) | 1.4110 | 0.2584 | 0.2979 | 0.6511 | 0.2324 -> 0.2323 | 0.0166 -> 0.0063 | 0.6944 |
| Baseline 2 (LGBM Tab+Text+Sent) | 1.3679 | 0.3276 | 0.3566 | 0.6876 | 0.2223 -> 0.2227 | 0.0179 -> 0.0063 | 0.7507 |

### Confounding & Intervention Audit (`P(Stay > 30 days)` & `mean(AdoptionSpeed)`)
**Sterilized Overall vs. Age-Stratified (Demonstrating Age Confounding):**
| Stratum | Status | Count | P(Stay > 30d) | Mean AdoptionSpeed |
|---|---|---:|---:|---:|
| Overall (mean age 22.5m) | Yes | 3,101 | 64.9% | 2.902 |
| Overall (mean age 6.0m) | No | 10,077 | 43.7% | 2.362 |
| Overall (mean age 14.9m) | Not Sure | 1,815 | 57.2% | 2.716 |
| Age 0-3m | Yes | 279 | 58.4% | 2.692 |
| Age 0-3m | No | 6,919 | 39.1% | 2.244 |
| Age 0-3m | Not Sure | 754 | 52.1% | 2.572 |
| Age 4-12m | Yes | 1,369 | 66.5% | 2.949 |
| Age 4-12m | No | 2,314 | 55.0% | 2.651 |
| Age 4-12m | Not Sure | 576 | 60.8% | 2.844 |
| Age 13-36m | Yes | 946 | 66.7% | 2.963 |
| Age 13-36m | No | 568 | 54.2% | 2.579 |
| Age 13-36m | Not Sure | 310 | 62.3% | 2.806 |
| Age 37m+ | Yes | 507 | 60.6% | 2.779 |
| Age 37m+ | No | 276 | 44.9% | 2.431 |
| Age 37m+ | Not Sure | 175 | 58.3% | 2.760 |

**PhotoAmt & Description Length Lifts:**
| Feature | Bucket | Count | P(Stay > 30d) | Mean AdoptionSpeed |
|---|---|---:|---:|---:|
| PhotoAmt | 0 | 341 | 72.4% | 3.109 |
| PhotoAmt | 1 | 3,075 | 52.1% | 2.601 |
| PhotoAmt | 2-3 | 5,029 | 48.8% | 2.503 |
| PhotoAmt | 4-5 | 4,028 | 46.4% | 2.438 |
| PhotoAmt | 6+ | 2,520 | 50.8% | 2.485 |
| Desc Len | missing(0) | 13 | 46.2% | 2.692 |
| Desc Len | 1-50 | 1,550 | 49.9% | 2.514 |
| Desc Len | 51-150 | 3,404 | 51.6% | 2.585 |
| Desc Len | 151-350 | 5,012 | 49.0% | 2.500 |
| Desc Len | 351+ | 5,014 | 49.2% | 2.487 |

### Duplicate & Trust/Safety Baseline Audit
- **Primary Images Hashed:** 14,652 (missing/corrupt: 341)
- **Exact pHash (`d == 0`):** 104 pairs across 98 clusters (40 cross-rescuer pairs, 39 cross-rescuer clusters)
- **Near-Duplicate pHash (`d <= 6`):** 115 pairs across 109 clusters (49 cross-rescuer pairs, 48 cross-rescuer clusters)
- **Duplicate Descriptions (>20 chars):** 288 exact groups (8 cross-rescuer groups)

### Error Analysis Slices (Baseline 2 OOF)
| Slice | Count | Actual P(>30d) | Log-Loss | QWK (Opt) | P(>30d) Brier (Cal) | P(>30d) ECE (Cal) |
|---|---:|---:|---:|---:|---:|---:|
| species_dog | 8,132 | 53.7% | 1.3379 | 0.3813 | 0.2200 | 0.0166 |
| species_cat | 6,861 | 45.1% | 1.4035 | 0.3060 | 0.2258 | 0.0104 |
| age_0_3m | 7,952 | 41.0% | 1.4068 | 0.2342 | 0.2281 | 0.0109 |
| age_4_12m | 4,259 | 59.5% | 1.3349 | 0.2928 | 0.2220 | 0.0154 |
| age_13_36m | 1,824 | 62.1% | 1.2939 | 0.3859 | 0.2047 | 0.0281 |
| age_37m_plus | 958 | 55.6% | 1.3331 | 0.4030 | 0.2151 | 0.0265 |
| desc_missing | 13 | 46.2% | 1.3652 | 0.2588 | 0.2434 | 0.3887 |
| desc_present | 14,980 | 49.7% | 1.3679 | 0.3567 | 0.2226 | 0.0060 |
| photo_amt_0 | 341 | 72.4% | 1.1725 | 0.2082 | 0.1839 | 0.0468 |
| photo_amt_gt0 | 14,652 | 49.2% | 1.3724 | 0.3528 | 0.2236 | 0.0057 |

## 2. PetFinder Pawpularity Audit
- **Rows:** 9,912 | **Mean:** 38.04 | **Std:** 20.59 | **Median:** 33.0 | **% == 100:** 2.91%

### Progressive Pawpularity Baselines (5-Fold Quantile-Stratified OOF)
| Model | OOF RMSE | Spearman rho |
|---|---:|---:|
| Baseline 0 (Mean) | 20.5912 | -0.0016 |
| Baseline 1 (Ridge on 12 Flags) | 20.5929 | 0.0184 |
| Baseline 2 (LGBM Flags + Img Heuristics) | 20.5426 | 0.0689 |

### Top LightGBM Pawpularity Features (Gain)
| Feature | Mean Gain |
|---|---:|
| img_bytes | 599519.45 |
| bright_mean | 575192.46 |
| grad_center | 529079.74 |
| center_bright | 527927.77 |
| sat_mean | 455176.84 |
| center_sharpness_ratio | 417590.03 |
| grad_all | 350311.16 |
| bright_std | 335972.56 |
| img_area | 238582.44 |
| img_aspect | 217796.72 |
| img_height | 208902.95 |
| img_width | 197826.78 |
