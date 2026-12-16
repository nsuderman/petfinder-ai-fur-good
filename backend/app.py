"""FastAPI CPU-only server for UntilHome + Rescue Twin (serves API + built React SPA)."""

from __future__ import annotations

import base64
import hashlib
import json
import os
import random
import time
from collections import defaultdict, deque
from contextlib import asynccontextmanager
from pathlib import Path
from typing import Any

import pandas as pd
from fastapi import FastAPI, File, Form, HTTPException, Query, Request, UploadFile
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import FileResponse, JSONResponse, Response
from fastapi.staticfiles import StaticFiles

from backend.db import (
    DEFAULT_DB_PATH,
    MYR_PER_USD,
    get_campaign_image_b64,
    get_community_hub,
    get_ledger_summary,
    get_pet_raised_map,
    init_db,
    list_published_campaigns,
    list_shelter_roster,
    record_donation,
    record_duel_vote,
    save_campaign,
    seed_shelter_roster,
    update_shelter_animal,
)
from backend.engine import UntilHomeEngine
from backend.schemas import (
    DonationRequest,
    DuelVoteRequest,
    HealthResponse,
    PublishCampaignRequest,
    UpdateRosterAnimalRequest,
)
from src.ml.adoption_features import compute_runway_and_budget

ROOT = Path(__file__).resolve().parents[1]
FRONTEND_DIST = ROOT / "frontend" / "dist"
REPORTS_METRICS = ROOT / "reports" / "phase2_metrics.json"
MAX_UPLOAD_BYTES = 10 * 1024 * 1024

_RATE_BUCKETS: dict[str, deque[float]] = defaultdict(deque)


def _check_rate_limit(request: Request, limit_per_min: int = 30) -> None:
    if os.environ.get("DISABLE_RATE_LIMIT") == "1":
        return
    ip = request.client.host if request.client else "unknown"
    now = time.time()
    q = _RATE_BUCKETS[ip]
    while q and (now - q[0]) > 60.0:
        q.popleft()
    if len(q) >= limit_per_min:
        raise HTTPException(
            status_code=429,
            detail="Rate limit exceeded (30 inference requests/minute). Please wait a moment.",
        )
    q.append(now)


def _load_metrics_report() -> dict[str, Any]:
    if REPORTS_METRICS.exists():
        with open(REPORTS_METRICS, "r", encoding="utf-8") as f:
            return json.load(f)
    return {}


@asynccontextmanager
async def lifespan(app: FastAPI):
    init_db(DEFAULT_DB_PATH)
    app.state.engine = UntilHomeEngine()
    seed_shelter_roster(app.state.engine.gallery_cat, DEFAULT_DB_PATH)
    app.state.metrics_report = _load_metrics_report()
    yield


app = FastAPI(
    title="UntilHome + Rescue Twin API",
    description="CPU-only ONNX + LightGBM digital fundraising engine for PetFinder.my AI Fur Good",
    version="1.0.0",
    lifespan=lifespan,
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_methods=["*"],
    allow_headers=["*"],
)


def _get_engine(request: Request) -> UntilHomeEngine:
    return request.app.state.engine


@app.get("/api/health", response_model=HealthResponse)
def api_health(request: Request) -> HealthResponse:
    import sys
    import numpy as np

    eng = _get_engine(request)
    med_an = round(float(np.median(eng.analyze_latencies)), 2) if eng.analyze_latencies else None
    med_tw = round(float(np.median(eng.twin_latencies)), 2) if eng.twin_latencies else None
    return HealthResponse(
        status="ok",
        torch_imported=("torch" in sys.modules),
        vision_backbone=str(eng.vision_cfg["model_name"]),
        vision_onnx_mb=round(float(eng.vision_cfg["size_mb"]), 2),
        gallery_count=int(len(eng.gallery_cat)),
        cold_load_ms=eng.cold_load_ms,
        rss_mb=eng.rss_mb,
        requests_served=eng.requests_served,
        median_analyze_ms=med_an,
        median_twin_ms=med_tw,
        extra={"cpu_only": True, "myr_per_usd": MYR_PER_USD},
    )


