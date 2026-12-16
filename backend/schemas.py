"""Pydantic schemas for UntilHome + Rescue Twin API."""

from __future__ import annotations

from typing import Any

from pydantic import BaseModel, Field


class DonationRequest(BaseModel):
    pet_id: str = Field(..., min_length=1, max_length=64)
    pet_name: str = Field(..., min_length=1, max_length=120)
    flow_type: str = Field(..., pattern="^(untilhome_runway|rescue_twin_card|medical_grant)$")
    items: list[str] = Field(default_factory=list)
    amount_myr: float = Field(..., gt=0, le=10000)
    donor_name: str = Field(default="Kind Pet Lover", max_length=80)
    squad: str = Field(default="KL Cat Crew", max_length=64)
    payment_method: str = Field(default="duitnow_sandbox", pattern="^(duitnow_sandbox|stripe_sandbox)$")


class DuelVoteRequest(BaseModel):
    winner_pet_id: str = Field(..., min_length=1, max_length=64)
    loser_pet_id: str = Field(..., min_length=1, max_length=64)
    session_id: str = Field(..., min_length=4, max_length=80)
    issued_at_ms: int = Field(..., ge=0)
    honeypot: str = Field(default="", max_length=200)


class PublishCampaignRequest(BaseModel):
    name: str = Field(..., min_length=1, max_length=120)
    pet_type: str = Field(..., pattern="^(Dog|Cat)$")
    breed_name: str = Field(default="Mixed Breed", max_length=120)
    age: int = Field(..., ge=0, le=300)
    gender: str = Field(default="Mixed / Unknown", max_length=32)
    state_name: str = Field(default="Selangor", max_length=64)
    description: str = Field(default="", max_length=4000)
    p_stay_gt_30: float = Field(..., ge=0.0, le=1.0)
    expected_days: float = Field(..., ge=0.0, le=365.0)
    days_low: float = Field(..., ge=0.0, le=365.0)
    days_high: float = Field(..., ge=0.0, le=365.0)
    care_budget_myr: float = Field(..., gt=0.0, le=20000.0)
    care_budget_usd: float = Field(..., gt=0.0, le=5000.0)
    pawpularity_score: float = Field(default=35.0, ge=0.0, le=100.0)
    vaccinated: int = Field(default=2, ge=1, le=3)
    dewormed: int = Field(default=2, ge=1, le=3)
    sterilized: int = Field(default=2, ge=1, le=3)
    health: int = Field(default=1, ge=0, le=3)
    photo_amt: int = Field(default=1, ge=0, le=30)
    image_b64_thumb: str | None = Field(default=None, max_length=500_000)
    trust_status: str = Field(default="verified")


class UpdateRosterAnimalRequest(BaseModel):
    stage: str | None = Field(default=None, pattern="^(intake|medical|fundraising|funded|adopted)$")
    kennel_zone: str | None = Field(default=None, min_length=1, max_length=64)
    assigned_staff: str | None = Field(default=None, min_length=1, max_length=64)
    vaccinated: int | None = Field(default=None, ge=1, le=3)
    dewormed: int | None = Field(default=None, ge=1, le=3)
    sterilized: int | None = Field(default=None, ge=1, le=3)
    health: int | None = Field(default=None, ge=0, le=3)
    new_note: str | None = Field(default=None, max_length=500)
    note_author: str = Field(default="Shelter Staff", max_length=64)


class HealthResponse(BaseModel):
    status: str
    torch_imported: bool
    vision_backbone: str
    vision_onnx_mb: float
    gallery_count: int
    cold_load_ms: float
    rss_mb: float
    requests_served: int
    median_analyze_ms: float | None
    median_twin_ms: float | None
    extra: dict[str, Any] = Field(default_factory=dict)
