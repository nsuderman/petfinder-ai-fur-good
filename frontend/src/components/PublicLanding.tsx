import { useEffect, useState } from 'react';
import {
  ArrowRight,
  Building2,
  Camera,
  CheckCircle2,
  Cpu,
  Flame,
  Heart,
  HeartHandshake,
  MapPin,
  Moon,
  ShieldCheck,
  Sparkles,
  Sun,
  Utensils,
  Zap,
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
  fetchCommunityHub,
  fetchShelterAnalytics,
  fetchSpotlight,
  formatAge,
  formatMoney,
} from '../api';
import type {
  AlmostFundedPet,
  AppTab,
  CommunityHubResponse,
  Currency,
  DonationReceipt,
  LedgerSummary,
  OptionsResponse,
  PetSummary,
  PortfolioAnalytics,
  ThemeMode,
} from '../types';
import { BrandLogo } from './BrandLogo';
import { CommunityArena } from './CommunityArena';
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
  onSelectPet: (petId: string, presetAmountMyr?: number | null) => void;
  onDonated: (receipt: DonationReceipt, ledger: LedgerSummary) => void;
  onVoteRecorded: () => void;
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
  onVoteRecorded,
  onEnterPortal,
}: PublicLandingProps) {
  const [spotlight, setSpotlight] = useState<PetSummary[]>([]);
  const [analytics, setAnalytics] = useState<PortfolioAnalytics | null>(null);
  const [hub, setHub] = useState<CommunityHubResponse | null>(null);
  const [quickAmount, setQuickAmount] = useState<number>(25);

  useEffect(() => {
    fetchCommunityHub().then(setHub).catch(() => {});
    fetchSpotlight().then((r) => setSpotlight(r.items)).catch(() => {});
    fetchShelterAnalytics().then(setAnalytics).catch(() => {});
  }, [refreshKey]);

  const directRaisedMyr = hub?.direct_raised_myr ?? analytics?.ledger?.total_myr ?? ledger?.total_myr ?? 1840;
  const combinedImpactMyr = hub?.combined_impact_myr ?? directRaisedMyr * 2;
  const weeklyGoalMyr = hub?.weekly_goal_myr ?? 3500;
  const goalPct = Math.min(100, Math.round((combinedImpactMyr / Math.max(weeklyGoalMyr, 1)) * 100));
  const impactDisplay = currency === 'USD' ? combinedImpactMyr / 4.3 : combinedImpactMyr;
  const recentDonations = analytics?.ledger?.recent_donations ?? ledger?.recent_donations ?? [];

  const sprints = hub?.almost_funded ?? [];
  const heroPet: AlmostFundedPet | null =
    sprints[0] ??
    (spotlight[0]
      ? {
          PetID: spotlight[0].PetID,
          Name: spotlight[0].Name,
          Type: spotlight[0].Type,
          BreedName: spotlight[0].BreedName,
          Age: spotlight[0].Age,
          StateName: spotlight[0].StateName,
          Description: spotlight[0].Description,
          care_budget_myr: spotlight[0].care_budget_myr,
          care_budget_usd: spotlight[0].care_budget_usd,
          raised_myr: spotlight[0].raised_myr,
          raised_usd: spotlight[0].raised_usd,
          remaining_myr: Math.max(10, spotlight[0].care_budget_myr - spotlight[0].raised_myr),
          pct_funded: Math.min(
            99,
            Math.round((spotlight[0].raised_myr / Math.max(spotlight[0].care_budget_myr, 1)) * 100),
          ),
          p_stay_gt_30: spotlight[0].p_stay_gt_30,
          pawpularity_score: spotlight[0].pawpularity_score,
          days_low: spotlight[0].days_low,
          days_high: spotlight[0].days_high,
          unmet_needs: [],
        }
      : null);

  const finishGapAmount = heroPet
    ? Math.min(250, Math.max(10, Math.ceil(heroPet.remaining_myr)))
    : 50;

  const quickOptions = [
    { label: `${formatMoney(10, currency)} · 2 Bowls`, amount: 10 },
    { label: `${formatMoney(25, currency)} · Deworm`, amount: 25 },
    { label: `${formatMoney(50, currency)} · Full Week`, amount: 50 },
    { label: `Finish Goal (${formatMoney(finishGapAmount, currency)})`, amount: finishGapAmount },
  ];

  const scrollToSection = (id: string) => {
    document.getElementById(id)?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };

  return (
    <div className="bg-dot-grid min-h-screen">
      {/* Warm Espresso Brand Announcement Bar */}
      <div className="bg-[#1C1917] px-4 py-2 text-[11px] text-[#FAF7F2]">
        <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-center gap-x-5 gap-y-1">
          <span className="inline-flex items-center gap-1.5 font-semibold">
            <span className="h-1.5 w-1.5 rounded-full" style={{ backgroundColor: 'var(--brand)' }} />
            2× Corporate Sponsor Match Active (Sandbox)
          </span>
          <span className="text-[#FAF7F2]/75">
            Weekly Goal:{' '}
            <strong className="font-mono-num text-[#FAF7F2]">
              {formatMoney(combinedImpactMyr, currency)}
            </strong>{' '}
            / {formatMoney(weeklyGoalMyr, currency)}
          </span>
          <span className="inline-flex items-center gap-1 text-[#FAF7F2]/85">
            <Utensils className="h-3 w-3 opacity-80" />
            <strong className="font-mono-num">{hub?.meals_funded ?? 760}</strong> Meals Unlocked
          </span>
          <span className="hidden items-center gap-1 text-[#FAF7F2]/85 sm:inline-flex">
            <Flame className="h-3 w-3 opacity-80" />
            <strong className="font-mono-num">{hub?.duel_total_votes ?? 14}</strong> Verified Votes
          </span>
        </div>
      </div>

      {/* Single-Row Sticky Public Navbar */}
      <header
        className="sticky top-0 z-40 border-b backdrop-blur-md"
        style={{ backgroundColor: 'var(--bg-card)', borderColor: 'var(--border)' }}
      >
        <div className="mx-auto flex h-15 max-w-7xl items-center justify-between gap-4 px-4 sm:px-6">
          <BrandLogo subtitle="PetFinder.my" />

          <nav
            className="hidden items-center gap-5 text-xs font-semibold lg:flex"
            style={{ color: 'var(--text-muted)' }}
          >
            <button
              type="button"
              onClick={() => scrollToSection('community-arena')}
              className="transition hover:text-[var(--text-primary)]"
            >
              Vote to Feed
            </button>
            <button
              type="button"
              onClick={() => scrollToSection('leaderboard')}
              className="transition hover:text-[var(--text-primary)]"
            >
              Leaderboard
            </button>
            <button
              type="button"
              onClick={() => scrollToSection('sprints')}
              className="transition hover:text-[var(--text-primary)]"
            >
              Almost Funded
            </button>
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
          </nav>

          <div className="flex items-center gap-2">
            <div className="studio-subtle hidden items-center gap-1.5 rounded-xl px-3 py-1.5 text-xs md:inline-flex">
              <span className="h-2 w-2 rounded-full" style={{ backgroundColor: 'var(--sage)' }} />
              <span style={{ color: 'var(--text-muted)' }}>Impact:</span>
              <strong className="text-sage">
                <AnimatedNumber
                  value={impactDisplay}
                  decimals={0}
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
              className="btn-ink inline-flex items-center gap-1.5 rounded-xl px-3.5 py-2 text-xs font-semibold transition hover:opacity-90"
            >
              <Building2 className="h-3.5 w-3.5 opacity-80" />
              <span>Shelter Portal</span>
              <ArrowRight className="h-3.5 w-3.5" />
            </button>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-7xl space-y-14 px-4 py-8 sm:px-6 sm:py-10">
        {/* Section 1: Cohesive Brand Hero + Bespoke Editorial Illustration + Featured Sprint Pet */}
        <section className="grid items-stretch gap-6 lg:grid-cols-12">
          {/* Left 7 Cols */}
          <div className="flex flex-col justify-between space-y-6 lg:col-span-7">
            <div>
              <div className="studio-subtle inline-flex items-center gap-2 rounded-full px-3.5 py-1 text-xs font-semibold">
                <span className="h-2 w-2 rounded-full" style={{ backgroundColor: 'var(--brand)' }} />
                <span>Every RM 1 you give is doubled into kibble &amp; shelter care</span>
              </div>

              <h1 className="mt-4 font-display text-4xl font-bold tracking-tight sm:text-5xl lg:text-[3.35rem] lg:leading-[1.06]">
                Fill a shelter bowl tonight—and watch your impact{' '}
                <span className="text-brand">double.</span>
              </h1>

              <p
                className="mt-4 max-w-2xl text-base leading-relaxed sm:text-lg"
                style={{ color: 'var(--text-muted)' }}
              >
                Long-stay dogs and cats wait months while shelters stretch every ringgit. Back an
                almost-funded pet to close their care gap, unlock free sponsor match money by voting
                on pet photos, and climb the Rescue Squad leaderboard.
              </p>

              <div className="mt-6 flex flex-wrap items-center gap-3">
                <button
                  type="button"
                  onClick={() =>
                    heroPet
                      ? onSelectPet(heroPet.PetID, quickAmount)
                      : scrollToSection('sprints')
                  }
                  className="btn-brand inline-flex items-center gap-2 rounded-xl px-5 py-3 text-sm font-semibold shadow-sm transition"
                >
                  <HeartHandshake className="h-4 w-4" /> Sponsor an Urgent Pet
                </button>
                <button
                  type="button"
                  onClick={() => scrollToSection('community-arena')}
                  className="btn-ink inline-flex items-center gap-2 rounded-xl px-5 py-3 text-sm font-semibold shadow-sm transition hover:opacity-90"
                >
                  <Zap className="h-4 w-4" /> Vote to Feed (Free RM 1)
                </button>
                <button
                  type="button"
                  onClick={() => scrollToSection('rescue-twin')}
                  className="studio-card inline-flex items-center gap-2 px-4 py-3 text-sm font-semibold transition hover:border-[var(--border-strong)]"
                >
                  <Camera className="h-4 w-4 opacity-75" /> Find Rescue Twin
                </button>
              </div>
            </div>

            {/* Brand Illustration + Weekly Community Challenge */}
            <SpotlightCard className="overflow-hidden">
              <div className="grid items-stretch sm:grid-cols-12">
                <div
                  className="relative flex items-center justify-center overflow-hidden border-b sm:col-span-5 sm:border-b-0 sm:border-r"
                  style={{ borderColor: 'var(--border)', backgroundColor: '#FAF7F2' }}
                >
                  <img
                    src="/brand/untilhome-hero.png"
                    alt="UntilHome illustrated Malaysian rescue dog and tabby cat beneath a terracotta shelter roof"
                    className="h-48 w-full object-cover sm:h-full"
                  />
                </div>
                <div className="flex flex-col justify-between p-5 sm:col-span-7">
                  <div>
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="text-sage text-[11px] font-bold uppercase tracking-wider">
                        Weekly Community Goal
                      </span>
                      <span className="studio-subtle inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1 text-[11px]">
                        <Utensils className="text-brand h-3 w-3" />
                        <strong className="font-mono-num">{hub?.meals_funded ?? 760}</strong> meals
                      </span>
                    </div>
                    <div className="mt-1 font-display text-lg font-bold">
                      {formatMoney(combinedImpactMyr, currency)}{' '}
                      <span className="text-xs font-normal" style={{ color: 'var(--text-muted)' }}>
                        of {formatMoney(weeklyGoalMyr, currency)} ({goalPct}%)
                      </span>
                    </div>
                    <div className="mt-2.5 h-2.5 w-full overflow-hidden rounded-full bg-[var(--bg-subtle)]">
                      <div
                        className="h-full rounded-full transition-all duration-500"
                        style={{
                          width: `${Math.max(8, goalPct)}%`,
                          backgroundColor: goalPct >= 100 ? 'var(--sage)' : 'var(--brand)',
                        }}
                      />
                    </div>
                  </div>

                  <div className="mt-3 space-y-1.5">
                    {(hub?.milestones ?? [
                      { id: '1', label: '250 Bowls & Kibble Weeks', target_myr: 1000, reached: true },
                      { id: '2', label: '15 Vet Readiness Grants', target_myr: 2500, reached: true },
                      { id: '3', label: 'Full Weekly Shelter Goal', target_myr: 3500, reached: false },
                    ]).map((m) => (
                      <div
                        key={m.id}
                        className="flex items-center gap-2 rounded-lg border px-2.5 py-1.5 text-[11px]"
                        style={
                          m.reached
                            ? {
                                borderColor: 'var(--sage)',
                                backgroundColor: 'var(--sage-soft)',
                                color: 'var(--sage)',
                                fontWeight: 600,
                              }
                            : {
                                borderColor: 'var(--border)',
                                backgroundColor: 'var(--bg-subtle)',
                              }
                        }
                      >
                        <CheckCircle2
                          className={`h-3.5 w-3.5 shrink-0 ${m.reached ? 'opacity-100' : 'opacity-35'}`}
                        />
                        <span className="truncate">{m.label}</span>
                      </div>
                    ))}
                  </div>
                </div>
              </div>
            </SpotlightCard>
          </div>

          {/* Right 5 Cols: Featured "Almost Funded!" Urgent Pet Card with 1-Click Quick Give */}
          <SpotlightCard className="flex flex-col overflow-hidden lg:col-span-5">
            {heroPet ? (
              <div className="flex h-full flex-col">
                <div className="relative aspect-[4/3] w-full overflow-hidden bg-[var(--bg-subtle)]">
                  <img
                    src={`/api/pet-image/${heroPet.PetID}`}
                    alt={heroPet.Name}
                    className="h-full w-full object-cover"
                  />
                  <div className="absolute inset-x-0 bottom-0 h-24 bg-gradient-to-t from-black/80 via-black/35 to-transparent" />
                  <div className="absolute left-3.5 top-3.5 flex flex-wrap gap-1.5">
                    <span
                      className="rounded-full px-3 py-1 text-[11px] font-bold text-white shadow-sm"
                      style={{ backgroundColor: 'var(--sage)' }}
                    >
                      {heroPet.pct_funded}% FUNDED
                    </span>
                    <span
                      className="rounded-full px-3 py-1 text-[11px] font-bold text-white shadow-sm"
                      style={{ backgroundColor: 'var(--brand)' }}
                    >
                      ONLY {formatMoney(heroPet.remaining_myr, currency)} LEFT
                    </span>
                  </div>
                  <div className="absolute bottom-3 left-4 right-4 flex items-end justify-between text-white">
                    <div>
                      <div className="text-[10px] font-semibold uppercase tracking-wider text-white/80">
                        Featured Sprint Pet
                      </div>
                      <h2 className="font-display text-2xl font-bold leading-tight">
                        {heroPet.Name}
                      </h2>
                      <div className="text-xs text-white/85">
                        {heroPet.Type} · {heroPet.BreedName} · {formatAge(heroPet.Age)} ·{' '}
                        {heroPet.StateName}
                      </div>
                    </div>
                  </div>
                </div>

                <div className="flex flex-1 flex-col justify-between space-y-4 p-5">
                  <div>
                    <p
                      className="line-clamp-2 text-xs leading-relaxed"
                      style={{ color: 'var(--text-muted)' }}
                    >
                      {heroPet.Description}
                    </p>

                    <div className="mt-3">
                      <div className="flex items-baseline justify-between text-xs">
                        <span style={{ color: 'var(--text-muted)' }}>
                          Care Runway Progress ({heroPet.pct_funded}%)
                        </span>
                        <span className="text-sage font-mono-num font-bold">
                          {formatMoney(heroPet.raised_myr, currency)} /{' '}
                          {formatMoney(heroPet.care_budget_myr, currency)}
                        </span>
                      </div>
                      <div className="mt-1.5 h-2.5 w-full overflow-hidden rounded-full bg-[var(--bg-subtle)]">
                        <div
                          className="h-full rounded-full"
                          style={{
                            width: `${Math.max(8, heroPet.pct_funded)}%`,
                            backgroundColor: 'var(--sage)',
                          }}
                        />
                      </div>
                    </div>
                  </div>

                  {/* Quick-Give Amount Pills */}
                  <div className="space-y-2.5">
                    <div className="grid grid-cols-2 gap-2">
                      {quickOptions.map((opt) => {
                        const active = quickAmount === opt.amount;
                        return (
                          <button
                            key={opt.label}
                            type="button"
                            onClick={() => setQuickAmount(opt.amount)}
                            className="rounded-xl border px-2.5 py-2 text-[11px] font-semibold transition"
                            style={
                              active
                                ? {
                                    borderColor: 'var(--brand)',
                                    backgroundColor: 'var(--brand-soft)',
                                    color: 'var(--brand)',
                                  }
                                : {
                                    borderColor: 'var(--border)',
                                    backgroundColor: 'var(--bg-subtle)',
                                    color: 'var(--text-primary)',
                                  }
                            }
                          >
                            {opt.label}
                          </button>
                        );
                      })}
                    </div>

                    <button
                      type="button"
                      onClick={() => onSelectPet(heroPet.PetID, quickAmount)}
                      className="btn-brand flex w-full items-center justify-center gap-2 rounded-xl py-3 text-sm font-bold shadow-sm transition"
                    >
                      <Heart className="h-4 w-4" />
                      Give {formatMoney(quickAmount, currency)} →{' '}
                      {formatMoney(quickAmount * 2, currency)} Impact (2× Matched)
                    </button>
                  </div>
                </div>
              </div>
            ) : (
              <div className="h-[460px] animate-pulse bg-[var(--bg-subtle)]" />
            )}
          </SpotlightCard>
        </section>

        {/* Section 2: Interactive Vote-to-Feed Photo Face-Off + Live Leaderboard */}
        <CommunityArena
          currency={currency}
          hub={hub}
          onSelectPet={onSelectPet}
          onVoteRecorded={onVoteRecorded}
        />

        {/* Section 3: Almost-Funded Sprints (Urgent Completion Grid) */}
        <section id="sprints" className="scroll-mt-20 space-y-5">
          <div className="flex flex-wrap items-end justify-between gap-3">
            <div>
              <div className="text-brand inline-flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider">
                <Flame className="h-3.5 w-3.5" /> Almost Funded · Finish Line Sprints
              </div>
              <h2 className="mt-1 font-display text-3xl font-bold">
                Help These Pets Cross 100% Today
              </h2>
              <p className="mt-1 max-w-2xl text-sm" style={{ color: 'var(--text-muted)' }}>
                Small closing gifts finish a full food &amp; medical runway—once a pet hits 100%,
                our Shelter Ops ERP automatically marks them funded.
              </p>
            </div>
            <button
              type="button"
              onClick={() => scrollToSection('sponsor')}
              className="text-brand text-xs font-semibold hover:underline"
            >
              Browse all 14,652 pets →
            </button>
          </div>

          <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-4">
            {sprints.map((pet) => {
              const gapSuggest = Math.min(250, Math.max(10, Math.ceil(pet.remaining_myr)));
              return (
                <SpotlightCard key={pet.PetID} className="group flex flex-col overflow-hidden">
                  <div className="flex h-full flex-col">
                    <div className="relative aspect-[4/3] w-full overflow-hidden bg-[var(--bg-subtle)]">
                      <img
                        src={`/api/pet-image/${pet.PetID}`}
                        alt={pet.Name}
                        loading="lazy"
                        className="h-full w-full object-cover transition duration-300 group-hover:scale-[1.04]"
                      />
                      <span
                        className="absolute left-3 top-3 rounded-full px-2.5 py-0.5 text-[10px] font-bold text-white shadow-xs"
                        style={{ backgroundColor: 'var(--brand)' }}
                      >
                        Only {formatMoney(pet.remaining_myr, currency)} left!
                      </span>
                      <span className="font-mono-num absolute bottom-2.5 right-2.5 rounded-lg bg-black/75 px-2 py-0.5 text-[10px] font-semibold text-white">
                        {pet.pct_funded}% funded
                      </span>
                    </div>

                    <div className="flex flex-1 flex-col p-4">
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <h3 className="truncate font-display text-base font-bold">{pet.Name}</h3>
                          <p className="truncate text-[11px]" style={{ color: 'var(--text-muted)' }}>
                            {pet.Type} · {formatAge(pet.Age)} · {pet.BreedName}
                          </p>
                        </div>
                        <span
                          className="inline-flex shrink-0 items-center gap-0.5 text-[10px]"
                          style={{ color: 'var(--text-muted)' }}
                        >
                          <MapPin className="h-3 w-3" /> {pet.StateName}
                        </span>
                      </div>

                      <div className="mt-3">
                        <div className="flex justify-between text-[11px]">
                          <span style={{ color: 'var(--text-muted)' }}>Raised</span>
                          <strong className="text-sage font-mono-num">
                            {formatMoney(pet.raised_myr, currency)} /{' '}
                            {formatMoney(pet.care_budget_myr, currency)}
                          </strong>
                        </div>
                        <div className="mt-1 h-2 w-full overflow-hidden rounded-full bg-[var(--bg-subtle)]">
                          <div
                            className="h-full rounded-full"
                            style={{
                              width: `${Math.max(8, pet.pct_funded)}%`,
                              backgroundColor: 'var(--sage)',
                            }}
                          />
                        </div>
                      </div>

                      <button
                        type="button"
                        onClick={() => onSelectPet(pet.PetID, gapSuggest)}
                        className="btn-ink mt-4 flex w-full items-center justify-center gap-1.5 rounded-xl py-2.5 text-xs font-semibold transition hover:opacity-90"
                      >
                        <Sparkles className="text-brand h-3.5 w-3.5" /> Close the Gap
                      </button>
                    </div>
                  </div>
                </SpotlightCard>
              );
            })}
          </div>
        </section>

        {/* Section 4: Full Sponsor & Micro-Grant Marketplace */}
        <section id="sponsor" className="scroll-mt-20 space-y-5">
          <div className="flex flex-wrap items-end justify-between gap-3">
            <div>
              <div className="text-brand inline-flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider">
                <HeartHandshake className="h-3.5 w-3.5" /> Direct Shelter Sponsorships · 2× Matched
              </div>
              <h2 className="mt-1 font-display text-3xl font-bold">
                Sponsor Any Pet&apos;s Care Runway
              </h2>
              <p className="mt-1 max-w-2xl text-sm" style={{ color: 'var(--text-muted)' }}>
                Pick any dog or cat across 14,652 calibrated listings to fund exact food weeks or
                unmet vet readiness grants via simulated DuitNow or Card checkout.
              </p>
            </div>
          </div>
          <SponsorRunway
            currency={currency}
            states={options?.states ?? []}
            refreshKey={refreshKey}
            onSelectPet={(id) => onSelectPet(id, null)}
          />
        </section>

        {/* Section 5: Rescue Twin Studio */}
        <section id="rescue-twin" className="scroll-mt-20 space-y-5">
          <div>
            <div className="text-sage inline-flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider">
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
            onSponsorPet={(id) => onSelectPet(id, null)}
            onDonated={onDonated}
          />
        </section>

        {/* Section 6: Transparent Science, Anti-Bot/Anti-Fraud Safeguards & Unit Economics */}
        <section id="how-it-works" className="scroll-mt-20 space-y-6">
          <div>
            <div className="text-sage inline-flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider">
              <Cpu className="h-3.5 w-3.5" /> Audited Machine Learning &amp; Anti-Abuse Architecture
            </div>
            <h2 className="mt-1 font-display text-3xl font-bold">
              Built for Donor Trust &amp; Near-Zero Operating Cost
            </h2>
          </div>

          <div className="grid gap-5 lg:grid-cols-12">
            <SpotlightCard className="p-5 lg:col-span-4">
              <div className="text-sage text-xs font-semibold">
                01 · Why Wait-Time Runway Pricing Works
              </div>
              <h3 className="mt-1 font-display text-lg font-semibold">
                120-Day Wait Divergence
              </h3>
              <p className="mt-1 text-xs leading-relaxed" style={{ color: 'var(--text-muted)' }}>
                Validated on 5-fold <code className="font-mono-num">RescuerID</code>-grouped splits
                (0 leakage, ECE <code className="font-mono-num">0.0054</code>). Urgent pets stay 3×
                longer—our ranking focuses donor RM where food and shelter costs add up most.
              </p>
              <div className="mt-3">
                {analytics ? (
                  <EvilGlowingSurvivalChart data={analytics.survival_curves} height={155} />
                ) : (
                  <div className="h-[155px] animate-pulse rounded-xl bg-[var(--bg-subtle)]" />
                )}
              </div>
            </SpotlightCard>

            <SpotlightCard className="p-5 lg:col-span-4">
              <div className="text-brand text-xs font-semibold">
                02 · Anti-Bot &amp; Anti-Fraud Safeguards
              </div>
              <h3 className="mt-1 font-display text-lg font-semibold">
                Protected Community + Listings
              </h3>
              <p className="mt-1 text-xs leading-relaxed" style={{ color: 'var(--text-muted)' }}>
                Vote-to-Feed Sponsor Match funds and shelter intake listings are guarded by strict
                server-side verification so bots never drain sponsor pools.
              </p>
              <div className="mt-3 space-y-2 text-xs">
                {[
                  'Honeypot field + >250 ms human timing guard on every vote',
                  'Per-session 15-vote match cap + SHA-256 IP rate throttling',
                  'pHash duplicate scan & OOD non-pet rejection (< 0.3488 cos)',
                  'TreeSHAP + honest RescuerID calibration (Q1 28% → Q4 74%)',
                ].map((line) => (
                  <div key={line} className="flex items-start gap-2">
                    <ShieldCheck className="text-sage mt-0.5 h-3.5 w-3.5 shrink-0" />
                    <span>{line}</span>
                  </div>
                ))}
              </div>
              {analytics && (
                <div className="mt-3" style={{ width: '100%', height: 105 }}>
                  <ResponsiveContainer width="100%" height="100%">
                    <LineChart
                      data={analytics.calibration_points}
                      margin={{ top: 6, right: 8, left: -24, bottom: 0 }}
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
                      <Line type="monotone" dataKey="pred_pct" name="Predicted" stroke="var(--text-muted)" strokeDasharray="4 4" strokeWidth={2} isAnimationActive={false} />
                      <Line type="monotone" dataKey="actual_pct" name="Actual" stroke="#2D6A5B" strokeWidth={2.5} isAnimationActive={false} />
                    </LineChart>
                  </ResponsiveContainer>
                </div>
              )}
            </SpotlightCard>

            <SpotlightCard className="flex flex-col justify-between p-5 lg:col-span-4">
              <div>
                <div className="text-sage text-xs font-semibold">
                  03 · Ultra-Low CPU Operating Cost
                </div>
                <h3 className="mt-1 font-display text-lg font-semibold">
                  99%+ Net to Shelters
                </h3>
                <p className="mt-1 text-xs leading-relaxed" style={{ color: 'var(--text-muted)' }}>
                  Runs purely on CPU via a single 16 MB{' '}
                  <code className="font-mono-num">mobilenetv3_large_100</code> ONNX encoder +
                  LightGBM—zero PyTorch at serve time and $0 external LLM/API bills.
                </p>
              </div>
              <div className="my-3 flex justify-center">
                <EvilSegmentedRing
                  value={99}
                  max={100}
                  label="Net to Shelters"
                  sublabel="$6/mo CPU VPS · $0 API"
                  color="#2D6A5B"
                  size={106}
                />
              </div>
              <div className="studio-subtle space-y-1.5 rounded-xl p-3 text-xs">
                <div className="flex justify-between">
                  <span style={{ color: 'var(--text-muted)' }}>Image Inference Latency</span>
                  <strong className="font-mono-num">2.6 ms CPU</strong>
                </div>
                <div className="flex justify-between">
                  <span style={{ color: 'var(--text-muted)' }}>Cost / 1,000 Active Users</span>
                  <strong className="text-sage font-mono-num">&lt; $1.20 / mo</strong>
                </div>
              </div>
            </SpotlightCard>
          </div>
        </section>

        {/* Live Community Ledger + Shelter Ops ERP Callout */}
        <section id="impact" className="scroll-mt-20 grid gap-5 lg:grid-cols-12">
          <div className="studio-card p-6 lg:col-span-7">
            <div className="flex items-center justify-between">
              <h3 className="font-display text-lg font-semibold">
                Verified Sandbox Pledge Ledger
              </h3>
              <span className="text-sage font-mono-num text-xs font-semibold">
                {formatMoney(directRaisedMyr, currency)} direct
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
                    <strong className="text-brand">{tx.pet_name}</strong>
                    <div className="text-[11px]" style={{ color: 'var(--text-muted)' }}>
                      {tx.items.join(' · ')}
                      {tx.squad ? ` · ${tx.squad}` : ''}
                    </div>
                  </div>
                  <span className="text-sage font-mono-num font-semibold">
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
                  ? 'linear-gradient(145deg, #1A1816 0%, #202421 100%)'
                  : 'linear-gradient(145deg, #FFFFFF 0%, #F3EEE7 100%)',
            }}
          >
            <div>
              <div
                className="text-sage inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-[11px] font-semibold"
                style={{ backgroundColor: 'var(--sage-soft)' }}
              >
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
                className="inline-flex items-center gap-2 rounded-xl px-4 py-2.5 text-xs font-semibold text-white transition hover:opacity-90"
                style={{ backgroundColor: 'var(--sage)' }}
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
        className="border-t py-7 text-xs"
        style={{
          borderColor: 'var(--border)',
          backgroundColor: 'var(--bg-card)',
          color: 'var(--text-muted)',
        }}
      >
        <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-4 px-4 sm:px-6">
          <div className="flex flex-wrap items-center gap-4">
            <BrandLogo subtitle="PetFinder.my" size="sm" />
            <span className="hidden h-4 w-px bg-[var(--border)] sm:inline-block" />
            <span>
              Built on PetFinder.my starter datasets (no live scraping) · Simulated sandbox hooks
            </span>
          </div>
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