@app.get("/api/options")
def api_options(request: Request) -> dict[str, Any]:
    eng = _get_engine(request)
    ab = eng.adopt_bundle
    return {
        "breeds": ab["breeds_list"],
        "states": ab["states_list"],
        "colors": ab["colors_list"],
        "sample_twin_pets": [
            {"pet_id": "3422e4906", "label": "Brisco (Mixed Dog)", "species": "Dog"},
            {"pet_id": "5842f1ff5", "label": "Miko (Terrier Mix)", "species": "Dog"},
            {"pet_id": "1caa6fcdb", "label": "BULAT (Tabby Cat)", "species": "Cat"},
            {"pet_id": "cf7d3eec0", "label": "Garfield (Ginger Cat)", "species": "Cat"},
        ],
        "intake_presets": [
            {
                "id": "senior_dog",
                "label": "Long-Stay Senior Dog",
                "sample_pet_id": "cc8401c02",
                "fields": {
                    "Name": "Fei Chai",
                    "Type": 1,
                    "Age": 48,
                    "Breed1": 307,
                    "Breed2": 0,
                    "Gender": 1,
                    "Color1": 2,
                    "Color2": 7,
                    "Color3": 0,
                    "MaturitySize": 2,
                    "FurLength": 1,
                    "Vaccinated": 2,
                    "Dewormed": 2,
                    "Sterilized": 2,
                    "Health": 2,
                    "Quantity": 1,
                    "Fee": 0,
                    "State": 41326,
                    "VideoAmt": 0,
                    "PhotoAmt": 2,
                    "Description": "Gentle 4-year-old mixed breed rescued near an industrial yard. Friendly with calm adults and healing from a minor paw scrape. Needs vaccination and neutering readiness.",
                },
            },
            {
                "id": "no_photo_kitten",
                "label": "No-Photo Kitten",
                "sample_pet_id": None,
                "fields": {
                    "Name": "Mochi",
                    "Type": 2,
                    "Age": 2,
                    "Breed1": 266,
                    "Breed2": 0,
                    "Gender": 2,
                    "Color1": 5,
                    "Color2": 7,
                    "Color3": 0,
                    "MaturitySize": 1,
                    "FurLength": 1,
                    "Vaccinated": 2,
                    "Dewormed": 2,
                    "Sterilized": 2,
                    "Health": 1,
                    "Quantity": 1,
                    "Fee": 0,
                    "State": 41326,
                    "VideoAmt": 0,
                    "PhotoAmt": 0,
                    "Description": "Playful kitten found behind café.",
                },
            },
            {
                "id": "adversarial_spam",
                "label": "Adversarial Spam / Duplicate Test",
                "sample_pet_id": "3422e4906",
                "fields": {
                    "Name": "URGENT RESCUE",
                    "Type": 1,
                    "Age": 24,
                    "Breed1": 307,
                    "Breed2": 0,
                    "Gender": 1,
                    "Color1": 1,
                    "Color2": 0,
                    "Color3": 0,
                    "MaturitySize": 2,
                    "FurLength": 1,
                    "Vaccinated": 2,
                    "Dewormed": 2,
                    "Sterilized": 2,
                    "Health": 3,
                    "Quantity": 20,
                    "Fee": 5000,
                    "State": 41326,
                    "VideoAmt": 0,
                    "PhotoAmt": 1,
                    "Description": "Urgent cash needed please transfer now.",
                },
            },
        ],
    }


