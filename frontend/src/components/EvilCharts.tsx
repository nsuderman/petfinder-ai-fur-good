import { useId } from 'react';
import { motion } from 'framer-motion';
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  ComposedChart,
  Line,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';

function CustomTooltip({
  active,
  payload,
  label,
  unit = '',
  prefix = '',
}: {
  active?: boolean;
  payload?: Array<{ name?: string; value?: number; color?: string }>;
  label?: string | number;
  unit?: string;
  prefix?: string;
}) {
  if (!active || !payload || payload.length === 0) return null;
  return (
    <div
      className="rounded-xl border px-3 py-2 shadow-xl backdrop-blur-md"
      style={{
        backgroundColor: 'var(--tooltip-bg)',
        borderColor: 'var(--border-strong)',
        color: 'var(--tooltip-text)',
      }}
    >
      {label !== undefined && (
        <div className="font-mono-num mb-1 text-[10px] font-medium opacity-70">{String(label)}</div>
      )}
      <div className="space-y-1">
        {payload.map((entry, idx) => (
          <div key={idx} className="flex items-center justify-between gap-4 text-[11px]">
            <span className="flex items-center gap-1.5 opacity-85">
              <span
                className="h-2 w-2 rounded-full"
                style={{ backgroundColor: entry.color || '#10B981' }}
              />
              {entry.name}
            </span>
            <span className="font-mono-num font-semibold">
              {prefix}
              {typeof entry.value === 'number' ? entry.value.toLocaleString() : entry.value}
              {unit}
            </span>
          </div>
        ))}
      </div>
    </div>
  );
}

export function EvilGlowingSurvivalChart({
  data,
  height = 245,
}: {
  data: {
    day: number;
    label: string;
    urgent_pct: number;
    moderate_pct: number;
    fast_pct: number;
    urgent_burn_myr?: number;
  }[];
  height?: number;
}) {
  const uid = useId().replace(/:/g, '');
  const hatchId = `hatch-${uid}`;
  const glowId = `glow-${uid}`;

  return (
    <div style={{ width: '100%', height }}>
      <ResponsiveContainer width="100%" height="100%">
        <AreaChart data={data} margin={{ top: 10, right: 12, left: -18, bottom: 0 }}>
          <defs>
            <pattern id={hatchId} width="6" height="6" patternTransform="rotate(45 0 0)" patternUnits="userSpaceOnUse">
              <line x1="0" y1="0" x2="0" y2="6" stroke="#F95738" strokeOpacity={0.18} strokeWidth="1.5" />
            </pattern>
            <linearGradient id={`grad-${uid}`} x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="#10B981" stopOpacity={0.22} />
              <stop offset="100%" stopColor="#10B981" stopOpacity={0.0} />
            </linearGradient>
            <filter id={glowId} x="-15%" y="-15%" width="130%" height="130%">
              <feGaussianBlur stdDeviation="2.5" result="blur" />
              <feMerge>
                <feMergeNode in="blur" />
                <feMergeNode in="SourceGraphic" />
              </feMerge>
            </filter>
          </defs>
          <CartesianGrid strokeDasharray="2 4" stroke="var(--border)" vertical={false} />
          <XAxis
            dataKey="label"
            tick={{ fontSize: 10, fill: 'var(--text-muted)' }}
            axisLine={false}
            tickLine={false}
          />
          <YAxis
            domain={[0, 100]}
            tick={{ fontSize: 10, fill: 'var(--text-muted)' }}
            axisLine={false}
            tickLine={false}
            unit="%"
          />
          <Tooltip content={<CustomTooltip unit="%" />} />
          <Area
            type="monotone"
            dataKey="urgent_pct"
            name="Long-Stay Cohort (% Waiting)"
            stroke="#F95738"
            strokeWidth={2.5}
            fill={`url(#${hatchId})`}
            filter={`url(#${glowId})`}
            dot={false}
            isAnimationActive={false}
            activeDot={{ r: 4, fill: '#F95738', strokeWidth: 0 }}
          />
          <Area
            type="monotone"
            dataKey="moderate_pct"
            name="Moderate Wait (% Waiting)"
            stroke="#F59E0B"
            strokeWidth={1.8}
            strokeDasharray="4 4"
            fill="none"
            dot={false}
            isAnimationActive={false}
          />
          <Area
            type="monotone"
            dataKey="fast_pct"
            name="Fast Adoption (% Waiting)"
            stroke="#10B981"
            strokeWidth={2}
            fill={`url(#grad-${uid})`}
            dot={false}
            isAnimationActive={false}
            activeDot={{ r: 4, fill: '#10B981', strokeWidth: 0 }}
          />
        </AreaChart>
      </ResponsiveContainer>
    </div>
  );
}

