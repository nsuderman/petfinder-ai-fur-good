import { useEffect, useState } from 'react';
import { BarChart3, Camera, ClipboardCheck, HeartHandshake, PawPrint } from 'lucide-react';
import { fetchLedger, fetchOptions, formatMoney } from './api';
import { ModelEconomics } from './components/ModelEconomics';
import { RescueTwinStudio } from './components/RescueTwinStudio';
import { RescuerIntake } from './components/RescuerIntake';
import { SponsorModal } from './components/SponsorModal';
import { SponsorRunway } from './components/SponsorRunway';
import type { AppTab, Currency, DonationReceipt, LedgerSummary, OptionsResponse } from './types';

export function App() {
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

  const handleDonated = (_receipt: DonationReceipt, nextLedger: LedgerSummary) => {
    setLedger(nextLedger);
    setRefreshKey((k) => k + 1);
  };

  const handlePublished = () => {
    setRefreshKey((k) => k + 1);
  };

  const navItems: { id: AppTab; label: string; icon: typeof HeartHandshake }[] = [
    { id: 'runway', label: 'Sponsor Runway', icon: HeartHandshake },
    { id: 'twin', label: 'Rescue Twin Studio', icon: Camera },
    { id: 'intake', label: 'Rescuer Intake', icon: ClipboardCheck },
    { id: 'economics', label: 'Model & Economics', icon: BarChart3 },
  ];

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
                PetFinder.my AI Fur Good · Pure CPU ONNX + LightGBM
              </div>
            </div>
          </div>

          <nav className="order-3 flex w-full gap-1 overflow-x-auto pb-1 lg:order-2 lg:w-auto lg:pb-0">
            {navItems.map((item) => {
              const Icon = item.icon;
              const active = tab === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setTab(item.id)}
                  className={`inline-flex shrink-0 items-center gap-1.5 rounded-xl px-3.5 py-2 text-xs font-semibold transition ${
                    active
                      ? 'bg-[#1F1C18] text-white'
                      : 'text-[#5E564C] hover:bg-white hover:text-[#1F1C18]'
                  }`}
                >
                  <Icon className="h-3.5 w-3.5" />
                  {item.label}
                </button>
              );
            })}
          </nav>

          <div className="order-2 flex items-center gap-2 lg:order-3">
            {ledger && (
              <div className="hidden items-center gap-1.5 rounded-xl border border-[#E7DFD3] bg-white px-3 py-1.5 text-xs sm:inline-flex">
                <span className="h-2 w-2 rounded-full bg-[#1F6F5C]" />
                <span className="text-[#5E564C]">Simulated Raised:</span>
                <strong className="font-mono-num text-[#1F6F5C]">
                  {formatMoney(ledger.total_myr, currency)}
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
        {tab === 'intake' && (
          <RescuerIntake
            currency={currency}
            options={options}
            onPublished={handlePublished}
          />
        )}
        {tab === 'economics' && <ModelEconomics currency={currency} ledger={ledger} />}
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
