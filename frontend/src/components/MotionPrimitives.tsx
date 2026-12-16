import { useEffect, useRef, useState, type ReactNode } from 'react';
import { animate } from 'framer-motion';
import type { Currency } from '../types';
import { EvilPetSurvivalBurnChart, EvilSegmentedRing } from './EvilCharts';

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
      className={`studio-card relative overflow-hidden transition-all duration-200 hover:border-[var(--border-strong)] hover:shadow-[0_10px_28px_-14px_rgba(9,9,11,0.16)] ${className}`}
    >
      <div
        className="pointer-events-none absolute -inset-px transition-opacity duration-300"
        style={{
          opacity: pos.opacity,
          background: `radial-gradient(260px circle at ${pos.x}px ${pos.y}px, rgba(16, 185, 129, 0.08), transparent 65%)`,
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
  size = 108,
}: {
  value: number;
  max?: number;
  label: string;
  sublabel?: string;
  tone?: 'sage' | 'terracotta' | 'amber';
  size?: number;
}) {
  const color =
    tone === 'terracotta' ? '#F95738' : tone === 'amber' ? '#F59E0B' : '#10B981';
  return (
    <EvilSegmentedRing
      value={value}
      max={max}
      label={label}
      sublabel={sublabel}
      color={color}
      size={size}
    />
  );
}

export function buildPetSurvivalSeries(
  pStay30: number,
  petType: 'Dog' | 'Cat',
  currency: Currency,
) {
  const p = Math.min(0.95, Math.max(0.08, pStay30));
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
  height = 170,
}: {
  pStay30: number;
  petType: 'Dog' | 'Cat';
  currency: Currency;
  height?: number;
}) {
  const data = buildPetSurvivalSeries(pStay30, petType, currency);
  const sym = currency === 'USD' ? '$' : 'RM ';
  return <EvilPetSurvivalBurnChart data={data} sym={sym} height={height} />;
}
