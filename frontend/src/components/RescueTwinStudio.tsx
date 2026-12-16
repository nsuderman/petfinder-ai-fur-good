import { useState, type ChangeEvent } from 'react';
import { motion } from 'framer-motion';
import { AlertTriangle, Camera, CheckCircle2, Heart, Sparkles, Upload } from 'lucide-react';
import { formatAge, formatMoney, submitFindTwin } from '../api';
import type { Currency, DonationReceipt, FindTwinResponse, LedgerSummary } from '../types';
import { EvilCapsuleBarChart } from './EvilCharts';
import { RadialGauge, SpotlightCard } from './MotionPrimitives';
import { TwinCardCanvas } from './TwinCardCanvas';

interface RescueTwinStudioProps {
  currency: Currency;
  onSponsorPet: (petId: string) => void;
  onDonated: (receipt: DonationReceipt, ledger: LedgerSummary) => void;
}

const SAMPLE_CARDS = [
  { id: 'dog_brisco', label: 'Mixed Dog (Brisco)', url: '/samples/dog_brisco.jpg' },
  { id: 'dog_miko', label: 'Terrier Mix (Miko)', url: '/samples/dog_miko.jpg' },
  { id: 'cat_bulat', label: 'Tabby Cat (BULAT)', url: '/samples/cat_bulat.jpg' },
  { id: 'cat_garfield', label: 'Ginger Cat (Garfield)', url: '/samples/cat_garfield.jpg' },
  { id: 'non_pet', label: 'Non-Pet Edge Case', url: '/samples/non_pet_noise.png' },
];

