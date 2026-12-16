import { useEffect, useState } from 'react';
import { Heart, MapPin, Search } from 'lucide-react';
import { fetchPets, formatAge, formatMoney, formatStayPct } from '../api';
import type { Currency, PetSummary } from '../types';
import { SpotlightCard } from './MotionPrimitives';

interface SponsorRunwayProps {
  currency: Currency;
  states: { StateID: number; StateName: string }[];
  refreshKey: number;
  onSelectPet: (petId: string) => void;
}

export function SponsorRunway({
  currency,
  states,
  refreshKey,
  onSelectPet,
}: SponsorRunwayProps) {
  const [species, setSpecies] = useState('all');
  const [riskTier, setRiskTier] = useState('all');
  const [stateName, setStateName] = useState('all');
  const [sort, setSort] = useState('urgency');
  const [search, setSearch] = useState('');
  const [offset, setOffset] = useState(0);
  const [items, setItems] = useState<PetSummary[]>([]);
  const [total, setTotal] = useState(0);
  const [loading, setLoading] = useState(true);
  const limit = 12;

  useEffect(() => {
    let active = true;
    setLoading(true);
    fetchPets({
      species,
      risk_tier: riskTier,
      state: stateName,
      search,
      sort,
      limit,
      offset,
    })
      .then((res) => {
        if (!active) return;
        setItems(res.items);
        setTotal(res.total);
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [species, riskTier, stateName, search, sort, offset, refreshKey]);

  const riskBadge = (tier: PetSummary['risk_tier'], p: number) => {
    const label = formatStayPct(p);
    if (tier === 'urgent') {
      return (
        <span
          className="rounded-full px-2.5 py-0.5 text-[11px] font-semibold text-white shadow-xs"
          style={{ backgroundColor: 'var(--brand)' }}
        >
          Urgent · {label} &gt;30d
        </span>
      );
    }
    if (tier === 'moderate') {
      return (
        <span
          className="rounded-full px-2.5 py-0.5 text-[11px] font-semibold shadow-xs"
          style={{ backgroundColor: 'var(--text-primary)', color: 'var(--bg-card)' }}
        >
          Elevated · {label} &gt;30d
        </span>
      );
    }
    return (
      <span
        className="rounded-full px-2.5 py-0.5 text-[11px] font-semibold text-white shadow-xs"
        style={{ backgroundColor: 'var(--sage)' }}
      >
        Starter · {label} &gt;30d
      </span>
    );
  };

  return (
    <div className="space-y-5">
      {/* Compact Filter & Segmented Controls Bar (Zero Clipping) */}
      <section className="studio-card p-4 sm:p-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="font-display text-lg font-semibold">
              Wait-Time Priced Care Sponsorships
            </h2>
            <p className="text-xs" style={{ color: 'var(--text-muted)' }}>
              {total.toLocaleString()} calibrated shelter listings ranked by long-stay urgency &amp;
              profile clarity.
            </p>
          </div>
          <div className="inline-flex rounded-xl border p-0.5 text-xs font-semibold" style={{ borderColor: 'var(--border)', backgroundColor: 'var(--bg-subtle)' }}>
            {(['all', 'Dog', 'Cat'] as const).map((sp) => (
              <button
                key={sp}
                type="button"
                onClick={() => {
                  setOffset(0);
                  setSpecies(sp);
                }}
                className={`rounded-lg px-3 py-1.5 transition ${
                  species === sp
                    ? 'bg-[var(--bg-card)] shadow-xs'
                    : 'opacity-70 hover:opacity-100'
                }`}
              >
                {sp === 'all' ? 'All Pets' : `${sp}s`}
              </button>
            ))}
          </div>
        </div>

        <div className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-12">
          <div className="relative lg:col-span-5">
            <Search
              className="pointer-events-none absolute left-3 top-2.5 h-4 w-4"
              style={{ color: 'var(--text-muted)' }}
            />
            <input
              type="text"
              value={search}
              onChange={(e) => {
                setOffset(0);
                setSearch(e.target.value);
              }}
              placeholder="Search name, breed, state, or PetID..."
              className="studio-subtle w-full rounded-xl py-2 pl-9 pr-3 text-xs outline-none focus:border-[var(--brand)]"
            />
          </div>
          <select
            value={riskTier}
            onChange={(e) => {
              setOffset(0);
              setRiskTier(e.target.value);
            }}
            className="studio-subtle rounded-xl px-3 py-2 text-xs outline-none lg:col-span-3"
          >
            <option value="all">All Risk Tiers</option>
            <option value="urgent">Urgent (&ge;65% &gt;30d)</option>
            <option value="moderate">Elevated (42–64%)</option>
            <option value="fast">Starter (&lt;42%)</option>
          </select>
          <select
            value={stateName}
            onChange={(e) => {
              setOffset(0);
              setStateName(e.target.value);
            }}
            className="studio-subtle rounded-xl px-3 py-2 text-xs outline-none lg:col-span-2"
          >
            <option value="all">All States</option>
            {states.map((s) => (
              <option key={s.StateID} value={s.StateName}>
                {s.StateName}
              </option>
            ))}
          </select>
          <select
            value={sort}
            onChange={(e) => {
              setOffset(0);
              setSort(e.target.value);
            }}
            className="studio-subtle rounded-xl px-3 py-2 text-xs outline-none lg:col-span-2"
          >
            <option value="urgency">Impact + Clarity</option>
            <option value="risk_desc">Highest Wait Risk</option>
            <option value="budget_desc">Highest Care Budget</option>
            <option value="pawpularity_desc">Top Appeal</option>
          </select>
        </div>
      </section>

      {loading ? (
        <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
          {Array.from({ length: 6 }).map((_, idx) => (
            <div key={idx} className="studio-card h-96 animate-pulse" />
          ))}
        </div>
      ) : items.length === 0 ? (
        <div className="studio-card p-12 text-center text-sm" style={{ color: 'var(--text-muted)' }}>
          No shelter pets matched those filters. Try resetting your search or state filter.
        </div>
      ) : (
        <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
          {items.map((pet) => {
            const pctFunded = Math.min(
              100,
              Math.round((pet.raised_myr / Math.max(pet.care_budget_myr, 1)) * 100),
            );
            const unmetPills: string[] = [];
            if (pet.Vaccinated !== 1) unmetPills.push('Needs Vaccine');
            if (pet.Dewormed !== 1) unmetPills.push('Needs Deworm');
            if (pet.Sterilized !== 1 && pet.Age >= 4) unmetPills.push('Needs Spay/Neuter');
            if (pet.Health >= 2) unmetPills.push('Vet Treatment');

            return (
              <SpotlightCard key={pet.PetID} className="group flex flex-col">
                <div className="flex h-full flex-col">
                  <div className="relative aspect-[4/3] w-full overflow-hidden bg-[var(--bg-subtle)]">
                    <img
                      src={`/api/pet-image/${pet.PetID}`}
                      alt={pet.Name}
                      loading="lazy"
                      className="h-full w-full object-cover transition duration-300 group-hover:scale-[1.03]"
                    />
                    <div className="absolute left-3 top-3 flex flex-wrap gap-1.5">
                      {riskBadge(pet.risk_tier, pet.p_stay_gt_30)}
                      {pet.is_published_campaign && (
                        <span className="rounded-full bg-[#09090B] px-2.5 py-0.5 text-[11px] font-semibold text-white">
                          New Intake
                        </span>
                      )}
                    </div>
                    <div className="font-mono-num absolute bottom-2.5 right-2.5 flex items-center gap-1.5">
                      <span
                        className="rounded-lg px-2 py-0.5 text-[10px] font-bold text-white shadow-xs"
                        style={{ backgroundColor: 'var(--sage)' }}
                      >
                        2× Match
                      </span>
                      <span className="rounded-lg bg-black/75 px-2 py-0.5 text-[11px] text-white backdrop-blur-xs">
                        Appeal {Math.round(pet.pawpularity_score)}/100
                      </span>
                    </div>
                  </div>

                  <div className="flex flex-1 flex-col p-5">
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <h3 className="truncate font-display text-base font-semibold">
                          {pet.Name}
                        </h3>
                        <p className="truncate text-xs" style={{ color: 'var(--text-muted)' }}>
                          {pet.Type} · {pet.BreedName} · {formatAge(pet.Age)}
                        </p>
                      </div>
                      <span
                        className="inline-flex shrink-0 items-center gap-1 text-[11px]"
                        style={{ color: 'var(--text-muted)' }}
                      >
                        <MapPin className="h-3 w-3" /> {pet.StateName}
                      </span>
                    </div>

                    <p
                      className="mt-2.5 line-clamp-2 text-xs leading-relaxed"
                      style={{ color: 'var(--text-muted)' }}
                    >
                      {pet.Description || 'Awaiting a caring family and monthly food support.'}
                    </p>

                    {unmetPills.length > 0 && (
                      <div className="mt-3 flex flex-wrap gap-1.5">
                        {unmetPills.slice(0, 3).map((pill) => (
                          <span
                            key={pill}
                            className="studio-subtle rounded-md px-2 py-0.5 text-[10px] font-medium"
                            style={{ color: 'var(--text-muted)' }}
                          >
                            {pill}
                          </span>
                        ))}
                      </div>
                    )}

                    <div className="mt-auto pt-4">
                      <div className="flex items-baseline justify-between text-xs">
                        <span style={{ color: 'var(--text-muted)' }}>
                          Est.{' '}
                          <strong className="font-mono-num" style={{ color: 'var(--text-primary)' }}>
                            {Math.round(pet.days_low)}–{Math.round(pet.days_high)}d
                          </strong>
                        </span>
                        <span className="text-sage font-mono-num font-semibold">
                          {formatMoney(pet.raised_myr, currency)} /{' '}
                          {formatMoney(pet.care_budget_myr, currency)}
                        </span>
                      </div>
                      <div className="mt-1.5 h-1.5 w-full overflow-hidden rounded-full bg-[var(--bg-subtle)]">
                        <div
                          className="h-full rounded-full transition-all"
                          style={{
                            width: `${Math.max(4, pctFunded)}%`,
                            backgroundColor: pctFunded >= 100 ? 'var(--sage)' : 'var(--brand)',
                          }}
                        />
                      </div>

                      <button
                        type="button"
                        onClick={() => onSelectPet(pet.PetID)}
                        className="btn-ink mt-4 flex w-full items-center justify-center gap-2 rounded-xl py-2.5 text-xs font-semibold transition hover:opacity-90"
                      >
                        <Heart className="text-brand h-3.5 w-3.5" /> Sponsor Care Runway
                      </button>
                    </div>
                  </div>
                </div>
              </SpotlightCard>
            );
          })}
        </div>
      )}

      {total > limit && (
        <div
          className="studio-card flex items-center justify-between px-5 py-3 text-xs"
          style={{ color: 'var(--text-muted)' }}
        >
          <span>
            Showing <strong style={{ color: 'var(--text-primary)' }}>{offset + 1}</strong>–
            <strong style={{ color: 'var(--text-primary)' }}>
              {Math.min(offset + limit, total)}
            </strong>{' '}
            of {total.toLocaleString()}
          </span>
          <div className="flex gap-2">
            <button
              type="button"
              disabled={offset === 0}
              onClick={() => setOffset((o) => Math.max(0, o - limit))}
              className="studio-subtle rounded-lg px-3 py-1.5 font-semibold disabled:opacity-40"
              style={{ color: 'var(--text-primary)' }}
            >
              Previous
            </button>
            <button
              type="button"
              disabled={offset + limit >= total}
              onClick={() => setOffset((o) => o + limit)}
              className="studio-subtle rounded-lg px-3 py-1.5 font-semibold disabled:opacity-40"
              style={{ color: 'var(--text-primary)' }}
            >
              Next
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