@app.get("/api/pets")
def api_pets(
    request: Request,
    species: str = Query("all", pattern="^(all|Dog|Cat)$"),
    risk_tier: str = Query("all", pattern="^(all|urgent|moderate|fast)$"),
    state: str = Query("all"),
    search: str = Query(""),
    sort: str = Query("urgency", pattern="^(urgency|risk_desc|budget_desc|pawpularity_desc|newest)$"),
    limit: int = Query(24, ge=1, le=100),
    offset: int = Query(0, ge=0),
) -> dict[str, Any]:
    eng = _get_engine(request)
    raised_map = get_pet_raised_map(DEFAULT_DB_PATH)
    published = list_published_campaigns(DEFAULT_DB_PATH)

    pub_records: list[dict[str, Any]] = []
    for c in published:
        p30 = float(c["p_stay_gt_30"])
        rt = "urgent" if p30 >= 0.65 else ("moderate" if p30 >= 0.42 else "fast")
        pid = str(c["pet_id"])
        raised = raised_map.get(pid, 0.0)
        pub_records.append(
            {
                "PetID": pid,
                "Name": c["name"],
                "Type": c["pet_type"],
                "BreedName": c["breed_name"],
                "Age": int(c["age"]),
                "Gender": c["gender"],
                "StateName": c["state_name"],
                "Description": c["description"],
                "Vaccinated": int(c["vaccinated"]),
                "Dewormed": int(c["dewormed"]),
                "Sterilized": int(c["sterilized"]),
                "Health": int(c["health"]),
                "PhotoAmt": int(c["photo_amt"]),
                "p_stay_gt_30": round(p30, 4),
                "expected_days": float(c["expected_days"]),
                "days_low": float(c["days_low"]),
                "days_high": float(c["days_high"]),
                "care_budget_myr": float(c["care_budget_myr"]),
                "care_budget_usd": float(c["care_budget_usd"]),
                "pawpularity_score": round(float(c["pawpularity_score"]), 1),
                "risk_tier": rt,
                "raised_myr": raised,
                "raised_usd": round(raised / MYR_PER_USD, 2),
                "is_published_campaign": True,
            }
        )

    df = eng.gallery_cat
    mask = df["PetID"].notna()
    if species != "all":
        mask = mask & (df["Type"] == species)
    if risk_tier != "all":
        mask = mask & (df["risk_tier"] == risk_tier)
    if state != "all":
        mask = mask & (df["StateName"] == state)
    q = search.strip().lower()
    if q:
        mask = mask & (
            df["Name"].str.lower().str.contains(q, regex=False)
            | df["BreedName"].str.lower().str.contains(q, regex=False)
            | df["StateName"].str.lower().str.contains(q, regex=False)
            | df["Description"].str.lower().str.contains(q, regex=False)
            | df["PetID"].str.lower().str.contains(q, regex=False)
        )

    filtered = df[mask]
    if sort == "urgency":
        filtered = filtered.sort_values(by=["impact_score", "care_budget_myr"], ascending=[False, False])
    elif sort == "risk_desc":
        filtered = filtered.sort_values(by=["p_stay_gt_30", "care_budget_myr"], ascending=[False, False])
    elif sort == "budget_desc":
        filtered = filtered.sort_values(by="care_budget_myr", ascending=False)
    elif sort == "pawpularity_desc":
        filtered = filtered.sort_values(by="pawpularity_score", ascending=False)

    # Filter published campaigns identically
    filtered_pub = []
    for p in pub_records:
        if species != "all" and p["Type"] != species:
            continue
        if risk_tier != "all" and p["risk_tier"] != risk_tier:
            continue
        if state != "all" and p["StateName"] != state:
            continue
        if q and q not in f"{p['Name']} {p['BreedName']} {p['StateName']} {p['Description']}".lower():
            continue
        filtered_pub.append(p)

    total_count = len(filtered_pub) + len(filtered)

    items: list[dict[str, Any]] = []
    if offset < len(filtered_pub):
        take_pub = filtered_pub[offset : offset + limit]
        items.extend(take_pub)
        rem = limit - len(take_pub)
        gal_offset = 0
    else:
        rem = limit
        gal_offset = offset - len(filtered_pub)

    if rem > 0:
        page_df = filtered.iloc[gal_offset : gal_offset + rem]
        for _, row in page_df.iterrows():
            pid = str(row["PetID"])
            raised = raised_map.get(pid, 0.0)
            items.append(
                {
                    "PetID": pid,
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
                    "PhotoAmt": int(row["PhotoAmt"]),
                    "p_stay_gt_30": round(float(row["p_stay_gt_30"]), 4),
                    "expected_days": float(row["expected_days"]),
                    "days_low": float(row["days_low"]),
                    "days_high": float(row["days_high"]),
                    "care_budget_myr": float(row["care_budget_myr"]),
                    "care_budget_usd": float(row["care_budget_usd"]),
                    "pawpularity_score": round(float(row["pawpularity_score"]), 1),
                    "risk_tier": str(row["risk_tier"]),
                    "raised_myr": raised,
                    "raised_usd": round(raised / MYR_PER_USD, 2),
                    "is_published_campaign": False,
                }
            )

    return {
        "total": total_count,
        "limit": limit,
        "offset": offset,
        "items": items,
    }


