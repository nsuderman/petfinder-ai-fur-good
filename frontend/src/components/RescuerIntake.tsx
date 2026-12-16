import { useState, type ChangeEvent, type FormEvent } from 'react';
import {
  AlertOctagon,
  CheckCircle2,
  FileWarning,
  Rocket,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
  Upload,
} from 'lucide-react';
import { formatMoney, publishCampaign, submitAnalyzeListing } from '../api';
import type { AnalyzeListingResponse, Currency, OptionsResponse } from '../types';

interface RescuerIntakeProps {
  currency: Currency;
  options: OptionsResponse | null;
  onPublished: (petId: string) => void;
}

export function RescuerIntake({ currency, options, onPublished }: RescuerIntakeProps) {
  const [name, setName] = useState('Fei Chai');
  const [petType, setPetType] = useState<number>(1);
  const [age, setAge] = useState<number>(48);
  const [breed1, setBreed1] = useState<number>(307);
  const [gender, setGender] = useState<number>(1);
  const [vaccinated, setVaccinated] = useState<number>(2);
  const [dewormed, setDewormed] = useState<number>(2);
  const [sterilized, setSterilized] = useState<number>(2);
  const [health, setHealth] = useState<number>(2);
  const [quantity, setQuantity] = useState<number>(1);
  const [fee, setFee] = useState<number>(0);
  const [stateId, setStateId] = useState<number>(41326);
  const [photoAmt, setPhotoAmt] = useState<number>(2);
  const [description, setDescription] = useState(
    'Gentle 4-year-old mixed breed rescued near an industrial yard. Friendly with calm adults and healing from a minor paw scrape. Needs vaccination and neutering readiness.',
  );

  const [samplePetId, setSamplePetId] = useState<string | null>('cc8401c02');
  const [allowSelfId, setAllowSelfId] = useState<string | null>('cc8401c02');
  const [uploadedFile, setUploadedFile] = useState<File | null>(null);
  const [previewUrl, setPreviewUrl] = useState<string | null>('/api/pet-image/cc8401c02');

  const [loading, setLoading] = useState(false);
  const [publishing, setPublishing] = useState(false);
  const [publishedId, setPublishedId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<AnalyzeListingResponse | null>(null);

  const applyPreset = (presetId: string) => {
    const preset = options?.intake_presets.find((p) => p.id === presetId);
    if (!preset) return;
    const f = preset.fields;
    setName(String(f.Name ?? ''));
    setPetType(Number(f.Type ?? 1));
    setAge(Number(f.Age ?? 12));
    setBreed1(Number(f.Breed1 ?? 307));
    setGender(Number(f.Gender ?? 1));
    setVaccinated(Number(f.Vaccinated ?? 2));
    setDewormed(Number(f.Dewormed ?? 2));
    setSterilized(Number(f.Sterilized ?? 2));
    setHealth(Number(f.Health ?? 1));
    setQuantity(Number(f.Quantity ?? 1));
    setFee(Number(f.Fee ?? 0));
    setStateId(Number(f.State ?? 41326));
    setPhotoAmt(Number(f.PhotoAmt ?? 1));
    setDescription(String(f.Description ?? ''));
    setUploadedFile(null);
    setSamplePetId(preset.sample_pet_id);
    // Allow self only for legitimate senior_dog preset so adversarial spam triggers duplicate detection!
    setAllowSelfId(preset.id === 'senior_dog' ? preset.sample_pet_id : null);
    setPreviewUrl(preset.sample_pet_id ? `/api/pet-image/${preset.sample_pet_id}` : null);
    setPublishedId(null);
  };

  const handlePhotoUpload = (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploadedFile(file);
    setSamplePetId(null);
    setAllowSelfId(null);
    setPreviewUrl(URL.createObjectURL(file));
    if (photoAmt === 0) setPhotoAmt(1);
  };

  const handleAnalyze = async (e: FormEvent) => {
    e.preventDefault();
    setLoading(true);
    setError(null);
    setPublishedId(null);
    const fd = new FormData();
    fd.append('Name', name);
    fd.append('Type', String(petType));
    fd.append('Age', String(age));
    fd.append('Breed1', String(breed1));
    fd.append('Gender', String(gender));
    fd.append('Vaccinated', String(vaccinated));
    fd.append('Dewormed', String(dewormed));
    fd.append('Sterilized', String(sterilized));
    fd.append('Health', String(health));
    fd.append('Quantity', String(quantity));
    fd.append('Fee', String(fee));
    fd.append('State', String(stateId));
    fd.append('PhotoAmt', String(photoAmt));
    fd.append('Description', description);
    if (uploadedFile) fd.append('file', uploadedFile);
    else if (samplePetId && photoAmt > 0) fd.append('sample_pet_id', samplePetId);
    if (allowSelfId) fd.append('allow_self_pet_id', allowSelfId);

    try {
      const res = await submitAnalyzeListing(fd);
      setResult(res);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Analysis failed');
    } finally {
      setLoading(false);
    }
  };

  const handlePublish = async () => {
    if (!result) return;
    setPublishing(true);
    setError(null);
    try {
      const res = await publishCampaign({
        name: result.pet_summary.name,
        pet_type: result.pet_summary.pet_type,
        breed_name: result.pet_summary.breed_name,
        age: result.pet_summary.age,
        gender: gender === 1 ? 'Male' : gender === 2 ? 'Female' : 'Mixed / Group',
        state_name: result.pet_summary.state_name,
        description,
        p_stay_gt_30: result.runway.p_stay_gt_30,
        expected_days: result.runway.expected_days,
        days_low: result.runway.days_low,
        days_high: result.runway.days_high,
        care_budget_myr: result.runway.care_budget_myr,
        care_budget_usd: result.runway.care_budget_usd,
        pawpularity_score: result.pawpularity?.score ?? 35.0,
        vaccinated,
        dewormed,
        sterilized,
        health,
        photo_amt: photoAmt,
        image_b64_thumb: result.image_b64_thumb,
        trust_status: result.trust_safety.status,
      });
      setPublishedId(res.pet_id);
      onPublished(res.pet_id);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Publish failed');
    } finally {
      setPublishing(false);
    }
  };

  const breedsFiltered = (options?.breeds ?? []).filter((b) => b.Type === petType);

  return (
    <div className="grid gap-6 lg:grid-cols-12">
      {/* Left Intake Form */}
      <form
        onSubmit={handleAnalyze}
        className="space-y-4 rounded-2xl border border-[#E7DFD3] bg-white p-6 lg:col-span-5"
      >
        <div>
          <h2 className="font-display text-2xl font-semibold text-[#1F1C18]">
            Rescuer Intake &amp; Campaign Studio
          </h2>
          <p className="mt-1 text-xs text-[#5E564C]">
            Runs Model 1 (Calibrated Runway), Model 2 (Photo Coach), TreeSHAP, and Model 4 (Trust
            &amp; Safety) in one CPU call.
          </p>
        </div>

        <div className="rounded-xl border border-[#EFE8DC] bg-[#FAF7F2] p-3">
          <div className="mb-2 text-[11px] font-semibold uppercase tracking-wide text-[#5E564C]">
            1-Click Demo Presets
          </div>
          <div className="flex flex-wrap gap-1.5">
            {(options?.intake_presets ?? []).map((p) => (
              <button
                key={p.id}
                type="button"
                onClick={() => applyPreset(p.id)}
                className={`rounded-lg border px-2.5 py-1 text-xs font-medium transition ${
                  p.id === 'adversarial_spam'
                    ? 'border-red-200 bg-red-50 text-red-900 hover:bg-red-100'
                    : 'border-[#E7DFD3] bg-white text-[#1F1C18] hover:border-[#D95D39]'
                }`}
              >
                {p.label}
              </button>
            ))}
          </div>
        </div>

        <div className="flex items-center gap-4">
          {previewUrl ? (
            <img
              src={previewUrl}
              alt="Listing preview"
              className="h-20 w-20 shrink-0 rounded-xl border border-[#E7DFD3] object-cover"
            />
          ) : (
            <div className="flex h-20 w-20 shrink-0 items-center justify-center rounded-xl border border-dashed border-[#D7CBB8] bg-[#FAF7F2] text-[10px] text-[#5E564C]">
              No Photo
            </div>
          )}
          <div className="flex-1 space-y-1.5">
            <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-xl border border-[#E7DFD3] bg-[#FAF7F2] px-3 py-1.5 text-xs font-semibold text-[#1F1C18] hover:border-[#D95D39]">
              <Upload className="h-3.5 w-3.5" /> Upload Listing Photo
              <input type="file" accept="image/*" onChange={handlePhotoUpload} className="hidden" />
            </label>
            {previewUrl && (
              <button
                type="button"
                onClick={() => {
                  setUploadedFile(null);
                  setSamplePetId(null);
                  setPreviewUrl(null);
                  setPhotoAmt(0);
                }}
                className="ml-2 text-xs text-[#5E564C] underline"
              >
                Remove photo
              </button>
            )}
            <div className="text-[11px] text-[#5E564C]">
              PhotoAmt in listing: <strong className="font-mono-num">{photoAmt}</strong>
            </div>
          </div>
        </div>

        <div className="grid grid-cols-2 gap-3 text-xs">
          <div>
            <label className="mb-1 block font-medium text-[#5E564C]">Pet Name</label>
            <input
              type="text"
              value={name}
              onChange={(e) => setName(e.target.value)}
              className="w-full rounded-xl border border-[#E7DFD3] bg-[#FAF7F2] px-3 py-2 text-sm outline-none"
            />
          </div>
          <div>
            <label className="mb-1 block font-medium text-[#5E564C]">Species</label>
            <select
              value={petType}
              onChange={(e) => {
                const nt = Number(e.target.value);
                setPetType(nt);
                setBreed1(nt === 1 ? 307 : 266);
              }}
              className="w-full rounded-xl border border-[#E7DFD3] bg-[#FAF7F2] px-3 py-2 text-sm outline-none"
            >
              <option value={1}>Dog</option>
              <option value={2}>Cat</option>
            </select>
          </div>
          <div>
            <label className="mb-1 block font-medium text-[#5E564C]">Age (months)</label>
            <input
              type="number"
              min={0}
              max={240}
              value={age}
              onChange={(e) => setAge(Number(e.target.value))}
              className="font-mono-num w-full rounded-xl border border-[#E7DFD3] bg-[#FAF7F2] px-3 py-2 text-sm outline-none"
            />
          </div>
          <div>
            <label className="mb-1 block font-medium text-[#5E564C]">Primary Breed</label>
            <select
              value={breed1}
              onChange={(e) => setBreed1(Number(e.target.value))}
              className="w-full rounded-xl border border-[#E7DFD3] bg-[#FAF7F2] px-2.5 py-2 text-sm outline-none"
            >
              {breedsFiltered.map((b) => (
                <option key={b.BreedID} value={b.BreedID}>
                  {b.BreedName}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="mb-1 block font-medium text-[#5E564C]">Vaccinated</label>
            <select
              value={vaccinated}
              onChange={(e) => setVaccinated(Number(e.target.value))}
              className="w-full rounded-xl border border-[#E7DFD3] bg-[#FAF7F2] px-2.5 py-2 text-sm outline-none"
            >
              <option value={1}>Yes</option>
              <option value={2}>No</option>
              <option value={3}>Not Sure</option>
            </select>
          </div>
          <div>
            <label className="mb-1 block font-medium text-[#5E564C]">Sterilized</label>
            <select
              value={sterilized}
              onChange={(e) => setSterilized(Number(e.target.value))}
              className="w-full rounded-xl border border-[#E7DFD3] bg-[#FAF7F2] px-2.5 py-2 text-sm outline-none"
            >
              <option value={1}>Yes</option>
              <option value={2}>No</option>
              <option value={3}>Not Sure</option>
            </select>
          </div>
          <div>
            <label className="mb-1 block font-medium text-[#5E564C]">Dewormed</label>
            <select
              value={dewormed}
              onChange={(e) => setDewormed(Number(e.target.value))}
              className="w-full rounded-xl border border-[#E7DFD3] bg-[#FAF7F2] px-2.5 py-2 text-sm outline-none"
            >
              <option value={1}>Yes</option>
              <option value={2}>No</option>
              <option value={3}>Not Sure</option>
            </select>
          </div>
          <div>
            <label className="mb-1 block font-medium text-[#5E564C]">Health Status</label>
            <select
              value={health}
              onChange={(e) => setHealth(Number(e.target.value))}
              className="w-full rounded-xl border border-[#E7DFD3] bg-[#FAF7F2] px-2.5 py-2 text-sm outline-none"
            >
              <option value={1}>Healthy</option>
              <option value={2}>Minor Injury</option>
              <option value={3}>Serious Injury</option>
            </select>
          </div>
          <div>
            <label className="mb-1 block font-medium text-[#5E564C]">State</label>
            <select
              value={stateId}
              onChange={(e) => setStateId(Number(e.target.value))}
              className="w-full rounded-xl border border-[#E7DFD3] bg-[#FAF7F2] px-2.5 py-2 text-sm outline-none"
            >
              {(options?.states ?? []).map((s) => (
                <option key={s.StateID} value={s.StateID}>
                  {s.StateName}
                </option>
              ))}
            </select>
          </div>
          <div className="grid grid-cols-2 gap-2">
            <div>
              <label className="mb-1 block font-medium text-[#5E564C]">Fee (RM)</label>
              <input
                type="number"
                min={0}
                value={fee}
                onChange={(e) => setFee(Number(e.target.value))}
                className="font-mono-num w-full rounded-xl border border-[#E7DFD3] bg-[#FAF7F2] px-2.5 py-2 text-sm outline-none"
              />
            </div>
            <div>
              <label className="mb-1 block font-medium text-[#5E564C]">Photos</label>
              <input
                type="number"
                min={0}
                max={20}
                value={photoAmt}
                onChange={(e) => setPhotoAmt(Number(e.target.value))}
                className="font-mono-num w-full rounded-xl border border-[#E7DFD3] bg-[#FAF7F2] px-2.5 py-2 text-sm outline-none"
              />
            </div>
          </div>
        </div>

        <div>
          <label className="mb-1 block text-xs font-medium text-[#5E564C]">
            Rescuer Description
          </label>
          <textarea
            rows={3}
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            className="w-full rounded-xl border border-[#E7DFD3] bg-[#FAF7F2] p-3 text-sm outline-none focus:border-[#D95D39]"
          />
        </div>

        <button
          type="submit"
          disabled={loading}
          className="flex w-full items-center justify-center gap-2 rounded-xl bg-[#1F1C18] py-3 text-sm font-semibold text-white transition hover:bg-[#35302A] disabled:opacity-60"
        >
          <Sparkles className="h-4 w-4 text-[#D95D39]" />
          {loading ? 'Scoring Multimodal Models...' : 'Analyze Listing & Price Care Runway'}
        </button>
      </form>

      {/* Right Analysis Results */}
      <div className="space-y-5 lg:col-span-7">
        {error && (
          <div className="rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-800">
            {error}
          </div>
        )}

        {!result && !loading && (
          <div className="flex h-full min-h-[420px] flex-col items-center justify-center rounded-2xl border border-[#E7DFD3] bg-white p-10 text-center">
            <Sparkles className="h-9 w-9 text-[#D95D39]" />
            <h3 className="mt-3 font-display text-xl font-semibold text-[#1F1C18]">
              Ready to score your listing
            </h3>
            <p className="mt-1 max-w-md text-sm text-[#5E564C]">
              Try any of the 3 presets on the left—including the No-Photo Kitten or Adversarial Spam
              Test—and click <strong>Analyze Listing</strong>.
            </p>
          </div>
        )}

        {result && (
          <>
            {/* Trust & Safety Gate Banner */}
            <div
              className={`rounded-2xl border p-5 ${
                result.trust_safety.status === 'blocked'
                  ? 'border-red-300 bg-red-50 text-red-950'
                  : result.trust_safety.status === 'review'
                    ? 'border-amber-300 bg-amber-50 text-amber-950'
                    : 'border-[#1F6F5C]/30 bg-[#1F6F5C]/8 text-[#1F1C18]'
              }`}
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2 font-semibold">
                  {result.trust_safety.status === 'blocked' ? (
                    <AlertOctagon className="h-5 w-5 text-red-600" />
                  ) : result.trust_safety.status === 'review' ? (
                    <ShieldAlert className="h-5 w-5 text-amber-700" />
                  ) : (
                    <ShieldCheck className="h-5 w-5 text-[#1F6F5C]" />
                  )}
                  <span>
                    Model 4 Trust &amp; Safety:{' '}
                    {result.trust_safety.status === 'verified'
                      ? 'Verified Ready'
                      : result.trust_safety.status === 'review'
                        ? 'Needs Manual Review'
                        : 'Blocked from Fundraising'}
                  </span>
                </div>
                <span className="font-mono-num text-xs">
                  Trust Score {result.trust_safety.trust_score}/100 · {result.latency_ms} ms CPU
                </span>
              </div>
              {result.trust_safety.alerts.length > 0 ? (
                <ul className="mt-2 space-y-1 text-xs">
                  {result.trust_safety.alerts.map((a) => (
                    <li key={a} className="flex items-start gap-1.5">
                      <FileWarning className="mt-0.5 h-3.5 w-3.5 shrink-0" /> {a}
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="mt-1 text-xs text-[#5E564C]">
                  Passed pHash duplicate check (min dist {result.trust_safety.min_phash_distance}),
                  TF-IDF description clone check (max cos {result.trust_safety.max_desc_cosine}),
                  and IsolationForest metadata anomaly gate.
                </p>
              )}
            </div>

            {/* Calibrated Runway & Care Budget */}
            <div className="rounded-2xl border border-[#E7DFD3] bg-white p-6">
              <div className="flex flex-wrap items-start justify-between gap-4">
                <div>
                  <div className="text-xs font-semibold text-[#5E564C]">
                    Model 1 · Calibrated Shelter Runway &amp; Budget
                  </div>
                  <h3 className="mt-1 font-display text-2xl font-semibold text-[#1F1C18]">
                    {Math.round(result.runway.p_stay_gt_30 * 100)}% probability of &gt;30-day stay
                  </h3>
                  <p className="text-xs text-[#5E564C]">
                    Estimated stay window:{' '}
                    <strong className="font-mono-num text-[#1F1C18]">
                      {Math.round(result.runway.days_low)}–{Math.round(result.runway.days_high)} days
                    </strong>{' '}
                    (expected ~{result.runway.expected_days}d)
                  </p>
                </div>
                <div className="rounded-xl border border-[#EFE8DC] bg-[#FAF7F2] px-4 py-2.5 text-right">
                  <div className="text-[11px] text-[#5E564C]">Recommended Care Target</div>
                  <div className="font-mono-num text-xl font-semibold text-[#1F6F5C]">
                    {formatMoney(result.runway.care_budget_myr, currency)}
                  </div>
                </div>
              </div>

              <div className="mt-4 grid grid-cols-5 gap-2">
                {result.calibrated_probs.map((b) => (
                  <div key={b.bucket} className="rounded-xl bg-[#FAF7F2] p-2.5 text-center">
                    <div className="font-mono-num text-sm font-semibold text-[#1F1C18]">
                      {Math.round(b.prob * 100)}%
                    </div>
                    <div className="mt-0.5 text-[10px] text-[#5E564C]">{b.bucket}</div>
                  </div>
                ))}
              </div>

              {result.runway.medical_grants.length > 0 && (
                <div className="mt-4 space-y-1.5 border-t border-[#EFE8DC] pt-3">
                  <div className="text-xs font-semibold text-[#1F1C18]">
                    Generated Need-Based Medical Micro-Grants
                  </div>
                  {result.runway.medical_grants.map((g) => (
                    <div
                      key={g.id}
                      className="flex items-center justify-between text-xs text-[#5E564C]"
                    >
                      <span>
                        • <strong className="text-[#1F1C18]">{g.label}</strong> — {g.reason}
                      </span>
                      <span className="font-mono-num font-semibold text-[#1F1C18]">
                        {formatMoney(g.amount_myr, currency)}
                      </span>
                    </div>
                  ))}
                  <p className="pt-1 text-[11px] italic text-[#5E564C]">
                    {result.confounding_note}
                  </p>
                </div>
              )}
            </div>

            {/* TreeSHAP + Photo Coach */}
            <div className="grid gap-5 sm:grid-cols-2">
              <div className="rounded-2xl border border-[#E7DFD3] bg-white p-5">
                <h4 className="font-display text-lg font-semibold text-[#1F1C18]">
                  Top TreeSHAP Drivers (Long-Stay Risk)
                </h4>
                <p className="text-[11px] text-[#5E564C]">
                  Log-odds impact on P(Stay &gt; 30 days) for this exact listing.
                </p>
                <div className="mt-3 space-y-2.5">
                  {result.shap_drivers.map((d) => {
                    const mag = Math.min(100, Math.round(Math.abs(d.shap_long_stay) * 160));
                    const isUp = d.shap_long_stay > 0;
                    return (
                      <div key={d.feature} className="text-xs">
                        <div className="flex justify-between">
                          <span className="font-medium text-[#1F1C18]">{d.label}</span>
                          <span
                            className={`font-mono-num font-semibold ${
                              isUp ? 'text-[#D95D39]' : 'text-[#1F6F5C]'
                            }`}
                          >
                            {isUp ? '+' : ''}
                            {d.shap_long_stay.toFixed(2)}
                          </span>
                        </div>
                        <div className="mt-1 h-1.5 w-full overflow-hidden rounded-full bg-[#EFE8DC]">
                          <div
                            className={`h-full rounded-full ${
                              isUp ? 'bg-[#D95D39]' : 'bg-[#1F6F5C]'
                            }`}
                            style={{ width: `${Math.max(8, mag)}%` }}
                          />
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>

              <div className="rounded-2xl border border-[#E7DFD3] bg-white p-5">
                <div className="flex items-center justify-between">
                  <h4 className="font-display text-lg font-semibold text-[#1F1C18]">
                    Photo &amp; Listing Coach
                  </h4>
                  {result.pawpularity && (
                    <span className="font-mono-num rounded-full bg-[#FAF7F2] px-2.5 py-0.5 text-xs font-semibold text-[#1F1C18]">
                      Appeal {result.pawpularity.score}/100
                    </span>
                  )}
                </div>
                <div className="mt-3 space-y-2">
                  {result.photo_coach.strengths.map((s) => (
                    <div key={s} className="flex items-center gap-1.5 text-xs text-[#1F6F5C]">
                      <CheckCircle2 className="h-3.5 w-3.5 shrink-0" /> {s}
                    </div>
                  ))}
                  {result.photo_coach.tips.map((t) => (
                    <div
                      key={t.title}
                      className="rounded-xl border border-[#EFE8DC] bg-[#FAF7F2] p-2.5 text-xs"
                    >
                      <div className="font-semibold text-[#1F1C18]">{t.title}</div>
                      <div className="mt-0.5 text-[11px] text-[#5E564C]">{t.detail}</div>
                    </div>
                  ))}
                </div>
              </div>
            </div>

            {/* Publish CTA */}
            <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-[#E7DFD3] bg-white p-5">
              <div className="text-xs text-[#5E564C]">
                {publishedId
                  ? `Campaign published as ${publishedId}! It is now live at the top of Sponsor Runway.`
                  : result.trust_safety.status === 'blocked'
                    ? 'Blocked listings cannot be published to the donor feed.'
                    : 'Publish this validated care-runway campaign directly to the live Sponsor Runway.'}
              </div>
              <button
                type="button"
                disabled={publishing || result.trust_safety.status === 'blocked' || !!publishedId}
                onClick={handlePublish}
                className="inline-flex items-center gap-2 rounded-xl bg-[#1F6F5C] px-5 py-2.5 text-xs font-semibold text-white transition hover:bg-[#185849] disabled:opacity-45"
              >
                <Rocket className="h-3.5 w-3.5" />
                {publishedId ? 'Published to Runway' : publishing ? 'Publishing...' : 'Publish Campaign'}
              </button>
            </div>
          </>
        )}
      </div>
    </div>
  );
}
