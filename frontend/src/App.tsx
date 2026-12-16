import { useEffect, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import {
  ArrowLeft,
  BarChart3,
  Camera,
  CheckCircle2,
  ClipboardCheck,
  Cpu,
  HeartHandshake,
  Kanban,
  LayoutDashboard,
  Menu,
  Moon,
  PawPrint,
  Search,
  Sun,
  X,
} from 'lucide-react';
import { fetchLedger, fetchOptions, formatMoney } from './api';
import { CommandCenter } from './components/CommandCenter';
import { CommandPalette } from './components/CommandPalette';
import { ModelEconomics } from './components/ModelEconomics';
import { AnimatedNumber } from './components/MotionPrimitives';
import { PublicLanding } from './components/PublicLanding';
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
  ThemeMode,
} from './types';

const NAV_GROUPS: {
  label: string;
  items: { id: AppTab; label: string; subtitle: string; icon: typeof LayoutDashboard }[];
}[] = [
  {
    label: 'Overview',
    items: [
      {
        id: 'command',
        label: 'Command Center',
        subtitle: 'Live shelter runway, cohorts & fundraising pulse',
        icon: LayoutDashboard,
      },
    ],
  },
  {
    label: 'Shelter Ops ERP',
    items: [
      {
        id: 'tracker',
        label: 'Animal Pipeline',
        subtitle: 'Lifecycle Kanban board, roster & vet checklists',
        icon: Kanban,
      },
      {
        id: 'intake',
        label: 'AI Smart Intake',
        subtitle: 'Multimodal scoring, TreeSHAP & anti-fraud gate',
        icon: ClipboardCheck,
      },
    ],
  },
  {
    label: 'Fundraising',
    items: [
      {
        id: 'runway',
        label: 'Sponsor Runway',
        subtitle: 'Calibrated wait-time micro-sponsorships',
        icon: HeartHandshake,
      },
      {
        id: 'twin',
        label: 'Rescue Twin Studio',
        subtitle: 'Visual doppelgänger match & keepsake card',
        icon: Camera,
      },
    ],
  },
  {
    label: 'Intelligence',
    items: [
      {
        id: 'economics',
        label: 'Analytics & Unit Econ',
        subtitle: 'Validation benchmarks, confounding & $0-API economics',
        icon: BarChart3,
      },
    ],
  },
];

function isPortalPath(): boolean {
  return window.location.pathname.startsWith('/portal');
}