export function EvilCapsuleBarChart({
  data,
  xKey,
  yKey,
  valuePrefix = '',
  valueSuffix = '',
  height = 230,
  barColor = '#10B981',
  vertical = true,
}: {
  data: Array<Record<string, unknown>>;
  xKey: string;
  yKey: string;
  valuePrefix?: string;
  valueSuffix?: string;
  height?: number;
  barColor?: string;
  vertical?: boolean;
}) {
  const uid = useId().replace(/:/g, '');
  const gradId = `cap-${uid}`;

  if (vertical) {
    return (
      <div style={{ width: '100%', height }}>
        <ResponsiveContainer width="100%" height="100%">
          <BarChart data={data} layout="vertical" margin={{ top: 4, right: 16, left: 6, bottom: 0 }}>
            <defs>
              <linearGradient id={gradId} x1="0" y1="0" x2="1" y2="0">
                <stop offset="0%" stopColor={barColor} stopOpacity={0.75} />
                <stop offset="100%" stopColor={barColor} stopOpacity={1} />
              </linearGradient>
            </defs>
            <CartesianGrid strokeDasharray="2 4" stroke="var(--border)" horizontal={false} />
            <XAxis type="number" hide />
            <YAxis
              type="category"
              dataKey={xKey}
              width={96}
              tick={{ fontSize: 11, fill: 'var(--text-primary)' }}
              axisLine={false}
              tickLine={false}
            />
            <Tooltip content={<CustomTooltip prefix={valuePrefix} unit={valueSuffix} />} />
            <Bar
              dataKey={yKey}
              name="Estimated Gap"
              barSize={14}
              radius={[7, 7, 7, 7]}
              fill={`url(#${gradId})`}
              background={{ fill: 'var(--bg-subtle)', radius: 7 }}
              isAnimationActive={false}
            />
          </BarChart>
        </ResponsiveContainer>
      </div>
    );
  }

  return (
    <div style={{ width: '100%', height }}>
      <ResponsiveContainer width="100%" height="100%">
        <BarChart data={data} margin={{ top: 8, right: 10, left: -18, bottom: 0 }}>
          <CartesianGrid strokeDasharray="2 4" stroke="var(--border)" vertical={false} />
          <XAxis
            dataKey={xKey}
            tick={{ fontSize: 10, fill: 'var(--text-primary)' }}
            axisLine={false}
            tickLine={false}
          />
          <YAxis
            tick={{ fontSize: 10, fill: 'var(--text-muted)' }}
            axisLine={false}
            tickLine={false}
            unit={valueSuffix}
          />
          <Tooltip content={<CustomTooltip prefix={valuePrefix} unit={valueSuffix} />} />
          <Bar
            dataKey={yKey}
            name="P(>30d)"
            barSize={26}
            radius={[8, 8, 8, 8]}
            background={{ fill: 'var(--bg-subtle)', radius: 8 }}
            isAnimationActive={false}
          >
            {data.map((row, idx) => (
              <Cell
                key={idx}
                fill={String(row[xKey]) === '0' ? '#F95738' : barColor}
              />
            ))}
          </Bar>
        </BarChart>
      </ResponsiveContainer>
    </div>
  );
}

export function EvilSegmentedRing({
  value,
  max = 100,
  label,
  sublabel,
  color = '#10B981',
  size = 108,
}: {
  value: number;
  max?: number;
  label: string;
  sublabel?: string;
  color?: string;
  size?: number;
}) {
  const uid = useId().replace(/:/g, '');
  const pct = Math.max(0, Math.min(1, value / max));
  const strokeW = 9;
  const radius = (size - strokeW) / 2;
  const circ = 2 * Math.PI * radius;

  return (
    <div className="inline-flex flex-col items-center">
      <div className="relative" style={{ width: size, height: size }}>
        <svg width={size} height={size} className="-rotate-90 overflow-visible">
          <defs>
            <filter id={`ring-${uid}`} x="-20%" y="-20%" width="140%" height="140%">
              <feGaussianBlur stdDeviation="2" result="blur" />
              <feMerge>
                <feMergeNode in="blur" />
                <feMergeNode in="SourceGraphic" />
              </feMerge>
            </filter>
          </defs>
          <circle
            cx={size / 2}
            cy={size / 2}
            r={radius}
            fill="none"
            stroke="var(--bg-subtle)"
            strokeWidth={strokeW}
            strokeDasharray="4 3"
          />
          <motion.circle
            cx={size / 2}
            cy={size / 2}
            r={radius}
            fill="none"
            stroke={color}
            strokeWidth={strokeW}
            strokeLinecap="round"
            strokeDasharray={circ}
            filter={`url(#ring-${uid})`}
            initial={{ strokeDashoffset: circ }}
            animate={{ strokeDashoffset: circ * (1 - pct) }}
            transition={{ duration: 0.8, ease: [0.22, 1, 0.36, 1] }}
          />
        </svg>
        <div className="absolute inset-0 flex flex-col items-center justify-center leading-none">
          <span className="font-mono-num text-xl font-semibold" style={{ color: 'var(--text-primary)' }}>
            {Math.round(value)}
          </span>
          <span className="mt-0.5 text-[10px] font-medium" style={{ color: 'var(--text-muted)' }}>
            / {max}
          </span>
        </div>
      </div>
      <div className="mt-1.5 text-center">
        <div className="text-xs font-semibold" style={{ color: 'var(--text-primary)' }}>
          {label}
        </div>
        {sublabel && (
          <div className="text-[10px]" style={{ color: 'var(--text-muted)' }}>
            {sublabel}
          </div>
        )}
      </div>
    </div>
  );
}

