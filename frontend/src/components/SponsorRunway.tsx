import { useEffect, useState } from 'react';
import { Heart, MapPin, Search, Sparkles } from 'lucide-react';
import { fetchPets, formatAge, formatMoney } from '../api';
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
    const pct = Math.round(p * 100);
    if (tier === 'urgent') {
      return (
        <span className="rounded-full bg-[#D95D39] px-2.5 py-0.5 text-[11px] font-semibold text-white">
          Urgent Runway · {pct}% &gt;30d
        </span>
      );
    }
    if (tier === 'moderate') {
      return (
        <span className="rounded-full bg-[#C7821A]/15 px-2.5 py-0.5 text-[11px] font-semibold text-[#99620D]">
          Elevated · {pct}% &gt;30d
        </span>
      );
    }
    return (
      <span className="rounded-full bg-[#1F6F5C]/12 px-2.5 py-0.5 text-[11px] font-semibold text-[#1F6F5C]">
        Starter Kit · {pct}% &gt;30d
      </span>
    );
  };

  return (
    <div className="space-y-6">
      <section className="rounded-2xl border border-[#E7DFD3] bg-white p-6 sm:p-7">
        <div className="flex flex-col justify-between gap-4 lg:flex-row lg:items-end">
          <div className="max-w-2xl">
            <div className="inline-flex items-center gap-1.5 rounded-full bg-[#FAF7F2] px-3 py-1 text-xs font-semibold text-[#1F6F5C]">
              <Sparkles className="h-3.5 w-3.5" /> Calibrated Survival-Priced Care Sponsorships
            </div>
            <h2 className="mt-2.5 font-display text-2xl font-semibold tracking-tight text-[#1F1C18] sm:text-3xl">
              Fund the pets facing the longest shelter waits.
            </h2>
            <p className="mt-1.5 text-sm leading-relaxed text-[#5E564C]">
              Generic donate buttons convert poorly and send money to animals adopted in 48 hours.
              UntilHome uses a calibrated multimodal LightGBM survival model to predict expected
              shelter stay and turn it into tangible kibble weeks and need-based vet micro-grants.
            </p>
          </div>
          <div className="flex shrink-0 items-center gap-4 rounded-xl border border-[#EFE8DC] bg-[#FAF7F2] px-4 py-3 text-xs">
            <div>
              <div className="text-[#5E564C]">Catalog Indexed</div>
              <div className="font-mono-num text-base font-semibold text-[#1F1C18]">
                {total.toLocaleString()} pets
              </div>
            </div>
            <div className="h-8 w-px bg-[#E7DFD3]" />
            <div>
              <div className="text-[#5E564C]">Model ECE</div>
              <div className="font-mono-num text-base font-semibold text-[#1F6F5C]">0.0054</div>
            </div>
          </div>
        </div>

        <div className="mt-5 grid gap-3 border-t border-[#EFE8DC] pt-4 sm:grid-cols-2 lg:grid-cols-5">
          <div className="relative lg:col-span-2">
            <Search className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-[#5E564C]" />
            <input
              type="text"
              value={search}
              onChange={(e) => {
                setOffset(0);
                setSearch(e.target.value);
              }}
              placeholder="Search name, breed, state, or PetID..."
              className="w-full rounded-xl border border-[#E7DFD3] bg-[#FAF7F2] py-2 pl-9 pr-3 text-sm outline-none focus:border-[#D95D39]"
            />
          </div>
          <select
            value={species}
            onChange={(e) => {
              setOffset(0);
              setSpecies(e.target.value);
            }}
            className="rounded-xl border border-[#E7DFD3] bg-[#FAF7F2] px-3 py-2 text-sm outline-none"
          >
            <option value="all">All Species</option>
            <option value="Dog">Dogs</option>
            <option value="Cat">Cats</option>
          </select>
          <select
            value={riskTier}
            onChange={(e) => {
              setOffset(0);
              setRiskTier(e.target.value);
            }}
            className="rounded-xl border border-[#E7DFD3] bg-[#FAF7F2] px-3 py-2 text-sm outline-none"
          >
            <option value="all">All Risk Tiers</option>
            <option value="urgent">Urgent (&ge;65% &gt;30d)</option>
            <option value="moderate">Elevated (42–64%)</option>
            <option value="fast">Fast Mover (&lt;42%)</option>
          </select>
          <div className="flex gap-2">
            <select
              value={stateName}
              onChange={(e) => {
                setOffset(0);
                setStateName(e.target.value);
              }}
              className="w-1/2 rounded-xl border border-[#E7DFD3] bg-[#FAF7F2] px-2.5 py-2 text-sm outline-none"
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
              className="w-1/2 rounded-xl border border-[#E7DFD3] bg-[#FAF7F2] px-2.5 py-2 text-sm outline-none"
            >
              <option value="urgency">Most Urgent</option>
              <option value="budget_desc">Highest Budget</option>
              <option value="pawpularity_desc">Top Appeal</option>
            </select>
          </div>
        </div>
      </section>

      {loading ? (
        <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
          {Array.from({ length: 6 }).map((_, idx) => (
            <div
              key={idx}
              className="h-96 animate-pulse rounded-2xl border border-[#E7DFD3] bg-white/70"
            />
          ))}
        </div>
      ) : items.length === 0 ? (
        <div className="rounded-2xl border border-[#E7DFD3] bg-white p-12 text-center text-sm text-[#5E564C]">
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
                  <div className="relative aspect-[4/3] w-full overflow-hidden bg-[#EFE8DC]">
                    <img
                      src={`/api/pet-image/${pet.PetID}`}
                      alt={pet.Name}
                      loading="lazy"
                      className="h-full w-full object-cover transition duration-300 group-hover:scale-[1.03]"
                    />
                    <div className="absolute left-3 top-3 flex flex-wrap gap-1.5">
                      {riskBadge(pet.risk_tier, pet.p_stay_gt_30)}
                      {pet.is_published_campaign && (
                        <span className="rounded-full bg-[#1F1C18] px-2.5 py-0.5 text-[11px] font-semibold text-white">
                          New Listing
                        </span>
                      )}
                    </div>
                    <div className="font-mono-num absolute bottom-2.5 right-2.5 rounded-lg bg-[#1F1C18]/80 px-2 py-0.5 text-[11px] text-white backdrop-blur-xs">
                      Appeal {Math.round(pet.pawpularity_score)}/100
                    </div>
                  </div>

                  <div className="flex flex-1 flex-col p-5">
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <h3 className="font-display text-lg font-semibold text-[#1F1C18]">
                          {pet.Name}
                        </h3>
                        <p className="text-xs text-[#5E564C]">
                          {pet.Type} · {pet.BreedName} · {formatAge(pet.Age)}
                        </p>
                      </div>
                      <span className="inline-flex items-center gap-1 text-[11px] text-[#5E564C]">
                        <MapPin className="h-3 w-3" /> {pet.StateName}
                      </span>
                    </div>

                    <p className="mt-2.5 line-clamp-2 text-xs leading-relaxed text-[#5E564C]">
                      {pet.Description || 'Awaiting a caring family and monthly food support.'}
                    </p>

                    {unmetPills.length > 0 && (
                      <div className="mt-3 flex flex-wrap gap-1.5">
                        {unmetPills.slice(0, 3).map((pill) => (
                          <span
                            key={pill}
                            className="rounded-md border border-[#E7DFD3] bg-[#FAF7F2] px-2 py-0.5 text-[10px] font-medium text-[#5E564C]"
                          >
                            {pill}
                          </span>
                        ))}
                      </div>
                    )}

                    <div className="mt-auto pt-4">
                      <div className="flex items-baseline justify-between text-xs">
                        <span className="text-[#5E564C]">
                          Est. stay{' '}
                          <strong className="font-mono-num text-[#1F1C18]">
                            {Math.round(pet.days_low)}–{Math.round(pet.days_high)}d
                          </strong>
                        </span>
                        <span className="font-mono-num font-semibold text-[#1F6F5C]">
                          {formatMoney(pet.raised_myr, currency)} /{' '}
                          {formatMoney(pet.care_budget_myr, currency)}
                        </span>
                      </div>
                      <div className="mt-1.5 h-2 w-full overflow-hidden rounded-full bg-[#EFE8DC]">
                        <div
                          className="h-full rounded-full bg-[#1F6F5C] transition-all"
                          style={{ width: `${Math.max(4, pctFunded)}%` }}
                        />
                      </div>

                      <button
                        type="button"
                        onClick={() => onSelectPet(pet.PetID)}
                        className="mt-4 flex w-full items-center justify-center gap-2 rounded-xl border border-[#1F1C18] bg-[#FAF7F2] py-2.5 text-xs font-semibold text-[#1F1C18] transition hover:bg-[#1F1C18] hover:text-white"
                      >
                        <Heart className="h-3.5 w-3.5 text-[#D95D39]" /> Sponsor Care Runway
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
        <div className="flex items-center justify-between rounded-2xl border border-[#E7DFD3] bg-white px-5 py-3 text-xs text-[#5E564C]">
          <span>
            Showing <strong className="text-[#1F1C18]">{offset + 1}</strong>–
            <strong className="text-[#1F1C18]">{Math.min(offset + limit, total)}</strong> of{' '}
            {total.toLocaleString()}
          </span>
          <div className="flex gap-2">
            <button
              type="button"
              disabled={offset === 0}
              onClick={() => setOffset((o) => Math.max(0, o - limit))}
              className="rounded-lg border border-[#E7DFD3] px-3 py-1.5 font-semibold text-[#1F1C18] disabled:opacity-40"
            >
              Previous
            </button>
            <button
              type="button"
              disabled={offset + limit >= total}
              onClick={() => setOffset((o) => o + limit)}
              className="rounded-lg border border-[#E7DFD3] px-3 py-1.5 font-semibold text-[#1F1C18] disabled:opacity-40"
            >
              Next
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