export function App() {
  const [surface, setSurface] = useState<'public' | 'portal'>(() =>
    isPortalPath() ? 'portal' : 'public',
  );
  const [tab, setTab] = useState<AppTab>('command');
  const [currency, setCurrency] = useState<Currency>('MYR');
  const [theme, setTheme] = useState<ThemeMode>('light');
  const [mobileNavOpen, setMobileNavOpen] = useState(false);
  const [paletteOpen, setPaletteOpen] = useState(false);
  const [options, setOptions] = useState<OptionsResponse | null>(null);
  const [ledger, setLedger] = useState<LedgerSummary | null>(null);
  const [activePetId, setActivePetId] = useState<string | null>(null);
  const [activePresetMyr, setActivePresetMyr] = useState<number | null>(null);
  const [refreshKey, setRefreshKey] = useState(0);
  const [donationToast, setDonationToast] = useState<{
    petName: string;
    daysSheltered: number;
    amountMyr: number;
    rank?: number;
  } | null>(null);

  useEffect(() => {
    if (!donationToast) return;
    const t = window.setTimeout(() => setDonationToast(null), 6000);
    return () => window.clearTimeout(t);
  }, [donationToast]);

  const openSponsorModal = (petId: string, presetAmountMyr?: number | null) => {
    setActivePresetMyr(presetAmountMyr ?? null);
    setActivePetId(petId);
  };

  useEffect(() => {
    document.documentElement.setAttribute('data-theme', theme);
  }, [theme]);

  useEffect(() => {
    fetchOptions().then(setOptions).catch(() => {});
    fetchLedger().then((res) => setLedger(res.ledger)).catch(() => {});
  }, []);

  useEffect(() => {
    const onPop = () => {
      setSurface(isPortalPath() ? 'portal' : 'public');
    };
    window.addEventListener('popstate', onPop);
    return () => window.removeEventListener('popstate', onPop);
  }, []);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        if (surface === 'portal') setPaletteOpen((v) => !v);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [surface]);

  const goToPortal = (initialTab: AppTab = 'command') => {
    setTab(initialTab);
    setSurface('portal');
    if (!window.location.pathname.startsWith('/portal')) {
      window.history.pushState({}, '', '/portal');
    }
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const goToPublic = () => {
    setSurface('public');
    if (window.location.pathname !== '/') {
      window.history.pushState({}, '', '/');
    }
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleDonated = (receipt: DonationReceipt, nextLedger: LedgerSummary) => {
    setLedger(nextLedger);
    setRefreshKey((k) => k + 1);
    const daysMatch = receipt.items.join(' ').match(/\((\d+)\s+days/i);
    const totalImpact = receipt.total_impact_myr ?? receipt.amount_myr * 2;
    const daysSheltered = daysMatch
      ? Number(daysMatch[1])
      : Math.max(1, Math.round(totalImpact / (50 / 7)));
    setDonationToast({
      petName: receipt.pet_name,
      daysSheltered,
      amountMyr: receipt.amount_myr,
      rank: receipt.donor_rank,
    });
  };

  const handlePublished = () => {
    setRefreshKey((k) => k + 1);
  };

  const activeMeta =
    NAV_GROUPS.flatMap((g) => g.items).find((i) => i.id === tab) ?? NAV_GROUPS[0].items[0];
  const raisedDisplay = ledger
    ? currency === 'USD'
      ? ledger.total_myr / 4.3
      : ledger.total_myr
    : 420;

  const sidebarBody = (
    <div className="flex h-full flex-col justify-between p-4">
      <div>
        <div className="flex items-center gap-2.5 px-2 py-1.5">
          <div className="flex h-8 w-8 items-center justify-center rounded-xl bg-[#09090B] text-white shadow-xs dark:bg-white dark:text-[#09090B]">
            <PawPrint className="h-4 w-4 text-[#F95738]" />
          </div>
          <div>
            <div className="font-display text-sm font-bold leading-none">UntilHome ERP</div>
            <div className="mt-0.5 text-[10px]" style={{ color: 'var(--text-muted)' }}>
              Internal Shelter Console
            </div>
          </div>
        </div>

        <button
          type="button"
          onClick={goToPublic}
          className="studio-subtle mt-3 flex w-full items-center justify-center gap-1.5 rounded-xl py-2 text-xs font-semibold transition hover:border-[var(--border-strong)]"
        >
          <ArrowLeft className="h-3.5 w-3.5" /> Public Donor Site (/)
        </button>

        <div className="mt-5 space-y-4">
          {NAV_GROUPS.map((group) => (
            <div key={group.label}>
              <div
                className="mb-1.5 px-2.5 text-[10px] font-semibold uppercase tracking-wider"
                style={{ color: 'var(--text-muted)' }}
              >
                {group.label}
              </div>
              <div className="space-y-0.5">
                {group.items.map((item) => {
                  const Icon = item.icon;
                  const active = tab === item.id;
                  return (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => {
                        setTab(item.id);
                        setMobileNavOpen(false);
                      }}
                      className="relative flex w-full items-center gap-2.5 rounded-xl px-2.5 py-2 text-left text-xs font-medium transition"
                      style={{
                        color: active ? 'var(--text-primary)' : 'var(--text-muted)',
                      }}
                    >
                      {active && (
                        <motion.span
                          layoutId="sidebar-pill"
                          transition={{ type: 'spring', stiffness: 380, damping: 32 }}
                          className="studio-subtle absolute inset-0 rounded-xl shadow-2xs"
                        />
                      )}
                      <Icon
                        className={`relative z-10 h-4 w-4 ${
                          active ? 'text-[#10B981]' : 'opacity-75'
                        }`}
                      />
                      <span className="relative z-10 font-semibold">{item.label}</span>
                    </button>
                  );
                })}
              </div>
            </div>
          ))}
        </div>
      </div>

      <div className="space-y-3">
        <div className="studio-subtle rounded-xl p-3 text-[11px]">
          <div className="flex items-center justify-between font-semibold">
            <span className="inline-flex items-center gap-1.5">
              <Cpu className="h-3.5 w-3.5 text-[#10B981]" /> Pure CPU ONNX
            </span>
            <span className="h-2 w-2 rounded-full bg-[#10B981]" />
          </div>
          <div className="font-mono-num mt-1 text-[10px]" style={{ color: 'var(--text-muted)' }}>
            MobileNetV3 · 2.6 ms · $0 API
          </div>
        </div>
        <div className="px-2 text-[10px]" style={{ color: 'var(--text-muted)' }}>
          <a
            href="https://github.com/nsuderman/petfinder-ai-fur-good"
            target="_blank"
            rel="noreferrer"
            className="underline hover:opacity-80"
          >
            GitHub Repo
          </a>{' '}
          · Sandbox Checkout
        </div>
      </div>
    </div>
  );

  return (
    <>
      {surface === 'public' ? (
        <PublicLanding
          currency={currency}
          theme={theme}
          options={options}
          ledger={ledger}
          refreshKey={refreshKey}
          onChangeCurrency={setCurrency}
          onToggleTheme={() => setTheme((t) => (t === 'light' ? 'dark' : 'light'))}
          onSelectPet={openSponsorModal}
          onDonated={handleDonated}
          onVoteRecorded={() => setRefreshKey((k) => k + 1)}
          onEnterPortal={goToPortal}
        />
      ) : (
        <div className="bg-dot-grid flex min-h-screen">
          <aside
            className="sticky top-0 hidden h-screen w-[236px] shrink-0 border-r lg:block"
            style={{ backgroundColor: 'var(--bg-card)', borderColor: 'var(--border)' }}
          >
            {sidebarBody}
          </aside>

          <AnimatePresence>
            {mobileNavOpen && (
              <motion.div
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                exit={{ opacity: 0 }}
                onClick={() => setMobileNavOpen(false)}
                className="fixed inset-0 z-50 bg-black/50 lg:hidden"
              >
                <motion.aside
                  initial={{ x: '-100%' }}
                  animate={{ x: 0 }}
                  exit={{ x: '-100%' }}
                  transition={{ type: 'spring', stiffness: 340, damping: 32 }}
                  onClick={(e) => e.stopPropagation()}
                  className="relative h-full w-64 border-r"
                  style={{ backgroundColor: 'var(--bg-card)', borderColor: 'var(--border)' }}
                >
                  <button
                    type="button"
                    onClick={() => setMobileNavOpen(false)}
                    className="studio-subtle absolute right-3 top-3 rounded-lg p-1.5"
                  >
                    <X className="h-4 w-4" />
                  </button>
                  {sidebarBody}
                </motion.aside>
              </motion.div>
            )}
          </AnimatePresence>

          <div className="flex min-w-0 flex-1 flex-col">
            <header
              className="sticky top-0 z-30 flex h-14 items-center justify-between gap-3 border-b px-4 backdrop-blur-md sm:px-6"
              style={{ backgroundColor: 'var(--bg-card)', borderColor: 'var(--border)' }}
            >
              <div className="flex min-w-0 items-center gap-3">
                <button
                  type="button"
                  onClick={() => setMobileNavOpen(true)}
                  className="studio-subtle rounded-lg p-1.5 lg:hidden"
                  aria-label="Open menu"
                >
                  <Menu className="h-4 w-4" />
                </button>
                <div className="min-w-0">
                  <h1 className="truncate font-display text-sm font-semibold sm:text-base">
                    {activeMeta.label}
                  </h1>
                  <p
                    className="hidden truncate text-[11px] sm:block"
                    style={{ color: 'var(--text-muted)' }}
                  >
                    {activeMeta.subtitle}
                  </p>
                </div>
              </div>

              <button
                type="button"
                onClick={() => setPaletteOpen(true)}
                className="studio-subtle hidden items-center gap-2 rounded-xl px-3 py-1.5 text-xs transition hover:border-[var(--border-strong)] md:inline-flex"
                style={{ color: 'var(--text-muted)' }}
              >
                <Search className="h-3.5 w-3.5" />
                <span>Quick search pets or views...</span>
                <kbd
                  className="font-mono-num rounded border px-1.5 py-0.5 text-[10px]"
                  style={{ borderColor: 'var(--border)', backgroundColor: 'var(--bg-card)' }}
                >
                  ⌘K
                </kbd>
              </button>

              <div className="flex shrink-0 items-center gap-2">
                {ledger && (
                  <div className="studio-subtle hidden items-center gap-1.5 rounded-xl px-3 py-1.5 text-xs sm:inline-flex">
                    <span className="h-2 w-2 rounded-full bg-[#10B981]" />
                    <span style={{ color: 'var(--text-muted)' }}>Raised:</span>
                    <strong className="text-[#10B981]">
                      <AnimatedNumber
                        value={raisedDisplay}
                        decimals={2}
                        prefix={currency === 'USD' ? '$' : 'RM '}
                      />
                    </strong>
                  </div>
                )}

                <div className="studio-subtle inline-flex rounded-xl p-0.5 text-[11px] font-semibold">
                  {(['MYR', 'USD'] as Currency[]).map((c) => (
                    <button
                      key={c}
                      type="button"
                      onClick={() => setCurrency(c)}
                      className={`rounded-lg px-2 py-1 transition ${
                        currency === c ? 'bg-[var(--bg-card)] shadow-2xs' : 'opacity-65'
                      }`}
                    >
                      {c}
                    </button>
                  ))}
                </div>

                <button
                  type="button"
                  onClick={() => setTheme((t) => (t === 'light' ? 'dark' : 'light'))}
                  className="studio-subtle rounded-xl p-2 transition hover:border-[var(--border-strong)]"
                  aria-label="Toggle Light/Dark theme"
                  title="Toggle Light / Dark theme"
                >
                  {theme === 'light' ? (
                    <Moon className="h-3.5 w-3.5" />
                  ) : (
                    <Sun className="h-3.5 w-3.5" />
                  )}
                </button>
              </div>
            </header>

            <main className="mx-auto w-full max-w-[1340px] flex-1 px-4 py-6 sm:px-6">
              <AnimatePresence mode="wait">
                <motion.div
                  key={tab}
                  initial={{ opacity: 0, y: 6 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: -4 }}
                  transition={{ duration: 0.14, ease: 'easeOut' }}
                >
                  {tab === 'command' && (
                    <CommandCenter
                      currency={currency}
                      ledger={ledger}
                      refreshKey={refreshKey}
                      onNavigate={setTab}
                      onSelectPet={(id) => openSponsorModal(id)}
                    />
                  )}
                  {tab === 'runway' && (
                    <SponsorRunway
                      currency={currency}
                      states={options?.states ?? []}
                      refreshKey={refreshKey}
                      onSelectPet={(id) => openSponsorModal(id)}
                    />
                  )}
                  {tab === 'twin' && (
                    <RescueTwinStudio
                      currency={currency}
                      onSponsorPet={(id) => openSponsorModal(id)}
                      onDonated={handleDonated}
                    />
                  )}
                  {tab === 'tracker' && (
                    <ShelterTracker
                      currency={currency}
                      refreshKey={refreshKey}
                      onSponsorPet={(id) => openSponsorModal(id)}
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
          </div>

          <CommandPalette
            open={paletteOpen}
            onClose={() => setPaletteOpen(false)}
            onNavigate={setTab}
            onSponsorPet={(id) => openSponsorModal(id)}
          />
        </div>
      )}

      <SponsorModal
        petId={activePetId}
        presetAmountMyr={activePresetMyr}
        currency={currency}
        onClose={() => {
          setActivePetId(null);
          setActivePresetMyr(null);
        }}
        onDonated={handleDonated}
        onViewLeaderboard={() => {
          if (surface !== 'public') {
            goToPublic();
            setTimeout(() => {
              document.getElementById('leaderboard')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
            }, 150);
          } else {
            document.getElementById('leaderboard')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
          }
        }}
      />

      <AnimatePresence>
        {donationToast && (
          <motion.div
            initial={{ opacity: 0, y: 16, scale: 0.96 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 12, scale: 0.96 }}
            className="studio-card fixed bottom-5 right-5 z-50 flex max-w-sm items-start gap-3 p-4 shadow-2xl ring-1 ring-[#10B981]/35"
          >
            <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-[#10B981]/15 text-[#10B981]">
              <CheckCircle2 className="h-4 w-4" />
            </span>
            <div className="min-w-0 flex-1 text-xs">
              <div className="font-semibold">
                You fed &amp; sheltered {donationToast.petName} for {donationToast.daysSheltered} days!
              </div>
              <div className="mt-0.5" style={{ color: 'var(--text-muted)' }}>
                {formatMoney(donationToast.amountMyr, currency)} pledge doubled
                {donationToast.rank ? ` · Rank #${donationToast.rank} on Leaderboard` : ''}
              </div>
            </div>
            <button
              type="button"
              onClick={() => setDonationToast(null)}
              className="rounded-lg p-1 opacity-60 transition hover:opacity-100"
              aria-label="Dismiss notification"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </motion.div>
        )}
      </AnimatePresence>
    </>
  );
}

export default App;
