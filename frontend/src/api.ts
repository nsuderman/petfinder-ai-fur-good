import type {
  AnalyzeListingResponse,
  CommunityHubResponse,
  Currency,
  DonationReceipt,
  DuelPairResponse,
  DuelVoteResponse,
  FindTwinResponse,
  LedgerSummary,
  OptionsResponse,
  PetDetailResponse,
  PetSummary,
  PortfolioAnalytics,
  RosterResponse,
  ShelterAnimal,
} from './types';

export const RESCUE_SQUADS: { name: string; region: string }[] = [
  { name: 'KL Cat Crew', region: 'Kuala Lumpur' },
  { name: 'Selangor Dog Rescue', region: 'Selangor' },
  { name: 'Penang Paw Patrol', region: 'Pulau Pinang' },
  { name: 'Johor Foster Heroes', region: 'Johor' },
  { name: 'Global Fur Allies', region: 'Worldwide' },
];

const MYR_PER_USD = 4.3;

export function formatMoney(myr: number, currency: Currency): string {
  if (currency === 'USD') {
    const usd = myr / MYR_PER_USD;
    return `$${usd.toFixed(2)}`;
  }
  return `RM ${myr.toFixed(2)}`;
}

export function formatAge(months: number): string {
  if (months < 12) return `${months}m`;
  const yrs = Math.floor(months / 12);
  const rem = months % 12;
  return rem === 0 ? `${yrs}y` : `${yrs}y ${rem}m`;
}

export function formatStayPct(p: number): string {
  const pct = Math.round(p * 100);
  if (pct >= 96) return '95%+';
  if (pct <= 3) return '<5%';
  return `${pct}%`;
}

async function handleJson<T>(res: Response): Promise<T> {
  if (!res.ok) {
    let msg = `Request failed (${res.status})`;
    try {
      const err = await res.json();
      if (err?.detail) msg = String(err.detail);
    } catch {
      // keep default
    }
    throw new Error(msg);
  }
  return res.json() as Promise<T>;
}

export async function fetchHealth() {
  const res = await fetch('/api/health');
  return handleJson<Record<string, unknown>>(res);
}

export async function fetchOptions(): Promise<OptionsResponse> {
  const res = await fetch('/api/options');
  return handleJson<OptionsResponse>(res);
}

export async function fetchPets(params: {
  species: string;
  risk_tier: string;
  state: string;
  search: string;
  sort: string;
  limit: number;
  offset: number;
}): Promise<{ total: number; items: PetSummary[] }> {
  const qs = new URLSearchParams({
    species: params.species,
    risk_tier: params.risk_tier,
    state: params.state,
    search: params.search,
    sort: params.sort,
    limit: String(params.limit),
    offset: String(params.offset),
  });
  const res = await fetch(`/api/pets?${qs.toString()}`);
  return handleJson<{ total: number; items: PetSummary[] }>(res);
}

export async function fetchPetDetail(petId: string): Promise<PetDetailResponse> {
  const res = await fetch(`/api/pets/${encodeURIComponent(petId)}`);
  return handleJson<PetDetailResponse>(res);
}

export async function submitFindTwin(formData: FormData): Promise<FindTwinResponse> {
  const res = await fetch('/api/find-twin', { method: 'POST', body: formData });
  return handleJson<FindTwinResponse>(res);
}

export async function submitAnalyzeListing(formData: FormData): Promise<AnalyzeListingResponse> {
  const res = await fetch('/api/analyze-listing', { method: 'POST', body: formData });
  return handleJson<AnalyzeListingResponse>(res);
}

export async function publishCampaign(
  payload: Record<string, unknown>,
): Promise<{ status: string; pet_id: string }> {
  const res = await fetch('/api/campaigns/publish', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  return handleJson<{ status: string; pet_id: string }>(res);
}

export async function createDonation(payload: {
  pet_id: string;
  pet_name: string;
  flow_type: 'untilhome_runway' | 'rescue_twin_card' | 'medical_grant';
  items: string[];
  amount_myr: number;
  donor_name: string;
  squad?: string;
  payment_method: 'duitnow_sandbox' | 'stripe_sandbox';
}): Promise<{ receipt: DonationReceipt; ledger: LedgerSummary }> {
  const res = await fetch('/api/donations', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  return handleJson<{ receipt: DonationReceipt; ledger: LedgerSummary }>(res);
}

export async function fetchLedger(): Promise<{
  ledger: LedgerSummary;
  metrics_report: Record<string, unknown>;
}> {
  const res = await fetch('/api/ledger');
  return handleJson<{ ledger: LedgerSummary; metrics_report: Record<string, unknown> }>(res);
}

export async function fetchShelterRoster(params?: {
  stage?: string;
  species?: string;
  search?: string;
}): Promise<RosterResponse> {
  const qs = new URLSearchParams({
    stage: params?.stage ?? 'all',
    species: params?.species ?? 'all',
    search: params?.search ?? '',
  });
  const res = await fetch(`/api/shelter/roster?${qs.toString()}`);
  return handleJson<RosterResponse>(res);
}

export async function updateShelterAnimal(
  petId: string,
  payload: Record<string, unknown>,
): Promise<{ animal: ShelterAnimal }> {
  const res = await fetch(`/api/shelter/roster/${encodeURIComponent(petId)}`, {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  return handleJson<{ animal: ShelterAnimal }>(res);
}

export async function fetchShelterAnalytics(): Promise<PortfolioAnalytics> {
  const res = await fetch('/api/shelter/analytics');
  return handleJson<PortfolioAnalytics>(res);
}

export async function fetchSpotlight(): Promise<{ items: PetSummary[] }> {
  const res = await fetch('/api/spotlight');
  return handleJson<{ items: PetSummary[] }>(res);
}

export async function fetchCommunityHub(): Promise<CommunityHubResponse> {
  const res = await fetch('/api/community/hub');
  return handleJson<CommunityHubResponse>(res);
}

export async function fetchDuelPair(): Promise<DuelPairResponse> {
  const res = await fetch('/api/community/duel');
  return handleJson<DuelPairResponse>(res);
}

export async function submitDuelVote(payload: {
  winner_pet_id: string;
  loser_pet_id: string;
  session_id: string;
  issued_at_ms: number;
  honeypot?: string;
}): Promise<DuelVoteResponse> {
  const res = await fetch('/api/community/duel-vote', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  return handleJson<DuelVoteResponse>(res);
}
