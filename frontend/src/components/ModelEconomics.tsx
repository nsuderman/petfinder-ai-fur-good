import { useEffect, useState } from 'react';
import { Activity, Cpu, Database, DollarSign, ShieldAlert } from 'lucide-react';
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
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
      {/* Row 1: Unit Economics Calculator + Live Telemetry */}
      <div className="grid gap-5 lg:grid-cols-12">
        <section className="rounded-2xl border border-[#E7DFD3] bg-white p-6 lg:col-span-7">
          <div className="flex items-center gap-2 text-xs font-semibold text-[#1F6F5C]">
            <DollarSign className="h-4 w-4" /> Interactive Unit Economics &amp; Margin Curve
          </div>
          <h2 className="mt-1.5 font-display text-2xl font-semibold text-[#1F1C18]">
            Near-Zero CPU Inference Economics
          </h2>
          <p className="mt-1 text-xs text-[#5E564C]">
            16 MB MobileNetV3 ONNX + LightGBM run locally on CPU with $0.00 external API spend.
          </p>

          <div className="mt-4 grid gap-4 sm:grid-cols-3">
            <div>
              <div className="flex justify-between text-xs">
                <span className="text-[#5E564C]">MAU</span>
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
                <span className="text-[#5E564C]">Conversion</span>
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
                <span className="text-[#5E564C]">Avg Gift (USD)</span>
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

          <div className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-4">
            <div className="rounded-xl bg-[#FAF7F2] p-3">
              <div className="text-[11px] text-[#5E564C]">Cost / 1k MAU</div>
              <div className="font-mono-num mt-0.5 text-lg font-semibold text-[#1F6F5C]">
                ${costPer1kUsersUsd.toFixed(2)}
              </div>
            </div>
            <div className="rounded-xl bg-[#FAF7F2] p-3">
              <div className="text-[11px] text-[#5E564C]">Flat VPS Cost</div>
              <div className="font-mono-num mt-0.5 text-lg font-semibold text-[#1F1C18]">
                ${totalMonthlyCostUsd.toFixed(2)}/mo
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

          <div className="mt-4" style={{ width: '100%', height: 155 }}>
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart data={unitMarginCurve} margin={{ top: 8, right: 12, left: -12, bottom: 0 }}>
                <defs>
                  <linearGradient id="grossGrad" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%" stopColor="#1F6F5C" stopOpacity={0.32} />
                    <stop offset="95%" stopColor="#1F6F5C" stopOpacity={0.02} />
                  </linearGradient>
                </defs>
                <CartesianGrid strokeDasharray="3 3" stroke="#EFE8DC" vertical={false} />
                <XAxis dataKey="users" tick={{ fontSize: 10, fill: '#5E564C' }} />
                <YAxis tick={{ fontSize: 10, fill: '#5E564C' }} unit="$" />
                <Tooltip
                  contentStyle={{
                    backgroundColor: '#1F1C18',
                    border: 'none',
                    borderRadius: '8px',
                    color: '#FAF7F2',
                    fontSize: '11px',
                  }}
                />
                <Area
                  type="monotone"
                  dataKey="grossUsd"
                  name="Funds Raised ($)"
                  stroke="#1F6F5C"
                  strokeWidth={2}
                  fill="url(#grossGrad)"
                />
                <Line
                  type="monotone"
                  dataKey="infraUsd"
                  name="VPS Cost ($)"
                  stroke="#D95D39"
                  strokeWidth={2}
                />
              </AreaChart>
            </ResponsiveContainer>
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

          {analytics && (
            <div className="mt-5 rounded-xl border border-[#EFE8DC] bg-[#FAF7F2] p-4">
              <div className="mb-2 text-xs font-semibold text-[#1F1C18]">
                14,652-Pet Cohort Survival Curves (Day 0–120)
              </div>
              <div style={{ width: '100%', height: 155 }}>
                <ResponsiveContainer width="100%" height="100%">
                  <LineChart
                    data={analytics.survival_curves}
                    margin={{ top: 4, right: 10, left: -18, bottom: 0 }}
                  >
                    <CartesianGrid strokeDasharray="3 3" stroke="#E7DFD3" vertical={false} />
                    <XAxis dataKey="day" tick={{ fontSize: 10, fill: '#5E564C' }} />
                    <YAxis domain={[0, 100]} tick={{ fontSize: 10, fill: '#5E564C' }} unit="%" />
                    <Tooltip
                      contentStyle={{
                        backgroundColor: '#1F1C18',
                        border: 'none',
                        borderRadius: '8px',
                        color: '#FAF7F2',
                        fontSize: '11px',
                      }}
                    />
                    <Line
                      type="monotone"
                      dataKey="urgent_pct"
                      name="Urgent Cohort (%)"
                      stroke="#D95D39"
                      strokeWidth={2}
                      dot={false}
                    />
                    <Line
                      type="monotone"
                      dataKey="moderate_pct"
                      name="Elevated (%)"
                      stroke="#C7821A"
                      strokeWidth={2}
                      dot={false}
                    />
                    <Line
                      type="monotone"
                      dataKey="fast_pct"
                      name="Fast Mover (%)"
                      stroke="#1F6F5C"
                      strokeWidth={2}
                      dot={false}
                    />
                  </LineChart>
                </ResponsiveContainer>
              </div>
            </div>
          )}
        </section>
      </div>

      {/* Row 2: State Funding Gaps + Confounding & Photo Lift Charts */}
      {analytics && (
        <div className="grid gap-5 lg:grid-cols-12">
          <section className="rounded-2xl border border-[#E7DFD3] bg-white p-6 lg:col-span-6">
            <div className="flex items-center gap-2 text-xs font-semibold text-[#1F1C18]">
              <Activity className="h-4 w-4 text-[#D95D39]" /> Portfolio Care Runway Gap by State
            </div>
            <p className="mt-1 text-xs text-[#5E564C]">
              Total estimated shelter care budget across top 8 Malaysian states (14,652 gallery pets).
            </p>
            <div className="mt-3" style={{ width: '100%', height: 225 }}>
              <ResponsiveContainer width="100%" height="100%">
                <BarChart
                  data={analytics.state_funding_gaps}
                  layout="vertical"
                  margin={{ top: 4, right: 18, left: 6, bottom: 0 }}
                >
                  <CartesianGrid strokeDasharray="3 3" stroke="#EFE8DC" horizontal={false} />
                  <XAxis type="number" tick={{ fontSize: 10, fill: '#5E564C' }} />
                  <YAxis
                    type="category"
                    dataKey="state"
                    width={98}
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
                    formatter={(v) => [`RM ${Number(v ?? 0).toLocaleString()}`, 'Care Budget']}
                  />
                  <Bar dataKey="total_budget_myr" fill="#D95D39" radius={[0, 6, 6, 0]} barSize={15} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          </section>

          <section className="rounded-2xl border border-[#E7DFD3] bg-white p-6 lg:col-span-6">
            <div className="flex items-center gap-2 text-xs font-semibold text-[#C7821A]">
              <ShieldAlert className="h-4 w-4" /> Confounding Discovery: Sterilized vs Age
            </div>
            <p className="mt-1 text-xs text-[#5E564C]">
              Sterilized=Yes shows higher P(&gt;30d) inside <em>every</em> age bracket (reverse
              causality in shelter care), so we price need-based care instead of fake causal uplift.
            </p>
            <div className="mt-3" style={{ width: '100%', height: 225 }}>
              <ResponsiveContainer width="100%" height="100%">
                <BarChart
                  data={analytics.confounding_chart}
                  margin={{ top: 8, right: 12, left: -16, bottom: 0 }}
                >
                  <CartesianGrid strokeDasharray="3 3" stroke="#EFE8DC" vertical={false} />
                  <XAxis dataKey="age_bracket" tick={{ fontSize: 10, fill: '#1F1C18' }} />
                  <YAxis domain={[0, 80]} tick={{ fontSize: 10, fill: '#5E564C' }} unit="%" />
                  <Tooltip
                    contentStyle={{
                      backgroundColor: '#1F1C18',
                      border: 'none',
                      borderRadius: '8px',
                      color: '#FAF7F2',
                      fontSize: '11px',
                    }}
                  />
                  <Legend wrapperStyle={{ fontSize: '11px' }} />
                  <Bar
                    dataKey="sterilized_yes_pct"
                    name="Sterilized=Yes P(>30d)"
                    fill="#D95D39"
                    radius={[4, 4, 0, 0]}
                  />
                  <Bar
                    dataKey="sterilized_no_pct"
                    name="Sterilized=No P(>30d)"
                    fill="#1F6F5C"
                    radius={[4, 4, 0, 0]}
                  />
                </BarChart>
              </ResponsiveContainer>
            </div>
          </section>
        </div>
      )}

      {/* Row 3: Validation Table + Calibration & PhotoAmt Charts */}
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

          {analytics && (
            <div className="mt-4">
              <div className="mb-1 text-xs font-semibold text-[#1F1C18]">
                Quartile Reliability (Predicted vs Actual P(&gt;30d))
              </div>
              <div style={{ width: '100%', height: 155 }}>
                <ResponsiveContainer width="100%" height="100%">
                  <LineChart
                    data={analytics.calibration_points}
                    margin={{ top: 8, right: 16, left: -18, bottom: 0 }}
                  >
                    <CartesianGrid strokeDasharray="3 3" stroke="#EFE8DC" vertical={false} />
                    <XAxis dataKey="quartile" tick={{ fontSize: 10, fill: '#1F1C18' }} />
                    <YAxis domain={[20, 80]} tick={{ fontSize: 10, fill: '#5E564C' }} unit="%" />
                    <Tooltip
                      contentStyle={{
                        backgroundColor: '#1F1C18',
                        border: 'none',
                        borderRadius: '8px',
                        color: '#FAF7F2',
                        fontSize: '11px',
                      }}
                    />
                    <Legend wrapperStyle={{ fontSize: '11px' }} />
                    <Line
                      type="monotone"
                      dataKey="pred_pct"
                      name="Predicted %"
                      stroke="#1F1C18"
                      strokeDasharray="4 4"
                      strokeWidth={2}
                    />
                    <Line
                      type="monotone"
                      dataKey="actual_pct"
                      name="Actual %"
                      stroke="#1F6F5C"
                      strokeWidth={2.5}
                    />
                  </LineChart>
                </ResponsiveContainer>
              </div>
            </div>
          )}
        </section>

        <section className="rounded-2xl border border-[#E7DFD3] bg-white p-6 lg:col-span-5">
          <h3 className="font-display text-lg font-semibold text-[#1F1C18]">
            Actionable Photo Count Lift
          </h3>
          <p className="mt-1 text-xs text-[#5E564C]">
            Listings with 0 photos see a <strong>72.4%</strong> long-stay rate vs{' '}
            <strong>46.4%</strong> for 4–5 photos—powering our Photo Coach recommendations.
          </p>
          {analytics && (
            <div className="mt-3" style={{ width: '100%', height: 195 }}>
              <ResponsiveContainer width="100%" height="100%">
                <BarChart
                  data={analytics.photo_lift_chart}
                  margin={{ top: 8, right: 12, left: -18, bottom: 0 }}
                >
                  <CartesianGrid strokeDasharray="3 3" stroke="#EFE8DC" vertical={false} />
                  <XAxis dataKey="bucket" tick={{ fontSize: 10, fill: '#1F1C18' }} />
                  <YAxis domain={[0, 80]} tick={{ fontSize: 10, fill: '#5E564C' }} unit="%" />
                  <Tooltip
                    contentStyle={{
                      backgroundColor: '#1F1C18',
                      border: 'none',
                      borderRadius: '8px',
                      color: '#FAF7F2',
                      fontSize: '11px',
                    }}
                    formatter={(v) => [`${v}%`, 'P(Stay > 30d)']}
                  />
                  <Bar dataKey="p_stay30_pct" radius={[6, 6, 0, 0]} barSize={28}>
                    {analytics.photo_lift_chart.map((entry) => (
                      <Cell
                        key={entry.bucket}
                        fill={entry.bucket === '0' ? '#D95D39' : '#1F6F5C'}
                      />
                    ))}
                  </Bar>
                </BarChart>
              </ResponsiveContainer>
            </div>
          )}
          <div className="mt-3 rounded-xl border border-[#EFE8DC] bg-[#FAF7F2] p-3 text-xs text-[#5E564C]">
            <strong>Pawpularity Model 2:</strong> Blend OOF RMSE dropped from{' '}
            <span className="font-mono-num font-semibold text-[#1F1C18]">20.54</span> →{' '}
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