export function EvilMiniSparkline({
  values,
  color = '#10B981',
  height = 42,
}: {
  values: number[];
  color?: string;
  height?: number;
}) {
  const uid = useId().replace(/:/g, '');
  const data = values.map((v, i) => ({ i, v }));

  return (
    <div style={{ width: '100%', height }}>
      <ResponsiveContainer width="100%" height="100%">
        <AreaChart data={data} margin={{ top: 4, right: 2, left: 2, bottom: 2 }}>
          <defs>
            <linearGradient id={`spk-${uid}`} x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor={color} stopOpacity={0.32} />
              <stop offset="100%" stopColor={color} stopOpacity={0.0} />
            </linearGradient>
          </defs>
          <Area
            type="monotone"
            dataKey="v"
            stroke={color}
            strokeWidth={2}
            fill={`url(#spk-${uid})`}
            dot={false}
            isAnimationActive={false}
          />
        </AreaChart>
      </ResponsiveContainer>
    </div>
  );
}

export function EvilPetSurvivalBurnChart({
  data,
  sym,
  height = 165,
}: {
  data: { day: string; stayPct: number; careBurn: number }[];
  sym: string;
  height?: number;
}) {
  const uid = useId().replace(/:/g, '');
  return (
    <div style={{ width: '100%', height }}>
      <ResponsiveContainer width="100%" height="100%">
        <ComposedChart data={data} margin={{ top: 8, right: 8, left: -18, bottom: 0 }}>
          <defs>
            <linearGradient id={`ps-${uid}`} x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="#10B981" stopOpacity={0.28} />
              <stop offset="100%" stopColor="#10B981" stopOpacity={0.0} />
            </linearGradient>
          </defs>
          <CartesianGrid strokeDasharray="2 4" stroke="var(--border)" vertical={false} />
          <XAxis
            dataKey="day"
            tick={{ fontSize: 10, fill: 'var(--text-muted)' }}
            axisLine={false}
            tickLine={false}
          />
          <YAxis
            yAxisId="left"
            domain={[0, 100]}
            tick={{ fontSize: 10, fill: 'var(--text-muted)' }}
            axisLine={false}
            tickLine={false}
            unit="%"
          />
          <YAxis yAxisId="right" orientation="right" hide />
          <Tooltip
            content={({ active, payload, label }) => {
              if (!active || !payload?.length) return null;
              return (
                <div
                  className="rounded-xl border px-3 py-2 text-[11px] shadow-xl"
                  style={{
                    backgroundColor: 'var(--tooltip-bg)',
                    borderColor: 'var(--border-strong)',
                    color: 'var(--tooltip-text)',
                  }}
                >
                  <div className="font-mono-num mb-1 opacity-70">{label}</div>
                  {payload.map((p, idx) => (
                    <div key={idx} className="flex justify-between gap-3">
                      <span>{p.dataKey === 'stayPct' ? 'Still Waiting for Home' : 'Est. Care Cost'}</span>
                      <strong className="font-mono-num">
                        {p.dataKey === 'stayPct' ? `${p.value}%` : `${sym}${p.value}`}
                      </strong>
                    </div>
                  ))}
                </div>
              );
            }}
          />
          <Area
            yAxisId="left"
            type="monotone"
            dataKey="stayPct"
            stroke="#10B981"
            strokeWidth={2.2}
            fill={`url(#ps-${uid})`}
            isAnimationActive={false}
          />
          <Line
            yAxisId="right"
            type="monotone"
            dataKey="careBurn"
            stroke="#F95738"
            strokeWidth={2}
            dot={{ r: 2.5, fill: '#F95738' }}
            isAnimationActive={false}
          />
        </ComposedChart>
      </ResponsiveContainer>
    </div>
  );
}

export function EvilDivergingShapChart({
  data,
  height = 195,
}: {
  data: { label: string; val: number }[];
  height?: number;
}) {
  return (
    <div style={{ width: '100%', height }}>
      <ResponsiveContainer width="100%" height="100%">
        <BarChart data={data} layout="vertical" margin={{ top: 4, right: 14, left: 0, bottom: 0 }}>
          <CartesianGrid strokeDasharray="2 4" stroke="var(--border)" horizontal={false} />
          <XAxis type="number" tick={{ fontSize: 10, fill: 'var(--text-muted)' }} axisLine={false} />
          <YAxis
            type="category"
            dataKey="label"
            width={132}
            tick={{ fontSize: 10, fill: 'var(--text-primary)' }}
            axisLine={false}
            tickLine={false}
          />
          <ReferenceLine x={0} stroke="var(--text-muted)" strokeOpacity={0.5} />
          <Tooltip content={<CustomTooltip />} />
          <Bar dataKey="val" name="SHAP Log-Odds" barSize={12} radius={[6, 6, 6, 6]} isAnimationActive={false}>
            {data.map((d) => (
              <Cell key={d.label} fill={d.val > 0 ? '#F95738' : '#10B981'} />
            ))}
          </Bar>
        </BarChart>
      </ResponsiveContainer>
    </div>
  );
}
