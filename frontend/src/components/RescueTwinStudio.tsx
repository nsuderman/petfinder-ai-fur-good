import { useState, type ChangeEvent } from 'react';
import { motion } from 'framer-motion';
import { AlertTriangle, Camera, CheckCircle2, Heart, Sparkles, Upload } from 'lucide-react';
import { Bar, BarChart, Cell, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { formatAge, formatMoney, submitFindTwin } from '../api';
import type { Currency, DonationReceipt, FindTwinResponse, LedgerSummary } from '../types';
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
      <section className="rounded-2xl border border-[#E7DFD3] bg-white p-6 sm:p-7">
        <div className="grid gap-6 lg:grid-cols-12">
          <div className="lg:col-span-5">
            <div className="inline-flex items-center gap-1.5 rounded-full bg-[#FAF7F2] px-3 py-1 text-xs font-semibold text-[#D95D39]">
              <Camera className="h-3.5 w-3.5" /> MobileNetV3 ONNX · 14,652-Pet Gallery
            </div>
            <h2 className="mt-2.5 font-display text-2xl font-semibold text-[#1F1C18]">
              Find your pet&apos;s shelter doppelgänger.
            </h2>
            <p className="mt-1.5 text-sm leading-relaxed text-[#5E564C]">
              Upload any dog or cat photo. Our 16 MB ONNX encoder computes a 1,280-d embedding,
              grades photo appeal via Model 2 (Pawpularity + 12 composition flags), checks the OOD
              guard, and matches your pet&apos;s closest rescue twin.
            </p>

            <label className="mt-5 flex cursor-pointer flex-col items-center justify-center rounded-2xl border-2 border-dashed border-[#D7CBB8] bg-[#FAF7F2] p-6 text-center transition hover:border-[#D95D39]">
              <Upload className="h-6 w-6 text-[#D95D39]" />
              <span className="mt-2 text-sm font-semibold text-[#1F1C18]">
                Drop or select a pet photo
              </span>
              <span className="mt-0.5 text-xs text-[#5E564C]">JPG, PNG, or WEBP up to 10 MB</span>
              <input type="file" accept="image/*" onChange={handleFileChange} className="hidden" />
            </label>

            <div className="mt-4">
              <div className="mb-2 text-xs font-semibold text-[#5E564C]">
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
                        ? 'border-amber-300 bg-amber-50 text-amber-900 hover:bg-amber-100'
                        : 'border-[#E7DFD3] bg-[#FAF7F2] text-[#1F1C18] hover:border-[#D95D39]'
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
              <div className="flex h-full min-h-[290px] flex-col items-center justify-center rounded-2xl border border-[#EFE8DC] bg-[#FAF7F2] p-8 text-center">
                <Sparkles className="h-8 w-8 text-[#1F6F5C]" />
                <p className="mt-3 max-w-md text-sm text-[#5E564C]">
                  Select a sample photo on the left (or upload your own pet) to see live CPU ONNX
                  matching, Pawpularity radial scoring, and a shareable keepsake card.
                </p>
              </div>
            )}

            {loading && previewUrl && (
              <div className="relative flex h-full min-h-[290px] items-center justify-center overflow-hidden rounded-2xl border border-[#E7DFD3] bg-[#FAF7F2]">
                <img
                  src={previewUrl}
                  alt="Scanning"
                  className="h-44 w-44 rounded-xl object-cover opacity-60 blur-[1px]"
                />
                <motion.div
                  initial={{ y: '-100%' }}
                  animate={{ y: '100%' }}
                  transition={{ repeat: Infinity, duration: 1.2, ease: 'linear' }}
                  className="pointer-events-none absolute inset-x-0 h-16 bg-gradient-to-b from-transparent via-[#1F6F5C]/25 to-transparent"
                />
                <span className="absolute bottom-4 rounded-full bg-[#1F1C18] px-3.5 py-1 text-xs font-semibold text-white">
                  Running CPU ONNX Encoder &amp; Gallery Search...
                </span>
              </div>
            )}

            {error && (
              <div className="rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-800">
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
                  <div className="flex items-start gap-3 rounded-xl border border-amber-300 bg-amber-50 p-4 text-sm text-amber-950">
                    <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0 text-amber-700" />
                    <div>
                      <div className="font-semibold">
                        Non-Pet / Out-of-Distribution Guard Triggered
                      </div>
                      <p className="mt-0.5 text-xs leading-relaxed">
                        {result.ood_message} (Max gallery cosine:{' '}
                        <span className="font-mono-num font-semibold">
                          {result.max_gallery_similarity}
                        </span>{' '}
                        &lt; threshold{' '}
                        <span className="font-mono-num font-semibold">{result.ood_threshold}</span>)
                      </p>
                    </div>
                  </div>
                )}

                <div className="grid gap-4 sm:grid-cols-12">
                  <div className="sm:col-span-4">
                    <img
                      src={previewUrl}
                      alt="Uploaded pet"
                      className="aspect-square w-full rounded-xl border border-[#E7DFD3] object-cover"
                    />
                    <div className="mt-2 flex items-center justify-between text-xs text-[#5E564C]">
                      <span>
                        <strong className="text-[#1F1C18]">
                          {result.is_ood_non_pet ? 'Uncertain (OOD)' : result.predicted_species}
                        </strong>{' '}
                        ({Math.round(result.species_confidence * 100)}%)
                      </span>
                      <span className="font-mono-num">{result.latency_ms} ms CPU</span>
                    </div>
                  </div>

                  <div className="rounded-xl border border-[#E7DFD3] bg-[#FAF7F2] p-4 sm:col-span-8">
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
                        <div className="mb-1 text-[11px] font-semibold text-[#5E564C]">
                          Top Visual Composition Signals (Model 2)
                        </div>
                        <div style={{ width: '100%', height: 122 }}>
                          <ResponsiveContainer width="100%" height="100%">
                            <BarChart
                              data={flagChartData}
                              layout="vertical"
                              margin={{ top: 0, right: 10, left: 0, bottom: 0 }}
                            >
                              <XAxis type="number" domain={[0, 100]} hide />
                              <YAxis
                                type="category"
                                dataKey="flag"
                                width={78}
                                tick={{ fontSize: 10, fill: '#1F1C18' }}
                                axisLine={false}
                                tickLine={false}
                              />
                              <Tooltip
                                contentStyle={{
                                  backgroundColor: '#1F1C18',
                                  border: 'none',
                                  borderRadius: '8px',
                                  color: '#FAF7F2',
                                  fontSize: '11px',
                                }}
                                formatter={(v) => [`${v}%`, 'Confidence']}
                              />
                              <Bar dataKey="pct" radius={[0, 4, 4, 0]} barSize={10}>
                                {flagChartData.map((entry) => (
                                  <Cell
                                    key={entry.flag}
                                    fill={entry.pct >= 55 ? '#1F6F5C' : '#C7821A'}
                                  />
                                ))}
                              </Bar>
                            </BarChart>
                          </ResponsiveContainer>
                        </div>
                      </div>
                    </div>

                    {result.photo_coach.strengths.length > 0 && (
                      <div className="mt-2 flex flex-wrap gap-2 border-t border-[#E7DFD3] pt-2 text-[11px] text-[#1F6F5C]">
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
              <h3 className="font-display text-xl font-semibold text-[#1F1C18]">
                Closest Shelter Doppelgängers
              </h3>
              <span className="text-xs text-[#5E564C]">
                Click any twin below to update the Keepsake Card
              </span>
            </div>
            <div className="grid gap-4 md:grid-cols-3">
              {result.matches.slice(0, 3).map((m, idx) => (
                <SpotlightCard
                  key={m.PetID}
                  onClick={() => setSelectedTwinIdx(idx)}
                  className={`cursor-pointer ${
                    selectedTwinIdx === idx ? 'border-[#D95D39] ring-2 ring-[#D95D39]/25' : ''
                  }`}
                >
                  <div className="relative aspect-[4/3] bg-[#EFE8DC]">
                    <img
                      src={`/api/pet-image/${m.PetID}`}
                      alt={m.Name}
                      className="h-full w-full object-cover"
                    />
                    <span className="font-mono-num absolute left-3 top-3 rounded-full bg-[#1F1C18]/85 px-2.5 py-0.5 text-xs font-semibold text-white">
                      {m.match_pct}% Match
                    </span>
                  </div>
                  <div className="p-4">
                    <div className="flex items-baseline justify-between">
                      <h4 className="font-display text-lg font-semibold text-[#1F1C18]">
                        {m.Name}
                      </h4>
                      <span className="text-xs text-[#5E564C]">{m.StateName}</span>
                    </div>
                    <p className="text-xs text-[#5E564C]">
                      {m.BreedName} · {formatAge(m.Age)}
                    </p>
                    <p className="mt-2 line-clamp-2 text-xs text-[#5E564C]">
                      {m.Description || 'Ready for adoption and care support.'}
                    </p>
                    <div className="mt-3 flex items-center justify-between border-t border-[#EFE8DC] pt-3 text-xs">
                      <span className="text-[#5E564C]">
                        Care runway:{' '}
                        <strong className="font-mono-num text-[#1F1C18]">
                          {formatMoney(m.care_budget_myr, currency)}
                        </strong>
                      </span>
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          onSponsorPet(m.PetID);
                        }}
                        className="inline-flex items-center gap-1 rounded-lg bg-[#D95D39] px-3 py-1.5 font-semibold text-white hover:bg-[#C14D2B]"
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
