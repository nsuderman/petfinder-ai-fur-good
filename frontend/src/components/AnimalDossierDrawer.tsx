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
import { formatAge, formatMoney, updateShelterAnimal } from '../api';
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
          className="fixed inset-0 z-50 flex justify-end bg-[#1F1C18]/45 backdrop-blur-xs"
          onClick={onClose}
        >
          <motion.aside
            initial={{ x: '100%' }}
            animate={{ x: 0 }}
            exit={{ x: '100%' }}
            transition={{ type: 'spring', stiffness: 320, damping: 32 }}
            onClick={(e) => e.stopPropagation()}
            className="flex h-full w-full max-w-xl flex-col overflow-y-auto border-l border-[#E7DFD3] bg-[#FAF7F2] shadow-2xl"
          >
            <div className="sticky top-0 z-20 flex items-center justify-between border-b border-[#E7DFD3] bg-[#FAF7F2]/95 px-6 py-4 backdrop-blur-sm">
              <div>
                <div className="font-mono-num text-[11px] font-semibold uppercase tracking-wider text-[#5E564C]">
                  Animal Dossier · #{animal.PetID}
                </div>
                <h3 className="font-display text-xl font-semibold text-[#1F1C18]">
                  {animal.Name}
                </h3>
              </div>
              <button
                type="button"
                onClick={onClose}
                className="rounded-full border border-[#E7DFD3] bg-white p-2 text-[#5E564C] hover:text-[#1F1C18]"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="space-y-5 p-6">
              {/* Profile Header */}
              <div className="flex gap-4 rounded-2xl border border-[#E7DFD3] bg-white p-4">
                <img
                  src={`/api/pet-image/${animal.PetID}`}
                  alt={animal.Name}
                  className="h-24 w-24 shrink-0 rounded-xl border border-[#E7DFD3] object-cover"
                />
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span className="rounded-full bg-[#D95D39]/12 px-2.5 py-0.5 text-[11px] font-semibold text-[#D95D39]">
                      {Math.round(animal.p_stay_gt_30 * 100)}% &gt;30d wait
                    </span>
                    <span className="font-mono-num rounded-full bg-[#FAF7F2] px-2.5 py-0.5 text-[11px] text-[#5E564C]">
                      Appeal {Math.round(animal.pawpularity_score)}/100
                    </span>
                  </div>
                  <p className="mt-1.5 text-xs text-[#5E564C]">
                    {animal.Type} · {animal.BreedName} · {formatAge(animal.Age)}
                  </p>
                  <p className="mt-1 inline-flex items-center gap-1 text-xs text-[#5E564C]">
                    <MapPin className="h-3 w-3" /> {animal.StateName} ·{' '}
                    <strong className="text-[#1F1C18]">{animal.kennel_zone}</strong>
                  </p>
                  <div className="mt-2 flex items-center justify-between text-xs">
                    <span className="font-mono-num font-semibold text-[#1F6F5C]">
                      Raised {formatMoney(animal.raised_myr, currency)} /{' '}
                      {formatMoney(animal.care_budget_myr, currency)}
                    </span>
                    <button
                      type="button"
                      onClick={() => onOpenSponsor(animal.PetID)}
                      className="inline-flex items-center gap-1 rounded-lg bg-[#D95D39] px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-[#C14D2B]"
                    >
                      <HeartHandshake className="h-3 w-3" /> Sponsor
                    </button>
                  </div>
                </div>
              </div>

              {/* Lifecycle Stage Switcher */}
              <div className="rounded-2xl border border-[#E7DFD3] bg-white p-4">
                <div className="mb-2 flex items-center justify-between text-xs font-semibold text-[#1F1C18]">
                  <span>Lifecycle Stage</span>
                  {saving && <span className="text-[11px] text-[#1F6F5C]">Saving...</span>}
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
                        className={`rounded-xl py-2 text-[11px] font-semibold transition ${
                          active
                            ? 'bg-[#1F1C18] text-white shadow-xs'
                            : 'border border-[#E7DFD3] bg-[#FAF7F2] text-[#5E564C] hover:text-[#1F1C18]'
                        }`}
                      >
                        {st.label}
                      </button>
                    );
                  })}
                </div>

                <div className="mt-3 grid grid-cols-2 gap-2 text-xs">
                  <div>
                    <label className="mb-1 block text-[11px] text-[#5E564C]">Kennel / Foster Zone</label>
                    <div className="flex gap-1.5">
                      <input
                        type="text"
                        value={kennelInput}
                        onChange={(e) => setKennelInput(e.target.value)}
                        className="w-full rounded-lg border border-[#E7DFD3] bg-[#FAF7F2] px-2.5 py-1.5 text-xs outline-none"
                      />
                      <button
                        type="button"
                        onClick={() => applyUpdate({ kennel_zone: kennelInput })}
                        className="rounded-lg border border-[#E7DFD3] bg-white px-2.5 text-[11px] font-semibold hover:border-[#1F1C18]"
                      >
                        Set
                      </button>
                    </div>
                  </div>
                  <div>
                    <label className="mb-1 block text-[11px] text-[#5E564C]">Assigned Staff</label>
                    <div className="flex gap-1.5">
                      <input
                        type="text"
                        value={staffInput}
                        onChange={(e) => setStaffInput(e.target.value)}
                        className="w-full rounded-lg border border-[#E7DFD3] bg-[#FAF7F2] px-2.5 py-1.5 text-xs outline-none"
                      />
                      <button
                        type="button"
                        onClick={() => applyUpdate({ assigned_staff: staffInput })}
                        className="rounded-lg border border-[#E7DFD3] bg-white px-2.5 text-[11px] font-semibold hover:border-[#1F1C18]"
                      >
                        Set
                      </button>
                    </div>
                  </div>
                </div>
              </div>

              {/* Interactive Medical Readiness Checklist (Recalculates Care Budget Live) */}
              <div className="rounded-2xl border border-[#E7DFD3] bg-white p-4">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-1.5 text-xs font-semibold text-[#1F1C18]">
                    <Stethoscope className="h-4 w-4 text-[#1F6F5C]" /> Medical Readiness Checklist
                  </div>
                  <span className="text-[11px] text-[#5E564C]">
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
                        className={`flex items-center justify-between rounded-xl border px-3 py-2 font-medium transition ${
                          done
                            ? 'border-[#1F6F5C]/40 bg-[#1F6F5C]/8 text-[#1F6F5C]'
                            : 'border-[#E7DFD3] bg-[#FAF7F2] text-[#5E564C]'
                        }`}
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
                    className={`flex items-center justify-between rounded-xl border px-3 py-2 font-medium transition ${
                      animal.Health === 1
                        ? 'border-[#1F6F5C]/40 bg-[#1F6F5C]/8 text-[#1F6F5C]'
                        : 'border-amber-300 bg-amber-50 text-amber-900'
                    }`}
                  >
                    <span>{animal.Health === 1 ? 'Healthy' : 'Needs Vet Care'}</span>
                    <UserCheck className="h-4 w-4" />
                  </button>
                </div>
              </div>

              {/* 120-Day Survival & Care Burn Area Chart */}
              <div className="rounded-2xl border border-[#E7DFD3] bg-white p-4">
                <div className="mb-1 flex items-center justify-between text-xs">
                  <span className="font-semibold text-[#1F1C18]">
                    120-Day Survival &amp; Cumulative Care Burn
                  </span>
                  <span className="font-mono-num text-[#5E564C]">
                    Est. {Math.round(animal.days_low)}–{Math.round(animal.days_high)}d
                  </span>
                </div>
                <SurvivalBurnChart
                  pStay30={animal.p_stay_gt_30}
                  petType={animal.Type}
                  currency={currency}
                  height={165}
                />
              </div>

              {/* Care Log */}
              <div className="rounded-2xl border border-[#E7DFD3] bg-white p-4">
                <div className="mb-2 flex items-center gap-1.5 text-xs font-semibold text-[#1F1C18]">
                  <ClipboardPlus className="h-4 w-4 text-[#D95D39]" /> Timestamped Care Log
                </div>
                <form onSubmit={handleAddNote} className="flex gap-2">
                  <input
                    type="text"
                    value={noteText}
                    onChange={(e) => setNoteText(e.target.value)}
                    placeholder="Log vet check, weigh-in, or foster update..."
                    className="flex-1 rounded-xl border border-[#E7DFD3] bg-[#FAF7F2] px-3 py-2 text-xs outline-none focus:border-[#D95D39]"
                  />
                  <button
                    type="submit"
                    disabled={saving || !noteText.trim()}
                    className="rounded-xl bg-[#1F1C18] px-3.5 py-2 text-xs font-semibold text-white disabled:opacity-45"
                  >
                    Log
                  </button>
                </form>

                <div className="mt-3 space-y-2">
                  {animal.notes.map((n, idx) => (
                    <div
                      key={`${n.ts}-${idx}`}
                      className="rounded-xl border border-[#EFE8DC] bg-[#FAF7F2] p-2.5 text-xs"
                    >
                      <div className="flex items-center justify-between text-[10px] text-[#5E564C]">
                        <strong className="text-[#1F1C18]">{n.author}</strong>
                        <span className="font-mono-num">{n.ts.slice(0, 16).replace('T', ' ')} UTC</span>
                      </div>
                      <p className="mt-1 text-[#1F1C18]">{n.text}</p>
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
