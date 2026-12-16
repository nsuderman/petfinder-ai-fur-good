import { useEffect, useState } from 'react';
import { motion } from 'framer-motion';
import {
  Award,
  Check,
  ChevronDown,
  ChevronUp,
  CreditCard,
  Heart,
  HeartHandshake,
  Home,
  QrCode,
  ShieldCheck,
  Sparkles,
  Trophy,
  Utensils,
  X,
} from 'lucide-react';
import {
  RESCUE_SQUADS,
  createDonation,
  fetchPetDetail,
  formatAge,
  formatMoney,
} from '../api';
import type { Currency, DonationReceipt, LedgerSummary, PetDetailResponse } from '../types';
import { SurvivalBurnChart } from './MotionPrimitives';

interface SponsorModalProps {
  petId: string | null;
  presetAmountMyr?: number | null;
  currency: Currency;
  onClose: () => void;
  onDonated: (receipt: DonationReceipt, ledger: LedgerSummary) => void;
  onViewLeaderboard?: () => void;
}

export function SponsorModal({
  petId,
  presetAmountMyr = null,
  currency,
  onClose,
  onDonated,
  onViewLeaderboard,
}: SponsorModalProps) {
  const [detail, setDetail] = useState<PetDetailResponse | null>(null);
  const [loading, setLoading] = useState(false);
  const [selectedFoodMyr, setSelectedFoodMyr] = useState<number>(35);
  const [selectedGrants, setSelectedGrants] = useState<string[]>([]);
  const [showForecast, setShowForecast] = useState(false);
  const [donorName, setDonorName] = useState(() => {
    try {
      return window.localStorage.getItem('untilhome_donor_name') ?? '';
    } catch {
      return '';
    }
  });
  const [squad, setSquad] = useState(() => {
    try {
      return window.localStorage.getItem('untilhome_donor_squad') || RESCUE_SQUADS[0].name;
    } catch {
      return RESCUE_SQUADS[0].name;
    }
  });
  const [payMethod, setPayMethod] = useState<'duitnow_sandbox' | 'stripe_sandbox'>('duitnow_sandbox');
  const [submitting, setSubmitting] = useState(false);
  const [receipt, setReceipt] = useState<DonationReceipt | null>(null);
  const [fundedGrantsSnapshot, setFundedGrantsSnapshot] = useState<string[]>([]);
  const [beforePctSnapshot, setBeforePctSnapshot] = useState<number>(0);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!petId) {
      setDetail(null);
      setReceipt(null);
      setShowForecast(false);
      return;
    }
    setLoading(true);
    setReceipt(null);
    setError(null);
    setShowForecast(false);
    fetchPetDetail(petId)
      .then((d) => {
        setDetail(d);
        setSelectedGrants([]);
        if (presetAmountMyr && presetAmountMyr >= 10) {
          setSelectedFoodMyr(Math.round(presetAmountMyr));
        } else {
          setSelectedFoodMyr(d.Type === 'Cat' ? 35 : 50);
        }
      })
      .catch((e) => setError(e.message))
      .finally(() => setLoading(false));
  }, [petId, presetAmountMyr]);

  if (!petId) return null;

  const weeklyMyr = detail?.Type === 'Cat' ? 35 : 50;
  const dailyMyr = weeklyMyr / 7;
  const grantObjects =
    detail?.runway.medical_grants.filter((g) => selectedGrants.includes(g.id)) ?? [];
  const grantsMyr = grantObjects.reduce((s, g) => s + g.amount_myr, 0);
  const totalMyr = Math.max(10, selectedFoodMyr + grantsMyr);

  // Total 2x matched shelter impact translates directly into days of food + shelter
  const matchMyr = totalMyr;
  const doubledMyr = totalMyr + matchMyr;
  const impactDays = Math.max(1, Math.round(doubledMyr / dailyMyr));
  const impactMeals = Math.max(2, impactDays * 2);

  const budgetMyr = Math.max(detail?.runway.care_budget_myr ?? 100, 1);
  const currentRaisedMyr = detail?.raised_myr ?? 0;
  const remainingMyr = Math.max(0, budgetMyr - currentRaisedMyr);
  const finishGapMyr = Math.min(250, Math.max(10, Math.ceil(remainingMyr)));
  const currentPct = Math.min(100, Math.round((currentRaisedMyr / budgetMyr) * 100));

  const presetTiles: { label: string; amount: number; isGap?: boolean }[] = [
    { label: formatMoney(15, currency), amount: 15 },
    { label: formatMoney(35, currency), amount: 35 },
    { label: formatMoney(50, currency), amount: 50 },
    remainingMyr > 0 && remainingMyr <= 250
      ? { label: `Finish (${formatMoney(finishGapMyr, currency)})`, amount: finishGapMyr, isGap: true }
      : { label: formatMoney(100, currency), amount: 100 },
  ];

  // If custom preset from Quick Give isn't in the 4 tiles, ensure it stays visible cleanly
  if (
    presetAmountMyr &&
    presetAmountMyr >= 10 &&
    !presetTiles.some((t) => t.amount === Math.round(presetAmountMyr))
  ) {
    presetTiles[3] = {
      label: formatMoney(Math.round(presetAmountMyr), currency),
      amount: Math.round(presetAmountMyr),
      isGap: true,
    };
  }

  const toggleGrant = (id: string) => {
    setSelectedGrants((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id],
    );
  };

  const handleCheckout = async () => {
    if (!detail) return;
    setSubmitting(true);
    setError(null);
    const items: string[] = [
      `Food & Shelter (${impactDays} days · 2× matched)`,
      ...grantObjects.map((g) => g.label),
    ];
    const cleanName = donorName.trim() || 'Kind Pet Lover';
    try {
      window.localStorage.setItem('untilhome_donor_name', cleanName);
      window.localStorage.setItem('untilhome_donor_squad', squad);
    } catch {
      // ignore storage errors
    }

    setBeforePctSnapshot(currentPct);
    setFundedGrantsSnapshot(grantObjects.map((g) => g.label));

    try {
      const res = await createDonation({
        pet_id: detail.PetID,
        pet_name: detail.Name,
        flow_type: grantObjects.length > 0 && selectedFoodMyr === 0 ? 'medical_grant' : 'untilhome_runway',
        items,
        amount_myr: totalMyr,
        donor_name: cleanName,
        squad,
        payment_method: payMethod,
      });
      setReceipt(res.receipt);
      onDonated(res.receipt, res.ledger);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Checkout failed');
    } finally {
      setSubmitting(false);
    }
  };

  const receiptMatchMyr = receipt?.sponsor_match_myr ?? receipt?.amount_myr ?? 0;
  const receiptImpactMyr = receipt?.total_impact_myr ?? (receipt ? receipt.amount_myr + receiptMatchMyr : doubledMyr);
  const receiptDays = Math.max(1, Math.round(receiptImpactMyr / dailyMyr));
  const receiptMeals = Math.max(2, receiptDays * 2);
  const afterPct = receipt
    ? Math.min(100, Math.round((receipt.pet_raised_myr / budgetMyr) * 100))
    : currentPct;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/55 p-4 backdrop-blur-xs"
      onClick={onClose}
    >
      <motion.div
        initial={{ opacity: 0, scale: 0.96, y: 12 }}
        animate={{ opacity: 1, scale: 1, y: 0 }}
        transition={{ duration: 0.2, ease: [0.22, 1, 0.36, 1] }}
        onClick={(e) => e.stopPropagation()}
        className="studio-card relative max-h-[92vh] w-full max-w-lg overflow-y-auto shadow-2xl"
      >
        <button
          onClick={onClose}
          className="studio-subtle absolute right-4 top-4 z-10 rounded-full p-2 transition hover:border-[var(--border-strong)]"
          style={{ color: 'var(--text-muted)' }}
          aria-label="Close sponsor drawer"
        >
          <X className="h-4 w-4" />
        </button>

        {loading && (
          <div className="p-12 text-center text-sm" style={{ color: 'var(--text-muted)' }}>
            Preparing {presetAmountMyr ? 'your gift' : 'care options'}...
          </div>
        )}

        {error && (
          <div className="m-6 rounded-xl border border-red-300 bg-red-50 p-4 text-sm text-red-800">
            {error}
          </div>
        )}

        {/* IMMEDIATE POST-DONATION IMPACT SCREEN */}
        {detail && receipt && (
          <div className="p-6 text-center sm:p-8">
            <motion.div
              initial={{ scale: 0.78, opacity: 0 }}
              animate={{ scale: 1, opacity: 1 }}
              transition={{ type: 'spring', stiffness: 320, damping: 20 }}
              className="relative mx-auto w-fit"
            >
              <img
                src={`/api/pet-image/${detail.PetID}`}
                alt={detail.Name}
                className="h-24 w-24 rounded-2xl border-2 object-cover shadow-md"
                style={{ borderColor: 'var(--sage)' }}
              />
              <span
                className="absolute -bottom-2 -right-2 flex h-8 w-8 items-center justify-center rounded-full text-white shadow-sm ring-4 ring-[var(--bg-card)]"
                style={{ backgroundColor: 'var(--sage)' }}
              >
                <Check className="h-4 w-4 stroke-[3]" />
              </span>
            </motion.div>

            <motion.div
              initial={{ opacity: 0, y: 8 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ delay: 0.08 }}
              className="mt-5"
            >
              <div
                className="text-sage inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-[11px] font-bold"
                style={{ backgroundColor: 'var(--sage-soft)' }}
              >
                <Sparkles className="h-3.5 w-3.5" /> Gift Confirmed · 2× Sponsor Matched
              </div>

              <h3 className="mt-3 font-display text-2xl font-bold leading-snug sm:text-[1.65rem]">
                You fed and sheltered {detail.Name} for{' '}
                <span className="text-sage">{receiptDays} days</span>!
              </h3>

              {fundedGrantsSnapshot.length > 0 && (
                <p className="text-brand mt-1.5 text-xs font-medium">
                  + Included {fundedGrantsSnapshot.join(' & ')}
                </p>
              )}
            </motion.div>

            {/* 3 Clean Impact Cards */}
            <div className="mt-5 grid grid-cols-3 gap-2.5 text-left">
              <div className="studio-subtle rounded-2xl p-3">
                <Home className="text-sage h-4 w-4" />
                <div className="font-mono-num mt-2 text-lg font-bold leading-none">
                  {receiptDays} Days
                </div>
                <div className="mt-1 text-[11px]" style={{ color: 'var(--text-muted)' }}>
                  Food &amp; Shelter
                </div>
              </div>
              <div className="studio-subtle rounded-2xl p-3">
                <Utensils className="text-brand h-4 w-4" />
                <div className="font-mono-num mt-2 text-lg font-bold leading-none">
                  {receiptMeals} Meals
                </div>
                <div className="mt-1 text-[11px]" style={{ color: 'var(--text-muted)' }}>
                  Warm Bowls
                </div>
              </div>
              <div className="studio-subtle rounded-2xl p-3">
                <Trophy className="text-brand h-4 w-4" />
                <div className="font-mono-num mt-2 text-lg font-bold leading-none">
                  Rank #{receipt.donor_rank ?? 1}
                </div>
                <div className="mt-1 flex items-center gap-1 truncate text-[11px]" style={{ color: 'var(--text-muted)' }}>
                  <Award className="text-brand h-3 w-3 shrink-0" />
                  <span className="truncate">{receipt.badge?.title ?? 'Supporter'}</span>
                </div>
              </div>
            </div>

            {/* Animated Runway Progress */}
            <div className="studio-subtle mt-4 rounded-2xl p-4 text-left">
              <div className="flex items-center justify-between text-xs">
                <span className="font-semibold">
                  {afterPct >= 100
                    ? `${detail.Name} is 100% funded!`
                    : `${detail.Name} is now ${afterPct}% funded`}
                </span>
                <span className="text-sage font-mono-num font-semibold">
                  {formatMoney(receipt.pet_raised_myr, currency)} / {formatMoney(budgetMyr, currency)}
                </span>
              </div>
              <div className="mt-2 h-2.5 w-full overflow-hidden rounded-full bg-[var(--bg-card)]">
                <motion.div
                  initial={{ width: `${Math.max(4, beforePctSnapshot)}%` }}
                  animate={{ width: `${Math.max(6, afterPct)}%` }}
                  transition={{ duration: 0.7, ease: [0.22, 1, 0.36, 1] }}
                  className="h-full rounded-full"
                  style={{ backgroundColor: afterPct >= 100 ? 'var(--sage)' : 'var(--brand)' }}
                />
              </div>
              <div
                className="mt-2.5 flex flex-wrap items-center justify-between gap-2 text-[11px]"
                style={{ color: 'var(--text-muted)' }}
              >
                <span>
                  {formatMoney(receipt.amount_myr, currency)} gift +{' '}
                  {formatMoney(receiptMatchMyr, currency)} 2× match
                </span>
                <span className="font-mono-num">
                  Receipt #{receipt.receipt_id} · Sandbox
                </span>
              </div>
            </div>

            {/* Clean Action Buttons */}
            <div className="mt-5 grid gap-2.5 sm:grid-cols-2">
              <button
                type="button"
                onClick={() => {
                  onClose();
                  if (onViewLeaderboard) {
                    setTimeout(onViewLeaderboard, 120);
                  }
                }}
                className="btn-ink inline-flex items-center justify-center gap-1.5 rounded-xl py-3 text-xs font-semibold transition hover:opacity-90"
              >
                <Trophy className="text-brand h-3.5 w-3.5" />
                View My Spot on Leaderboard
              </button>
              <button
                type="button"
                onClick={onClose}
                className="studio-subtle rounded-xl py-3 text-xs font-semibold transition hover:border-[var(--border-strong)]"
              >
                Keep Helping Pets
              </button>
            </div>
          </div>
        )}

        {/* CLEAN PRE-CHECKOUT VIEW */}
        {detail && !receipt && (
          <div className="space-y-4 p-6">
            {/* Compact Pet Header */}
            <div className="flex items-center gap-3.5 pr-8">
              <img
                src={`/api/pet-image/${detail.PetID}`}
                alt={detail.Name}
                className="h-16 w-16 shrink-0 rounded-2xl border object-cover"
                style={{ borderColor: 'var(--border)' }}
              />
              <div className="min-w-0 flex-1">
                <h3 className="truncate font-display text-xl font-bold">{detail.Name}</h3>
                <p className="truncate text-xs" style={{ color: 'var(--text-muted)' }}>
                  {detail.Type} · {detail.BreedName} · {formatAge(detail.Age)} · {detail.StateName}
                </p>
                <div className="mt-2 flex items-center gap-2.5">
                  <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-[var(--bg-subtle)]">
                    <div
                      className="h-full rounded-full"
                      style={{ width: `${Math.max(5, currentPct)}%`, backgroundColor: 'var(--sage)' }}
                    />
                  </div>
                  <span className="text-sage font-mono-num shrink-0 text-[11px] font-semibold">
                    {currentPct}% funded
                  </span>
                </div>
              </div>
            </div>

            {/* Live Impact Preview Banner */}
            <div
              className="rounded-2xl border px-4 py-3 text-xs leading-relaxed"
              style={{ borderColor: 'var(--sage)', backgroundColor: 'var(--sage-soft)' }}
            >
              <div className="text-sage flex items-center gap-1.5 font-bold">
                <Home className="h-3.5 w-3.5" />
                Feeds &amp; shelters {detail.Name} for {impactDays} days ({impactMeals} warm meals)
              </div>
              <div className="mt-0.5" style={{ color: 'var(--text-muted)' }}>
                Your <strong style={{ color: 'var(--text-primary)' }}>{formatMoney(totalMyr, currency)}</strong>{' '}
                doubles to{' '}
                <strong className="text-sage">{formatMoney(doubledMyr, currency)}</strong>{' '}
                with 2× corporate sponsor match.
              </div>
            </div>

            {/* 4 Clean Amount Tiles */}
            <div>
              <div className="mb-2 flex items-center justify-between text-xs font-semibold">
                <span>Choose Gift Amount</span>
                <span className="text-[11px] font-normal" style={{ color: 'var(--text-muted)' }}>
                  2× matched impact shown
                </span>
              </div>
              <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                {presetTiles.map((tile) => {
                  const active = selectedFoodMyr === tile.amount;
                  const tileDays = Math.max(1, Math.round((tile.amount * 2) / dailyMyr));
                  return (
                    <button
                      key={`${tile.amount}-${tile.label}`}
                      type="button"
                      onClick={() => setSelectedFoodMyr(tile.amount)}
                      className="rounded-xl border px-2.5 py-2.5 text-center transition"
                      style={
                        active
                          ? {
                              borderColor: 'var(--brand)',
                              backgroundColor: 'var(--brand-soft)',
                            }
                          : {
                              borderColor: 'var(--border)',
                              backgroundColor: 'var(--bg-subtle)',
                            }
                      }
                    >
                      <div
                        className="font-mono-num text-xs font-bold"
                        style={{ color: active ? 'var(--brand)' : 'var(--text-primary)' }}
                      >
                        {tile.label}
                      </div>
                      <div className="mt-0.5 text-[10px]" style={{ color: 'var(--text-muted)' }}>
                        {tileDays} days care
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Compact Optional Medical Add-on Chips */}
            {detail.runway.medical_grants.length > 0 && (
              <div>
                <div className="mb-1.5 text-xs font-semibold">
                  Optional Vet Care Boosts
                </div>
                <div className="flex flex-wrap gap-2">
                  {detail.runway.medical_grants.map((g) => {
                    const active = selectedGrants.includes(g.id);
                    return (
                      <button
                        key={g.id}
                        type="button"
                        onClick={() => toggleGrant(g.id)}
                        className="inline-flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-[11px] font-semibold transition"
                        style={
                          active
                            ? {
                                borderColor: 'var(--sage)',
                                backgroundColor: 'var(--sage-soft)',
                                color: 'var(--sage)',
                              }
                            : {
                                borderColor: 'var(--border)',
                                backgroundColor: 'var(--bg-subtle)',
                                color: 'var(--text-muted)',
                              }
                        }
                      >
                        {active ? <Check className="h-3 w-3" /> : <Heart className="h-3 w-3" />}
                        <span>{g.label}</span>
                        <span className="font-mono-num">+{formatMoney(g.amount_myr, currency)}</span>
                      </button>
                    );
                  })}
                </div>
              </div>
            )}

            {/* Minimal Donor & Method Row */}
            <div className="grid gap-2.5 sm:grid-cols-2">
              <div>
                <label className="mb-1 block text-[11px] font-medium" style={{ color: 'var(--text-muted)' }}>
                  Your Name (for Leaderboard)
                </label>
                <input
                  type="text"
                  value={donorName}
                  onChange={(e) => setDonorName(e.target.value)}
                  placeholder="Kind Pet Lover"
                  className="studio-subtle w-full rounded-xl px-3 py-2 text-xs outline-none focus:border-[var(--sage)]"
                />
              </div>
              <div>
                <label className="mb-1 block text-[11px] font-medium" style={{ color: 'var(--text-muted)' }}>
                  Rescue Squad
                </label>
                <select
                  value={squad}
                  onChange={(e) => setSquad(e.target.value)}
                  className="studio-subtle w-full rounded-xl px-2.5 py-2 text-xs outline-none focus:border-[var(--sage)]"
                >
                  {RESCUE_SQUADS.map((sq) => (
                    <option key={sq.name} value={sq.name}>
                      {sq.name}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div className="flex items-center justify-between gap-2 text-xs">
              <span style={{ color: 'var(--text-muted)' }}>Sandbox method</span>
              <div className="inline-flex rounded-xl border p-0.5" style={{ borderColor: 'var(--border)', backgroundColor: 'var(--bg-subtle)' }}>
                <button
                  type="button"
                  onClick={() => setPayMethod('duitnow_sandbox')}
                  className="inline-flex items-center gap-1 rounded-lg px-2.5 py-1 text-[11px] font-semibold transition"
                  style={
                    payMethod === 'duitnow_sandbox'
                      ? { backgroundColor: 'var(--bg-card)', color: 'var(--brand)' }
                      : { color: 'var(--text-muted)' }
                  }
                >
                  <QrCode className="h-3 w-3" /> DuitNow
                </button>
                <button
                  type="button"
                  onClick={() => setPayMethod('stripe_sandbox')}
                  className="inline-flex items-center gap-1 rounded-lg px-2.5 py-1 text-[11px] font-semibold transition"
                  style={
                    payMethod === 'stripe_sandbox'
                      ? { backgroundColor: 'var(--bg-card)', color: 'var(--brand)' }
                      : { color: 'var(--text-muted)' }
                  }
                >
                  <CreditCard className="h-3 w-3" /> Card
                </button>
              </div>
            </div>

            <button
              type="button"
              disabled={submitting}
              onClick={handleCheckout}
              className="btn-brand flex w-full items-center justify-center gap-2 rounded-xl py-3.5 text-sm font-bold shadow-sm transition disabled:opacity-60"
            >
              <HeartHandshake className="h-4 w-4" />
              {submitting
                ? 'Sending Support...'
                : `Feed & Shelter ${detail.Name} for ${impactDays} Days · ${formatMoney(totalMyr, currency)}`}
            </button>

            <div className="flex items-center justify-between text-[11px]" style={{ color: 'var(--text-muted)' }}>
              <span className="inline-flex items-center gap-1">
                <ShieldCheck className="text-sage h-3.5 w-3.5" /> Sandbox · Zero real charge
              </span>
              <button
                type="button"
                onClick={() => setShowForecast((v) => !v)}
                className="inline-flex items-center gap-1 font-medium hover:underline"
              >
                {showForecast ? 'Hide care forecast' : 'Show 120-day care forecast'}
                {showForecast ? <ChevronUp className="h-3 w-3" /> : <ChevronDown className="h-3 w-3" />}
              </button>
            </div>

            {showForecast && (
              <div className="studio-subtle rounded-xl p-3.5">
                <div className="mb-1 flex items-center justify-between text-[11px] font-semibold">
                  <span>120-Day Shelter Wait Forecast &amp; Est. Care Cost</span>
                  <span className="font-mono-num" style={{ color: 'var(--text-muted)' }}>
                    ~{detail.runway.expected_days} days
                  </span>
                </div>
                <div className="mb-2 flex flex-wrap items-center gap-3 text-[10px]" style={{ color: 'var(--text-muted)' }}>
                  <span className="inline-flex items-center gap-1">
                    <span className="h-2 w-2 rounded-full" style={{ backgroundColor: 'var(--sage)' }} /> % Still Waiting for Adoption
                  </span>
                  <span className="inline-flex items-center gap-1">
                    <span className="h-2 w-2 rounded-full" style={{ backgroundColor: 'var(--brand)' }} /> Est. Cumulative Care Cost
                  </span>
                </div>
                <SurvivalBurnChart
                  pStay30={detail.runway.p_stay_gt_30}
                  petType={detail.Type}
                  currency={currency}
                  height={130}
                />
              </div>
            )}
          </div>
        )}
      </motion.div>
    </div>
  );
}
