import { useEffect, useState } from 'react';
import { motion } from 'framer-motion';
import {
  Award,
  CheckCircle2,
  CreditCard,
  HeartHandshake,
  QrCode,
  ShieldCheck,
  Sparkles,
  Trophy,
  X,
} from 'lucide-react';
import {
  RESCUE_SQUADS,
  createDonation,
  fetchPetDetail,
  formatAge,
  formatMoney,
  formatStayPct,
} from '../api';
import type { Currency, DonationReceipt, LedgerSummary, PetDetailResponse } from '../types';
import { SurvivalBurnChart } from './MotionPrimitives';

interface SponsorModalProps {
  petId: string | null;
  presetAmountMyr?: number | null;
  currency: Currency;
  onClose: () => void;
  onDonated: (receipt: DonationReceipt, ledger: LedgerSummary) => void;
}

export function SponsorModal({
  petId,
  presetAmountMyr = null,
  currency,
  onClose,
  onDonated,
}: SponsorModalProps) {
  const [detail, setDetail] = useState<PetDetailResponse | null>(null);
  const [loading, setLoading] = useState(false);
  const [careWeeks, setCareWeeks] = useState(2);
  const [selectedGrants, setSelectedGrants] = useState<string[]>([]);
  const [customQuickMyr, setCustomQuickMyr] = useState<number | null>(null);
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
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!petId) {
      setDetail(null);
      setReceipt(null);
      setCustomQuickMyr(null);
      return;
    }
    setLoading(true);
    setReceipt(null);
    setError(null);
    setCustomQuickMyr(presetAmountMyr && presetAmountMyr >= 10 ? presetAmountMyr : null);
    fetchPetDetail(petId)
      .then((d) => {
        setDetail(d);
        if (presetAmountMyr && presetAmountMyr >= 10) {
          setCareWeeks(0);
          setSelectedGrants([]);
        } else {
          setCareWeeks(d.runway.expected_days > 45 ? 2 : 1);
          setSelectedGrants(d.runway.medical_grants.slice(0, 1).map((g) => g.id));
        }
      })
      .catch((e) => setError(e.message))
      .finally(() => setLoading(false));
  }, [petId, presetAmountMyr]);

  if (!petId) return null;

  const weeklyMyr = detail?.Type === 'Cat' ? 35 : 50;
  const foodMyr = careWeeks * weeklyMyr;
  const grantObjects =
    detail?.runway.medical_grants.filter((g) => selectedGrants.includes(g.id)) ?? [];
  const grantsMyr = grantObjects.reduce((s, g) => s + g.amount_myr, 0);
  const itemizedMyr = foodMyr + grantsMyr;
  const totalMyr =
    customQuickMyr !== null && itemizedMyr === 0
      ? Math.max(10, customQuickMyr)
      : Math.max(10, itemizedMyr);

  const estMeals = Math.max(2, Math.round((totalMyr * 2) / 4.5));

  const toggleGrant = (id: string) => {
    setCustomQuickMyr(null);
    setSelectedGrants((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id],
    );
  };

  const handleCheckout = async () => {
    if (!detail) return;
    setSubmitting(true);
    setError(null);
    const items: string[] = [];
    if (customQuickMyr !== null && itemizedMyr === 0) {
      items.push(`Quick Care Boost (${formatMoney(totalMyr, currency)})`);
    } else {
      if (careWeeks > 0) items.push(`${careWeeks} Week${careWeeks > 1 ? 's' : ''} Food & Care`);
      for (const g of grantObjects) items.push(g.label);
    }
    const cleanName = donorName.trim() || 'Kind Pet Lover';
    try {
      window.localStorage.setItem('untilhome_donor_name', cleanName);
      window.localStorage.setItem('untilhome_donor_squad', squad);
    } catch {
      // ignore storage errors
    }

    try {
      const res = await createDonation({
        pet_id: detail.PetID,
        pet_name: detail.Name,
        flow_type: grantObjects.length > 0 && careWeeks === 0 ? 'medical_grant' : 'untilhome_runway',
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

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/55 p-4 backdrop-blur-xs">
      <motion.div
        initial={{ opacity: 0, scale: 0.96, y: 12 }}
        animate={{ opacity: 1, scale: 1, y: 0 }}
        transition={{ duration: 0.2, ease: [0.22, 1, 0.36, 1] }}
        className="studio-card relative max-h-[92vh] w-full max-w-2xl overflow-y-auto shadow-2xl"
      >
        <button
          onClick={onClose}
          className="studio-subtle absolute right-4 top-4 z-10 rounded-full p-2"
          style={{ color: 'var(--text-muted)' }}
          aria-label="Close sponsor drawer"
        >
          <X className="h-4 w-4" />
        </button>

        {loading && (
          <div className="p-10 text-center text-sm" style={{ color: 'var(--text-muted)' }}>
            Loading calibrated care runway...
          </div>
        )}

        {error && (
          <div className="m-6 rounded-xl border border-red-300 bg-red-50 p-4 text-sm text-red-800">
            {error}
          </div>
        )}

        {detail && receipt && (
          <div className="p-7">
            <div className="mb-4 flex flex-wrap items-center gap-2">
              <motion.div
                initial={{ scale: 0.88, opacity: 0 }}
                animate={{ scale: 1, opacity: 1 }}
                transition={{ type: 'spring', stiffness: 280, damping: 20 }}
                className="inline-flex items-center gap-2 rounded-full bg-[#10B981]/12 px-3 py-1 text-xs font-semibold text-[#10B981]"
              >
                <CheckCircle2 className="h-4 w-4" /> Sandbox Receipt · Zero Real Charge
              </motion.div>
              {receipt.badge && (
                <span className="inline-flex items-center gap-1.5 rounded-full bg-[#F59E0B]/15 px-3 py-1 text-xs font-bold text-[#D97706]">
                  <Award className="h-3.5 w-3.5" /> {receipt.badge.title} Unlocked
                </span>
              )}
            </div>
            <h3 className="font-display text-2xl font-semibold">
              Thank you for supporting {detail.Name}!
            </h3>
            <p className="mt-1 text-sm" style={{ color: 'var(--text-muted)' }}>
              Your simulated pledge is live on the community leaderboard
              {receipt.donor_rank ? (
                <>
                  {' '}at <strong style={{ color: 'var(--text-primary)' }}>Rank #{receipt.donor_rank}</strong>
                </>
              ) : null}
              {receipt.squad ? ` for ${receipt.squad}` : ''}.
            </p>
            <div className="studio-subtle mt-5 rounded-xl p-5">
              <div
                className="flex flex-wrap items-center justify-between gap-2 border-b pb-3"
                style={{ borderColor: 'var(--border)' }}
              >
                <span className="font-mono-num text-xs" style={{ color: 'var(--text-muted)' }}>
                  Receipt #{receipt.receipt_id}
                </span>
                <div className="text-right">
                  <div className="font-mono-num text-lg font-semibold text-[#10B981]">
                    {formatMoney(receipt.amount_myr, currency)}
                  </div>
                  {(receipt.sponsor_match_myr ?? 0) > 0 && (
                    <div className="font-mono-num text-[11px] font-semibold text-[#F95738]">
                      +{formatMoney(receipt.sponsor_match_myr ?? 0, currency)} 2× Match ={' '}
                      {formatMoney(receipt.total_impact_myr ?? receipt.amount_myr, currency)} impact
                    </div>
                  )}
                </div>
              </div>
              <ul className="mt-3 space-y-1.5 text-sm">
                {receipt.items.map((item) => (
                  <li key={item} className="flex items-center gap-2">
                    <span className="h-1.5 w-1.5 rounded-full bg-[#F95738]" />
                    {item}
                  </li>
                ))}
              </ul>
              {receipt.donor_rank && (
                <div className="mt-3 flex flex-wrap items-center justify-between gap-2 rounded-lg border border-[#F59E0B]/30 bg-[#F59E0B]/10 px-3 py-2 text-xs">
                  <span className="inline-flex items-center gap-1.5 font-semibold">
                    <Trophy className="h-3.5 w-3.5 text-[#D97706]" />
                    Leaderboard Standing: #{receipt.donor_rank} ({receipt.squad})
                  </span>
                  <span className="font-mono-num font-bold">
                    {formatMoney(receipt.donor_total_myr ?? receipt.amount_myr, currency)} cumulative
                  </span>
                </div>
              )}
              <div
                className="mt-3 rounded-lg p-3 text-xs"
                style={{ backgroundColor: 'var(--bg-card)', color: 'var(--text-muted)' }}
              >
                Total raised for {detail.Name}:{' '}
                <strong className="font-mono-num" style={{ color: 'var(--text-primary)' }}>
                  {formatMoney(receipt.pet_raised_myr, currency)}
                </strong>{' '}
                of {formatMoney(detail.runway.care_budget_myr, currency)} estimated runway.
              </div>
            </div>
            <button
              onClick={onClose}
              className="mt-6 w-full rounded-xl py-3 text-sm font-semibold transition hover:opacity-90"
              style={{ backgroundColor: 'var(--text-primary)', color: 'var(--bg-card)' }}
            >
              Return to Sponsor Runway
            </button>
          </div>
        )}

        {detail && !receipt && (
          <div className="p-6 sm:p-7">
            <div className="flex flex-col gap-4 sm:flex-row">
              <img
                src={`/api/pet-image/${detail.PetID}`}
                alt={detail.Name}
                className="h-28 w-28 shrink-0 rounded-xl border object-cover"
                style={{ borderColor: 'var(--border)' }}
              />
              <div className="min-w-0 flex-1 pr-8">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="rounded-full bg-[#F95738]/12 px-2.5 py-0.5 text-xs font-semibold text-[#F95738]">
                    {formatStayPct(detail.runway.p_stay_gt_30)} chance &gt;30d stay
                  </span>
                  <span className="font-mono-num text-xs" style={{ color: 'var(--text-muted)' }}>
                    Est. {Math.round(detail.runway.days_low)}–{Math.round(detail.runway.days_high)}d
                  </span>
                </div>
                <h3 className="mt-1.5 font-display text-2xl font-semibold">{detail.Name}</h3>
                <p className="text-xs" style={{ color: 'var(--text-muted)' }}>
                  {detail.Type} · {detail.BreedName} · {formatAge(detail.Age)} · {detail.StateName}
                </p>
                <p
                  className="mt-2 line-clamp-2 text-xs leading-relaxed"
                  style={{ color: 'var(--text-muted)' }}
                >
                  {detail.Description || 'Rescued animal awaiting a loving forever home.'}
                </p>
              </div>
            </div>

            <div className="studio-subtle mt-5 rounded-xl p-4">
              <div className="mb-1 flex items-center justify-between text-xs font-semibold">
                <span>120-Day Shelter Wait Forecast &amp; Est. Care Cost</span>
                <span className="font-mono-num" style={{ color: 'var(--text-muted)' }}>
                  Expected ~{detail.runway.expected_days} days
                </span>
              </div>
              <div className="mb-2 flex flex-wrap items-center gap-3 text-[11px]" style={{ color: 'var(--text-muted)' }}>
                <span className="inline-flex items-center gap-1.5">
                  <span className="h-2 w-2 rounded-full bg-[#10B981]" /> % Still Waiting for Adoption
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <span className="h-2 w-2 rounded-full bg-[#F95738]" /> Est. Cumulative Care Cost
                </span>
              </div>
              <SurvivalBurnChart
                pStay30={detail.runway.p_stay_gt_30}
                petType={detail.Type}
                currency={currency}
                height={145}
              />
            </div>

            <div className="studio-subtle mt-4 rounded-xl p-4">
              <div className="flex items-center justify-between">
                <div>
                  <div className="text-sm font-semibold">1. Food &amp; Shelter Care Runway</div>
                  <div className="text-xs" style={{ color: 'var(--text-muted)' }}>
                    {formatMoney(weeklyMyr, currency)} / week benchmark ({detail.Type})
                  </div>
                </div>
                <div className="flex items-center gap-1.5">
                  {[0, 1, 2, 4].map((w) => (
                    <button
                      key={w}
                      type="button"
                      onClick={() => {
                        setCustomQuickMyr(null);
                        setCareWeeks(w);
                      }}
                      className="rounded-lg border px-2.5 py-1 text-xs font-semibold transition"
                      style={
                        careWeeks === w && !(customQuickMyr !== null && itemizedMyr === 0)
                          ? {
                              backgroundColor: 'var(--text-primary)',
                              color: 'var(--bg-card)',
                              borderColor: 'var(--text-primary)',
                            }
                          : {
                              backgroundColor: 'var(--bg-card)',
                              color: 'var(--text-muted)',
                              borderColor: 'var(--border)',
                            }
                      }
                    >
                      {w === 0 ? 'Skip' : `${w}w`}
                    </button>
                  ))}
                </div>
              </div>

              {detail.runway.medical_grants.length > 0 && (
                <div className="mt-4 border-t pt-3" style={{ borderColor: 'var(--border)' }}>
                  <div className="mb-2 text-sm font-semibold">
                    2. Unmet Need-Based Medical Micro-Grants
                  </div>
                  <div className="space-y-2">
                    {detail.runway.medical_grants.map((g) => {
                      const active = selectedGrants.includes(g.id);
                      return (
                        <label
                          key={g.id}
                          className="flex cursor-pointer items-center justify-between rounded-xl border p-2.5 text-xs transition"
                          style={{
                            borderColor: active ? '#10B981' : 'var(--border)',
                            backgroundColor: active
                              ? 'rgba(16, 185, 129, 0.08)'
                              : 'var(--bg-card)',
                          }}
                        >
                          <div className="flex items-center gap-2.5">
                            <input
                              type="checkbox"
                              checked={active}
                              onChange={() => toggleGrant(g.id)}
                              className="h-4 w-4 accent-[#10B981]"
                            />
                            <div>
                              <div className="font-semibold">{g.label}</div>
                              <div className="text-[11px]" style={{ color: 'var(--text-muted)' }}>
                                {g.reason}
                              </div>
                            </div>
                          </div>
                          <span className="font-mono-num font-semibold">
                            +{formatMoney(g.amount_myr, currency)}
                          </span>
                        </label>
                      );
                    })}
                  </div>
                </div>
              )}
            </div>

            <div className="mt-4 grid gap-3 sm:grid-cols-3">
              <div>
                <label className="mb-1 block text-xs font-medium" style={{ color: 'var(--text-muted)' }}>
                  Leaderboard Name
                </label>
                <input
                  type="text"
                  value={donorName}
                  onChange={(e) => setDonorName(e.target.value)}
                  placeholder="Kind Pet Lover"
                  className="studio-subtle w-full rounded-xl px-3 py-2 text-xs outline-none focus:border-[#10B981]"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium" style={{ color: 'var(--text-muted)' }}>
                  Rescue Squad
                </label>
                <select
                  value={squad}
                  onChange={(e) => setSquad(e.target.value)}
                  className="studio-subtle w-full rounded-xl px-2.5 py-2 text-xs outline-none focus:border-[#10B981]"
                >
                  {RESCUE_SQUADS.map((sq) => (
                    <option key={sq.name} value={sq.name}>
                      {sq.name}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium" style={{ color: 'var(--text-muted)' }}>
                  Sandbox Hook
                </label>
                <div className="grid grid-cols-2 gap-1.5">
                  <button
                    type="button"
                    onClick={() => setPayMethod('duitnow_sandbox')}
                    className="flex items-center justify-center gap-1 rounded-xl border py-2 text-xs font-semibold"
                    style={
                      payMethod === 'duitnow_sandbox'
                        ? { borderColor: '#F95738', color: '#F95738', backgroundColor: 'rgba(249,87,56,0.08)' }
                        : { borderColor: 'var(--border)', color: 'var(--text-muted)' }
                    }
                  >
                    <QrCode className="h-3.5 w-3.5" /> DuitNow
                  </button>
                  <button
                    type="button"
                    onClick={() => setPayMethod('stripe_sandbox')}
                    className="flex items-center justify-center gap-1 rounded-xl border py-2 text-xs font-semibold"
                    style={
                      payMethod === 'stripe_sandbox'
                        ? { borderColor: '#F95738', color: '#F95738', backgroundColor: 'rgba(249,87,56,0.08)' }
                        : { borderColor: 'var(--border)', color: 'var(--text-muted)' }
                    }
                  >
                    <CreditCard className="h-3.5 w-3.5" /> Card
                  </button>
                </div>
              </div>
            </div>

            <div className="mt-4 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[#10B981]/30 bg-[#10B981]/10 px-3.5 py-2.5 text-xs">
              <span className="inline-flex items-center gap-1.5 font-semibold text-[#10B981]">
                <Sparkles className="h-3.5 w-3.5" /> 2× Sponsor Match Active
              </span>
              <span>
                Your <strong>{formatMoney(totalMyr, currency)}</strong> +{' '}
                <strong>{formatMoney(totalMyr, currency)} Match</strong> ={' '}
                <strong className="font-mono-num text-[#10B981]">
                  {formatMoney(totalMyr * 2, currency)}
                </strong>{' '}
                (~{estMeals} bowls)
              </span>
            </div>

            <button
              type="button"
              disabled={submitting}
              onClick={handleCheckout}
              className="mt-3 flex w-full items-center justify-center gap-2 rounded-xl bg-[#F95738] py-3.5 text-sm font-semibold text-white shadow-sm transition hover:opacity-90 disabled:opacity-60"
            >
              <HeartHandshake className="h-4 w-4" />
              {submitting
                ? 'Processing Simulated Pledge...'
                : `Sponsor ${detail.Name} · ${formatMoney(totalMyr, currency)} (Sandbox)`}
            </button>
            <div
              className="mt-2 flex items-center justify-center gap-1.5 text-[11px]"
              style={{ color: 'var(--text-muted)' }}
            >
              <ShieldCheck className="h-3.5 w-3.5 text-[#10B981]" />
              Simulated checkout — records directly to local ledger without real payment charges.
            </div>
          </div>
        )}
      </motion.div>
    </div>
  );
}
