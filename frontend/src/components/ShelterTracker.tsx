import { useEffect, useState } from 'react';
import {
  ArrowRight,
  Kanban,
  Search,
  Stethoscope,
  TableProperties,
} from 'lucide-react';
import { fetchShelterRoster, formatAge, formatMoney, updateShelterAnimal } from '../api';
import type { Currency, RosterResponse, ShelterAnimal, ShelterStage } from '../types';
import { AnimalDossierDrawer } from './AnimalDossierDrawer';
import { AnimatedNumber, SpotlightCard } from './MotionPrimitives';

const COLUMNS: { id: ShelterStage; label: string; dot: string }[] = [
  { id: 'intake', label: 'Intake', dot: 'bg-[#5E564C]' },
  { id: 'medical', label: 'Vet Readiness', dot: 'bg-[#C7821A]' },
  { id: 'fundraising', label: 'Active Runway', dot: 'bg-[#D95D39]' },
  { id: 'funded', label: 'Funded', dot: 'bg-[#1F6F5C]' },
  { id: 'adopted', label: 'Adopted', dot: 'bg-[#1F1C18]' },
];

const NEXT_STAGE: Record<ShelterStage, ShelterStage | null> = {
  intake: 'medical',
  medical: 'fundraising',
  fundraising: 'funded',
  funded: 'adopted',
  adopted: null,
};

interface ShelterTrackerProps {
  currency: Currency;
  refreshKey: number;
  onSponsorPet: (petId: string) => void;
  onGoToIntake: () => void;
}

