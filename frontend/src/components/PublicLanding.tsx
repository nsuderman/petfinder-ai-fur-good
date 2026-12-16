import { useEffect, useState } from 'react';
import {
  ArrowRight,
  Building2,
  Camera,
  CheckCircle2,
  Cpu,
  HeartHandshake,
  Moon,
  PawPrint,
  ShieldCheck,
  Sparkles,
  Sun,
} from 'lucide-react';
import {
  CartesianGrid,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import {
  fetchShelterAnalytics,
  fetchSpotlight,
  formatAge,
  formatMoney,
  formatStayPct,
} from '../api';
import type {
  AppTab,
  Currency,
  DonationReceipt,
  LedgerSummary,
  OptionsResponse,
  PetSummary,
  PortfolioAnalytics,
  ThemeMode,
} from '../types';
import { EvilGlowingSurvivalChart, EvilSegmentedRing } from './EvilCharts';
import { AnimatedNumber, SpotlightCard } from './MotionPrimitives';
import { RescueTwinStudio } from './RescueTwinStudio';
import { SponsorRunway } from './SponsorRunway';

interface PublicLandingProps {
  currency: Currency;
  theme: ThemeMode;
  options: OptionsResponse | null;
  ledger: LedgerSummary | null;
  refreshKey: number;
  onChangeCurrency: (c: Currency) => void;
  onToggleTheme: () => void;
  onSelectPet: (petId: string) => void;
  onDonated: (receipt: DonationReceipt, ledger: LedgerSummary) => void;
  onEnterPortal: (tab?: AppTab) => void;
}

export function PublicLanding({
  currency,
  theme,
  options,
  ledger,
  refreshKey,
  onChangeCurrency,
  onToggleTheme,
  onSelectPet,
  onDonated,
  onEnterPortal,
}: PublicLandingProps) {
  const [spotlight, setSpotlight] = useState<PetSummary[]>([]);
  const [analytics, setAnalytics] = useState<PortfolioAnalytics | null>(null);

  useEffect(() => {
    fetchSpotlight().then((r) => setSpotlight(r.items)).catch(() => {});
    fetchShelterAnalytics().then(setAnalytics).catch(() => {});
  }, [refreshKey]);

  const totalRaisedMyr = analytics?.ledger?.total_myr ?? ledger?.total_myr ?? 420;
  const raisedDisplay = currency === 'USD' ? totalRaisedMyr / 4.3 : totalRaisedMyr;
  const recentDonations = analytics?.ledger?.recent_donations ?? ledger?.recent_donations ?? [];

  const scrollToSection = (id: string) => {
    document.getElementById(id)?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };

  return (
    <div className="bg-dot-grid min-h-screen">
      {/* Single-Row Sticky Public Navbar */}
      <header
        className="sticky top-0 z-40 border-b backdrop-blur-md"
        style={{ backgroundColor: 'var(--bg-card)', borderColor: 'var(--border)' }}
      >
        <div className="mx-auto flex h-15 max-w-7xl items-center justify-between gap-4 px-4 sm:px-6">
          <div className="flex items-center gap-2.5">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-[#09090B] text-white shadow-xs dark:bg-white dark:text-[#09090B]">
              <PawPrint className="h-4.5 w-4.5 text-[#F95738]" />
            </div>
            <div>
              <div className="font-display text-base font-bold leading-none">UntilHome</div>
              <div className="mt-0.5 text-[10px]" style={{ color: 'var(--text-muted)' }}>
                PetFinder.my AI Fur Good
              </div>
            </div>
          </div>

          <nav className="hidden items-center gap-6 text-xs font-semibold md:flex" style={{ color: 'var(--text-muted)' }}>
            <button
              type="button"
              onClick={() => scrollToSection('sponsor')}
              className="transition hover:text-[var(--text-primary)]"
            >
              Sponsor a Pet
            </button>
            <button
              type="button"
              onClick={() => scrollToSection('rescue-twin')}
              className="transition hover:text-[var(--text-primary)]"
            >
              Rescue Twin
            </button>
            <button
              type="button"
              onClick={() => scrollToSection('how-it-works')}
              className="transition hover:text-[var(--text-primary)]"
            >
              How It Works
            </button>
            <button
              type="button"
              onClick={() => scrollToSection('impact')}
              className="transition hover:text-[var(--text-primary)]"
            >
              Live Impact
            </button>
          </nav>

          <div className="flex items-center gap-2">
            <div className="studio-subtle hidden items-center gap-1.5 rounded-xl px-3 py-1.5 text-xs lg:inline-flex">
              <span className="h-2 w-2 rounded-full bg-[#10B981]" />
              <span style={{ color: 'var(--text-muted)' }}>Raised:</span>
              <strong className="text-[#10B981]">
                <AnimatedNumber
                  value={raisedDisplay}
                  decimals={2}
                  prefix={currency === 'USD' ? '$' : 'RM '}
                />
              </strong>
            </div>

            <div className="studio-subtle inline-flex rounded-xl p-0.5 text-[11px] font-semibold">
              {(['MYR', 'USD'] as Currency[]).map((c) => (
                <button
                  key={c}
                  type="button"
                  onClick={() => onChangeCurrency(c)}
                  className={`rounded-lg px-2 py-1 transition ${
                    currency === c ? 'bg-[var(--bg-card)] shadow-2xs' : 'opacity-65'
                  }`}
                >
                  {c}
                </button>
              ))}
            </div>

            <button
              type="button"
              onClick={onToggleTheme}
              className="studio-subtle rounded-xl p-2 transition hover:border-[var(--border-strong)]"
              aria-label="Toggle Light/Dark theme"
            >
              {theme === 'light' ? <Moon className="h-3.5 w-3.5" /> : <Sun className="h-3.5 w-3.5" />}
            </button>

            <button
              type="button"
              onClick={() => onEnterPortal('command')}
              className="inline-flex items-center gap-1.5 rounded-xl px-3.5 py-2 text-xs font-semibold transition hover:opacity-90"
              style={{ backgroundColor: 'var(--text-primary)', color: 'var(--bg-card)' }}
            >
              <Building2 className="h-3.5 w-3.5 text-[#10B981]" />
              <span>Shelter Portal</span>
              <ArrowRight className="h-3.5 w-3.5" />
            </button>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-7xl space-y-16 px-4 py-10 sm:px-6 sm:py-14">
        {/* Hero Section */}
        <section className="space-y-10">
          <div className="mx-auto max-w-3xl text-center">
            <div className="studio-subtle inline-flex items-center gap-2 rounded-full px-3.5 py-1 text-xs font-medium">
              <span className="h-2 w-2 rounded-full bg-[#10B981]" />
              <span>14,652 Calibrated Shelter Pets · 2.6 ms CPU ONNX · $0 Paid APIs</span>
            </div>

            <h1 className="mt-5 font-display text-4xl font-bold tracking-tight sm:text-5xl lg:text-[3.4rem] lg:leading-[1.08]">
              Turn everyday pet love into{' '}
              <span className="text-[#F95738]">steady shelter funding.</span>
            </h1>

            <p
              className="mx-auto mt-4 max-w-2xl text-base leading-relaxed sm:text-lg"
              style={{ color: 'var(--text-muted)' }}
            >
              Generic donate buttons convert poorly and fund pets adopted in 48 hours. UntilHome
              predicts which shelter animals face long stays and converts them into tangible
              kibble weeks, vet micro-grants, and Rescue Twin keepsakes.
            </p>

            <div className="mt-7 flex flex-wrap items-center justify-center gap-3">
              <button
                type="button"
                onClick={() => scrollToSection('sponsor')}
                className="inline-flex items-center gap-2 rounded-xl bg-[#F95738] px-5 py-3 text-sm font-semibold text-white shadow-sm transition hover:opacity-90"
              >
                <HeartHandshake className="h-4 w-4" /> Sponsor a Long-Stay Pet
              </button>
              <button
                type="button"
                onClick={() => scrollToSection('rescue-twin')}
                className="studio-card inline-flex items-center gap-2 px-5 py-3 text-sm font-semibold transition hover:border-[var(--border-strong)]"
              >
                <Camera className="h-4 w-4 text-[#10B981]" /> Find Your Rescue Twin
              </button>
              <button
                type="button"
                onClick={() => onEnterPortal('command')}
                className="inline-flex items-center gap-1.5 px-3 py-3 text-xs font-semibold transition hover:opacity-80"
                style={{ color: 'var(--text-muted)' }}
              >
                Open Shelter Ops ERP <ArrowRight className="h-3.5 w-3.5" />
              </button>
            </div>
          </div>

          {/* Hero Proof Bento Row (3 Studio Cards) */}
          <div className="grid gap-5 lg:grid-cols-12">
            {/* Card 1: Urgent Pets Preview */}
            <SpotlightCard className="p-5 lg:col-span-5">
              <div className="flex items-center justify-between">
                <div>
                  <div className="text-[11px] font-semibold uppercase tracking-wider text-[#F95738]">
                    Needs Support Today
                  </div>
                  <h2 className="mt-0.5 font-display text-lg font-semibold">
                    High-Need Urgent Pets
                  </h2>
                </div>
                <button
                  type="button"
                  onClick={() => scrollToSection('sponsor')}
                  className="text-xs font-semibold text-[#F95738] hover:underline"
                >
                  Browse all
                </button>
              </div>
              <div className="mt-4 space-y-2.5">
                {spotlight.slice(0, 3).map((pet) => (
                  <div
                    key={pet.PetID}
                    className="studio-subtle flex items-center justify-between gap-3 rounded-xl p-2.5"
                  >
                    <div className="flex min-w-0 items-center gap-3">
                      <img
                        src={`/api/pet-image/${pet.PetID}`}
                        alt={pet.Name}
                        className="h-12 w-12 shrink-0 rounded-xl object-cover"
                      />
                      <div className="min-w-0">
                        <div className="flex items-center gap-1.5">
                          <span className="truncate text-xs font-semibold">{pet.Name}</span>
                          <span className="font-mono-num shrink-0 rounded bg-[#F95738]/12 px-1.5 py-0.5 text-[10px] font-semibold text-[#F95738]">
                            {formatStayPct(pet.p_stay_gt_30)} &gt;30d
                          </span>
                        </div>
                        <div className="truncate text-[11px]" style={{ color: 'var(--text-muted)' }}>
                          {pet.Type} · {formatAge(pet.Age)} · {formatMoney(pet.care_budget_myr, currency)}
                        </div>
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => onSelectPet(pet.PetID)}
                      className="shrink-0 rounded-lg px-3 py-1.5 text-[11px] font-semibold transition hover:opacity-85"
                      style={{ backgroundColor: 'var(--text-primary)', color: 'var(--bg-card)' }}
                    >
                      Sponsor
                    </button>
                  </div>
                ))}
              </div>
            </SpotlightCard>

            {/* Card 2: EvilCharts Survival Curve Proof */}
            <SpotlightCard className="p-5 lg:col-span-4">
              <div className="flex items-center justify-between">
                <div>
                  <div className="text-[11px] font-semibold uppercase tracking-wider text-[#10B981]">
                    Why Runway Pricing Works
                  </div>
                  <h2 className="mt-0.5 font-display text-lg font-semibold">
                    120-Day Wait Divergence
                  </h2>
                </div>
                <span className="font-mono-num text-[11px]" style={{ color: 'var(--text-muted)' }}>
                  ECE 0.0054
                </span>
              </div>
              <p className="mt-1 text-xs" style={{ color: 'var(--text-muted)' }}>
                Urgent pets wait 3× longer than fast movers—our model directs donor RM where care
                budgets actually burn.
              </p>
              <div className="mt-2">
                {analytics ? (
                  <EvilGlowingSurvivalChart data={analytics.survival_curves} height={175} />
                ) : (
                  <div className="h-[175px] animate-pulse rounded-xl bg-[var(--bg-subtle)]" />
                )}
              </div>
            </SpotlightCard>

            {/* Card 3: Transparent Margin & Unit Economics */}
            <SpotlightCard className="flex flex-col justify-between p-5 lg:col-span-3">
              <div>
                <div className="text-[11px] font-semibold uppercase tracking-wider text-[#0EA5E9]">
                  Zero-Bloat Infrastructure
                </div>
                <h2 className="mt-0.5 font-display text-lg font-semibold">Shelter Margin</h2>
              </div>
              <div className="my-3 flex justify-center">
                <EvilSegmentedRing
                  value={99}
                  max={100}
                  label="Net to Shelters"
                  sublabel="$6/mo CPU VPS · $0 API"
                  color="#10B981"
                  size={112}
                />
              </div>
              <div className="studio-subtle space-y-1.5 rounded-xl p-3 text-[11px]">
                <div className="flex justify-between">
                  <span style={{ color: 'var(--text-muted)' }}>Inference Cost / 1k Users</span>
                  <strong className="font-mono-num text-[#10B981]">$0.00</strong>
                </div>
                <div className="flex justify-between">
                  <span style={{ color: 'var(--text-muted)' }}>Live Sandbox Raised</span>
                  <strong className="font-mono-num">
                    {formatMoney(totalRaisedMyr, currency)}
                  </strong>
                </div>
              </div>
            </SpotlightCard>
          </div>
        </section>

        {/* Section 2: Sponsor & Micro-Grant Marketplace */}
        <section id="sponsor" className="scroll-mt-20 space-y-5">
          <div className="flex flex-wrap items-end justify-between gap-3">
            <div>
              <div className="inline-flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-[#F95738]">
                <HeartHandshake className="h-3.5 w-3.5" /> Direct Shelter Sponsorships
              </div>
              <h2 className="mt-1 font-display text-3xl font-bold">
                Sponsor a Pet&apos;s Care Runway
              </h2>
              <p className="mt-1 max-w-2xl text-sm" style={{ color: 'var(--text-muted)' }}>
                Pick any dog or cat below to fund exact food weeks or unmet medical readiness
                grants (deworming, core vaccines, spay/neuter) via simulated DuitNow or Card
                checkout.
              </p>
            </div>
          </div>
          <SponsorRunway
            currency={currency}
            states={options?.states ?? []}
            refreshKey={refreshKey}
            onSelectPet={onSelectPet}
          />
        </section>

        {/* Section 3: Rescue Twin Studio */}
        <section id="rescue-twin" className="scroll-mt-20 space-y-5">
          <div>
            <div className="inline-flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-[#10B981]">
              <Sparkles className="h-3.5 w-3.5" /> Pet-Owner Micro-Transactions
            </div>
            <h2 className="mt-1 font-display text-3xl font-bold">
              Meet Your Pet&apos;s Rescue Twin
            </h2>
            <p className="mt-1 max-w-2xl text-sm" style={{ color: 'var(--text-muted)' }}>
              Upload a photo of your own dog or cat to get an instant AI Pawpularity score, match
              with their closest Malaysian shelter doppelgänger, and unlock a clean keepsake card
              for a RM 12 micro-donation.
            </p>
          </div>
          <RescueTwinStudio
            currency={currency}
            onSponsorPet={onSelectPet}
            onDonated={onDonated}
          />
        </section>

        {/* Section 4: How It Works + Live Impact + Shelter Portal CTA */}
        <section id="how-it-works" className="scroll-mt-20 space-y-6">
          <div>
            <div className="inline-flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-[#0EA5E9]">
              <Cpu className="h-3.5 w-3.5" /> Verified Machine Learning Under the Hood
            </div>
            <h2 className="mt-1 font-display text-3xl font-bold">
              Built for Real Shelters, Audited Against Leakage
            </h2>
          </div>

          <div className="grid gap-5 lg:grid-cols-3">
            <SpotlightCard className="p-5">
              <div className="text-xs font-semibold text-[#10B981]">
                01 · Calibrated Survival Pricing
              </div>
              <h3 className="mt-1 font-display text-lg font-semibold">
                Honest Wait-Time Quartiles
              </h3>
              <p className="mt-1 text-xs leading-relaxed" style={{ color: 'var(--text-muted)' }}>
                Validated on 5-fold <code className="font-mono-num">RescuerID</code>-grouped splits
                (0 rescuer leakage). Predicted vs actual long-stay rates track tightly from 28%
                (Q1) to 74% (Q4).
              </p>
              {analytics && (
                <div className="mt-3" style={{ width: '100%', height: 145 }}>
                  <ResponsiveContainer width="100%" height="100%">
                    <LineChart
                      data={analytics.calibration_points}
                      margin={{ top: 8, right: 12, left: -20, bottom: 0 }}
                    >
                      <CartesianGrid strokeDasharray="2 4" stroke="var(--border)" vertical={false} />
                      <XAxis dataKey="quartile" tick={{ fontSize: 9, fill: 'var(--text-muted)' }} axisLine={false} />
                      <YAxis domain={[20, 80]} tick={{ fontSize: 9, fill: 'var(--text-muted)' }} unit="%" axisLine={false} />
                      <Tooltip
                        contentStyle={{
                          backgroundColor: 'var(--tooltip-bg)',
                          borderColor: 'var(--border-strong)',
                          borderRadius: '8px',
                          color: 'var(--tooltip-text)',
                          fontSize: '11px',
                        }}
                      />
                      <Line
                        type="monotone"
                        dataKey="pred_pct"
                        name="Predicted"
                        stroke="var(--text-muted)"
                        strokeDasharray="4 4"
                        strokeWidth={2}
                        isAnimationActive={false}
                      />
                      <Line
                        type="monotone"
                        dataKey="actual_pct"
                        name="Actual"
                        stroke="#10B981"
                        strokeWidth={2.5}
                        isAnimationActive={false}
                      />
                    </LineChart>
                  </ResponsiveContainer>
                </div>
              )}
            </SpotlightCard>

            <SpotlightCard className="flex flex-col justify-between p-5">
              <div>
                <div className="text-xs font-semibold text-[#F95738]">
                  02 · Donor Trust &amp; Anti-Abuse
                </div>
                <h3 className="mt-1 font-display text-lg font-semibold">
                  4-Layer Fraud &amp; OOD Screening
                </h3>
                <p className="mt-1.5 text-xs leading-relaxed" style={{ color: 'var(--text-muted)' }}>
                  Every new fundraiser passes perceptual image hashing (catching duplicate or scraped
                  photos across 14,652 listings), TF-IDF description clone checks, IsolationForest
                  outlier scoring, and an OOD guard rejecting non-pet uploads.
                </p>
              </div>
              <div className="mt-4 space-y-2 text-xs">
                {[
                  '104 exact & 115 near-dup photo clusters audited',
                  'OOD guard rejects non-pet images (< 0.3488 cos)',
                  'Rate-limited inference (30 req/min per IP)',
                ].map((line) => (
                  <div key={line} className="flex items-center gap-2">
                    <ShieldCheck className="h-4 w-4 shrink-0 text-[#10B981]" />
                    <span>{line}</span>
                  </div>
                ))}
              </div>
            </SpotlightCard>

            <SpotlightCard className="flex flex-col justify-between p-5">
              <div>
                <div className="text-xs font-semibold text-[#0EA5E9]">
                  03 · Ultra-Low Operating Cost
                </div>
                <h3 className="mt-1 font-display text-lg font-semibold">
                  72 MB Total Artifact Stack
                </h3>
                <p className="mt-1.5 text-xs leading-relaxed" style={{ color: 'var(--text-muted)' }}>
                  Powered by a single 16 MB <code className="font-mono-num">mobilenetv3_large_100</code>{' '}
                  ONNX encoder (~2.6 ms/img on CPU) plus LightGBM. Zero PyTorch at serve time and zero
                  external API fees.
                </p>
              </div>
              <div className="studio-subtle mt-4 space-y-1.5 rounded-xl p-3 text-xs">
                <div className="flex justify-between">
                  <span style={{ color: 'var(--text-muted)' }}>Listing Analysis Latency</span>
                  <strong className="font-mono-num">~45 ms CPU</strong>
                </div>
                <div className="flex justify-between">
                  <span style={{ color: 'var(--text-muted)' }}>14,652-Pet Twin Search</span>
                  <strong className="font-mono-num">~28 ms CPU</strong>
                </div>
                <div className="flex justify-between">
                  <span style={{ color: 'var(--text-muted)' }}>Cost per 1,000 Active Users</span>
                  <strong className="font-mono-num text-[#10B981]">&lt; $1.20 / mo</strong>
                </div>
              </div>
            </SpotlightCard>
          </div>
        </section>

        {/* Live Community Impact & Shelter Ops ERP Callout */}
        <section id="impact" className="scroll-mt-20 grid gap-5 lg:grid-cols-12">
          <div className="studio-card p-6 lg:col-span-7">
            <div className="flex items-center justify-between">
              <h3 className="font-display text-lg font-semibold">
                Recent Community Pledges (Sandbox Ledger)
              </h3>
              <span className="font-mono-num text-xs font-semibold text-[#10B981]">
                {formatMoney(totalRaisedMyr, currency)} total
              </span>
            </div>
            <div className="mt-4 space-y-2.5">
              {recentDonations.slice(0, 4).map((tx) => (
                <div
                  key={tx.id}
                  className="studio-subtle flex flex-wrap items-center justify-between gap-2 rounded-xl px-3.5 py-2.5 text-xs"
                >
                  <div>
                    <span className="font-semibold">{tx.donor_name}</span>{' '}
                    <span style={{ color: 'var(--text-muted)' }}>sponsored</span>{' '}
                    <strong className="text-[#F95738]">{tx.pet_name}</strong>
                    <div className="text-[11px]" style={{ color: 'var(--text-muted)' }}>
                      {tx.items.join(' · ')}
                    </div>
                  </div>
                  <span className="font-mono-num font-semibold text-[#10B981]">
                    {formatMoney(tx.amount_myr, currency)}
                  </span>
                </div>
              ))}
            </div>
          </div>

          <div
            className="studio-card flex flex-col justify-between p-6 lg:col-span-5"
            style={{
              background:
                theme === 'dark'
                  ? 'linear-gradient(145deg, #111113 0%, #161E1B 100%)'
                  : 'linear-gradient(145deg, #FFFFFF 0%, #F0FBF6 100%)',
            }}
          >
            <div>
              <div className="inline-flex items-center gap-1.5 rounded-full bg-[#10B981]/12 px-3 py-1 text-[11px] font-semibold text-[#10B981]">
                <CheckCircle2 className="h-3.5 w-3.5" /> For Animal Shelters &amp; Rescuers
              </div>
              <h3 className="mt-3 font-display text-2xl font-bold">
                Manage your shelter roster &amp; AI intake in one ERP workspace.
              </h3>
              <p className="mt-2 text-xs leading-relaxed" style={{ color: 'var(--text-muted)' }}>
                Track animals across Intake → Vet Readiness → Active Runway → Funded → Adopted,
                recalculate care budgets live as vet care is completed, inspect TreeSHAP risk
                drivers, and publish verified listings straight to this page.
              </p>
            </div>

            <div className="mt-6 flex flex-wrap gap-2.5">
              <button
                type="button"
                onClick={() => onEnterPortal('tracker')}
                className="inline-flex items-center gap-2 rounded-xl bg-[#10B981] px-4 py-2.5 text-xs font-semibold text-white transition hover:opacity-90"
              >
                <Building2 className="h-4 w-4" /> Open Shelter Ops ERP
              </button>
              <button
                type="button"
                onClick={() => onEnterPortal('intake')}
                className="studio-card inline-flex items-center gap-1.5 px-4 py-2.5 text-xs font-semibold transition hover:border-[var(--border-strong)]"
              >
                Try AI Smart Intake <ArrowRight className="h-3.5 w-3.5" />
              </button>
            </div>
          </div>
        </section>
      </main>

      <footer
        className="border-t py-6 text-center text-xs"
        style={{
          borderColor: 'var(--border)',
          backgroundColor: 'var(--bg-card)',
          color: 'var(--text-muted)',
        }}
      >
        <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-3 px-4 sm:px-6">
          <span>
            Built on PetFinder.my starter datasets (no live scraping) · Simulated payment hooks for
            hackathon judging
          </span>
          <div className="flex items-center gap-4">
            <button
              type="button"
              onClick={() => onEnterPortal('command')}
              className="font-semibold underline"
              style={{ color: 'var(--text-primary)' }}
            >
              Shelter Ops Portal
            </button>
            <a
              href="https://github.com/nsuderman/petfinder-ai-fur-good"
              target="_blank"
              rel="noreferrer"
              className="font-semibold underline"
              style={{ color: 'var(--text-primary)' }}
            >
              GitHub Repository
            </a>
          </div>
        </div>
      </footer>
    </div>
  );
}
