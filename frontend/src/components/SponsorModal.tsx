import { useEffect, useState } from 'react';
import { CheckCircle2, HeartHandshake, QrCode, CreditCard, ShieldCheck, X } from 'lucide-react';
import { createDonation, fetchPetDetail, formatAge, formatMoney } from '../api';
import type { Currency, DonationReceipt, LedgerSummary, PetDetailResponse } from '../types';

interface SponsorModalProps {
  petId: string | null;
  currency: Currency;
  onClose: () => void;
  onDonated: (receipt: DonationReceipt, ledger: LedgerSummary) => void;
}

export function SponsorModal({ petId, currency, onClose, onDonated }: SponsorModalProps) {
  const [detail, setDetail] = useState<PetDetailResponse | null>(null);
  const [loading, setLoading] = useState(false);
  const [careWeeks, setCareWeeks] = useState(2);
  const [selectedGrants, setSelectedGrants] = useState<string[]>([]);
  const [donorName, setDonorName] = useState('');
  const [payMethod, setPayMethod] = useState<'duitnow_sandbox' | 'stripe_sandbox'>('duitnow_sandbox');
  const [submitting, setSubmitting] = useState(false);
  const [receipt, setReceipt] = useState<DonationReceipt | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!petId) {
      setDetail(null);
      setReceipt(null);
      return;
    }
    setLoading(true);
    setReceipt(null);
    setError(null);
    fetchPetDetail(petId)
      .then((d) => {
        setDetail(d);
        setCareWeeks(d.runway.expected_days > 45 ? 2 : 1);
        setSelectedGrants(d.runway.medical_grants.slice(0, 1).map((g) => g.id));
      })
      .catch((e) => setError(e.message))
      .finally(() => setLoading(false));
  }, [petId]);

  if (!petId) return null;

  const weeklyMyr = detail?.Type === 'Cat' ? 35 : 50;
  const foodMyr = careWeeks * weeklyMyr;
  const grantObjects =
    detail?.runway.medical_grants.filter((g) => selectedGrants.includes(g.id)) ?? [];
  const grantsMyr = grantObjects.reduce((s, g) => s + g.amount_myr, 0);
  const totalMyr = Math.max(10, foodMyr + grantsMyr);

  const toggleGrant = (id: string) => {
    setSelectedGrants((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id],
    );
  };

  const handleCheckout = async () => {
    if (!detail) return;
    setSubmitting(true);
    setError(null);
    const items: string[] = [];
    if (careWeeks > 0) items.push(`${careWeeks} Week${careWeeks > 1 ? 's' : ''} Food & Care`);
    for (const g of grantObjects) items.push(g.label);
    try {
      const res = await createDonation({
        pet_id: detail.PetID,
        pet_name: detail.Name,
        flow_type: grantObjects.length > 0 && careWeeks === 0 ? 'medical_grant' : 'untilhome_runway',
        items,
        amount_myr: totalMyr,
        donor_name: donorName || 'Kind Pet Lover',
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
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#1F1C18]/55 p-4 backdrop-blur-xs">
      <div className="relative max-h-[92vh] w-full max-w-2xl overflow-y-auto rounded-2xl border border-[#E7DFD3] bg-[#FAF7F2] shadow-2xl">
        <button
          onClick={onClose}
          className="absolute right-4 top-4 rounded-full border border-[#E7DFD3] bg-white p-2 text-[#5E564C] hover:text-[#1F1C18]"
          aria-label="Close sponsor drawer"
        >
          <X className="h-4 w-4" />
        </button>

        {loading && (
          <div className="p-10 text-center text-sm text-[#5E564C]">
            Loading calibrated care runway...
          </div>
        )}

        {error && (
          <div className="m-6 rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-800">
            {error}
          </div>
        )}

        {detail && receipt && (
          <div className="p-7">
            <div className="mb-4 inline-flex items-center gap-2 rounded-full bg-[#1F6F5C]/10 px-3 py-1 text-xs font-semibold text-[#1F6F5C]">
              <CheckCircle2 className="h-4 w-4" /> Simulated Sandbox Receipt · Zero Real Charge
            </div>
            <h3 className="font-display text-2xl font-semibold text-[#1F1C18]">
              Thank you for supporting {detail.Name}!
            </h3>
            <p className="mt-1 text-sm text-[#5E564C]">
              100% of this simulated pledge routes directly to {detail.Name}&apos;s shelter care runway in{' '}
              {detail.StateName}.
            </p>
            <div className="mt-5 rounded-xl border border-[#E7DFD3] bg-white p-5">
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#EFE8DC] pb-3">
                <span className="font-mono-num text-xs text-[#5E564C]">
                  Receipt #{receipt.receipt_id}
                </span>
                <span className="font-mono-num text-lg font-semibold text-[#1F6F5C]">
                  {formatMoney(receipt.amount_myr, currency)}
                </span>
              </div>
              <ul className="mt-3 space-y-1.5 text-sm text-[#1F1C18]">
                {receipt.items.map((item) => (
                  <li key={item} className="flex items-center gap-2">
                    <span className="h-1.5 w-1.5 rounded-full bg-[#D95D39]" />
                    {item}
                  </li>
                ))}
              </ul>
              <div className="mt-4 rounded-lg bg-[#FAF7F2] p-3 text-xs text-[#5E564C]">
                Total raised for {detail.Name}:{' '}
                <span className="font-mono-num font-semibold text-[#1F1C18]">
                  {formatMoney(receipt.pet_raised_myr, currency)}
                </span>{' '}
                of {formatMoney(detail.runway.care_budget_myr, currency)} estimated runway.
              </div>
            </div>
            <button
              onClick={onClose}
              className="mt-6 w-full rounded-xl bg-[#1F1C18] py-3 text-sm font-semibold text-white hover:bg-[#35302A]"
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
                className="h-28 w-28 shrink-0 rounded-xl border border-[#E7DFD3] object-cover"
              />
              <div className="min-w-0 flex-1 pr-8">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="rounded-full bg-[#D95D39]/10 px-2.5 py-0.5 text-xs font-semibold text-[#D95D39]">
                    {Math.round(detail.runway.p_stay_gt_30 * 100)}% chance &gt;30d stay
                  </span>
                  <span className="font-mono-num text-xs text-[#5E564C]">
                    Est. {Math.round(detail.runway.days_low)}–{Math.round(detail.runway.days_high)}d
                  </span>
                </div>
                <h3 className="mt-1.5 font-display text-2xl font-semibold text-[#1F1C18]">
                  {detail.Name}
                </h3>
                <p className="text-xs text-[#5E564C]">
                  {detail.Type} · {detail.BreedName} · {formatAge(detail.Age)} · {detail.StateName}
                </p>
                <p className="mt-2 line-clamp-2 text-xs leading-relaxed text-[#5E564C]">
                  {detail.Description || 'Rescued animal awaiting a loving forever home.'}
                </p>
              </div>
            </div>

            {detail.survival_buckets && (
              <div className="mt-5 rounded-xl border border-[#E7DFD3] bg-white p-4">
                <div className="mb-2 flex items-center justify-between text-xs font-semibold text-[#1F1C18]">
                  <span>Calibrated Adoption-Speed Probability</span>
                  <span className="font-mono-num text-[#5E564C]">
                    Expected ~{detail.runway.expected_days} days
                  </span>
                </div>
                <div className="grid grid-cols-5 gap-2">
                  {detail.survival_buckets.map((b) => (
                    <div key={b.bucket} className="text-center">
                      <div className="flex h-14 items-end justify-center rounded-md bg-[#FAF7F2] p-1">
                        <div
                          className="w-full rounded-sm bg-[#1F6F5C]/80"
                          style={{ height: `${Math.max(8, Math.round(b.prob * 100))}%` }}
                        />
                      </div>
                      <div className="font-mono-num mt-1 text-[11px] font-medium text-[#1F1C18]">
                        {Math.round(b.prob * 100)}%
                      </div>
                      <div className="text-[10px] text-[#5E564C]">{b.bucket}</div>
                    </div>
                  ))}
                </div>
              </div>
            )}

            <div className="mt-4 rounded-xl border border-[#E7DFD3] bg-white p-4">
              <div className="flex items-center justify-between">
                <div>
                  <div className="text-sm font-semibold text-[#1F1C18]">
                    1. Food & Shelter Care Runway
                  </div>
                  <div className="text-xs text-[#5E564C]">
                    {formatMoney(weeklyMyr, currency)} / week benchmark ({detail.Type})
                  </div>
                </div>
                <div className="flex items-center gap-1.5">
                  {[0, 1, 2, 4].map((w) => (
                    <button
                      key={w}
                      type="button"
                      onClick={() => setCareWeeks(w)}
                      className={`rounded-lg px-2.5 py-1 text-xs font-semibold transition ${
                        careWeeks === w
                          ? 'bg-[#1F1C18] text-white'
                          : 'border border-[#E7DFD3] bg-[#FAF7F2] text-[#5E564C] hover:text-[#1F1C18]'
                      }`}
                    >
                      {w === 0 ? 'Skip' : `${w}w`}
                    </button>
                  ))}
                </div>
              </div>

              {detail.runway.medical_grants.length > 0 && (
                <div className="mt-4 border-t border-[#EFE8DC] pt-3">
                  <div className="mb-2 text-sm font-semibold text-[#1F1C18]">
                    2. Unmet Need-Based Medical Micro-Grants
                  </div>
                  <div className="space-y-2">
                    {detail.runway.medical_grants.map((g) => {
                      const active = selectedGrants.includes(g.id);
                      return (
                        <label
                          key={g.id}
                          className={`flex cursor-pointer items-center justify-between rounded-xl border p-2.5 text-xs transition ${
                            active
                              ? 'border-[#1F6F5C] bg-[#1F6F5C]/5'
                              : 'border-[#E7DFD3] bg-[#FAF7F2]'
                          }`}
                        >
                          <div className="flex items-center gap-2.5">
                            <input
                              type="checkbox"
                              checked={active}
                              onChange={() => toggleGrant(g.id)}
                              className="h-4 w-4 accent-[#1F6F5C]"
                            />
                            <div>
                              <div className="font-semibold text-[#1F1C18]">{g.label}</div>
                              <div className="text-[11px] text-[#5E564C]">{g.reason}</div>
                            </div>
                          </div>
                          <span className="font-mono-num font-semibold text-[#1F1C18]">
                            +{formatMoney(g.amount_myr, currency)}
                          </span>
                        </label>
                      );
                    })}
                  </div>
                </div>
              )}
            </div>

            <div className="mt-4 grid gap-3 sm:grid-cols-2">
              <div>
                <label className="mb-1 block text-xs font-medium text-[#5E564C]">
                  Your Name (Optional)
                </label>
                <input
                  type="text"
                  value={donorName}
                  onChange={(e) => setDonorName(e.target.value)}
                  placeholder="Kind Pet Lover"
                  className="w-full rounded-xl border border-[#E7DFD3] bg-white px-3 py-2 text-sm outline-none focus:border-[#D95D39]"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium text-[#5E564C]">
                  Simulated Payment Hook
                </label>
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => setPayMethod('duitnow_sandbox')}
                    className={`flex items-center justify-center gap-1.5 rounded-xl border py-2 text-xs font-semibold ${
                      payMethod === 'duitnow_sandbox'
                        ? 'border-[#D95D39] bg-[#D95D39]/10 text-[#D95D39]'
                        : 'border-[#E7DFD3] bg-white text-[#5E564C]'
                    }`}
                  >
                    <QrCode className="h-3.5 w-3.5" /> DuitNow
                  </button>
                  <button
                    type="button"
                    onClick={() => setPayMethod('stripe_sandbox')}
                    className={`flex items-center justify-center gap-1.5 rounded-xl border py-2 text-xs font-semibold ${
                      payMethod === 'stripe_sandbox'
                        ? 'border-[#D95D39] bg-[#D95D39]/10 text-[#D95D39]'
                        : 'border-[#E7DFD3] bg-white text-[#5E564C]'
                    }`}
                  >
                    <CreditCard className="h-3.5 w-3.5" /> Card
                  </button>
                </div>
              </div>
            </div>

            <button
              type="button"
              disabled={submitting}
              onClick={handleCheckout}
              className="mt-5 flex w-full items-center justify-center gap-2 rounded-xl bg-[#D95D39] py-3.5 text-sm font-semibold text-white shadow-sm transition hover:bg-[#C14D2B] disabled:opacity-60"
            >
              <HeartHandshake className="h-4 w-4" />
              {submitting
                ? 'Processing Simulated Pledge...'
                : `Sponsor ${detail.Name} · ${formatMoney(totalMyr, currency)} (Sandbox)`}
            </button>
            <div className="mt-2 flex items-center justify-center gap-1.5 text-[11px] text-[#5E564C]">
              <ShieldCheck className="h-3.5 w-3.5 text-[#1F6F5C]" />
              Simulated checkout — records directly to local ledger without real payment charges.
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