export function ShelterTracker({
  currency,
  refreshKey,
  onSponsorPet,
  onGoToIntake,
}: ShelterTrackerProps) {
  const [view, setView] = useState<'kanban' | 'table'>('kanban');
  const [species, setSpecies] = useState('all');
  const [search, setSearch] = useState('');
  const [roster, setRoster] = useState<RosterResponse | null>(null);
  const [selected, setSelected] = useState<ShelterAnimal | null>(null);
  const [loading, setLoading] = useState(true);

  const load = () => {
    setLoading(true);
    fetchShelterRoster({ stage: 'all', species, search })
      .then((res) => {
        setRoster(res);
        if (selected) {
          const fresh = res.items.find((x) => x.PetID === selected.PetID);
          if (fresh) setSelected(fresh);
        }
      })
      .finally(() => setLoading(false));
  };

  useEffect(() => {
    load();
  }, [species, search, refreshKey]);

  const handleQuickAdvance = async (animal: ShelterAnimal) => {
    const nxt = NEXT_STAGE[animal.stage];
    if (!nxt) return;
    const res = await updateShelterAnimal(animal.PetID, {
      stage: nxt,
      new_note: `Advanced lifecycle stage from ${animal.stage} to ${nxt}.`,
    });
    setRoster((prev) => {
      if (!prev) return prev;
      const items = prev.items.map((it) => (it.PetID === res.animal.PetID ? res.animal : it));
      const counts = { ...prev.pipeline_counts };
      counts[animal.stage] = Math.max(0, (counts[animal.stage] ?? 1) - 1);
      counts[nxt] = (counts[nxt] ?? 0) + 1;
      return { ...prev, items, pipeline_counts: counts };
    });
  };

  const items = roster?.items ?? [];
  const urgentCount = items.filter((a) => a.risk_tier === 'urgent' && a.stage !== 'adopted').length;
  const unmetVetCount = items.filter(
    (a) => (a.Vaccinated !== 1 || a.Dewormed !== 1 || a.Health >= 2) && a.stage !== 'adopted',
  ).length;
  const fundedPct = roster?.total_budget_myr
    ? Math.min(100, (roster.total_raised_myr / roster.total_budget_myr) * 100)
    : 0;

  return (
    <div className="space-y-5">
      {/* Top KPI Row */}
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <SpotlightCard className="p-4">
          <div className="text-xs font-medium text-[#5E564C]">Active Animals Tracked</div>
          <div className="mt-1 text-2xl font-semibold text-[#1F1C18]">
            <AnimatedNumber value={roster?.total_tracked ?? 0} />
          </div>
          <div className="mt-1 text-[11px] text-[#5E564C]">
            Persisted in SQLite Shelter Ledger
          </div>
        </SpotlightCard>
        <SpotlightCard className="p-4">
          <div className="text-xs font-medium text-[#5E564C]">Urgent Long-Stay (&ge;65% &gt;30d)</div>
          <div className="mt-1 text-2xl font-semibold text-[#D95D39]">
            <AnimatedNumber value={urgentCount} />
          </div>
          <div className="mt-1 text-[11px] text-[#5E564C]">Prioritized for donor matching</div>
        </SpotlightCard>
        <SpotlightCard className="p-4">
          <div className="text-xs font-medium text-[#5E564C]">Unmet Vet / Medical Care</div>
          <div className="mt-1 text-2xl font-semibold text-[#C7821A]">
            <AnimatedNumber value={unmetVetCount} />
          </div>
          <div className="mt-1 text-[11px] text-[#5E564C]">Click any card to update checklist</div>
        </SpotlightCard>
        <SpotlightCard className="p-4">
          <div className="text-xs font-medium text-[#5E564C]">Portfolio Care Runway Funded</div>
          <div className="mt-1 text-2xl font-semibold text-[#1F6F5C]">
            <AnimatedNumber value={fundedPct} decimals={1} suffix="%" />
          </div>
          <div className="mt-1 font-mono-num text-[11px] text-[#5E564C]">
            {formatMoney(roster?.total_raised_myr ?? 0, currency)} of{' '}
            {formatMoney(roster?.total_budget_myr ?? 0, currency)}
          </div>
        </SpotlightCard>
      </div>

      {/* Controls Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-[#E7DFD3] bg-white p-4">
        <div className="flex flex-wrap items-center gap-2.5">
          <div className="relative">
            <Search className="pointer-events-none absolute left-3 top-2.5 h-3.5 w-3.5 text-[#5E564C]" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Filter kennel, name, breed..."
              className="rounded-xl border border-[#E7DFD3] bg-[#FAF7F2] py-1.5 pl-8 pr-3 text-xs outline-none focus:border-[#D95D39]"
            />
          </div>
          <select
            value={species}
            onChange={(e) => setSpecies(e.target.value)}
            className="rounded-xl border border-[#E7DFD3] bg-[#FAF7F2] px-3 py-1.5 text-xs outline-none"
          >
            <option value="all">All Species</option>
            <option value="Dog">Dogs</option>
            <option value="Cat">Cats</option>
          </select>
        </div>

        <div className="flex items-center gap-2">
          <div className="inline-flex rounded-xl border border-[#E7DFD3] bg-[#FAF7F2] p-0.5 text-xs font-semibold">
            <button
              type="button"
              onClick={() => setView('kanban')}
              className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 transition ${
                view === 'kanban' ? 'bg-[#1F1C18] text-white' : 'text-[#5E564C]'
              }`}
            >
              <Kanban className="h-3.5 w-3.5" /> Kanban Board
            </button>
            <button
              type="button"
              onClick={() => setView('table')}
              className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 transition ${
                view === 'table' ? 'bg-[#1F1C18] text-white' : 'text-[#5E564C]'
              }`}
            >
              <TableProperties className="h-3.5 w-3.5" /> Roster Table
            </button>
          </div>
          <button
            type="button"
            onClick={onGoToIntake}
            className="rounded-xl bg-[#D95D39] px-3.5 py-2 text-xs font-semibold text-white hover:bg-[#C14D2B]"
          >
            + New AI Intake
          </button>
        </div>
      </div>

      {loading && !roster ? (
        <div className="h-80 animate-pulse rounded-2xl border border-[#E7DFD3] bg-white/70" />
      ) : view === 'kanban' ? (
        <div className="grid gap-4 lg:grid-cols-5">
          {COLUMNS.map((col) => {
            const colItems = items.filter((a) => a.stage === col.id);
            return (
              <div
                key={col.id}
                className="flex flex-col rounded-2xl border border-[#E7DFD3] bg-[#F5F0E6]/75 p-3"
              >
                <div className="mb-3 flex items-center justify-between px-1">
                  <div className="flex items-center gap-2 text-xs font-semibold text-[#1F1C18]">
                    <span className={`h-2 w-2 rounded-full ${col.dot}`} />
                    {col.label}
                  </div>
                  <span className="font-mono-num rounded-full bg-white px-2 py-0.5 text-[11px] font-semibold text-[#5E564C]">
                    {colItems.length}
                  </span>
                </div>

                <div className="space-y-2.5">
                  {colItems.map((pet) => {
                    const pct = Math.min(
                      100,
                      Math.round((pet.raised_myr / Math.max(pet.care_budget_myr, 1)) * 100),
                    );
                    const needsVet = pet.Vaccinated !== 1 || pet.Dewormed !== 1 || pet.Health >= 2;
                    return (
                      <div
                        key={pet.PetID}
                        onClick={() => setSelected(pet)}
                        className="cursor-pointer rounded-xl border border-[#E7DFD3] bg-white p-3 transition hover:-translate-y-0.5 hover:border-[#D95D39]/50 hover:shadow-sm"
                      >
                        <div className="flex items-center gap-2.5">
                          <img
                            src={`/api/pet-image/${pet.PetID}`}
                            alt={pet.Name}
                            className="h-11 w-11 shrink-0 rounded-lg object-cover"
                          />
                          <div className="min-w-0 flex-1">
                            <div className="truncate text-xs font-semibold text-[#1F1C18]">
                              {pet.Name}
                            </div>
                            <div className="truncate text-[10px] text-[#5E564C]">
                              {pet.Type} · {formatAge(pet.Age)} · {pet.kennel_zone}
                            </div>
                          </div>
                        </div>

                        <div className="mt-2.5 flex flex-wrap items-center justify-between gap-1 text-[10px]">
                          <span
                            className={`font-mono-num rounded-md px-1.5 py-0.5 font-semibold ${
                              pet.risk_tier === 'urgent'
                                ? 'bg-[#D95D39]/12 text-[#D95D39]'
                                : 'bg-[#FAF7F2] text-[#5E564C]'
                            }`}
                          >
                            {Math.round(pet.p_stay_gt_30 * 100)}% &gt;30d
                          </span>
                          {needsVet && (
                            <span className="inline-flex items-center gap-0.5 text-[#C7821A]">
                              <Stethoscope className="h-3 w-3" /> Vet
                            </span>
                          )}
                          <span className="font-mono-num text-[#1F6F5C]">
                            {formatMoney(pet.care_budget_myr, currency)}
                          </span>
                        </div>

                        <div className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-[#EFE8DC]">
                          <div
                            className="h-full rounded-full bg-[#1F6F5C]"
                            style={{ width: `${Math.max(4, pct)}%` }}
                          />
                        </div>

                        <div className="mt-2 flex items-center justify-between text-[10px] text-[#5E564C]">
                          <span className="truncate">{pet.assigned_staff}</span>
                          {NEXT_STAGE[pet.stage] && (
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                handleQuickAdvance(pet);
                              }}
                              className="inline-flex items-center gap-0.5 rounded-md border border-[#E7DFD3] px-1.5 py-0.5 font-semibold text-[#1F1C18] hover:bg-[#FAF7F2]"
                              title={`Move to ${NEXT_STAGE[pet.stage]}`}
                            >
                              Next <ArrowRight className="h-2.5 w-2.5" />
                            </button>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            );
          })}
        </div>
      ) : (
        <div className="overflow-x-auto rounded-2xl border border-[#E7DFD3] bg-white">
          <table className="w-full text-left text-xs">
            <thead>
              <tr className="border-b border-[#E7DFD3] bg-[#FAF7F2] text-[#5E564C]">
                <th className="px-4 py-3">Animal</th>
                <th className="px-4 py-3">Stage</th>
                <th className="px-4 py-3">Kennel / Staff</th>
                <th className="px-4 py-3 text-right">Stay Risk</th>
                <th className="px-4 py-3 text-right">Appeal</th>
                <th className="px-4 py-3 text-right">Funded / Target</th>
                <th className="px-4 py-3 text-right">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#EFE8DC]">
              {items.map((pet) => (
                <tr
                  key={pet.PetID}
                  onClick={() => setSelected(pet)}
                  className="cursor-pointer hover:bg-[#FAF7F2]/80"
                >
                  <td className="px-4 py-3">
                    <div className="flex items-center gap-2.5">
                      <img
                        src={`/api/pet-image/${pet.PetID}`}
                        alt={pet.Name}
                        className="h-9 w-9 rounded-lg object-cover"
                      />
                      <div>
                        <div className="font-semibold text-[#1F1C18]">{pet.Name}</div>
                        <div className="text-[11px] text-[#5E564C]">
                          {pet.Type} · {pet.BreedName} · {formatAge(pet.Age)}
                        </div>
                      </div>
                    </div>
                  </td>
                  <td className="px-4 py-3 capitalize">
                    <span className="rounded-full border border-[#E7DFD3] bg-[#FAF7F2] px-2.5 py-0.5 text-[11px] font-semibold">
                      {pet.stage}
                    </span>
                  </td>
                  <td className="px-4 py-3 text-[#5E564C]">
                    <div className="font-medium text-[#1F1C18]">{pet.kennel_zone}</div>
                    <div className="text-[11px]">{pet.assigned_staff}</div>
                  </td>
                  <td className="font-mono-num px-4 py-3 text-right font-semibold text-[#D95D39]">
                    {Math.round(pet.p_stay_gt_30 * 100)}%
                  </td>
                  <td className="font-mono-num px-4 py-3 text-right text-[#1F1C18]">
                    {Math.round(pet.pawpularity_score)}
                  </td>
                  <td className="font-mono-num px-4 py-3 text-right text-[#1F6F5C]">
                    {formatMoney(pet.raised_myr, currency)} /{' '}
                    {formatMoney(pet.care_budget_myr, currency)}
                  </td>
                  <td className="px-4 py-3 text-right">
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        setSelected(pet);
                      }}
                      className="rounded-lg border border-[#E7DFD3] px-2.5 py-1 text-[11px] font-semibold hover:border-[#1F1C18]"
                    >
                      Dossier
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      <AnimalDossierDrawer
        animal={selected}
        currency={currency}
        onClose={() => setSelected(null)}
        onUpdated={(updated) => {
          setSelected(updated);
          load();
        }}
        onOpenSponsor={(id) => {
          setSelected(null);
          onSponsorPet(id);
        }}
      />
    </div>
  );
}
