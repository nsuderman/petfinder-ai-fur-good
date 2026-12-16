import { useEffect, useState } from 'react';
import { ArrowRight, Kanban, Search, Stethoscope, TableProperties } from 'lucide-react';
import { fetchShelterRoster, formatAge, formatMoney, formatStayPct, updateShelterAnimal } from '../api';
import type { Currency, RosterResponse, ShelterAnimal, ShelterStage } from '../types';
import { AnimalDossierDrawer } from './AnimalDossierDrawer';
import { AnimatedNumber, SpotlightCard } from './MotionPrimitives';

const COLUMNS: { id: ShelterStage; label: string; dot: string }[] = [
  { id: 'intake', label: 'Intake', dot: 'bg-[#71717A]' },
  { id: 'medical', label: 'Vet Readiness', dot: 'bg-[#F59E0B]' },
  { id: 'fundraising', label: 'Active Runway', dot: 'bg-[#F95738]' },
  { id: 'funded', label: 'Funded', dot: 'bg-[#10B981]' },
  { id: 'adopted', label: 'Adopted', dot: 'bg-[#0EA5E9]' },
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
          <div className="text-[11px] font-medium" style={{ color: 'var(--text-muted)' }}>
            Active Animals Tracked
          </div>
          <div className="mt-1 text-2xl font-semibold">
            <AnimatedNumber value={roster?.total_tracked ?? 0} />
          </div>
          <div className="mt-1 text-[11px]" style={{ color: 'var(--text-muted)' }}>
            Persisted in SQLite Shelter Ledger
          </div>
        </SpotlightCard>
        <SpotlightCard className="p-4">
          <div className="text-[11px] font-medium" style={{ color: 'var(--text-muted)' }}>
            Urgent Long-Stay (&ge;65% &gt;30d)
          </div>
          <div className="mt-1 text-2xl font-semibold text-[#F95738]">
            <AnimatedNumber value={urgentCount} />
          </div>
          <div className="mt-1 text-[11px]" style={{ color: 'var(--text-muted)' }}>
            Prioritized for donor matching
          </div>
        </SpotlightCard>
        <SpotlightCard className="p-4">
          <div className="text-[11px] font-medium" style={{ color: 'var(--text-muted)' }}>
            Unmet Vet / Medical Care
          </div>
          <div className="mt-1 text-2xl font-semibold text-[#F59E0B]">
            <AnimatedNumber value={unmetVetCount} />
          </div>
          <div className="mt-1 text-[11px]" style={{ color: 'var(--text-muted)' }}>
            Click any card to update checklist
          </div>
        </SpotlightCard>
        <SpotlightCard className="p-4">
          <div className="text-[11px] font-medium" style={{ color: 'var(--text-muted)' }}>
            Portfolio Care Runway Funded
          </div>
          <div className="mt-1 text-2xl font-semibold text-[#10B981]">
            <AnimatedNumber value={fundedPct} decimals={1} suffix="%" />
          </div>
          <div className="font-mono-num mt-1 text-[11px]" style={{ color: 'var(--text-muted)' }}>
            {formatMoney(roster?.total_raised_myr ?? 0, currency)} of{' '}
            {formatMoney(roster?.total_budget_myr ?? 0, currency)}
          </div>
        </SpotlightCard>
      </div>

      {/* Controls Bar */}
      <div className="studio-card flex flex-wrap items-center justify-between gap-3 p-4">
        <div className="flex flex-wrap items-center gap-2.5">
          <div className="relative">
            <Search
              className="pointer-events-none absolute left-3 top-2.5 h-3.5 w-3.5"
              style={{ color: 'var(--text-muted)' }}
            />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Filter kennel, name, breed..."
              className="studio-subtle rounded-xl py-1.5 pl-8 pr-3 text-xs outline-none focus:border-[#10B981]"
            />
          </div>
          <select
            value={species}
            onChange={(e) => setSpecies(e.target.value)}
            className="studio-subtle rounded-xl px-3 py-1.5 text-xs outline-none"
          >
            <option value="all">All Species</option>
            <option value="Dog">Dogs</option>
            <option value="Cat">Cats</option>
          </select>
        </div>

        <div className="flex items-center gap-2">
          <div className="studio-subtle inline-flex rounded-xl p-0.5 text-xs font-semibold">
            <button
              type="button"
              onClick={() => setView('kanban')}
              className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 transition ${
                view === 'kanban' ? 'bg-[var(--bg-card)] shadow-xs' : 'opacity-70'
              }`}
            >
              <Kanban className="h-3.5 w-3.5" /> Kanban Board
            </button>
            <button
              type="button"
              onClick={() => setView('table')}
              className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 transition ${
                view === 'table' ? 'bg-[var(--bg-card)] shadow-xs' : 'opacity-70'
              }`}
            >
              <TableProperties className="h-3.5 w-3.5" /> Roster Table
            </button>
          </div>
          <button
            type="button"
            onClick={onGoToIntake}
            className="rounded-xl bg-[#F95738] px-3.5 py-2 text-xs font-semibold text-white hover:opacity-90"
          >
            + New AI Intake
          </button>
        </div>
      </div>

      {loading && !roster ? (
        <div className="studio-card h-80 animate-pulse" />
      ) : view === 'kanban' ? (
        <div className="grid gap-4 lg:grid-cols-5">
          {COLUMNS.map((col) => {
            const colItems = items.filter((a) => a.stage === col.id);
            return (
              <div key={col.id} className="studio-subtle flex flex-col rounded-2xl p-3">
                <div className="mb-3 flex items-center justify-between px-1">
                  <div className="flex items-center gap-2 text-xs font-semibold">
                    <span className={`h-2 w-2 rounded-full ${col.dot}`} />
                    {col.label}
                  </div>
                  <span
                    className="font-mono-num rounded-full px-2 py-0.5 text-[11px] font-semibold"
                    style={{ backgroundColor: 'var(--bg-card)', color: 'var(--text-muted)' }}
                  >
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
                        className="studio-card cursor-pointer p-3 transition hover:-translate-y-0.5 hover:border-[var(--border-strong)] hover:shadow-sm"
                      >
                        <div className="flex items-center gap-2.5">
                          <img
                            src={`/api/pet-image/${pet.PetID}`}
                            alt={pet.Name}
                            className="h-11 w-11 shrink-0 rounded-lg object-cover"
                          />
                          <div className="min-w-0 flex-1">
                            <div className="truncate text-xs font-semibold">{pet.Name}</div>
                            <div
                              className="truncate text-[10px]"
                              style={{ color: 'var(--text-muted)' }}
                            >
                              {pet.Type} · {formatAge(pet.Age)} · {pet.kennel_zone}
                            </div>
                          </div>
                        </div>

                        <div className="mt-2.5 flex flex-wrap items-center justify-between gap-1 text-[10px]">
                          <span
                            className={`font-mono-num rounded-md px-1.5 py-0.5 font-semibold ${
                              pet.risk_tier === 'urgent'
                                ? 'bg-[#F95738]/12 text-[#F95738]'
                                : 'bg-[var(--bg-subtle)] text-[var(--text-muted)]'
                            }`}
                          >
                            {formatStayPct(pet.p_stay_gt_30)} &gt;30d
                          </span>
                          {needsVet && (
                            <span className="inline-flex items-center gap-0.5 text-[#F59E0B]">
                              <Stethoscope className="h-3 w-3" /> Vet
                            </span>
                          )}
                          <span className="font-mono-num text-[#10B981]">
                            {formatMoney(pet.care_budget_myr, currency)}
                          </span>
                        </div>

                        <div className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-[var(--bg-subtle)]">
                          <div
                            className="h-full rounded-full bg-[#10B981]"
                            style={{ width: `${Math.max(4, pct)}%` }}
                          />
                        </div>

                        <div
                          className="mt-2 flex items-center justify-between text-[10px]"
                          style={{ color: 'var(--text-muted)' }}
                        >
                          <span className="truncate">{pet.assigned_staff}</span>
                          {NEXT_STAGE[pet.stage] && (
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                handleQuickAdvance(pet);
                              }}
                              className="studio-subtle inline-flex items-center gap-0.5 rounded-md px-1.5 py-0.5 font-semibold hover:border-[var(--border-strong)]"
                              style={{ color: 'var(--text-primary)' }}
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
        <div className="studio-card overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead>
              <tr
                className="border-b"
                style={{
                  borderColor: 'var(--border)',
                  backgroundColor: 'var(--bg-subtle)',
                  color: 'var(--text-muted)',
                }}
              >
                <th className="px-4 py-3">Animal</th>
                <th className="px-4 py-3">Stage</th>
                <th className="px-4 py-3">Kennel / Staff</th>
                <th className="px-4 py-3 text-right">Stay Risk</th>
                <th className="px-4 py-3 text-right">Appeal</th>
                <th className="px-4 py-3 text-right">Funded / Target</th>
                <th className="px-4 py-3 text-right">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y" style={{ borderColor: 'var(--border)' }}>
              {items.map((pet) => (
                <tr
                  key={pet.PetID}
                  onClick={() => setSelected(pet)}
                  className="cursor-pointer transition hover:bg-[var(--bg-subtle)]"
                >
                  <td className="px-4 py-3">
                    <div className="flex items-center gap-2.5">
                      <img
                        src={`/api/pet-image/${pet.PetID}`}
                        alt={pet.Name}
                        className="h-9 w-9 rounded-lg object-cover"
                      />
                      <div>
                        <div className="font-semibold">{pet.Name}</div>
                        <div className="text-[11px]" style={{ color: 'var(--text-muted)' }}>
                          {pet.Type} · {pet.BreedName} · {formatAge(pet.Age)}
                        </div>
                      </div>
                    </div>
                  </td>
                  <td className="px-4 py-3 capitalize">
                    <span className="studio-subtle rounded-full px-2.5 py-0.5 text-[11px] font-semibold">
                      {pet.stage}
                    </span>
                  </td>
                  <td className="px-4 py-3">
                    <div className="font-medium">{pet.kennel_zone}</div>
                    <div className="text-[11px]" style={{ color: 'var(--text-muted)' }}>
                      {pet.assigned_staff}
                    </div>
                  </td>
                  <td className="font-mono-num px-4 py-3 text-right font-semibold text-[#F95738]">
                    {formatStayPct(pet.p_stay_gt_30)}
                  </td>
                  <td className="font-mono-num px-4 py-3 text-right">
                    {Math.round(pet.pawpularity_score)}
                  </td>
                  <td className="font-mono-num px-4 py-3 text-right text-[#10B981]">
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
                      className="studio-subtle rounded-lg px-2.5 py-1 text-[11px] font-semibold hover:border-[var(--border-strong)]"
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