_BAD_NAME_PATTERN = (
    r"No |Unnamed|Friend #|30 Cats|Stray|To Be Named|TBA|TBC|Adopt|Please|Urgent|"
    r"Rescued|Found|Puppy|Kitten|No Name|Unknown|Male|Female"
)


@app.get("/api/spotlight")
def api_spotlight(request: Request) -> dict[str, Any]:
    """Return 4 photogenic high-need pets (Dogs & Cats) for the Command Center spotlight."""
    eng = _get_engine(request)
    raised_map = get_pet_raised_map(DEFAULT_DB_PATH)
    df = eng.gallery_cat
    pool = df[
        (df["p_stay_gt_30"] >= 0.60)
        & (df["pawpularity_score"] >= 44.0)
        & (df["PhotoAmt"] >= 2)
        & (df["Name"].str.len().between(3, 20))
        & (~df["Name"].str.contains(_BAD_NAME_PATTERN, case=False, na=False))
        & (df["Description"].str.len() >= 60)
    ].sort_values(by="impact_score", ascending=False)

    dogs = pool[pool["Type"] == "Dog"].head(2)
    cats = pool[pool["Type"] == "Cat"].head(2)
    picks = pd.concat([dogs.iloc[:1], cats.iloc[:1], dogs.iloc[1:2], cats.iloc[1:2]])

    out = []
    for _, row in picks.iterrows():
        pid = str(row["PetID"])
        raised = raised_map.get(pid, 0.0)
        out.append(
            {
                "PetID": pid,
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
                "PhotoAmt": int(row["PhotoAmt"]),
                "p_stay_gt_30": round(float(row["p_stay_gt_30"]), 4),
                "expected_days": float(row["expected_days"]),
                "days_low": float(row["days_low"]),
                "days_high": float(row["days_high"]),
                "care_budget_myr": float(row["care_budget_myr"]),
                "care_budget_usd": float(row["care_budget_usd"]),
                "pawpularity_score": round(float(row["pawpularity_score"]), 1),
                "risk_tier": str(row["risk_tier"]),
                "raised_myr": raised,
                "raised_usd": round(raised / MYR_PER_USD, 2),
            }
        )
    return {"items": out}


