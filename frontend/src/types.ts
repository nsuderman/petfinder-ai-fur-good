export type Currency = 'MYR' | 'USD';

export type ThemeMode = 'light' | 'dark';

export type AppTab = 'command' | 'runway' | 'twin' | 'tracker' | 'intake' | 'economics';

export type ShelterStage = 'intake' | 'medical' | 'fundraising' | 'funded' | 'adopted';

export interface PetSummary {
  PetID: string;
  Name: string;
  Type: 'Dog' | 'Cat';
  BreedName: string;
  Age: number;
  Gender: string;
  StateName: string;
  Description: string;
  Vaccinated: number;
  Dewormed: number;
  Sterilized: number;
  Health: number;
  PhotoAmt: number;
  p_stay_gt_30: number;
  expected_days: number;
  days_low: number;
  days_high: number;
  care_budget_myr: number;
  care_budget_usd: number;
  pawpularity_score: number;
  risk_tier: 'urgent' | 'moderate' | 'fast';
  raised_myr: number;
  raised_usd: number;
  is_published_campaign?: boolean;
}

export interface ShelterNote {
  ts: string;
  author: string;
  text: string;
}

export interface ShelterAnimal extends PetSummary {
  stage: ShelterStage;
  kennel_zone: string;
  assigned_staff: string;
  notes: ShelterNote[];
  updated_at: string;
}

export interface RosterResponse {
  items: ShelterAnimal[];
  pipeline_counts: Record<ShelterStage, number>;
  total_tracked: number;
  total_budget_myr: number;
  total_raised_myr: number;
}

export interface PortfolioAnalytics {
  state_funding_gaps: {
    state: string;
    pet_count: number;
    total_budget_myr: number;
    avg_p_stay30_pct: number;
  }[];
  risk_by_species: {
    species: string;
    urgent: number;
    moderate: number;
    fast: number;
    total_budget_myr: number;
  }[];
  survival_curves: {
    day: number;
    label: string;
    urgent_pct: number;
    moderate_pct: number;
    fast_pct: number;
    urgent_burn_myr: number;
  }[];
  confounding_chart: {
    age_bracket: string;
    sterilized_yes_pct: number;
    sterilized_no_pct: number;
  }[];
  photo_lift_chart: {
    bucket: string;
    count: number;
    p_stay30_pct: number;
  }[];
  calibration_points: {
    quartile: string;
    pred_pct: number;
    actual_pct: number;
    expected_days: number;
  }[];
  pipeline_counts: Record<ShelterStage, number>;
  total_tracked: number;
  roster_budget_myr: number;
  roster_raised_myr: number;
  ledger: LedgerSummary;
}

export interface MedicalGrant {
  id: string;
  label: string;
  amount_myr: number;
  amount_usd: number;
  reason: string;
}

export interface RunwayBreakdown {
  p_stay_gt_30: number;
  p_not_adopted_100d: number;
  expected_days: number;
  days_low: number;
  days_high: number;
  food_care_myr: number;
  medical_grants: MedicalGrant[];
  medical_total_myr: number;
  care_budget_myr: number;
  care_budget_usd: number;
}

export interface PetDetailResponse extends PetSummary {
  runway: RunwayBreakdown;
  survival_buckets?: { bucket: string; prob: number }[];
}

export interface PawpularityResult {
  score: number;
  percentile: number;
  flags: Record<string, number>;
}

export interface PhotoCoach {
  strengths: string[];
  tips: { priority: string; title: string; detail: string }[];
}

export interface TwinMatch extends Omit<PetSummary, 'PhotoAmt' | 'raised_myr' | 'raised_usd'> {
  similarity: number;
  match_pct: number;
}

export interface FindTwinResponse {
  predicted_species: 'Dog' | 'Cat';
  species_confidence: number;
  max_gallery_similarity: number;
  ood_threshold: number;
  is_ood_non_pet: boolean;
  ood_message: string | null;
  pawpularity: PawpularityResult;
  photo_coach: PhotoCoach;
  matches: TwinMatch[];
  latency_ms: number;
}

export interface ShapDriver {
  feature: string;
  label: string;
  shap_long_stay: number;
  direction: 'increases_wait' | 'speeds_adoption';
}

export interface TrustSafetyResult {
  status: 'verified' | 'review' | 'blocked';
  trust_score: number;
  flagged: boolean;
  alerts: string[];
  min_phash_distance: number;
  dup_photo_pet_id: string | null;
  max_emb_similarity: number;
  max_desc_cosine: number;
  dup_desc_pet_id: string | null;
  metadata_anomaly: boolean;
  isolation_forest_score: number;
}

