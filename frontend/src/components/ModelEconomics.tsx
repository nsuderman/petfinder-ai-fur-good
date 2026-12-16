import { useEffect, useState } from 'react';
import { Activity, Cpu, Database, DollarSign, ShieldAlert } from 'lucide-react';
import { fetchHealth, fetchLedger, formatMoney } from '../api';
import type { Currency, LedgerSummary } from '../types';

interface ModelEconomicsProps {
  currency: Currency;
  ledger: LedgerSummary | null;
}

export function ModelEconomics({ currency, ledger }: ModelEconomicsProps) {
  const [health, setHealth] = useState<Record<string, unknown> | null>(null);
  const [metricsReport, setMetricsReport] = useState<Record<string, unknown> | null>(null);
  const [liveLedger, setLiveLedger] = useState<LedgerSummary | null>(ledger);

  // Unit economics interactive sliders
  const [mau, setMau] = useState(5000);
  const [convPct, setConvPct] = useState(3.0);
  const [avgGiftUsd, setAvgGiftUsd] = useState(8);

  useEffect(() => {
    fetchHealth().then(setHealth).catch(() => {});
    fetchLedger()
      .then((res) => {
        setLiveLedger(res.ledger);
        setMetricsReport(res.metrics_report);
      })
      .catch(() => {});
  }, [ledger]);

  const vpsCostMonthlyUsd = 6.0; // Basic 2 vCPU / 2 GB Linux VPS equivalent
  const apiCostPer1kUsd = 0.0; // Pure CPU ONNX + LightGBM, zero external LLM/vision APIs
  const totalMonthlyCostUsd = vpsCostMonthlyUsd + (mau / 1000) * apiCostPer1kUsd;
  const grossRaisedUsd = mau * (convPct / 100) * avgGiftUsd;
  const netToSheltersUsd = Math.max(0, grossRaisedUsd - totalMonthlyCostUsd);
  const costPer1kUsersUsd = totalMonthlyCostUsd / (mau / 1000);

  const m1 = (metricsReport?.model1_adoption as Record<string, unknown>) ?? null;
  const runwayCal = (m1?.care_runway_calibration as Array<Record<string, unknown>>) ?? [];

  return (
    <div className="space-y-6">
      {/* Telemetry & Unit Economics Calculator */}
      <div className="grid gap-5 lg:grid-cols-12">
        <section className="rounded-2xl border border-[#E7DFD3] bg-white p-6 lg:col-span-7">
          <div className="flex items-center gap-2 text-xs font-semibold text-[#1F6F5C]">
            <DollarSign className="h-4 w-4" /> Interactive Unit Economics Calculator (Per 1,000 Users)
          </div>
          <h2 className="mt-1.5 font-display text-2xl font-semibold text-[#1F1C18]">
            Near-Zero CPU Inference Economics
          </h2>
          <p className="mt-1 text-xs text-[#5E564C]">
            Because MobileNetV3 (16 MB ONNX) and LightGBM run locally on CPU with zero paid LLM or
            vision API calls, marginal inference cost per 1,000 users is effectively $0.00.
          </p>

          <div className="mt-5 grid gap-4 sm:grid-cols-3">
            <div>
              <div className="flex justify-between text-xs">
                <span className="text-[#5E564C]">Monthly Active Users</span>
                <strong className="font-mono-num">{mau.toLocaleString()}</strong>
              </div>
              <input
                type="range"
                min={1000}
                max={50000}
                step={1000}
                value={mau}
                onChange={(e) => setMau(Number(e.target.value))}
                className="mt-1.5 w-full accent-[#1F6F5C]"
              />
            </div>
            <div>
              <div className="flex justify-between text-xs">
                <span className="text-[#5E564C]">Donor Conversion</span>
                <strong className="font-mono-num">{convPct.toFixed(1)}%</strong>
              </div>
              <input
                type="range"
                min={1.0}
                max={5.0}
                step={0.5}
                value={convPct}
                onChange={(e) => setConvPct(Number(e.target.value))}
                className="mt-1.5 w-full accent-[#D95D39]"
              />
            </div>
            <div>
              <div className="flex justify-between text-xs">
                <span className="text-[#5E564C]">Avg Micro-Gift (USD)</span>
                <strong className="font-mono-num">${avgGiftUsd}</strong>
              </div>
              <input
                type="range"
                min={3}
                max={15}
                step={1}
                value={avgGiftUsd}
                onChange={(e) => setAvgGiftUsd(Number(e.target.value))}
                className="mt-1.5 w-full accent-[#1F1C18]"
              />
            </div>
          </div>

          <div className="mt-5 grid grid-cols-2 gap-3 sm:grid-cols-4">
            <div className="rounded-xl bg-[#FAF7F2] p-3">
              <div className="text-[11px] text-[#5E564C]">Cost / 1k MAU</div>
              <div className="font-mono-num mt-0.5 text-lg font-semibold text-[#1F6F5C]">
                ${costPer1kUsersUsd.toFixed(2)}
              </div>
            </div>
            <div className="rounded-xl bg-[#FAF7F2] p-3">
              <div className="text-[11px] text-[#5E564C]">Monthly Hosting</div>
              <div className="font-mono-num mt-0.5 text-lg font-semibold text-[#1F1C18]">
                ${totalMonthlyCostUsd.toFixed(2)}
              </div>
            </div>
            <div className="rounded-xl bg-[#FAF7F2] p-3">
              <div className="text-[11px] text-[#5E564C]">Projected Gross</div>
              <div className="font-mono-num mt-0.5 text-lg font-semibold text-[#1F1C18]">
                ${grossRaisedUsd.toLocaleString(undefined, { maximumFractionDigits: 0 })}
              </div>
            </div>
            <div className="rounded-xl bg-[#1F6F5C]/10 p-3">
              <div className="text-[11px] text-[#1F6F5C]">Net to Shelters</div>
              <div className="font-mono-num mt-0.5 text-lg font-semibold text-[#1F6F5C]">
                ${netToSheltersUsd.toLocaleString(undefined, { maximumFractionDigits: 0 })}
              </div>
            </div>
          </div>
        </section>

        <section className="rounded-2xl border border-[#E7DFD3] bg-white p-6 lg:col-span-5">
          <div className="flex items-center gap-2 text-xs font-semibold text-[#D95D39]">
            <Cpu className="h-4 w-4" /> Live Server Telemetry (CPU-Only)
          </div>
          <h3 className="mt-1.5 font-display text-xl font-semibold text-[#1F1C18]">
            Runtime Footprint
          </h3>
          <div className="mt-4 space-y-2.5 text-xs">
            <div className="flex justify-between border-b border-[#EFE8DC] pb-2">
              <span className="text-[#5E564C]">Vision Encoder</span>
              <span className="font-mono-num font-semibold text-[#1F1C18]">
                {String(health?.vision_backbone ?? 'mobilenetv3_large_100')} (
                {String(health?.vision_onnx_mb ?? 16.0)} MB)
              </span>
            </div>
            <div className="flex justify-between border-b border-[#EFE8DC] pb-2">
              <span className="text-[#5E564C]">PyTorch Imported in Serving</span>
              <span className="font-mono-num font-semibold text-[#1F6F5C]">
                {String(health?.torch_imported ?? false)}
              </span>
            </div>
            <div className="flex justify-between border-b border-[#EFE8DC] pb-2">
              <span className="text-[#5E564C]">Process RSS / Cold Load</span>
              <span className="font-mono-num font-semibold text-[#1F1C18]">
                {String(health?.rss_mb ?? '—')} MB / {String(health?.cold_load_ms ?? '—')} ms
              </span>
            </div>
            <div className="flex justify-between border-b border-[#EFE8DC] pb-2">
              <span className="text-[#5E564C]">Live Median Analyze / Twin</span>
              <span className="font-mono-num font-semibold text-[#1F1C18]">
                {health?.median_analyze_ms ? `${health.median_analyze_ms} ms` : 'Run intake'} /{' '}
                {health?.median_twin_ms ? `${health.median_twin_ms} ms` : 'Run twin'}
              </span>
            </div>
            <div className="flex justify-between">
              <span className="text-[#5E564C]">Requests Served This Session</span>
              <span className="font-mono-num font-semibold text-[#1F1C18]">
                {String(health?.requests_served ?? 0)}
              </span>
            </div>
          </div>
        </section>
      </div>

      {/* Validation Progression + Confounding */}
      <div className="grid gap-5 lg:grid-cols-12">
        <section className="rounded-2xl border border-[#E7DFD3] bg-white p-6 lg:col-span-7">
          <div className="flex items-center gap-2 text-xs font-semibold text-[#1F1C18]">
            <Activity className="h-4 w-4 text-[#1F6F5C]" /> 5-Fold RescuerID-Grouped Validation
          </div>
          <div className="mt-3 overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-[#E7DFD3] text-[#5E564C]">
                  <th className="py-2">Model</th>
                  <th className="py-2 text-right">Log-Loss</th>
                  <th className="py-2 text-right">QWK (Opt)</th>
                  <th className="py-2 text-right">P(&gt;30d) AUC</th>
                  <th className="py-2 text-right">ECE (Cal)</th>
                </tr>
              </thead>
              <tbody className="font-mono-num divide-y divide-[#EFE8DC]">
                <tr>
                  <td className="font-sans py-2 text-[#5E564C]">Baseline 0 (Class Prior)</td>
                  <td className="py-2 text-right">1.4654</td>
                  <td className="py-2 text-right">—</td>
                  <td className="py-2 text-right">0.4997</td>
                  <td className="py-2 text-right">0.0000</td>
                </tr>
                <tr>
                  <td className="font-sans py-2 text-[#5E564C]">Baseline 1 (Logistic Reg)</td>
                  <td className="py-2 text-right">1.4110</td>
                  <td className="py-2 text-right">0.2979</td>
                  <td className="py-2 text-right">0.6511</td>
                  <td className="py-2 text-right">0.0063</td>
                </tr>
                <tr>
                  <td className="font-sans py-2 text-[#5E564C]">Baseline 2 (LGBM Tab+Text)</td>
                  <td className="py-2 text-right">1.3679</td>
                  <td className="py-2 text-right">0.3566</td>
                  <td className="py-2 text-right">0.6876</td>
                  <td className="py-2 text-right">0.0063</td>
                </tr>
                <tr className="bg-[#1F6F5C]/6 font-semibold text-[#1F1C18]">
                  <td className="font-sans py-2">Model 1 Prod (Multimodal ONNX+VADER)</td>
                  <td className="py-2 text-right">1.3479</td>
                  <td className="py-2 text-right">0.4147</td>
                  <td className="py-2 text-right">0.7091</td>
                  <td className="py-2 text-right">0.0054</td>
                </tr>
              </tbody>
            </table>
          </div>

          {runwayCal.length > 0 && (
            <div className="mt-5">
              <div className="mb-2 text-xs font-semibold text-[#1F1C18]">
                Care-Runway Quartile Calibration (Predicted vs Actual P(&gt;30d))
              </div>
              <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                {runwayCal.map((q) => (
                  <div key={String(q.quartile)} className="rounded-xl bg-[#FAF7F2] p-2.5 text-xs">
                    <div className="font-semibold text-[#1F1C18]">{String(q.quartile)}</div>
                    <div className="font-mono-num mt-1 text-[#5E564C]">
                      Pred {Math.round(Number(q.pred_p_stay30) * 100)}% vs Actual{' '}
                      <strong className="text-[#1F6F5C]">
                        {Math.round(Number(q.actual_p_stay30) * 100)}%
                      </strong>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}
        </section>

        <section className="rounded-2xl border border-[#E7DFD3] bg-white p-6 lg:col-span-5">
          <div className="flex items-center gap-2 text-xs font-semibold text-[#C7821A]">
            <ShieldAlert className="h-4 w-4" /> Honest Causal &amp; Confounding Audit
          </div>
          <h3 className="mt-1.5 font-display text-xl font-semibold text-[#1F1C18]">
            Why We Don&apos;t Fake Sterilization Uplift
          </h3>
          <p className="mt-2 text-xs leading-relaxed text-[#5E564C]">
            Our Phase 1 age-stratified audit proved that{' '}
            <code className="rounded bg-[#FAF7F2] px-1">Sterilized=Yes</code> correlates with{' '}
            <strong>longer</strong> shelter stays in every age bracket (e.g., 4–12m: 66.5% vs 55.0%
            for No) because shelters sterilize animals <em>while</em> they wait in foster care.
          </p>
          <p className="mt-2 text-xs leading-relaxed text-[#5E564C]">
            Instead of naive observational counterfactuals, UntilHome prices{' '}
            <strong>need-based medical micro-grants</strong> directly from unmet intake flags,
            while highlighting verified visual/gallery levers (<strong>PhotoAmt=0</strong> has
            72.4% &gt;30d stays vs <strong>46.4%</strong> for 4–5 photos).
          </p>
          <div className="mt-4 rounded-xl border border-[#EFE8DC] bg-[#FAF7F2] p-3 text-xs text-[#5E564C]">
            <strong>Pawpularity Model 2:</strong> Blend OOF RMSE dropped from{' '}
            <span className="font-mono-num font-semibold text-[#1F1C18]">20.54</span> to{' '}
            <span className="font-mono-num font-semibold text-[#1F6F5C]">18.27</span> across 9,912
            photos; 12 composition flag classifiers average{' '}
            <span className="font-mono-num font-semibold text-[#1F6F5C]">0.8828</span> ROC-AUC.
          </div>
        </section>
      </div>

      {/* Live Simulated Fundraising Ledger */}
      <section className="rounded-2xl border border-[#E7DFD3] bg-white p-6">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Database className="h-4 w-4 text-[#1F6F5C]" />
            <h3 className="font-display text-lg font-semibold text-[#1F1C18]">
              Simulated Fundraising Ledger (SQLite Sandbox)
            </h3>
          </div>
          {liveLedger && (
            <span className="font-mono-num text-xs font-semibold text-[#1F6F5C]">
              {liveLedger.tx_count} pledges · {formatMoney(liveLedger.total_myr, currency)} raised
            </span>
          )}
        </div>
        <div className="mt-3 overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead>
              <tr className="border-b border-[#E7DFD3] text-[#5E564C]">
                <th className="py-2">Receipt</th>
                <th className="py-2">Pet</th>
                <th className="py-2">Donor</th>
                <th className="py-2">Items Funded</th>
                <th className="py-2">Hook</th>
                <th className="py-2 text-right">Amount</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#EFE8DC]">
              {(liveLedger?.recent_donations ?? []).map((tx) => (
                <tr key={tx.id}>
                  <td className="font-mono-num py-2 text-[#5E564C]">{tx.id}</td>
                  <td className="py-2 font-semibold text-[#1F1C18]">{tx.pet_name}</td>
                  <td className="py-2 text-[#5E564C]">{tx.donor_name}</td>
                  <td className="py-2 text-[#5E564C]">{tx.items.join(', ')}</td>
                  <td className="font-mono-num py-2 text-[11px] text-[#5E564C]">
                    {tx.payment_method}
                  </td>
                  <td className="font-mono-num py-2 text-right font-semibold text-[#1F6F5C]">
                    {formatMoney(tx.amount_myr, currency)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}