@app.get("/api/pets/{pet_id}")
def api_pet_detail(request: Request, pet_id: str) -> dict[str, Any]:
    eng = _get_engine(request)
    raised = get_pet_raised_map(DEFAULT_DB_PATH).get(pet_id, 0.0)

    # Check published campaigns first
    for c in list_published_campaigns(DEFAULT_DB_PATH):
        if str(c["pet_id"]) == pet_id:
            p30 = float(c["p_stay_gt_30"])
            probs = [0.02, 0.12 * (1 - p30) / 0.5, max(0.05, 1.0 - p30 - 0.06), p30 * 0.55, p30 * 0.45]
            s = sum(probs)
            probs = [x / s for x in probs]
            runway = compute_runway_and_budget(
                probs,
                pet_type=1 if c["pet_type"] == "Dog" else 2,
                vaccinated=int(c["vaccinated"]),
                dewormed=int(c["dewormed"]),
                sterilized=int(c["sterilized"]),
                health=int(c["health"]),
                age_months=float(c["age"]),
            )
            return {
                **c,
                "PetID": c["pet_id"],
                "Name": c["name"],
                "Type": c["pet_type"],
                "BreedName": c["breed_name"],
                "StateName": c["state_name"],
                "runway": runway,
                "raised_myr": raised,
                "raised_usd": round(raised / MYR_PER_USD, 2),
                "is_published_campaign": True,
            }

    if pet_id not in eng.pet_id_to_row:
        raise HTTPException(status_code=404, detail="Pet not found")

    row = eng.gallery_cat.iloc[eng.pet_id_to_row[pet_id]]
    p30 = float(row["p_stay_gt_30"])
    # Reconstruct approximate 5-bucket distribution consistent with calibrated P(>30d) & expected_days
    p_fast_rem = max(0.01, 1.0 - p30)
    probs = [0.05 * p_fast_rem, 0.35 * p_fast_rem, 0.60 * p_fast_rem, 0.55 * p30, 0.45 * p30]
    runway = compute_runway_and_budget(
        probs,
        pet_type=1 if str(row["Type"]) == "Dog" else 2,
        vaccinated=int(row["Vaccinated"]),
        dewormed=int(row["Dewormed"]),
        sterilized=int(row["Sterilized"]),
        health=int(row["Health"]),
        age_months=float(row["Age"]),
    )
    return {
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
        "PhotoAmt": int(row["PhotoAmt"]),
        "pawpularity_score": round(float(row["pawpularity_score"]), 1),
        "risk_tier": str(row["risk_tier"]),
        "runway": runway,
        "survival_buckets": [
            {"bucket": "Same Day", "prob": round(probs[0], 4)},
            {"bucket": "1–7d", "prob": round(probs[1], 4)},
            {"bucket": "8–30d", "prob": round(probs[2], 4)},
            {"bucket": "31–90d", "prob": round(probs[3], 4)},
            {"bucket": "100+d", "prob": round(probs[4], 4)},
        ],
        "raised_myr": raised,
        "raised_usd": round(raised / MYR_PER_USD, 2),
        "is_published_campaign": False,
    }


@app.get("/api/pet-image/{pet_id}")
def api_pet_image(request: Request, pet_id: str) -> Response:
    eng = _get_engine(request)
    if pet_id.startswith("camp-"):
        b64 = get_campaign_image_b64(pet_id, DEFAULT_DB_PATH)
        if b64 and "," in b64:
            raw = base64.b64decode(b64.split(",", 1)[1])
            return Response(
                content=raw,
                media_type="image/jpeg",
                headers={"Cache-Control": "public, max-age=86400"},
            )
        raise HTTPException(status_code=404, detail="Campaign image not found")

    path = eng.get_pet_image_path(pet_id)
    if path is None:
        raise HTTPException(status_code=404, detail="Pet image not found")
    return FileResponse(
        path=str(path),
        media_type="image/jpeg",
        headers={"Cache-Control": "public, max-age=86400"},
    )


@app.post("/api/find-twin")
async def api_find_twin(
    request: Request,
    file: UploadFile | None = File(None),
    sample_pet_id: str | None = Form(None),
    top_k: int = Form(5),
) -> dict[str, Any]:
    _check_rate_limit(request)
    eng = _get_engine(request)

    image_source: Any = None
    if file is not None:
        raw = await file.read()
        if len(raw) == 0:
            raise HTTPException(status_code=400, detail="Uploaded file is empty.")
        if len(raw) > MAX_UPLOAD_BYTES:
            raise HTTPException(status_code=400, detail="Uploaded file exceeds 10 MB limit.")
        image_source = raw
    elif sample_pet_id:
        p = eng.get_pet_image_path(sample_pet_id)
        if p is None:
            raise HTTPException(status_code=404, detail="Sample pet image not found.")
        image_source = p
    else:
        raise HTTPException(status_code=400, detail="Provide an image file or sample_pet_id.")

    try:
        return eng.find_twin(image_source, top_k=max(1, min(int(top_k), 10)))
    except Exception as exc:
        raise HTTPException(status_code=400, detail=f"Invalid or corrupt image upload: {exc}") from exc


