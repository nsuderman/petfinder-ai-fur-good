import { useEffect, useRef, useState, type ReactNode } from 'react';
import { animate, motion } from 'framer-motion';
import {
  Area,
  CartesianGrid,
  ComposedChart,
  Line,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import type { Currency } from '../types';

export function SpotlightCard({
  children,
  className = '',
  onClick,
}: {
  children: ReactNode;
  className?: string;
  onClick?: () => void;
}) {
  const ref = useRef<HTMLDivElement | null>(null);
  const [pos, setPos] = useState({ x: 0, y: 0, opacity: 0 });

  return (
    <div
      ref={ref}
      onClick={onClick}
      onMouseMove={(e) => {
        const rect = ref.current?.getBoundingClientRect();
        if (!rect) return;
        setPos({
          x: e.clientX - rect.left,
          y: e.clientY - rect.top,
          opacity: 1,
        });
      }}
      onMouseLeave={() => setPos((p) => ({ ...p, opacity: 0 }))}
      className={`relative overflow-hidden rounded-2xl border border-[#E7DFD3] bg-white transition-shadow duration-200 hover:shadow-[0_10px_30px_-14px_rgba(31,28,24,0.14)] ${className}`}
    >
      <div
        className="pointer-events-none absolute -inset-px transition-opacity duration-300"
        style={{
          opacity: pos.opacity,
          background: `radial-gradient(280px circle at ${pos.x}px ${pos.y}px, rgba(217, 93, 57, 0.065), transparent 65%)`,
        }}
      />
      <div className="relative z-10 h-full">{children}</div>
    </div>
  );
}

export function AnimatedNumber({
  value,
  decimals = 0,
  prefix = '',
  suffix = '',
}: {
  value: number;
  decimals?: number;
  prefix?: string;
  suffix?: string;
}) {
  const [display, setDisplay] = useState(value);
  const prevRef = useRef(value);

  useEffect(() => {
    const controls = animate(prevRef.current, value, {
      duration: 0.65,
      ease: [0.22, 1, 0.36, 1],
      onUpdate: (v) => setDisplay(v),
    });
    prevRef.current = value;
    return () => controls.stop();
  }, [value]);

  return (
    <span className="font-mono-num">
      {prefix}
      {display.toLocaleString(undefined, {
        minimumFractionDigits: decimals,
        maximumFractionDigits: decimals,
      })}
      {suffix}
    </span>
  );
}

export function RadialGauge({
  value,
  max = 100,
  label,
  sublabel,
  tone = 'sage',
  size = 112,
}: {
  value: number;
  max?: number;
  label: string;
  sublabel?: string;
  tone?: 'sage' | 'terracotta' | 'amber';
  size?: number;
}) {
  const pct = Math.max(0, Math.min(1, value / max));
  const strokeW = 9;
  const radius = (size - strokeW) / 2;
  const circ = 2 * Math.PI * radius;
  const strokeColor =
    tone === 'terracotta' ? '#D95D39' : tone === 'amber' ? '#C7821A' : '#1F6F5C';

  return (
    <div className="inline-flex flex-col items-center">
      <div className="relative" style={{ width: size, height: size }}>
        <svg width={size} height={size} className="-rotate-90">
          <circle
            cx={size / 2}
            cy={size / 2}
            r={radius}
            fill="none"
            stroke="#EFE8DC"
            strokeWidth={strokeW}
          />
          <motion.circle
            cx={size / 2}
            cy={size / 2}
            r={radius}
            fill="none"
            stroke={strokeColor}
            strokeWidth={strokeW}
            strokeLinecap="round"
            strokeDasharray={circ}
            initial={{ strokeDashoffset: circ }}
            animate={{ strokeDashoffset: circ * (1 - pct) }}
            transition={{ duration: 0.75, ease: [0.22, 1, 0.36, 1] }}
          />
        </svg>
        <div className="absolute inset-0 flex flex-col items-center justify-center">
          <span className="font-mono-num text-xl font-semibold text-[#1F1C18]">
            {Math.round(value)}
          </span>
          <span className="text-[10px] font-medium text-[#5E564C]">/ {max}</span>
        </div>
      </div>
      <div className="mt-1.5 text-center">
        <div className="text-xs font-semibold text-[#1F1C18]">{label}</div>
        {sublabel && <div className="text-[10px] text-[#5E564C]">{sublabel}</div>}
      </div>
    </div>
  );
}

export function buildPetSurvivalSeries(
  pStay30: number,
  petType: 'Dog' | 'Cat',
  currency: Currency,
) {
  const p = Math.min(0.96, Math.max(0.08, pStay30));
  const lambda = -Math.log(p) / 30.0;
  const weeklyMyr = petType === 'Cat' ? 35 : 50;
  const fx = currency === 'USD' ? 1 / 4.3 : 1;
  const days = [0, 7, 14, 30, 45, 60, 90, 120];
  return days.map((d) => {
    const stayPct = Math.exp(-lambda * d) * 100;
    const burn = (d / 7) * weeklyMyr * (0.4 + 0.6 * (stayPct / 100)) * fx;
    return {
      day: `D${d}`,
      stayPct: Math.round(stayPct * 10) / 10,
      careBurn: Math.round(burn * 10) / 10,
    };
  });
}

export function SurvivalBurnChart({
  pStay30,
  petType,
  currency,
  height = 175,
}: {
  pStay30: number;
  petType: 'Dog' | 'Cat';
  currency: Currency;
  height?: number;
}) {
  const data = buildPetSurvivalSeries(pStay30, petType, currency);
  const sym = currency === 'USD' ? '$' : 'RM ';

  return (
    <div style={{ width: '100%', height }}>
      <ResponsiveContainer width="100%" height="100%">
        <ComposedChart data={data} margin={{ top: 8, right: 8, left: -18, bottom: 0 }}>
          <defs>
            <linearGradient id="stayGrad" x1="0" y1="0" x2="0" y2="1">
              <stop offset="5%" stopColor="#1F6F5C" stopOpacity={0.28} />
              <stop offset="95%" stopColor="#1F6F5C" stopOpacity={0.02} />
            </linearGradient>
          </defs>
          <CartesianGrid strokeDasharray="3 3" stroke="#EFE8DC" vertical={false} />
          <XAxis dataKey="day" tick={{ fontSize: 10, fill: '#5E564C' }} axisLine={false} tickLine={false} />
          <YAxis
            yAxisId="left"
            domain={[0, 100]}
            tick={{ fontSize: 10, fill: '#5E564C' }}
            axisLine={false}
            tickLine={false}
            unit="%"
          />
          <YAxis
            yAxisId="right"
            orientation="right"
            tick={{ fontSize: 10, fill: '#D95D39' }}
            axisLine={false}
            tickLine={false}
            hide
          />
          <Tooltip
            contentStyle={{
              backgroundColor: '#1F1C18',
              border: 'none',
              borderRadius: '10px',
              color: '#FAF7F2',
              fontSize: '11px',
            }}
            formatter={(val, name) => {
              const num = Number(val ?? 0);
              if (name === 'stayPct') return [`${num.toFixed(1)}%`, 'Est. Still Waiting'];
              return [`${sym}${num.toFixed(1)}`, 'Cumulative Care Burn'];
            }}
          />
          <Area
            yAxisId="left"
            type="monotone"
            dataKey="stayPct"
            stroke="#1F6F5C"
            strokeWidth={2.2}
            fill="url(#stayGrad)"
          />
          <Line
            yAxisId="right"
            type="monotone"
            dataKey="careBurn"
            stroke="#D95D39"
            strokeWidth={2}
            dot={{ r: 2.5, fill: '#D95D39' }}
          />
        </ComposedChart>
      </ResponsiveContainer>
    </div>
  );
}