export interface AnalyzeListingResponse {
  pet_summary: {
    name: string;
    pet_type: 'Dog' | 'Cat';
    breed_name: string;
    state_name: string;
    age: number;
    risk_tier: 'urgent' | 'moderate' | 'fast';
  };
  calibrated_probs: { bucket: string; prob: number }[];
  runway: RunwayBreakdown;
  confounding_note: string;
  pawpularity: PawpularityResult | null;
  photo_coach: PhotoCoach;
  shap_drivers: ShapDriver[];
  trust_safety: TrustSafetyResult;
  image_b64_thumb: string | null;
  latency_ms: number;
}

export interface DonorBadge {
  title: string;
  tier: 'legend' | 'guardian' | 'champion' | 'starter' | string;
}

export interface DonationReceipt {
  receipt_id: string;
  pet_id: string;
  pet_name: string;
  flow_type: string;
  items: string[];
  amount_myr: number;
  amount_usd: number;
  donor_name: string;
  squad?: string;
  donor_total_myr?: number;
  donor_rank?: number;
  badge?: DonorBadge;
  sponsor_match_myr?: number;
  total_impact_myr?: number;
  payment_method: string;
  created_at: string;
  pet_raised_myr: number;
  pet_raised_usd: number;
  simulated_sandbox: boolean;
}

export interface LedgerSummary {
  tx_count: number;
  pets_supported: number;
  total_myr: number;
  total_usd: number;
  recent_donations: {
    id: string;
    pet_id: string;
    pet_name: string;
    flow_type: string;
    items: string[];
    amount_myr: number;
    amount_usd: number;
    donor_name: string;
    squad?: string;
    payment_method: string;
    created_at: string;
  }[];
  simulated_sandbox: boolean;
}

export interface LeaderboardDonor {
  rank: number;
  donor_name: string;
  squad: string;
  total_myr: number;
  total_usd: number;
  gifts_count: number;
  pets_helped: number;
  badge: DonorBadge;
}

export interface SquadStanding {
  rank: number;
  squad: string;
  region: string;
  total_myr: number;
  total_usd: number;
  donor_count: number;
  gifts_count: number;
}

export interface ActivityEvent {
  id: string;
  kind: 'donation' | 'duel_match';
  actor: string;
  squad: string;
  pet_id: string;
  pet_name: string;
  detail: string;
  amount_myr: number;
  created_at: string;
}

export interface AlmostFundedPet {
  PetID: string;
  Name: string;
  Type: 'Dog' | 'Cat';
  BreedName: string;
  Age: number;
  StateName: string;
  Description: string;
  care_budget_myr: number;
  care_budget_usd: number;
  raised_myr: number;
  raised_usd: number;
  remaining_myr: number;
  pct_funded: number;
  p_stay_gt_30: number;
  pawpularity_score: number;
  days_low: number;
  days_high: number;
  unmet_needs: string[];
}

export interface CommunityMilestone {
  id: string;
  label: string;
  target_myr: number;
  reached: boolean;
}

export interface CommunityHubResponse {
  direct_raised_myr: number;
  direct_raised_usd: number;
  duel_total_votes: number;
  duel_match_myr: number;
  sponsor_match_unlocked_myr: number;
  sponsor_match_cap_myr: number;
  weekly_goal_myr: number;
  combined_impact_myr: number;
  combined_impact_usd: number;
  meals_funded: number;
  top_donors: LeaderboardDonor[];
  squad_standings: SquadStanding[];
  recent_activity: ActivityEvent[];
  almost_funded: AlmostFundedPet[];
  milestones: CommunityMilestone[];
  squads: { name: string; region: string }[];
}

export interface DuelPet {
  PetID: string;
  Name: string;
  Type: 'Dog' | 'Cat';
  BreedName: string;
  Age: number;
  StateName: string;
  Description: string;
  care_budget_myr: number;
  care_budget_usd: number;
  raised_myr: number;
  raised_usd: number;
  p_stay_gt_30: number;
  pawpularity_score: number;
}

export interface DuelPairResponse {
  left: DuelPet;
  right: DuelPet;
  issued_at_ms: number;
}

export interface DuelVoteResponse {
  vote_id: string;
  sponsor_match_myr: number;
  session_votes_used: number;
  session_votes_cap: number;
  duel_total_votes: number;
  duel_total_match_myr: number;
  pet_raised_myr: number;
  winner_pet_id: string;
  winner_name: string;
  winner_pawpularity: number;
  loser_pawpularity: number;
  agreed_with_ai: boolean;
  anti_bot_status: string;
  next_pair: DuelPairResponse;
}

export interface OptionsResponse {
  breeds: { BreedID: number; Type: number; BreedName: string }[];
  states: { StateID: number; StateName: string }[];
  colors: { ColorID: number; ColorName: string }[];
  sample_twin_pets: { pet_id: string; label: string; species: string }[];
  intake_presets: {
    id: string;
    label: string;
    sample_pet_id: string | null;
    fields: Record<string, string | number>;
  }[];
}