@app.post("/api/analyze-listing")
async def api_analyze_listing(
    request: Request,
    file: UploadFile | None = File(None),
    sample_pet_id: str | None = Form(None),
    Name: str = Form(""),
    Type: int = Form(1),
    Age: int = Form(12),
    Breed1: int = Form(307),
    Breed2: int = Form(0),
    Gender: int = Form(1),
    Color1: int = Form(1),
    Color2: int = Form(0),
    Color3: int = Form(0),
    MaturitySize: int = Form(2),
    FurLength: int = Form(1),
    Vaccinated: int = Form(2),
    Dewormed: int = Form(2),
    Sterilized: int = Form(2),
    Health: int = Form(1),
    Quantity: int = Form(1),
    Fee: float = Form(0.0),
    State: int = Form(41326),
    VideoAmt: int = Form(0),
    PhotoAmt: int = Form(1),
    Description: str = Form(""),
    allow_self_pet_id: str | None = Form(None),
) -> dict[str, Any]:
    _check_rate_limit(request)
    eng = _get_engine(request)

    image_source: Any = None
    if file is not None:
        raw = await file.read()
        if len(raw) > MAX_UPLOAD_BYTES:
            raise HTTPException(status_code=400, detail="Uploaded file exceeds 10 MB limit.")
        if len(raw) > 0:
            image_source = raw
    elif sample_pet_id:
        p = eng.get_pet_image_path(sample_pet_id)
        if p is not None:
            image_source = p

    listing = {
        "Name": Name,
        "Type": Type,
        "Age": Age,
        "Breed1": Breed1,
        "Breed2": Breed2,
        "Gender": Gender,
        "Color1": Color1,
        "Color2": Color2,
        "Color3": Color3,
        "MaturitySize": MaturitySize,
        "FurLength": FurLength,
        "Vaccinated": Vaccinated,
        "Dewormed": Dewormed,
        "Sterilized": Sterilized,
        "Health": Health,
        "Quantity": Quantity,
        "Fee": Fee,
        "State": State,
        "VideoAmt": VideoAmt,
        "PhotoAmt": PhotoAmt if image_source is not None else 0,
        "Description": Description,
    }

    try:
        return eng.analyze_listing(
            listing,
            image_source=image_source,
            allow_self_pet_id=allow_self_pet_id or None,
        )
    except Exception as exc:
        raise HTTPException(status_code=400, detail=f"Could not analyze listing: {exc}") from exc


@app.post("/api/campaigns/publish")
def api_publish_campaign(payload: PublishCampaignRequest) -> dict[str, Any]:
    if payload.trust_status == "blocked":
        raise HTTPException(
            status_code=400,
            detail="Listing was blocked by Trust & Safety screening and cannot be published.",
        )
    created = save_campaign(payload.model_dump(), DEFAULT_DB_PATH)
    return {"status": "published", **created}


@app.post("/api/donations")
def api_create_donation(payload: DonationRequest) -> dict[str, Any]:
    receipt = record_donation(
        pet_id=payload.pet_id,
        pet_name=payload.pet_name,
        flow_type=payload.flow_type,
        items=payload.items,
        amount_myr=payload.amount_myr,
        donor_name=payload.donor_name,
        payment_method=payload.payment_method,
        squad=payload.squad,
        db_path=DEFAULT_DB_PATH,
    )
    summary = get_ledger_summary(DEFAULT_DB_PATH)
    return {"receipt": receipt, "ledger": summary}


