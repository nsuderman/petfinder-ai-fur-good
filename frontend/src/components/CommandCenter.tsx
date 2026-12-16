import { useEffect, useState } from 'react';
import {
  ArrowUpRight,
  Camera,
  ClipboardCheck,
  Cpu,
  HeartHandshake,
  Kanban,
  Sparkles,
} from 'lucide-react';
import {
  fetchHealth,
  fetchShelterAnalytics,
  fetchShelterRoster,
  fetchSpotlight,
  formatAge,
  formatMoney,
  formatStayPct,
} from '../api';
import type {
  AppTab,
  Currency,
  LedgerSummary,
  PetSummary,
  PortfolioAnalytics,
  RosterResponse,
} from '../types';
import {
  EvilCapsuleBarChart,
  EvilGlowingSurvivalChart,
  EvilMiniSparkline,
  EvilSegmentedRing,
} from './EvilCharts';
import { AnimatedNumber, SpotlightCard } from './MotionPrimitives';

interface CommandCenterProps {
  currency: Currency;
  ledger: LedgerSummary | null;
  refreshKey: number;
  onNavigate: (tab: AppTab) => void;
  onSelectPet: (petId: string) => void;
}

export function CommandCenter({
  currency,
  ledger,
  refreshKey,
  onNavigate,
  onSelectPet,
}: CommandCenterProps) {
  const [analytics, setAnalytics] = useState<PortfolioAnalytics | null>(null);
  const [spotlight, setSpotlight] = useState<PetSummary[]>([]);
  const [roster, setRoster] = useState<RosterResponse | null>(null);
  const [health, setHealth] = useState<Record<string, unknown> | null>(null);

  useEffect(() => {
    fetchShelterAnalytics().then(setAnalytics).catch(() => {});
    fetchSpotlight().then((r) => setSpotlight(r.items)).catch(() => {});
    fetchShelterRoster().then(setRoster).catch(() => {});
    fetchHealth().then(setHealth).catch(() => {});
  }, [refreshKey]);

  const totalRaisedMyr = analytics?.ledger?.total_myr ?? ledger?.total_myr ?? 420;
  const raisedDisplay = currency === 'USD' ? totalRaisedMyr / 4.3 : totalRaisedMyr;
  const rosterBudget = roster?.total_budget_myr ?? 1;
  const rosterFundedPct = roster ? Math.min(100, (roster.total_raised_myr / rosterBudget) * 100) : 8;

  const totalPortfolioPets = analytics
    ? analytics.risk_by_species.reduce((acc, s) => acc + s.urgent + s.moderate + s.fast, 0)
    : 14652;
  const totalUrgent = analytics
    ? analytics.risk_by_species.reduce((acc, s) => acc + s.urgent, 0)
    : 4910;

  return (
    <div className="space-y-5">
      {/* Row 1: 4-Column Bento KPI Strip */}
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <SpotlightCard className="p-4">
          <div className="flex items-start justify-between">
            <div>
              <div className="text-[11px] font-medium" style={{ color: 'var(--text-muted)' }}>
                Simulated Funds Raised
              </div>
              <div className="mt-1 text-2xl font-semibold">
                <AnimatedNumber
                  value={raisedDisplay}
                  decimals={2}
                  prefix={currency === 'USD' ? '$' : 'RM '}
                />
              </div>
            </div>
            <span className="rounded-full bg-[#10B981]/12 px-2 py-0.5 text-[10px] font-semibold text-[#10B981]">
              {analytics?.ledger?.tx_count ?? ledger?.tx_count ?? 4} pledges
            </span>
          </div>
          <div className="mt-2">
            <EvilMiniSparkline values={[120, 185, 250, 335, 385, totalRaisedMyr]} color="#10B981" />
          </div>
        </SpotlightCard>

        <SpotlightCard className="p-4">
          <div className="flex items-start justify-between">
            <div>
              <div className="text-[11px] font-medium" style={{ color: 'var(--text-muted)' }}>
                Shelter ERP Pipeline
              </div>
              <div className="mt-1 text-2xl font-semibold">
                <AnimatedNumber value={roster?.total_tracked ?? 18} suffix=" pets" />
              </div>
            </div>
            <button
              type="button"
              onClick={() => onNavigate('tracker')}
              className="inline-flex items-center gap-0.5 text-[11px] font-semibold text-[#10B981] hover:underline"
            >
              Board <ArrowUpRight className="h-3 w-3" />
            </button>
          </div>
          <div className="mt-3 flex h-2 w-full overflow-hidden rounded-full bg-[var(--bg-subtle)]">
            <div className="h-full bg-[#71717A]" style={{ width: '17%' }} title="Intake" />
            <div className="h-full bg-[#F59E0B]" style={{ width: '22%' }} title="Vet Readiness" />
            <div className="h-full bg-[#F95738]" style={{ width: '33%' }} title="Active Runway" />
            <div className="h-full bg-[#10B981]" style={{ width: '17%' }} title="Funded" />
            <div className="h-full bg-[#0EA5E9]" style={{ width: '11%' }} title="Adopted" />
          </div>
          <div className="mt-2 flex justify-between text-[10px]" style={{ color: 'var(--text-muted)' }}>
            <span>Intake: {roster?.pipeline_counts.intake ?? 3}</span>
            <span>Vet: {roster?.pipeline_counts.medical ?? 4}</span>
            <span>Active: {roster?.pipeline_counts.fundraising ?? 6}</span>
            <span>Funded: {roster?.pipeline_counts.funded ?? 3}</span>
          </div>
        </SpotlightCard>

        <SpotlightCard className="p-4">
          <div className="flex items-start justify-between">
            <div>
              <div className="text-[11px] font-medium" style={{ color: 'var(--text-muted)' }}>
                Calibrated Gallery Index
              </div>
              <div className="mt-1 text-2xl font-semibold">
                <AnimatedNumber value={totalPortfolioPets} />
              </div>
            </div>
            <span className="rounded-full bg-[#F95738]/12 px-2 py-0.5 text-[10px] font-semibold text-[#F95738]">
              {totalUrgent.toLocaleString()} urgent
            </span>
          </div>
          <div className="mt-2">
            <EvilMiniSparkline values={[42, 46, 51, 58, 63, 70]} color="#F95738" />
          </div>
        </SpotlightCard>

        <SpotlightCard className="p-4">
          <div className="flex items-start justify-between">
            <div>
              <div className="text-[11px] font-medium" style={{ color: 'var(--text-muted)' }}>
                CPU Inference Engine
              </div>
              <div className="mt-1 flex items-baseline gap-1.5 text-2xl font-semibold">
                <span className="font-mono-num">2.6</span>
                <span className="text-xs font-medium" style={{ color: 'var(--text-muted)' }}>
                  ms ONNX
                </span>
              </div>
            </div>
            <span className="inline-flex items-center gap-1 rounded-full bg-[#0EA5E9]/12 px-2 py-0.5 text-[10px] font-semibold text-[#0EA5E9]">
              <span className="h-1.5 w-1.5 rounded-full bg-[#10B981]" /> $0 API
            </span>
          </div>
          <div className="mt-3 flex items-center justify-between text-[11px]" style={{ color: 'var(--text-muted)' }}>
            <span className="inline-flex items-center gap-1">
              <Cpu className="h-3 w-3" /> MobileNetV3 (16 MB)
            </span>
            <span className="font-mono-num">
              {String(health?.rss_mb ?? 563)} MB RSS
            </span>
          </div>
        </SpotlightCard>
      </div>

      {/* Row 2: 12-Col Bento — EvilGlowingSurvivalChart (7) + High-Need Spotlight (5) */}
      <div className="grid gap-5 lg:grid-cols-12">
        <section className="studio-card p-5 sm:p-6 lg:col-span-7">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <div className="flex items-center gap-2 text-[11px] font-semibold uppercase tracking-wider text-[#F95738]">
                <Sparkles className="h-3.5 w-3.5" /> Calibrated Wait-Time Engine (Model 1)
              </div>
              <h2 className="mt-1 font-display text-xl font-semibold">
                120-Day Shelter Stay &amp; Runway Cohorts
              </h2>
              <p className="mt-0.5 text-xs" style={{ color: 'var(--text-muted)' }}>
                Predicted % of animals still awaiting adoption across 14,652 calibrated listings (ECE 0.0054).
              </p>
            </div>
            <div className="flex items-center gap-3 text-[11px]">
              <span className="inline-flex items-center gap-1.5">
                <span className="h-2 w-2 rounded-full bg-[#F95738]" /> Urgent
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="h-2 w-2 rounded-full bg-[#F59E0B]" /> Elevated
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="h-2 w-2 rounded-full bg-[#10B981]" /> Fast
              </span>
            </div>
          </div>

          <div className="mt-4">
            {analytics ? (
              <EvilGlowingSurvivalChart data={analytics.survival_curves} height={255} />
            ) : (
              <div className="h-[255px] animate-pulse rounded-xl bg-[var(--bg-subtle)]" />
            )}
          </div>

          <div
            className="mt-4 grid gap-2.5 border-t pt-4 sm:grid-cols-3"
            style={{ borderColor: 'var(--border)' }}
          >
            <button
              type="button"
              onClick={() => onNavigate('runway')}
              className="studio-subtle flex items-center justify-between rounded-xl px-3.5 py-2.5 text-left text-xs font-semibold transition hover:border-[var(--border-strong)]"
            >
              <span className="flex items-center gap-2">
                <HeartHandshake className="h-4 w-4 text-[#F95738]" /> Browse Runway
              </span>
              <ArrowUpRight className="h-3.5 w-3.5 opacity-60" />
            </button>
            <button
              type="button"
              onClick={() => onNavigate('twin')}
              className="studio-subtle flex items-center justify-between rounded-xl px-3.5 py-2.5 text-left text-xs font-semibold transition hover:border-[var(--border-strong)]"
            >
              <span className="flex items-center gap-2">
                <Camera className="h-4 w-4 text-[#10B981]" /> Rescue Twin
              </span>
              <ArrowUpRight className="h-3.5 w-3.5 opacity-60" />
            </button>
            <button
              type="button"
              onClick={() => onNavigate('intake')}
              className="studio-subtle flex items-center justify-between rounded-xl px-3.5 py-2.5 text-left text-xs font-semibold transition hover:border-[var(--border-strong)]"
            >
              <span className="flex items-center gap-2">
                <ClipboardCheck className="h-4 w-4 text-[#0EA5E9]" /> AI Smart Intake
              </span>
              <ArrowUpRight className="h-3.5 w-3.5 opacity-60" />
            </button>
          </div>
        </section>

        <section className="studio-card flex flex-col p-5 sm:p-6 lg:col-span-5">
          <div className="flex items-center justify-between">
            <div>
              <h3 className="font-display text-lg font-semibold">High-Need Spotlight</h3>
              <p className="text-xs" style={{ color: 'var(--text-muted)' }}>
                Ranked by calibrated wait risk + photo clarity
              </p>
            </div>
            <button
              type="button"
              onClick={() => onNavigate('runway')}
              className="text-xs font-semibold text-[#F95738] hover:underline"
            >
              View all
            </button>
          </div>

          <div className="mt-4 flex-1 space-y-3">
            {spotlight.slice(0, 3).map((pet) => {
              const pct = Math.min(
                100,
                Math.round((pet.raised_myr / Math.max(pet.care_budget_myr, 1)) * 100),
              );
              return (
                <div
                  key={pet.PetID}
                  className="studio-subtle flex items-center gap-3.5 rounded-xl p-3 transition hover:border-[var(--border-strong)]"
                >
                  <img
                    src={`/api/pet-image/${pet.PetID}`}
                    alt={pet.Name}
                    className="h-16 w-16 shrink-0 rounded-xl object-cover"
                  />
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center justify-between gap-2">
                      <span className="truncate text-sm font-semibold">{pet.Name}</span>
                      <span className="font-mono-num shrink-0 rounded-md bg-[#F95738]/12 px-1.5 py-0.5 text-[10px] font-semibold text-[#F95738]">
                        {formatStayPct(pet.p_stay_gt_30)} &gt;30d
                      </span>
                    </div>
                    <div className="truncate text-[11px]" style={{ color: 'var(--text-muted)' }}>
                      {pet.Type} · {pet.BreedName} · {formatAge(pet.Age)} · {pet.StateName}
                    </div>
                    <div className="mt-2 flex items-center justify-between gap-3">
                      <div className="flex-1">
                        <div className="h-1.5 w-full overflow-hidden rounded-full bg-[var(--bg-card)]">
                          <div
                            className="h-full rounded-full bg-[#10B981]"
                            style={{ width: `${Math.max(6, pct)}%` }}
                          />
                        </div>
                        <div className="font-mono-num mt-1 text-[10px]" style={{ color: 'var(--text-muted)' }}>
                          Target {formatMoney(pet.care_budget_myr, currency)}
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() => onSelectPet(pet.PetID)}
                        className="shrink-0 rounded-lg bg-[#09090B] px-3 py-1.5 text-[11px] font-semibold text-white transition hover:opacity-85 dark:bg-white dark:text-[#09090B]"
                        style={{
                          backgroundColor: 'var(--text-primary)',
                          color: 'var(--bg-card)',
                        }}
                      >
                        Sponsor
                      </button>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        </section>
      </div>

      {/* Row 3: 12-Col Bento — ERP Roster Health (5) + State Funding Gap Capsule Bars (7) */}
      <div className="grid gap-5 lg:grid-cols-12">
        <section className="studio-card p-5 sm:p-6 lg:col-span-5">
          <div className="flex items-center justify-between">
            <div>
              <h3 className="font-display text-lg font-semibold">Shelter Ops ERP Pulse</h3>
              <p className="text-xs" style={{ color: 'var(--text-muted)' }}>
                Live SQLite roster &amp; runway funding coverage
              </p>
            </div>
            <button
              type="button"
              onClick={() => onNavigate('tracker')}
              className="inline-flex items-center gap-1 text-xs font-semibold text-[#10B981] hover:underline"
            >
              <Kanban className="h-3.5 w-3.5" /> Open Board
            </button>
          </div>

          <div className="mt-4 flex flex-wrap items-center gap-5">
            <EvilSegmentedRing
              value={rosterFundedPct}
              max={100}
              label="Roster Funded"
              sublabel={formatMoney(roster?.total_raised_myr ?? 0, currency)}
              color="#10B981"
              size={106}
            />
            <div className="min-w-[180px] flex-1 space-y-2">
              {(roster?.items ?? []).slice(0, 3).map((pet) => (
                <div
                  key={pet.PetID}
                  onClick={() => onNavigate('tracker')}
                  className="studio-subtle flex cursor-pointer items-center justify-between rounded-xl px-3 py-2 text-xs transition hover:border-[var(--border-strong)]"
                >
                  <div className="flex items-center gap-2.5 truncate">
                    <img
                      src={`/api/pet-image/${pet.PetID}`}
                      alt={pet.Name}
                      className="h-7 w-7 rounded-lg object-cover"
                    />
                    <div className="truncate">
                      <div className="truncate font-semibold">{pet.Name}</div>
                      <div className="text-[10px]" style={{ color: 'var(--text-muted)' }}>
                        {pet.kennel_zone}
                      </div>
                    </div>
                  </div>
                  <span className="rounded-md bg-[var(--bg-card)] px-2 py-0.5 text-[10px] font-semibold capitalize">
                    {pet.stage}
                  </span>
                </div>
              ))}
            </div>
          </div>
        </section>

        <section className="studio-card p-5 sm:p-6 lg:col-span-7">
          <div className="flex items-center justify-between">
            <div>
              <h3 className="font-display text-lg font-semibold">
                Care Runway Gap by Malaysian State
              </h3>
              <p className="text-xs" style={{ color: 'var(--text-muted)' }}>
                Estimated shelter food + medical care demand across top states (MYR)
              </p>
            </div>
            <button
              type="button"
              onClick={() => onNavigate('economics')}
              className="text-xs font-semibold text-[#0EA5E9] hover:underline"
            >
              Deep analytics
            </button>
          </div>
          <div className="mt-3">
            {analytics ? (
              <EvilCapsuleBarChart
                data={analytics.state_funding_gaps.slice(0, 6)}
                xKey="state"
                yKey="total_budget_myr"
                valuePrefix="RM "
                barColor="#10B981"
                height={210}
              />
            ) : (
              <div className="h-[210px] animate-pulse rounded-xl bg-[var(--bg-subtle)]" />
            )}
          </div>
        </section>
      </div>
    </div>
  );
}
