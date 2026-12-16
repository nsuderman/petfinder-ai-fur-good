import { useEffect, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import {
  BarChart3,
  Camera,
  ClipboardCheck,
  HeartHandshake,
  Kanban,
  LayoutDashboard,
  Search,
  X,
} from 'lucide-react';
import { fetchShelterRoster, formatAge } from '../api';
import type { AppTab, ShelterAnimal } from '../types';

interface CommandPaletteProps {
  open: boolean;
  onClose: () => void;
  onNavigate: (tab: AppTab) => void;
  onSponsorPet: (petId: string) => void;
}

const NAV_COMMANDS: { id: AppTab; label: string; group: string; icon: typeof LayoutDashboard }[] = [
  { id: 'command', label: 'Command Center', group: 'Overview', icon: LayoutDashboard },
  { id: 'runway', label: 'Sponsor Runway', group: 'Fundraising', icon: HeartHandshake },
  { id: 'twin', label: 'Rescue Twin Studio', group: 'Fundraising', icon: Camera },
  { id: 'tracker', label: 'Animal Pipeline (Kanban + Table)', group: 'Shelter ERP', icon: Kanban },
  { id: 'intake', label: 'AI Smart Intake Studio', group: 'Shelter ERP', icon: ClipboardCheck },
  { id: 'economics', label: 'Analytics & Unit Economics', group: 'Intelligence', icon: BarChart3 },
];

export function CommandPalette({
  open,
  onClose,
  onNavigate,
  onSponsorPet,
}: CommandPaletteProps) {
  const [query, setQuery] = useState('');
  const [animals, setAnimals] = useState<ShelterAnimal[]>([]);

  useEffect(() => {
    if (!open) return;
    setQuery('');
    fetchShelterRoster()
      .then((res) => setAnimals(res.items))
      .catch(() => {});
  }, [open]);

  const q = query.trim().toLowerCase();
  const filteredNav = NAV_COMMANDS.filter(
    (c) => !q || `${c.label} ${c.group}`.toLowerCase().includes(q),
  );
  const filteredAnimals = animals
    .filter(
      (a) =>
        !q ||
        `${a.Name} ${a.BreedName} ${a.StateName} ${a.kennel_zone} ${a.PetID}`
          .toLowerCase()
          .includes(q),
    )
    .slice(0, 5);

  return (
    <AnimatePresence>
      {open && (
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          onClick={onClose}
          className="fixed inset-0 z-50 flex items-start justify-center bg-black/50 p-4 pt-[12vh] backdrop-blur-xs"
        >
          <motion.div
            initial={{ opacity: 0, scale: 0.96, y: -8 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.97, y: -6 }}
            transition={{ duration: 0.15 }}
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-xl overflow-hidden rounded-2xl border shadow-2xl"
            style={{
              backgroundColor: 'var(--bg-card)',
              borderColor: 'var(--border-strong)',
            }}
          >
            <div
              className="flex items-center gap-3 border-b px-4 py-3"
              style={{ borderColor: 'var(--border)' }}
            >
              <Search className="h-4 w-4 shrink-0" style={{ color: 'var(--text-muted)' }} />
              <input
                autoFocus
                type="text"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Jump to view or search tracked shelter animals..."
                className="flex-1 bg-transparent text-sm outline-none"
                style={{ color: 'var(--text-primary)' }}
              />
              <button
                type="button"
                onClick={onClose}
                className="rounded-lg border p-1"
                style={{ borderColor: 'var(--border)', color: 'var(--text-muted)' }}
              >
                <X className="h-3.5 w-3.5" />
              </button>
            </div>

            <div className="max-h-[60vh] overflow-y-auto p-2">
              {filteredNav.length > 0 && (
                <div className="mb-2">
                  <div
                    className="px-2.5 py-1 text-[10px] font-semibold uppercase tracking-wider"
                    style={{ color: 'var(--text-muted)' }}
                  >
                    Views
                  </div>
                  {filteredNav.map((nav) => {
                    const Icon = nav.icon;
                    return (
                      <button
                        key={nav.id}
                        type="button"
                        onClick={() => {
                          onNavigate(nav.id);
                          onClose();
                        }}
                        className="flex w-full items-center justify-between rounded-xl px-3 py-2 text-left text-xs transition hover:bg-[var(--bg-subtle)]"
                      >
                        <span className="flex items-center gap-2.5 font-medium">
                          <Icon className="h-4 w-4 text-[#10B981]" />
                          {nav.label}
                        </span>
                        <span className="text-[10px]" style={{ color: 'var(--text-muted)' }}>
                          {nav.group}
                        </span>
                      </button>
                    );
                  })}
                </div>
              )}

              {filteredAnimals.length > 0 && (
                <div>
                  <div
                    className="px-2.5 py-1 text-[10px] font-semibold uppercase tracking-wider"
                    style={{ color: 'var(--text-muted)' }}
                  >
                    Tracked Shelter Roster
                  </div>
                  {filteredAnimals.map((pet) => (
                    <div
                      key={pet.PetID}
                      className="flex items-center justify-between rounded-xl px-3 py-2 text-xs hover:bg-[var(--bg-subtle)]"
                    >
                      <button
                        type="button"
                        onClick={() => {
                          onNavigate('tracker');
                          onClose();
                        }}
                        className="flex flex-1 items-center gap-2.5 text-left"
                      >
                        <img
                          src={`/api/pet-image/${pet.PetID}`}
                          alt={pet.Name}
                          className="h-8 w-8 rounded-lg object-cover"
                        />
                        <div>
                          <div className="font-semibold">{pet.Name}</div>
                          <div className="text-[11px]" style={{ color: 'var(--text-muted)' }}>
                            {pet.Type} · {formatAge(pet.Age)} · {pet.kennel_zone} ·{' '}
                            <span className="capitalize">{pet.stage}</span>
                          </div>
                        </div>
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          onSponsorPet(pet.PetID);
                          onClose();
                        }}
                        className="rounded-lg bg-[#F95738] px-2.5 py-1 text-[11px] font-semibold text-white"
                      >
                        Sponsor
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