def _serialize_duel_pet(row: pd.Series, raised_map: dict[str, float]) -> dict[str, Any]:
    pid = str(row["PetID"])
    budget = float(row["care_budget_myr"])
    raised = raised_map.get(pid, 0.0)
    return {
        "PetID": pid,
        "Name": str(row["Name"]),
        "Type": str(row["Type"]),
        "BreedName": str(row["BreedName"]),
        "Age": int(row["Age"]),
        "StateName": str(row["StateName"]),
        "Description": str(row["Description"]),
        "care_budget_myr": round(budget, 2),
        "care_budget_usd": round(budget / MYR_PER_USD, 2),
        "raised_myr": round(raised, 2),
        "raised_usd": round(raised / MYR_PER_USD, 2),
        "p_stay_gt_30": round(float(row["p_stay_gt_30"]), 4),
        "pawpularity_score": round(float(row["pawpularity_score"]), 1),
    }


def _pick_duel_pair(eng: UntilHomeEngine, raised_map: dict[str, float]) -> dict[str, Any]:
    df = eng.gallery_cat
    clean = df[
        (df["PhotoAmt"] >= 2)
        & (df["pawpularity_score"] >= 32.0)
        & (df["Name"].str.len().between(3, 20))
        & (~df["Name"].str.contains(_BAD_NAME_PATTERN, case=False, na=False))
        & (df["Description"].str.len() >= 40)
    ]
    species = random.choice(["Dog", "Cat"])
    sp_pool = clean[clean["Type"] == species]
    if len(sp_pool) < 10:
        sp_pool = df[df["Type"] == species]

    high_pool = sp_pool[sp_pool["pawpularity_score"] >= 50.0]
    low_pool = sp_pool[sp_pool["pawpularity_score"] <= 43.0]
    if len(high_pool) > 0 and len(low_pool) > 0:
        a = high_pool.sample(n=1).iloc[0]
        b = low_pool[low_pool["PetID"] != a["PetID"]].sample(n=1).iloc[0]
    else:
        pair_df = sp_pool.sample(n=2)
        a, b = pair_df.iloc[0], pair_df.iloc[1]

    if random.random() < 0.5:
        left_row, right_row = a, b
    else:
        left_row, right_row = b, a

    return {
        "left": _serialize_duel_pet(left_row, raised_map),
        "right": _serialize_duel_pet(right_row, raised_map),
        "issued_at_ms": int(time.time() * 1000),
    }


@app.get("/api/community/hub")
def api_community_hub(request: Request) -> dict[str, Any]:
    eng = _get_engine(request)
    return get_community_hub(eng.gallery_cat, DEFAULT_DB_PATH)


@app.get("/api/community/duel")
def api_community_duel(request: Request) -> dict[str, Any]:
    eng = _get_engine(request)
    raised_map = get_pet_raised_map(DEFAULT_DB_PATH)
    return _pick_duel_pair(eng, raised_map)


@app.post("/api/community/duel-vote")
def api_community_duel_vote(request: Request, payload: DuelVoteRequest) -> dict[str, Any]:
    # Layer 1: Anti-bot honeypot trap
    if payload.honeypot.strip():
        raise HTTPException(
            status_code=400,
            detail="Automated submission rejected by anti-bot honeypot.",
        )

    # Layer 2: Human perception timing guard
    elapsed_ms = int(time.time() * 1000) - payload.issued_at_ms
    if elapsed_ms < 250 or elapsed_ms > 3_600_000:
        raise HTTPException(
            status_code=429,
            detail="Vote timing failed anti-bot verification. Please inspect both photos before voting.",
        )

    # Layer 3: IP velocity rate limit
    _check_rate_limit(request, limit_per_min=20)

    eng = _get_engine(request)
    if payload.winner_pet_id == payload.loser_pet_id:
        raise HTTPException(status_code=400, detail="Winner and loser pets must be different.")
    if payload.winner_pet_id not in eng.pet_id_to_row or payload.loser_pet_id not in eng.pet_id_to_row:
        raise HTTPException(status_code=400, detail="Unknown PetID in duel vote.")

    w_row = eng.gallery_cat.iloc[eng.pet_id_to_row[payload.winner_pet_id]]
    l_row = eng.gallery_cat.iloc[eng.pet_id_to_row[payload.loser_pet_id]]
    w_paw = round(float(w_row["pawpularity_score"]), 1)
    l_paw = round(float(l_row["pawpularity_score"]), 1)
    agreed_with_ai = w_paw >= l_paw

    client_ip = request.client.host if request.client else "unknown"
    ip_hash = hashlib.sha256(client_ip.encode("utf-8")).hexdigest()[:16]

    vote_res = record_duel_vote(
        winner_pet_id=payload.winner_pet_id,
        winner_pet_name=str(w_row["Name"]),
        loser_pet_id=payload.loser_pet_id,
        session_id=payload.session_id,
        ip_hash=ip_hash,
        agreed_with_ai=agreed_with_ai,
        db_path=DEFAULT_DB_PATH,
    )
    raised_map = get_pet_raised_map(DEFAULT_DB_PATH)
    return {
        **vote_res,
        "winner_pet_id": payload.winner_pet_id,
        "winner_name": str(w_row["Name"]),
        "winner_pawpularity": w_paw,
        "loser_pawpularity": l_paw,
        "agreed_with_ai": agreed_with_ai,
        "anti_bot_status": "verified_human",
        "next_pair": _pick_duel_pair(eng, raised_map),
    }


