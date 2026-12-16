import { useEffect, useState, type FormEvent } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import {
  CheckCircle2,
  ClipboardPlus,
  HeartHandshake,
  MapPin,
  Stethoscope,
  UserCheck,
  X,
} from 'lucide-react';
import { formatAge, formatMoney, formatStayPct, updateShelterAnimal } from '../api';
import type { Currency, ShelterAnimal, ShelterStage } from '../types';
import { SurvivalBurnChart } from './MotionPrimitives';

const STAGES: { id: ShelterStage; label: string }[] = [
  { id: 'intake', label: 'Intake' },
  { id: 'medical', label: 'Vet Readiness' },
  { id: 'fundraising', label: 'Active Runway' },
  { id: 'funded', label: 'Funded' },
  { id: 'adopted', label: 'Adopted' },
];

interface AnimalDossierDrawerProps {
  animal: ShelterAnimal | null;
  currency: Currency;
  onClose: () => void;
  onUpdated: (animal: ShelterAnimal) => void;
  onOpenSponsor: (petId: string) => void;
}

export function AnimalDossierDrawer({
  animal,
  currency,
  onClose,
  onUpdated,
  onOpenSponsor,
}: AnimalDossierDrawerProps) {
  const [saving, setSaving] = useState(false);
  const [noteText, setNoteText] = useState('');
  const [staffInput, setStaffInput] = useState('');
  const [kennelInput, setKennelInput] = useState('');

  useEffect(() => {
    if (animal) {
      setStaffInput(animal.assigned_staff);
      setKennelInput(animal.kennel_zone);
      setNoteText('');
    }
  }, [animal?.PetID]);

  const applyUpdate = async (patch: Record<string, unknown>) => {
    if (!animal) return;
    setSaving(true);
    try {
      const res = await updateShelterAnimal(animal.PetID, patch);
      onUpdated(res.animal);
    } finally {
      setSaving(false);
    }
  };

  const handleAddNote = async (e: FormEvent) => {
    e.preventDefault();
    if (!noteText.trim() || !animal) return;
    await applyUpdate({
      new_note: noteText.trim(),
      note_author: staffInput || animal.assigned_staff,
    });
    setNoteText('');
  };

  return (
    <AnimatePresence>
      {animal && (
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          className="fixed inset-0 z-50 flex justify-end bg-black/50 backdrop-blur-xs"
          onClick={onClose}
        >
          <motion.aside
            initial={{ x: '100%' }}
            animate={{ x: 0 }}
            exit={{ x: '100%' }}
            transition={{ type: 'spring', stiffness: 320, damping: 32 }}
            onClick={(e) => e.stopPropagation()}
            className="flex h-full w-full max-w-xl flex-col overflow-y-auto border-l shadow-2xl"
            style={{ backgroundColor: 'var(--bg-canvas)', borderColor: 'var(--border)' }}
          >
            <div
              className="sticky top-0 z-20 flex items-center justify-between border-b px-6 py-4 backdrop-blur-sm"
              style={{ backgroundColor: 'var(--bg-card)', borderColor: 'var(--border)' }}
            >
              <div>
                <div
                  className="font-mono-num text-[11px] font-semibold uppercase tracking-wider"
                  style={{ color: 'var(--text-muted)' }}
                >
                  Animal Dossier · #{animal.PetID}
                </div>
                <h3 className="font-display text-xl font-semibold">{animal.Name}</h3>
              </div>
              <button
                type="button"
                onClick={onClose}
                className="studio-subtle rounded-full p-2"
                style={{ color: 'var(--text-muted)' }}
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="space-y-4 p-6">
              <div className="studio-card flex gap-4 p-4">
                <img
                  src={`/api/pet-image/${animal.PetID}`}
                  alt={animal.Name}
                  className="h-24 w-24 shrink-0 rounded-xl border object-cover"
                  style={{ borderColor: 'var(--border)' }}
                />
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span className="rounded-full bg-[#F95738]/12 px-2.5 py-0.5 text-[11px] font-semibold text-[#F95738]">
                      {formatStayPct(animal.p_stay_gt_30)} &gt;30d wait
                    </span>
                    <span className="studio-subtle font-mono-num rounded-full px-2.5 py-0.5 text-[11px]">
                      Appeal {Math.round(animal.pawpularity_score)}/100
                    </span>
                  </div>
                  <p className="mt-1.5 text-xs" style={{ color: 'var(--text-muted)' }}>
                    {animal.Type} · {animal.BreedName} · {formatAge(animal.Age)}
                  </p>
                  <p className="mt-1 inline-flex items-center gap-1 text-xs" style={{ color: 'var(--text-muted)' }}>
                    <MapPin className="h-3 w-3" /> {animal.StateName} ·{' '}
                    <strong style={{ color: 'var(--text-primary)' }}>{animal.kennel_zone}</strong>
                  </p>
                  <div className="mt-2 flex items-center justify-between text-xs">
                    <span className="font-mono-num font-semibold text-[#10B981]">
                      Raised {formatMoney(animal.raised_myr, currency)} /{' '}
                      {formatMoney(animal.care_budget_myr, currency)}
                    </span>
                    <button
                      type="button"
                      onClick={() => onOpenSponsor(animal.PetID)}
                      className="inline-flex items-center gap-1 rounded-lg bg-[#F95738] px-2.5 py-1 text-[11px] font-semibold text-white hover:opacity-90"
                    >
                      <HeartHandshake className="h-3 w-3" /> Sponsor
                    </button>
                  </div>
                </div>
              </div>

              <div className="studio-card p-4">
                <div className="mb-2 flex items-center justify-between text-xs font-semibold">
                  <span>Lifecycle Stage</span>
                  {saving && <span className="text-[11px] text-[#10B981]">Saving...</span>}
                </div>
                <div className="grid grid-cols-5 gap-1.5">
                  {STAGES.map((st) => {
                    const active = animal.stage === st.id;
                    return (
                      <button
                        key={st.id}
                        type="button"
                        disabled={saving}
                        onClick={() => applyUpdate({ stage: st.id })}
                        className="rounded-xl border py-2 text-[11px] font-semibold transition"
                        style={
                          active
                            ? {
                                backgroundColor: 'var(--text-primary)',
                                color: 'var(--bg-card)',
                                borderColor: 'var(--text-primary)',
                              }
                            : {
                                backgroundColor: 'var(--bg-subtle)',
                                color: 'var(--text-muted)',
                                borderColor: 'var(--border)',
                              }
                        }
                      >
                        {st.label}
                      </button>
                    );
                  })}
                </div>

                <div className="mt-3 grid grid-cols-2 gap-2 text-xs">
                  <div>
                    <label className="mb-1 block text-[11px]" style={{ color: 'var(--text-muted)' }}>
                      Kennel / Foster Zone
                    </label>
                    <div className="flex gap-1.5">
                      <input
                        type="text"
                        value={kennelInput}
                        onChange={(e) => setKennelInput(e.target.value)}
                        className="studio-subtle w-full rounded-lg px-2.5 py-1.5 text-xs outline-none"
                      />
                      <button
                        type="button"
                        onClick={() => applyUpdate({ kennel_zone: kennelInput })}
                        className="studio-subtle rounded-lg px-2.5 text-[11px] font-semibold hover:border-[var(--border-strong)]"
                      >
                        Set
                      </button>
                    </div>
                  </div>
                  <div>
                    <label className="mb-1 block text-[11px]" style={{ color: 'var(--text-muted)' }}>
                      Assigned Staff
                    </label>
                    <div className="flex gap-1.5">
                      <input
                        type="text"
                        value={staffInput}
                        onChange={(e) => setStaffInput(e.target.value)}
                        className="studio-subtle w-full rounded-lg px-2.5 py-1.5 text-xs outline-none"
                      />
                      <button
                        type="button"
                        onClick={() => applyUpdate({ assigned_staff: staffInput })}
                        className="studio-subtle rounded-lg px-2.5 text-[11px] font-semibold hover:border-[var(--border-strong)]"
                      >
                        Set
                      </button>
                    </div>
                  </div>
                </div>
              </div>

              <div className="studio-card p-4">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-1.5 text-xs font-semibold">
                    <Stethoscope className="h-4 w-4 text-[#10B981]" /> Medical Readiness Checklist
                  </div>
                  <span className="text-[11px]" style={{ color: 'var(--text-muted)' }}>
                    Toggling recalculates care target live
                  </span>
                </div>
                <div className="mt-3 grid grid-cols-2 gap-2 text-xs">
                  {[
                    { key: 'vaccinated', label: 'Core Vaccinated', val: animal.Vaccinated },
                    { key: 'dewormed', label: 'Dewormed & Flea', val: animal.Dewormed },
                    { key: 'sterilized', label: 'Spayed / Neutered', val: animal.Sterilized },
                  ].map((m) => {
                    const done = m.val === 1;
                    return (
                      <button
                        key={m.key}
                        type="button"
                        disabled={saving}
                        onClick={() => applyUpdate({ [m.key]: done ? 2 : 1 })}
                        className="flex items-center justify-between rounded-xl border px-3 py-2 font-medium transition"
                        style={
                          done
                            ? {
                                borderColor: '#10B981',
                                backgroundColor: 'rgba(16,185,129,0.08)',
                                color: '#10B981',
                              }
                            : {
                                borderColor: 'var(--border)',
                                backgroundColor: 'var(--bg-subtle)',
                                color: 'var(--text-muted)',
                              }
                        }
                      >
                        <span>{m.label}</span>
                        <CheckCircle2 className={`h-4 w-4 ${done ? 'opacity-100' : 'opacity-25'}`} />
                      </button>
                    );
                  })}
                  <button
                    type="button"
                    disabled={saving}
                    onClick={() => applyUpdate({ health: animal.Health === 1 ? 2 : 1 })}
                    className="flex items-center justify-between rounded-xl border px-3 py-2 font-medium transition"
                    style={
                      animal.Health === 1
                        ? {
                            borderColor: '#10B981',
                            backgroundColor: 'rgba(16,185,129,0.08)',
                            color: '#10B981',
                          }
                        : {
                            borderColor: '#F59E0B',
                            backgroundColor: 'rgba(245,158,11,0.1)',
                            color: '#F59E0B',
                          }
                    }
                  >
                    <span>{animal.Health === 1 ? 'Healthy' : 'Needs Vet Care'}</span>
                    <UserCheck className="h-4 w-4" />
                  </button>
                </div>
              </div>

              <div className="studio-card p-4">
                <div className="mb-1 flex items-center justify-between text-xs">
                  <span className="font-semibold">120-Day Shelter Wait Forecast &amp; Est. Care Cost</span>
                  <span className="font-mono-num" style={{ color: 'var(--text-muted)' }}>
                    Est. {Math.round(animal.days_low)}–{Math.round(animal.days_high)}d
                  </span>
                </div>
                <div className="mb-2 flex flex-wrap items-center gap-3 text-[11px]" style={{ color: 'var(--text-muted)' }}>
                  <span className="inline-flex items-center gap-1.5">
                    <span className="h-2 w-2 rounded-full bg-[#10B981]" /> % Still Waiting for Home
                  </span>
                  <span className="inline-flex items-center gap-1.5">
                    <span className="h-2 w-2 rounded-full bg-[#F95738]" /> Est. Cumulative Care Cost
                  </span>
                </div>
                <SurvivalBurnChart
                  pStay30={animal.p_stay_gt_30}
                  petType={animal.Type}
                  currency={currency}
                  height={165}
                />
              </div>

              <div className="studio-card p-4">
                <div className="mb-2 flex items-center gap-1.5 text-xs font-semibold">
                  <ClipboardPlus className="h-4 w-4 text-[#F95738]" /> Timestamped Care Log
                </div>
                <form onSubmit={handleAddNote} className="flex gap-2">
                  <input
                    type="text"
                    value={noteText}
                    onChange={(e) => setNoteText(e.target.value)}
                    placeholder="Log vet check, weigh-in, or foster update..."
                    className="studio-subtle flex-1 rounded-xl px-3 py-2 text-xs outline-none focus:border-[#10B981]"
                  />
                  <button
                    type="submit"
                    disabled={saving || !noteText.trim()}
                    className="rounded-xl px-3.5 py-2 text-xs font-semibold disabled:opacity-45"
                    style={{ backgroundColor: 'var(--text-primary)', color: 'var(--bg-card)' }}
                  >
                    Log
                  </button>
                </form>

                <div className="mt-3 space-y-2">
                  {animal.notes.map((n, idx) => (
                    <div key={`${n.ts}-${idx}`} className="studio-subtle rounded-xl p-2.5 text-xs">
                      <div
                        className="flex items-center justify-between text-[10px]"
                        style={{ color: 'var(--text-muted)' }}
                      >
                        <strong style={{ color: 'var(--text-primary)' }}>{n.author}</strong>
                        <span className="font-mono-num">
                          {n.ts.slice(0, 16).replace('T', ' ')} UTC
                        </span>
                      </div>
                      <p className="mt-1">{n.text}</p>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          </motion.aside>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
