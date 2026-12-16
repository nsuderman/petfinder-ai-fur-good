import { useEffect, useState } from 'react';
import { Activity, Cpu, Database, DollarSign, ShieldAlert } from 'lucide-react';
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  Legend,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { fetchHealth, fetchShelterAnalytics, formatMoney } from '../api';
import type { Currency, LedgerSummary, PortfolioAnalytics } from '../types';
import { EvilCapsuleBarChart, EvilGlowingSurvivalChart } from './EvilCharts';

interface ModelEconomicsProps {
  currency: Currency;
  ledger: LedgerSummary | null;
}

export function ModelEconomics({ currency, ledger }: ModelEconomicsProps) {
  const [health, setHealth] = useState<Record<string, unknown> | null>(null);
  const [analytics, setAnalytics] = useState<PortfolioAnalytics | null>(null);

  const [mau, setMau] = useState(5000);
  const [convPct, setConvPct] = useState(3.0);
  const [avgGiftUsd, setAvgGiftUsd] = useState(8);

  useEffect(() => {
    fetchHealth().then(setHealth).catch(() => {});
    fetchShelterAnalytics().then(setAnalytics).catch(() => {});
  }, [ledger]);

  const vpsCostMonthlyUsd = 6.0;
  const totalMonthlyCostUsd = vpsCostMonthlyUsd;
  const grossRaisedUsd = mau * (convPct / 100) * avgGiftUsd;
  const netToSheltersUsd = Math.max(0, grossRaisedUsd - totalMonthlyCostUsd);
  const costPer1kUsersUsd = totalMonthlyCostUsd / (mau / 1000);

  const unitMarginCurve = [1000, 2500, 5000, 10000, 25000, 50000].map((users) => {
    const gross = Math.round(users * (convPct / 100) * avgGiftUsd);
    return {
      users: `${users / 1000}k`,
      grossUsd: gross,
      infraUsd: vpsCostMonthlyUsd,
    };
  });

  const liveLedger = analytics?.ledger ?? ledger;

  return (
    <div className="space-y-6">
      <div className="grid gap-5 lg:grid-cols-12">
        <section className="studio-card p-6 lg:col-span-7">
          <div className="flex items-center gap-2 text-xs font-semibold text-[#10B981]">
            <DollarSign className="h-4 w-4" /> Interactive Unit Economics &amp; Margin Curve
          </div>
          <h2 className="mt-1.5 font-display text-2xl font-semibold">
            Near-Zero CPU Inference Economics
          </h2>
          <p className="mt-1 text-xs" style={{ color: 'var(--text-muted)' }}>
            16 MB MobileNetV3 ONNX + LightGBM run locally on CPU with $0.00 external API spend.
          </p>

          <div className="mt-4 grid gap-4 sm:grid-cols-3">
            <div>
              <div className="flex justify-between text-xs">
                <span style={{ color: 'var(--text-muted)' }}>MAU</span>
                <strong className="font-mono-num">{mau.toLocaleString()}</strong>
              </div>
              <input
                type="range"
                min={1000}
                max={50000}
                step={1000}
                value={mau}
                onChange={(e) => setMau(Number(e.target.value))}
                className="mt-1.5 w-full accent-[#10B981]"
              />
            </div>
            <div>
              <div className="flex justify-between text-xs">
                <span style={{ color: 'var(--text-muted)' }}>Conversion</span>
                <strong className="font-mono-num">{convPct.toFixed(1)}%</strong>
              </div>
              <input
                type="range"
                min={1.0}
                max={5.0}
                step={0.5}
                value={convPct}
                onChange={(e) => setConvPct(Number(e.target.value))}
                className="mt-1.5 w-full accent-[#F95738]"
              />
            </div>
            <div>
              <div className="flex justify-between text-xs">
                <span style={{ color: 'var(--text-muted)' }}>Avg Gift (USD)</span>
                <strong className="font-mono-num">${avgGiftUsd}</strong>
              </div>
              <input
                type="range"
                min={3}
                max={15}
                step={1}
                value={avgGiftUsd}
                onChange={(e) => setAvgGiftUsd(Number(e.target.value))}
                className="mt-1.5 w-full accent-[#0EA5E9]"
              />
            </div>
          </div>

          <div className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-4">
            <div className="studio-subtle rounded-xl p-3">
              <div className="text-[11px]" style={{ color: 'var(--text-muted)' }}>
                Cost / 1k MAU
              </div>
              <div className="font-mono-num mt-0.5 text-lg font-semibold text-[#10B981]">
                ${costPer1kUsersUsd.toFixed(2)}
              </div>
            </div>
            <div className="studio-subtle rounded-xl p-3">
              <div className="text-[11px]" style={{ color: 'var(--text-muted)' }}>
                Flat VPS Cost
              </div>
              <div className="font-mono-num mt-0.5 text-lg font-semibold">
                ${totalMonthlyCostUsd.toFixed(2)}/mo
              </div>
            </div>
            <div className="studio-subtle rounded-xl p-3">
              <div className="text-[11px]" style={{ color: 'var(--text-muted)' }}>
                Projected Gross
              </div>
              <div className="font-mono-num mt-0.5 text-lg font-semibold">
                ${grossRaisedUsd.toLocaleString(undefined, { maximumFractionDigits: 0 })}
              </div>
            </div>
            <div className="rounded-xl border border-[#10B981]/30 bg-[#10B981]/10 p-3">
              <div className="text-[11px] text-[#10B981]">Net to Shelters</div>
              <div className="font-mono-num mt-0.5 text-lg font-semibold text-[#10B981]">
                ${netToSheltersUsd.toLocaleString(undefined, { maximumFractionDigits: 0 })}
              </div>
            </div>
          </div>

          <div className="mt-4" style={{ width: '100%', height: 155 }}>
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart data={unitMarginCurve} margin={{ top: 8, right: 12, left: -12, bottom: 0 }}>
                <defs>
                  <linearGradient id="grossGradEcon" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%" stopColor="#10B981" stopOpacity={0.32} />
                    <stop offset="95%" stopColor="#10B981" stopOpacity={0.0} />
                  </linearGradient>
                </defs>
                <CartesianGrid strokeDasharray="2 4" stroke="var(--border)" vertical={false} />
                <XAxis dataKey="users" tick={{ fontSize: 10, fill: 'var(--text-muted)' }} axisLine={false} />
                <YAxis tick={{ fontSize: 10, fill: 'var(--text-muted)' }} unit="$" axisLine={false} />
                <Tooltip
                  contentStyle={{
                    backgroundColor: 'var(--tooltip-bg)',
                    borderColor: 'var(--border-strong)',
                    borderRadius: '10px',
                    color: 'var(--tooltip-text)',
                    fontSize: '11px',
                  }}
                />
                <Area
                  type="monotone"
                  dataKey="grossUsd"
                  name="Funds Raised ($)"
                  stroke="#10B981"
                  strokeWidth={2.2}
                  fill="url(#grossGradEcon)"
                />
                <Line
                  type="monotone"
                  dataKey="infraUsd"
                  name="VPS Cost ($)"
                  stroke="#F95738"
                  strokeWidth={2}
                />
              </AreaChart>
            </ResponsiveContainer>
          </div>
        </section>

        <section className="studio-card p-6 lg:col-span-5">
          <div className="flex items-center gap-2 text-xs font-semibold text-[#0EA5E9]">
            <Cpu className="h-4 w-4" /> Live Server Telemetry (CPU-Only)
          </div>
          <h3 className="mt-1.5 font-display text-xl font-semibold">Runtime Footprint</h3>
          <div className="mt-4 space-y-2.5 text-xs">
            <div className="flex justify-between border-b pb-2" style={{ borderColor: 'var(--border)' }}>
              <span style={{ color: 'var(--text-muted)' }}>Vision Encoder</span>
              <span className="font-mono-num font-semibold">
                {String(health?.vision_backbone ?? 'mobilenetv3_large_100')} (
                {String(health?.vision_onnx_mb ?? 16.0)} MB)
              </span>
            </div>
            <div className="flex justify-between border-b pb-2" style={{ borderColor: 'var(--border)' }}>
              <span style={{ color: 'var(--text-muted)' }}>PyTorch Imported in Serving</span>
              <span className="font-mono-num font-semibold text-[#10B981]">
                {String(health?.torch_imported ?? false)}
              </span>
            </div>
            <div className="flex justify-between border-b pb-2" style={{ borderColor: 'var(--border)' }}>
              <span style={{ color: 'var(--text-muted)' }}>Process RSS / Cold Load</span>
              <span className="font-mono-num font-semibold">
                {String(health?.rss_mb ?? '—')} MB / {String(health?.cold_load_ms ?? '—')} ms
              </span>
            </div>
            <div className="flex justify-between border-b pb-2" style={{ borderColor: 'var(--border)' }}>
              <span style={{ color: 'var(--text-muted)' }}>Live Median Analyze / Twin</span>
              <span className="font-mono-num font-semibold">
                {health?.median_analyze_ms ? `${health.median_analyze_ms} ms` : 'Run intake'} /{' '}
                {health?.median_twin_ms ? `${health.median_twin_ms} ms` : 'Run twin'}
              </span>
            </div>
            <div className="flex justify-between">
              <span style={{ color: 'var(--text-muted)' }}>Requests Served This Session</span>
              <span className="font-mono-num font-semibold">
                {String(health?.requests_served ?? 0)}
              </span>
            </div>
          </div>

          {analytics && (
            <div className="studio-subtle mt-5 rounded-xl p-4">
              <div className="mb-1 text-xs font-semibold">
                14,652-Pet Cohort Survival Curves (Day 0–120)
              </div>
              <EvilGlowingSurvivalChart data={analytics.survival_curves} height={155} />
            </div>
          )}
        </section>
      </div>

      {analytics && (
        <div className="grid gap-5 lg:grid-cols-12">
          <section className="studio-card p-6 lg:col-span-6">
            <div className="flex items-center gap-2 text-xs font-semibold">
              <Activity className="h-4 w-4 text-[#F95738]" /> Portfolio Care Runway Gap by State
            </div>
            <p className="mt-1 text-xs" style={{ color: 'var(--text-muted)' }}>
              Total estimated shelter care budget across top 8 Malaysian states (MYR).
            </p>
            <div className="mt-3">
              <EvilCapsuleBarChart
                data={analytics.state_funding_gaps}
                xKey="state"
                yKey="total_budget_myr"
                valuePrefix="RM "
                barColor="#F95738"
                height={230}
              />
            </div>
          </section>

          <section className="studio-card p-6 lg:col-span-6">
            <div className="flex items-center gap-2 text-xs font-semibold text-[#F59E0B]">
              <ShieldAlert className="h-4 w-4" /> Confounding Discovery: Sterilized vs Age
            </div>
            <p className="mt-1 text-xs" style={{ color: 'var(--text-muted)' }}>
              Sterilized=Yes shows higher P(&gt;30d) inside <em>every</em> age bracket (reverse
              causality in shelter care), so we price need-based care instead of fake causal uplift.
            </p>
            <div className="mt-3" style={{ width: '100%', height: 225 }}>
              <ResponsiveContainer width="100%" height="100%">
                <BarChart
                  data={analytics.confounding_chart}
                  margin={{ top: 8, right: 12, left: -16, bottom: 0 }}
                >
                  <CartesianGrid strokeDasharray="2 4" stroke="var(--border)" vertical={false} />
                  <XAxis dataKey="age_bracket" tick={{ fontSize: 10, fill: 'var(--text-primary)' }} axisLine={false} />
                  <YAxis domain={[0, 80]} tick={{ fontSize: 10, fill: 'var(--text-muted)' }} unit="%" axisLine={false} />
                  <Tooltip
                    contentStyle={{
                      backgroundColor: 'var(--tooltip-bg)',
                      borderColor: 'var(--border-strong)',
                      borderRadius: '10px',
                      color: 'var(--tooltip-text)',
                      fontSize: '11px',
                    }}
                  />
                  <Legend wrapperStyle={{ fontSize: '11px' }} />
                  <Bar
                    dataKey="sterilized_yes_pct"
                    name="Sterilized=Yes P(>30d)"
                    fill="#F95738"
                    radius={[6, 6, 0, 0]}
                  />
                  <Bar
                    dataKey="sterilized_no_pct"
                    name="Sterilized=No P(>30d)"
                    fill="#10B981"
                    radius={[6, 6, 0, 0]}
                  />
                </BarChart>
              </ResponsiveContainer>
            </div>
          </section>
        </div>
      )}

      <div className="grid gap-5 lg:grid-cols-12">
        <section className="studio-card p-6 lg:col-span-7">
          <div className="flex items-center gap-2 text-xs font-semibold">
            <Activity className="h-4 w-4 text-[#10B981]" /> 5-Fold RescuerID-Grouped Validation
          </div>
          <div className="mt-3 overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b" style={{ borderColor: 'var(--border)', color: 'var(--text-muted)' }}>
                  <th className="py-2">Model</th>
                  <th className="py-2 text-right">Log-Loss</th>
                  <th className="py-2 text-right">QWK (Opt)</th>
                  <th className="py-2 text-right">P(&gt;30d) AUC</th>
                  <th className="py-2 text-right">ECE (Cal)</th>
                </tr>
              </thead>
              <tbody className="font-mono-num divide-y" style={{ borderColor: 'var(--border)' }}>
                <tr style={{ color: 'var(--text-muted)' }}>
                  <td className="font-sans py-2">Baseline 0 (Class Prior)</td>
                  <td className="py-2 text-right">1.4654</td>
                  <td className="py-2 text-right">—</td>
                  <td className="py-2 text-right">0.4997</td>
                  <td className="py-2 text-right">0.0000</td>
                </tr>
                <tr style={{ color: 'var(--text-muted)' }}>
                  <td className="font-sans py-2">Baseline 1 (Logistic Reg)</td>
                  <td className="py-2 text-right">1.4110</td>
                  <td className="py-2 text-right">0.2979</td>
                  <td className="py-2 text-right">0.6511</td>
                  <td className="py-2 text-right">0.0063</td>
                </tr>
                <tr style={{ color: 'var(--text-muted)' }}>
                  <td className="font-sans py-2">Baseline 2 (LGBM Tab+Text)</td>
                  <td className="py-2 text-right">1.3679</td>
                  <td className="py-2 text-right">0.3566</td>
                  <td className="py-2 text-right">0.6876</td>
                  <td className="py-2 text-right">0.0063</td>
                </tr>
                <tr className="bg-[#10B981]/10 font-semibold">
                  <td className="font-sans py-2">Model 1 Prod (Multimodal ONNX+VADER)</td>
                  <td className="py-2 text-right">1.3479</td>
                  <td className="py-2 text-right">0.4147</td>
                  <td className="py-2 text-right">0.7091</td>
                  <td className="py-2 text-right">0.0054</td>
                </tr>
              </tbody>
            </table>
          </div>

          {analytics && (
            <div className="mt-4">
              <div className="mb-1 text-xs font-semibold">
                Quartile Reliability (Predicted vs Actual P(&gt;30d))
              </div>
              <div style={{ width: '100%', height: 155 }}>
                <ResponsiveContainer width="100%" height="100%">
                  <LineChart
                    data={analytics.calibration_points}
                    margin={{ top: 8, right: 16, left: -18, bottom: 0 }}
                  >
                    <CartesianGrid strokeDasharray="2 4" stroke="var(--border)" vertical={false} />
                    <XAxis dataKey="quartile" tick={{ fontSize: 10, fill: 'var(--text-primary)' }} axisLine={false} />
                    <YAxis domain={[20, 80]} tick={{ fontSize: 10, fill: 'var(--text-muted)' }} unit="%" axisLine={false} />
                    <Tooltip
                      contentStyle={{
                        backgroundColor: 'var(--tooltip-bg)',
                        borderColor: 'var(--border-strong)',
                        borderRadius: '10px',
                        color: 'var(--tooltip-text)',
                        fontSize: '11px',
                      }}
                    />
                    <Legend wrapperStyle={{ fontSize: '11px' }} />
                    <Line
                      type="monotone"
                      dataKey="pred_pct"
                      name="Predicted %"
                      stroke="var(--text-muted)"
                      strokeDasharray="4 4"
                      strokeWidth={2}
                    />
                    <Line
                      type="monotone"
                      dataKey="actual_pct"
                      name="Actual %"
                      stroke="#10B981"
                      strokeWidth={2.5}
                    />
                  </LineChart>
                </ResponsiveContainer>
              </div>
            </div>
          )}
        </section>

        <section className="studio-card p-6 lg:col-span-5">
          <h3 className="font-display text-lg font-semibold">Actionable Photo Count Lift</h3>
          <p className="mt-1 text-xs" style={{ color: 'var(--text-muted)' }}>
            Listings with 0 photos see a <strong>72.4%</strong> long-stay rate vs{' '}
            <strong>46.4%</strong> for 4–5 photos—powering our Photo Coach recommendations.
          </p>
          {analytics && (
            <div className="mt-3">
              <EvilCapsuleBarChart
                data={analytics.photo_lift_chart}
                xKey="bucket"
                yKey="p_stay30_pct"
                valueSuffix="%"
                barColor="#10B981"
                height={195}
                vertical={false}
              />
            </div>
          )}
          <div className="studio-subtle mt-3 rounded-xl p-3 text-xs" style={{ color: 'var(--text-muted)' }}>
            <strong style={{ color: 'var(--text-primary)' }}>Pawpularity Model 2:</strong> Blend OOF
            RMSE dropped from <span className="font-mono-num font-semibold">20.54</span> →{' '}
            <span className="font-mono-num font-semibold text-[#10B981]">18.27</span> across 9,912
            photos; 12 composition flag classifiers average{' '}
            <span className="font-mono-num font-semibold text-[#10B981]">0.8828</span> ROC-AUC.
          </div>
        </section>
      </div>

      <section className="studio-card p-6">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Database className="h-4 w-4 text-[#10B981]" />
            <h3 className="font-display text-lg font-semibold">
              Simulated Fundraising Ledger (SQLite Sandbox)
            </h3>
          </div>
          {liveLedger && (
            <span className="font-mono-num text-xs font-semibold text-[#10B981]">
              {liveLedger.tx_count} pledges · {formatMoney(liveLedger.total_myr, currency)} raised
            </span>
          )}
        </div>
        <div className="mt-3 overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead>
              <tr className="border-b" style={{ borderColor: 'var(--border)', color: 'var(--text-muted)' }}>
                <th className="py-2">Receipt</th>
                <th className="py-2">Pet</th>
                <th className="py-2">Donor</th>
                <th className="py-2">Items Funded</th>
                <th className="py-2">Hook</th>
                <th className="py-2 text-right">Amount</th>
              </tr>
            </thead>
            <tbody className="divide-y" style={{ borderColor: 'var(--border)' }}>
              {(liveLedger?.recent_donations ?? []).map((tx) => (
                <tr key={tx.id}>
                  <td className="font-mono-num py-2" style={{ color: 'var(--text-muted)' }}>
                    {tx.id}
                  </td>
                  <td className="py-2 font-semibold">{tx.pet_name}</td>
                  <td className="py-2" style={{ color: 'var(--text-muted)' }}>
                    {tx.donor_name}
                  </td>
                  <td className="py-2" style={{ color: 'var(--text-muted)' }}>
                    {tx.items.join(', ')}
                  </td>
                  <td className="font-mono-num py-2 text-[11px]" style={{ color: 'var(--text-muted)' }}>
                    {tx.payment_method}
                  </td>
                  <td className="font-mono-num py-2 text-right font-semibold text-[#10B981]">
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