@app.get("/api/ledger")
def api_ledger(request: Request) -> dict[str, Any]:
    summary = get_ledger_summary(DEFAULT_DB_PATH)
    return {
        "ledger": summary,
        "metrics_report": request.app.state.metrics_report,
    }


@app.get("/api/shelter/roster")
def api_shelter_roster(
    stage: str = Query("all", pattern="^(all|intake|medical|fundraising|funded|adopted)$"),
    species: str = Query("all", pattern="^(all|Dog|Cat)$"),
    search: str = Query(""),
) -> dict[str, Any]:
    return list_shelter_roster(stage=stage, species=species, search=search, db_path=DEFAULT_DB_PATH)


@app.patch("/api/shelter/roster/{pet_id}")
def api_update_shelter_animal(pet_id: str, payload: UpdateRosterAnimalRequest) -> dict[str, Any]:
    updated = update_shelter_animal(
        pet_id=pet_id,
        updates=payload.model_dump(exclude_none=True),
        db_path=DEFAULT_DB_PATH,
    )
    if updated is None:
        raise HTTPException(status_code=404, detail="Tracked shelter animal not found.")
    return {"animal": updated}


@app.get("/api/shelter/analytics")
def api_shelter_analytics(request: Request) -> dict[str, Any]:
    eng = _get_engine(request)
    roster = list_shelter_roster(db_path=DEFAULT_DB_PATH)
    ledger = get_ledger_summary(DEFAULT_DB_PATH)
    return {
        **eng.compute_portfolio_analytics(),
        "pipeline_counts": roster["pipeline_counts"],
        "total_tracked": roster["total_tracked"],
        "roster_budget_myr": roster["total_budget_myr"],
        "roster_raised_myr": roster["total_raised_myr"],
        "ledger": ledger,
    }


if (FRONTEND_DIST / "index.html").exists():
    assets_dir = FRONTEND_DIST / "assets"
    if assets_dir.exists():
        app.mount("/assets", StaticFiles(directory=str(assets_dir)), name="assets")
    samples_dir = FRONTEND_DIST / "samples"
    if samples_dir.exists():
        app.mount("/samples", StaticFiles(directory=str(samples_dir)), name="samples")

    @app.api_route("/{full_path:path}", methods=["GET", "HEAD"])
    def serve_spa(full_path: str) -> Response:
        if full_path.startswith("api/"):
            return JSONResponse({"detail": "Not found"}, status_code=404)
        candidate = (FRONTEND_DIST / full_path).resolve()
        if full_path and candidate.is_file() and str(candidate).startswith(str(FRONTEND_DIST.resolve())):
            return FileResponse(str(candidate))
        return FileResponse(str(FRONTEND_DIST / "index.html"))