export function RescueTwinStudio({
  currency,
  onSponsorPet,
  onDonated,
}: RescueTwinStudioProps) {
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [result, setResult] = useState<FindTwinResponse | null>(null);
  const [selectedTwinIdx, setSelectedTwinIdx] = useState(0);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const runFile = async (file: File, localUrl: string) => {
    setPreviewUrl(localUrl);
    setLoading(true);
    setError(null);
    setSelectedTwinIdx(0);
    const fd = new FormData();
    fd.append('file', file);
    fd.append('top_k', '5');
    try {
      const res = await submitFindTwin(fd);
      setResult(res);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Failed to analyze photo');
    } finally {
      setLoading(false);
    }
  };

  const handleFileChange = (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    runFile(file, URL.createObjectURL(file));
  };

  const handleSampleClick = async (url: string, label: string) => {
    setLoading(true);
    setError(null);
    try {
      const blob = await fetch(url).then((r) => r.blob());
      const file = new File([blob], `${label}.jpg`, { type: blob.type || 'image/jpeg' });
      await runFile(file, url);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not load sample image');
      setLoading(false);
    }
  };

  const flagChartData = result
    ? Object.entries(result.pawpularity.flags)
        .sort((a, b) => b[1] - a[1])
        .slice(0, 6)
        .map(([flag, prob]) => ({
          flag,
          pct: Math.round(prob * 100),
        }))
    : [];

  return (
    <div className="space-y-6">
      <section className="studio-card p-6 sm:p-7">
        <div className="grid gap-6 lg:grid-cols-12">
          <div className="lg:col-span-5">
            <div className="inline-flex items-center gap-1.5 rounded-full bg-[#F95738]/10 px-3 py-1 text-xs font-semibold text-[#F95738]">
              <Camera className="h-3.5 w-3.5" /> MobileNetV3 ONNX · 14,652-Pet Gallery
            </div>
            <h2 className="mt-2.5 font-display text-2xl font-semibold">
              Find your pet&apos;s shelter doppelgänger.
            </h2>
            <p className="mt-1.5 text-sm leading-relaxed" style={{ color: 'var(--text-muted)' }}>
              Upload any dog or cat photo. Our 16 MB ONNX encoder computes a 1,280-d embedding,
              grades photo appeal via Model 2 (Pawpularity + 12 composition flags), checks the OOD
              guard, and matches your pet&apos;s closest rescue twin.
            </p>

            <label
              className="studio-subtle mt-5 flex cursor-pointer flex-col items-center justify-center rounded-2xl border-2 border-dashed p-6 text-center transition hover:border-[#10B981]"
              style={{ borderColor: 'var(--border-strong)' }}
            >
              <Upload className="h-6 w-6 text-[#10B981]" />
              <span className="mt-2 text-sm font-semibold">Drop or select a pet photo</span>
              <span className="mt-0.5 text-xs" style={{ color: 'var(--text-muted)' }}>
                JPG, PNG, or WEBP up to 10 MB
              </span>
              <input type="file" accept="image/*" onChange={handleFileChange} className="hidden" />
            </label>

            <div className="mt-4">
              <div className="mb-2 text-xs font-semibold" style={{ color: 'var(--text-muted)' }}>
                Or test instantly with 1-click samples:
              </div>
              <div className="flex flex-wrap gap-2">
                {SAMPLE_CARDS.map((s) => (
                  <button
                    key={s.id}
                    type="button"
                    onClick={() => handleSampleClick(s.url, s.id)}
                    className={`rounded-xl border px-3 py-1.5 text-xs font-medium transition ${
                      s.id === 'non_pet'
                        ? 'border-amber-400/50 bg-amber-500/10 text-amber-600'
                        : 'studio-subtle hover:border-[var(--border-strong)]'
                    }`}
                  >
                    {s.label}
                  </button>
                ))}
              </div>
            </div>
          </div>

          <div className="lg:col-span-7">
            {!previewUrl && !loading && (
              <div className="studio-subtle flex h-full min-h-[290px] flex-col items-center justify-center rounded-2xl p-8 text-center">
                <Sparkles className="h-8 w-8 text-[#10B981]" />
                <p className="mt-3 max-w-md text-sm" style={{ color: 'var(--text-muted)' }}>
                  Select a sample photo on the left (or upload your own pet) to see live CPU ONNX
                  matching, Pawpularity radial scoring, and a shareable keepsake card.
                </p>
              </div>
            )}

            {loading && previewUrl && (
              <div className="studio-subtle relative flex h-full min-h-[290px] items-center justify-center overflow-hidden rounded-2xl">
                <img
                  src={previewUrl}
                  alt="Scanning"
                  className="h-44 w-44 rounded-xl object-cover opacity-60 blur-[1px]"
                />
                <motion.div
                  initial={{ y: '-100%' }}
                  animate={{ y: '100%' }}
                  transition={{ repeat: Infinity, duration: 1.2, ease: 'linear' }}
                  className="pointer-events-none absolute inset-x-0 h-16 bg-gradient-to-b from-transparent via-[#10B981]/30 to-transparent"
                />
                <span className="absolute bottom-4 rounded-full bg-[#09090B] px-3.5 py-1 text-xs font-semibold text-white">
                  Running CPU ONNX Encoder &amp; Gallery Search...
                </span>
              </div>
            )}

            {error && (
              <div className="rounded-xl border border-red-300 bg-red-50 p-4 text-sm text-red-800">
                {error}
              </div>
            )}

            {result && previewUrl && !loading && (
              <motion.div
                initial={{ opacity: 0, y: 8 }}
                animate={{ opacity: 1, y: 0 }}
                className="space-y-4"
              >
                {result.is_ood_non_pet && (
                  <div className="flex items-start gap-3 rounded-xl border border-amber-400/50 bg-amber-500/10 p-4 text-sm">
                    <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0 text-[#F59E0B]" />
                    <div>
                      <div className="font-semibold">
                        Non-Pet / Out-of-Distribution Guard Triggered
                      </div>
                      <p className="mt-0.5 text-xs leading-relaxed" style={{ color: 'var(--text-muted)' }}>
                        {result.ood_message} (Max gallery cosine:{' '}
                        <span className="font-mono-num font-semibold" style={{ color: 'var(--text-primary)' }}>
                          {result.max_gallery_similarity}
                        </span>{' '}
                        &lt; threshold{' '}
                        <span className="font-mono-num font-semibold" style={{ color: 'var(--text-primary)' }}>
                          {result.ood_threshold}
                        </span>
                        )
                      </p>
                    </div>
                  </div>
                )}

                <div className="grid gap-4 sm:grid-cols-12">
                  <div className="sm:col-span-4">
                    <img
                      src={previewUrl}
                      alt="Uploaded pet"
                      className="aspect-square w-full rounded-xl border object-cover"
                      style={{ borderColor: 'var(--border)' }}
                    />
                    <div className="mt-2 flex items-center justify-between text-xs" style={{ color: 'var(--text-muted)' }}>
                      <span>
                        <strong style={{ color: 'var(--text-primary)' }}>
                          {result.is_ood_non_pet ? 'Uncertain (OOD)' : result.predicted_species}
                        </strong>{' '}
                        ({Math.round(result.species_confidence * 100)}%)
                      </span>
                      <span className="font-mono-num">{result.latency_ms} ms CPU</span>
                    </div>
                  </div>

                  <div className="studio-subtle rounded-xl p-4 sm:col-span-8">
                    <div className="flex flex-wrap items-center gap-4">
                      <RadialGauge
                        value={result.pawpularity.score}
                        max={100}
                        label="Pawpularity"
                        sublabel={`${result.pawpularity.percentile}th pct`}
                        tone={result.pawpularity.score >= 45 ? 'sage' : 'terracotta'}
                        size={96}
                      />
                      <div className="min-w-[180px] flex-1">
                        <div className="mb-1 text-[11px] font-semibold" style={{ color: 'var(--text-muted)' }}>
                          Top Visual Composition Signals (Model 2)
                        </div>
                        <EvilCapsuleBarChart
                          data={flagChartData}
                          xKey="flag"
                          yKey="pct"
                          valueSuffix="%"
                          barColor="#10B981"
                          height={130}
                        />
                      </div>
                    </div>

                    {result.photo_coach.strengths.length > 0 && (
                      <div
                        className="mt-2 flex flex-wrap gap-2 border-t pt-2 text-[11px] text-[#10B981]"
                        style={{ borderColor: 'var(--border)' }}
                      >
                        {result.photo_coach.strengths.map((s) => (
                          <span key={s} className="inline-flex items-center gap-1">
                            <CheckCircle2 className="h-3 w-3" /> {s}
                          </span>
                        ))}
                      </div>
                    )}
                  </div>
                </div>
              </motion.div>
            )}
          </div>
        </div>
      </section>

      {result && !result.is_ood_non_pet && result.matches.length > 0 && previewUrl && (
        <>
          <section className="space-y-3">
            <div className="flex items-center justify-between">
              <h3 className="font-display text-xl font-semibold">Closest Shelter Doppelgängers</h3>
              <span className="text-xs" style={{ color: 'var(--text-muted)' }}>
                Click any twin below to update the Keepsake Card
              </span>
            </div>
            <div className="grid gap-4 md:grid-cols-3">
              {result.matches.slice(0, 3).map((m, idx) => (
                <SpotlightCard
                  key={m.PetID}
                  onClick={() => setSelectedTwinIdx(idx)}
                  className={`cursor-pointer ${
                    selectedTwinIdx === idx ? 'ring-2 ring-[#F95738]' : ''
                  }`}
                >
                  <div className="relative aspect-[4/3] bg-[var(--bg-subtle)]">
                    <img
                      src={`/api/pet-image/${m.PetID}`}
                      alt={m.Name}
                      className="h-full w-full object-cover"
                    />
                    <span className="font-mono-num absolute left-3 top-3 rounded-full bg-black/80 px-2.5 py-0.5 text-xs font-semibold text-white">
                      {m.match_pct}% Match
                    </span>
                  </div>
                  <div className="p-4">
                    <div className="flex items-baseline justify-between">
                      <h4 className="font-display text-lg font-semibold">{m.Name}</h4>
                      <span className="text-xs" style={{ color: 'var(--text-muted)' }}>
                        {m.StateName}
                      </span>
                    </div>
                    <p className="text-xs" style={{ color: 'var(--text-muted)' }}>
                      {m.BreedName} · {formatAge(m.Age)}
                    </p>
                    <p className="mt-2 line-clamp-2 text-xs" style={{ color: 'var(--text-muted)' }}>
                      {m.Description || 'Ready for adoption and care support.'}
                    </p>
                    <div
                      className="mt-3 flex items-center justify-between border-t pt-3 text-xs"
                      style={{ borderColor: 'var(--border)' }}
                    >
                      <span style={{ color: 'var(--text-muted)' }}>
                        Care runway:{' '}
                        <strong className="font-mono-num" style={{ color: 'var(--text-primary)' }}>
                          {formatMoney(m.care_budget_myr, currency)}
                        </strong>
                      </span>
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          onSponsorPet(m.PetID);
                        }}
                        className="inline-flex items-center gap-1 rounded-lg bg-[#F95738] px-3 py-1.5 font-semibold text-white hover:opacity-90"
                      >
                        <Heart className="h-3 w-3" /> Sponsor
                      </button>
                    </div>
                  </div>
                </SpotlightCard>
              ))}
            </div>
          </section>

          <TwinCardCanvas
            userImageUrl={previewUrl}
            twin={result.matches[selectedTwinIdx] ?? result.matches[0]}
            currency={currency}
            onDonated={onDonated}
          />
        </>
      )}
    </div>
  );
}
