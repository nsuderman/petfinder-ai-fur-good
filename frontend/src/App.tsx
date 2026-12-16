import { useEffect, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import {
  BarChart3,
  Building2,
  Camera,
  ClipboardCheck,
  HeartHandshake,
  Kanban,
  PawPrint,
} from 'lucide-react';
import { fetchLedger, fetchOptions } from './api';
import { ModelEconomics } from './components/ModelEconomics';
import { AnimatedNumber } from './components/MotionPrimitives';
import { RescueTwinStudio } from './components/RescueTwinStudio';
import { RescuerIntake } from './components/RescuerIntake';
import { ShelterTracker } from './components/ShelterTracker';
import { SponsorModal } from './components/SponsorModal';
import { SponsorRunway } from './components/SponsorRunway';
import type {
  AppTab,
  Currency,
  DonationReceipt,
  LedgerSummary,
  OptionsResponse,
  WorkspaceMode,
} from './types';

export function App() {
  const [workspace, setWorkspace] = useState<WorkspaceMode>('donor');
  const [tab, setTab] = useState<AppTab>('runway');
  const [currency, setCurrency] = useState<Currency>('MYR');
  const [options, setOptions] = useState<OptionsResponse | null>(null);
  const [ledger, setLedger] = useState<LedgerSummary | null>(null);
  const [activePetId, setActivePetId] = useState<string | null>(null);
  const [refreshKey, setRefreshKey] = useState(0);

  useEffect(() => {
    fetchOptions().then(setOptions).catch(() => {});
    fetchLedger().then((res) => setLedger(res.ledger)).catch(() => {});
  }, []);

  const switchWorkspace = (ws: WorkspaceMode) => {
    setWorkspace(ws);
    if (ws === 'donor' && tab !== 'runway' && tab !== 'twin') setTab('runway');
    if (ws === 'erp' && tab !== 'tracker' && tab !== 'intake' && tab !== 'economics') {
      setTab('tracker');
    }
  };

  const handleDonated = (_receipt: DonationReceipt, nextLedger: LedgerSummary) => {
    setLedger(nextLedger);
    setRefreshKey((k) => k + 1);
  };

  const handlePublished = () => {
    setRefreshKey((k) => k + 1);
  };

  const donorTabs: { id: AppTab; label: string; icon: typeof HeartHandshake }[] = [
    { id: 'runway', label: 'Sponsor Runway', icon: HeartHandshake },
    { id: 'twin', label: 'Rescue Twin Studio', icon: Camera },
  ];

  const erpTabs: { id: AppTab; label: string; icon: typeof Kanban }[] = [
    { id: 'tracker', label: 'Animal Tracker', icon: Kanban },
    { id: 'intake', label: 'Smart Intake Studio', icon: ClipboardCheck },
    { id: 'economics', label: 'Ops Analytics & Economics', icon: BarChart3 },
  ];

  const visibleTabs = workspace === 'donor' ? donorTabs : erpTabs;
  const raisedDisplay = ledger
    ? currency === 'USD'
      ? ledger.total_myr / 4.3
      : ledger.total_myr
    : 420;

  return (
    <div className="min-h-screen bg-[#FAF7F2] text-[#1F1C18]">
      <header className="sticky top-0 z-30 border-b border-[#E7DFD3] bg-[#FAF7F2]/92 backdrop-blur-md">
        <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-3 px-4 py-3 sm:px-6">
          <div className="flex items-center gap-2.5">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-[#D95D39] text-white shadow-xs">
              <PawPrint className="h-5 w-5" />
            </div>
            <div>
              <div className="font-display text-lg font-semibold leading-none text-[#1F1C18]">
                UntilHome <span className="text-[#5E564C]">+</span> Rescue Twin
              </div>
              <div className="mt-0.5 text-[11px] text-[#5E564C]">
                PetFinder.my AI Fur Good · Shelter ERP &amp; Fundraising
              </div>
            </div>
          </div>

          {/* Dual-Workspace Mode Switcher */}
          <div className="order-3 flex w-full flex-wrap items-center justify-between gap-2 border-t border-[#EFE8DC] pt-2 lg:order-2 lg:w-auto lg:border-t-0 lg:pt-0">
            <div className="inline-flex rounded-xl border border-[#E7DFD3] bg-white p-0.5 text-xs font-semibold">
              <button
                type="button"
                onClick={() => switchWorkspace('donor')}
                className={`relative rounded-lg px-3 py-1.5 transition ${
                  workspace === 'donor' ? 'text-white' : 'text-[#5E564C] hover:text-[#1F1C18]'
                }`}
              >
                {workspace === 'donor' && (
                  <motion.span
                    layoutId="ws-pill"
                    transition={{ type: 'spring', stiffness: 360, damping: 30 }}
                    className="absolute inset-0 rounded-lg bg-[#D95D39]"
                  />
                )}
                <span className="relative z-10 inline-flex items-center gap-1.5">
                  <HeartHandshake className="h-3.5 w-3.5" /> Donor &amp; Twin Portal
                </span>
              </button>
              <button
                type="button"
                onClick={() => switchWorkspace('erp')}
                className={`relative rounded-lg px-3 py-1.5 transition ${
                  workspace === 'erp' ? 'text-white' : 'text-[#5E564C] hover:text-[#1F1C18]'
                }`}
              >
                {workspace === 'erp' && (
                  <motion.span
                    layoutId="ws-pill"
                    transition={{ type: 'spring', stiffness: 360, damping: 30 }}
                    className="absolute inset-0 rounded-lg bg-[#1F6F5C]"
                  />
                )}
                <span className="relative z-10 inline-flex items-center gap-1.5">
                  <Building2 className="h-3.5 w-3.5" /> Shelter Ops ERP
                </span>
              </button>
            </div>

            <nav className="flex gap-1 overflow-x-auto">
              {visibleTabs.map((item) => {
                const Icon = item.icon;
                const active = tab === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => setTab(item.id)}
                    className={`relative inline-flex shrink-0 items-center gap-1.5 rounded-xl px-3 py-1.5 text-xs font-semibold transition ${
                      active ? 'text-white' : 'text-[#5E564C] hover:bg-white hover:text-[#1F1C18]'
                    }`}
                  >
                    {active && (
                      <motion.span
                        layoutId="subtab-pill"
                        transition={{ type: 'spring', stiffness: 380, damping: 32 }}
                        className="absolute inset-0 rounded-xl bg-[#1F1C18]"
                      />
                    )}
                    <span className="relative z-10 inline-flex items-center gap-1.5">
                      <Icon className="h-3.5 w-3.5" />
                      {item.label}
                    </span>
                  </button>
                );
              })}
            </nav>
          </div>

          <div className="order-2 flex items-center gap-2 lg:order-3">
            {ledger && (
              <div className="hidden items-center gap-1.5 rounded-xl border border-[#E7DFD3] bg-white px-3 py-1.5 text-xs sm:inline-flex">
                <span className="h-2 w-2 rounded-full bg-[#1F6F5C]" />
                <span className="text-[#5E564C]">Simulated Raised:</span>
                <strong className="text-[#1F6F5C]">
                  <AnimatedNumber
                    value={raisedDisplay}
                    decimals={2}
                    prefix={currency === 'USD' ? '$' : 'RM '}
                  />
                </strong>
              </div>
            )}
            <div className="inline-flex rounded-xl border border-[#E7DFD3] bg-white p-0.5 text-xs font-semibold">
              {(['MYR', 'USD'] as Currency[]).map((c) => (
                <button
                  key={c}
                  type="button"
                  onClick={() => setCurrency(c)}
                  className={`rounded-lg px-2.5 py-1 transition ${
                    currency === c ? 'bg-[#1F1C18] text-white' : 'text-[#5E564C]'
                  }`}
                >
                  {c}
                </button>
              ))}
            </div>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-7xl px-4 py-6 sm:px-6 sm:py-8">
        <AnimatePresence mode="wait">
          <motion.div
            key={tab}
            initial={{ opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -6 }}
            transition={{ duration: 0.16, ease: 'easeOut' }}
          >
            {tab === 'runway' && (
              <SponsorRunway
                currency={currency}
                states={options?.states ?? []}
                refreshKey={refreshKey}
                onSelectPet={(id) => setActivePetId(id)}
              />
            )}
            {tab === 'twin' && (
              <RescueTwinStudio
                currency={currency}
                onSponsorPet={(id) => setActivePetId(id)}
                onDonated={handleDonated}
              />
            )}
            {tab === 'tracker' && (
              <ShelterTracker
                currency={currency}
                refreshKey={refreshKey}
                onSponsorPet={(id) => setActivePetId(id)}
                onGoToIntake={() => setTab('intake')}
              />
            )}
            {tab === 'intake' && (
              <RescuerIntake
                currency={currency}
                options={options}
                onPublished={handlePublished}
              />
            )}
            {tab === 'economics' && <ModelEconomics currency={currency} ledger={ledger} />}
          </motion.div>
        </AnimatePresence>
      </main>

      <footer className="border-t border-[#E7DFD3] bg-white/70 py-5 text-center text-xs text-[#5E564C]">
        Built on PetFinder.my starter datasets (no live scraping) · Simulated payment hooks for
        hackathon evaluation ·{' '}
        <a
          href="https://github.com/nsuderman/petfinder-ai-fur-good"
          target="_blank"
          rel="noreferrer"
          className="font-semibold text-[#1F1C18] underline"
        >
          GitHub Repository
        </a>
      </footer>

      <SponsorModal
        petId={activePetId}
        currency={currency}
        onClose={() => setActivePetId(null)}
        onDonated={handleDonated}
      />
    </div>
  );
}

export default App;
