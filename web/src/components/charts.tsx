import { useId, useRef, useState } from 'react';

/** Theme-aware chart series colors (index.css `--chart-*`), usable anywhere a CSS color is. */
export const CHART = {
  cpu: 'var(--chart-cpu)',
  memory: 'var(--chart-memory)',
  disk: 'var(--chart-disk)',
  netIn: 'var(--chart-net-in)',
  netOut: 'var(--chart-net-out)',
  diskRead: 'var(--chart-disk-read)',
  diskWrite: 'var(--chart-disk-write)',
  neutral: 'var(--chart-neutral)',
  players: 'var(--chart-players)',
} as const;

/** A translucent version of any CSS color (hex or var()), e.g. for icon chips. */
export function tint(color: string, percent: number): string {
  return `color-mix(in srgb, ${color} ${percent}%, transparent)`;
}

export interface ChartPoint {
  t: number;
  value: number;
}

/** A single-series magnitude-over-time sparkline: thin 2px line, rounded end, hover crosshair + tooltip. */
export function Sparkline({
  data,
  color,
  formatValue,
  emptyLabel,
  height = 48,
  domain,
  gapMs,
  formatTime,
  markers,
}: {
  data: ChartPoint[];
  color: string;
  formatValue: (v: number) => string;
  emptyLabel: string;
  height?: number;
  /** Place points by time across [from, to] instead of evenly — for saved history with gaps. */
  domain?: [number, number];
  /** Break the line where consecutive points are further apart than this (instance was offline). */
  gapMs?: number;
  /** Adds the point's time to the hover tooltip. */
  formatTime?: (t: number) => string;
  /** Times of points to highlight (e.g. anomalies) with a red dot. */
  markers?: Set<number>;
}) {
  const width = 100; // viewBox units; scales responsively via SVG width=100%
  const pad = 3;
  const [hoverIdx, setHoverIdx] = useState<number | null>(null);
  const svgRef = useRef<SVGSVGElement>(null);
  const gradientId = `spark-${useId().replace(/:/g, '')}`;

  const values = data.map((d) => d.value);
  if (values.length < 2) {
    return <div className="flex h-12 items-center text-xs text-ink-600">{emptyLabel}</div>;
  }

  const max = Math.max(1, ...values);
  const span = domain ? Math.max(1, domain[1] - domain[0]) : 0;
  const points = values.map((v, i) => {
    const frac = domain ? Math.max(0, Math.min(1, (data[i].t - domain[0]) / span)) : i / (values.length - 1);
    const x = pad + frac * (width - pad * 2);
    const y = height - pad - (v / max) * (height - pad * 2);
    return [x, y] as const;
  });
  // Split into runs wherever the gap between samples is too long to draw through.
  const runs: (readonly [number, number])[][] = [];
  points.forEach((p, i) => {
    if (i === 0 || (gapMs && data[i].t - data[i - 1].t > gapMs)) runs.push([]);
    runs[runs.length - 1].push(p);
  });
  const fmt = (p: readonly [number, number]) => `${p[0].toFixed(2)},${p[1].toFixed(2)}`;
  // A lone sample gets a tiny horizontal tick so it still shows.
  const linePath = runs.map((run) => (run.length === 1 ? `M${fmt(run[0])} l0.6,0` : run.map((p, i) => `${i === 0 ? 'M' : 'L'}${fmt(p)}`).join(' '))).join(' ');
  const areaPath = runs
    .filter((run) => run.length > 1)
    .map((run) => `${run.map((p, i) => `${i === 0 ? 'M' : 'L'}${fmt(p)}`).join(' ')} L${run[run.length - 1][0].toFixed(2)},${height - pad} L${run[0][0].toFixed(2)},${height - pad} Z`)
    .join(' ');
  const last = points[points.length - 1];
  const hover = hoverIdx !== null ? points[hoverIdx] : null;

  function onMove(e: React.MouseEvent<SVGSVGElement>) {
    const rect = svgRef.current?.getBoundingClientRect();
    if (!rect) return;
    const relX = ((e.clientX - rect.left) / rect.width) * width;
    let nearest = 0;
    let bestDist = Infinity;
    points.forEach(([x], i) => {
      const d = Math.abs(x - relX);
      if (d < bestDist) {
        bestDist = d;
        nearest = i;
      }
    });
    setHoverIdx(nearest);
  }

  return (
    <div className="relative">
      <svg
        ref={svgRef}
        viewBox={`0 0 ${width} ${height}`}
        preserveAspectRatio="none"
        className={`${height === 48 ? 'h-12' : 'h-8'} w-full cursor-crosshair`}
        onMouseMove={onMove}
        onMouseLeave={() => setHoverIdx(null)}
      >
        <defs>
          <linearGradient id={gradientId} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor={color} stopOpacity="0.28" />
            <stop offset="100%" stopColor={color} stopOpacity="0" />
          </linearGradient>
        </defs>
        <path d={areaPath} fill={`url(#${gradientId})`} stroke="none" />
        <path d={linePath} fill="none" stroke={color} strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" vectorEffect="non-scaling-stroke" />
        <circle cx={last[0]} cy={last[1]} r="1.8" fill={color} />
        {markers && points.map((p, i) => (markers.has(data[i].t) ? <circle key={i} cx={p[0]} cy={p[1]} r="1.6" fill="var(--color-red-400, #f87171)" /> : null))}
        {hover && (
          <line x1={hover[0]} x2={hover[0]} y1={pad} y2={height - pad} stroke="currentColor" strokeWidth="1" className="text-surface-600" vectorEffect="non-scaling-stroke" />
        )}
        {hover && <circle cx={hover[0]} cy={hover[1]} r="2.2" fill={color} stroke="black" strokeOpacity="0.4" />}
      </svg>
      {hoverIdx !== null && (
        <div className="pointer-events-none absolute -top-7 z-10 whitespace-nowrap rounded-md bg-inverse px-2 py-1 text-[11px] font-medium text-inverse-on shadow-card" style={{ left: `${(hover![0] / width) * 100}%`, transform: 'translateX(-50%)' }}>
          {formatValue(values[hoverIdx])}
          {formatTime && <span className="ml-1.5 opacity-70">{formatTime(data[hoverIdx].t)}</span>}
        </div>
      )}
    </div>
  );
}


/** Animated MD3-style circular progress gauge. */
export function Gauge({
  percent,
  color,
  size = 96,
  stroke = 9,
  children,
}: {
  percent: number | null;
  color: string;
  size?: number;
  stroke?: number;
  children?: React.ReactNode;
}) {
  const r = (size - stroke) / 2;
  const c = 2 * Math.PI * r;
  const pct = Math.max(0, Math.min(100, percent ?? 0));
  return (
    <div className="relative shrink-0" style={{ width: size, height: size }}>
      <svg width={size} height={size} className="-rotate-90">
        <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke="rgb(var(--surface-700))" strokeWidth={stroke} />
        {/* A CSS transition (not a spring) — it settles in 600 ms instead of animating most of the time. */}
        <circle
          cx={size / 2}
          cy={size / 2}
          r={r}
          fill="none"
          stroke={color}
          strokeWidth={stroke}
          strokeLinecap="round"
          strokeDasharray={c}
          strokeDashoffset={c * (1 - pct / 100)}
          style={{ transition: 'stroke-dashoffset 600ms cubic-bezier(0.2, 0, 0, 1)' }}
        />
      </svg>
      <div className="absolute inset-0 flex flex-col items-center justify-center">{children}</div>
    </div>
  );
}

/** Thin animated bar for compact per-instance metrics. */
export function MiniBar({ percent, color }: { percent: number | null; color: string }) {
  const pct = Math.max(0, Math.min(100, percent ?? 0));
  return (
    <div className="h-1.5 w-full overflow-hidden rounded-full bg-surface-700">
      <div className="h-full rounded-full" style={{ backgroundColor: color, width: `${pct}%`, transition: 'width 500ms cubic-bezier(0.2, 0, 0, 1)' }} />
    </div>
  );
}

export interface ChartSeries {
  id: string;
  label: string;
  color: string;
  points: ChartPoint[];
}

/**
 * Several percentages over time on one 0–100% axis, with a legend, gridlines and a crosshair that reads every
 * series at once (pointer, touch, or arrow keys). Lines break where samples are missing instead of bridging the gap.
 */
export function TimeChart({ series, domain, gapMs, height = 180, label }: { series: ChartSeries[]; domain: [number, number]; gapMs: number; height?: number; label: string }) {
  const [hoverT, setHoverT] = useState<number | null>(null);
  const plot = useRef<HTMLDivElement>(null);
  const uid = useId().replace(/:/g, '');
  const [from, to] = domain;
  const span = Math.max(1, to - from);
  const x = (t: number) => ((t - from) / span) * 1000;
  const y = (v: number) => 100 - Math.max(0, Math.min(100, v));
  const times = [...new Set(series.flatMap((s) => s.points.map((p) => p.t)))].sort((a, b) => a - b);
  const pct = (v: number) => `${v.toFixed(v < 10 ? 1 : 0)}%`;
  const clock = (t: number) => new Date(t).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
  const long = span > 36 * 3600_000;
  const tick = (t: number) => (long ? new Date(t).toLocaleDateString([], { month: 'short', day: 'numeric' }) : clock(t));
  const nearest = (points: ChartPoint[], t: number) => {
    let best: ChartPoint | null = null;
    for (const p of points) if (!best || Math.abs(p.t - t) < Math.abs(best.t - t)) best = p;
    return best && Math.abs(best.t - t) <= gapMs ? best : null;
  };

  if (times.length < 2) return <p className="flex items-center text-sm text-ink-400" style={{ height }}>Not enough history yet. A sample is recorded every minute while Outpost runs.</p>;

  function point(clientX: number) {
    const r = plot.current?.getBoundingClientRect();
    if (!r) return;
    const t = from + ((clientX - r.left) / r.width) * span;
    setHoverT(times.reduce((a, b) => (Math.abs(b - t) < Math.abs(a - t) ? b : a)));
  }
  function onKey(e: React.KeyboardEvent) {
    if (e.key === 'Escape') return setHoverT(null);
    if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return;
    e.preventDefault();
    const at = hoverT === null ? times.length - 1 : times.indexOf(hoverT);
    setHoverT(times[Math.max(0, Math.min(times.length - 1, (at < 0 ? times.length - 1 : at) + (e.key === 'ArrowLeft' ? -1 : 1)))]);
  }
  const summary = (s: ChartSeries) => {
    if (!s.points.length) return 'no data';
    return `avg ${pct(s.points.reduce((n, p) => n + p.value, 0) / s.points.length)}, max ${pct(Math.max(...s.points.map((p) => p.value)))}`;
  };
  const hoverLeft = hoverT === null ? 0 : (x(hoverT) / 1000) * 100;

  return (
    <figure className="min-w-0">
      <div className="flex gap-2">
        <div className="flex w-9 shrink-0 flex-col justify-between text-right text-[11px] leading-none tabular-nums text-ink-400" style={{ height }} aria-hidden="true">
          {[100, 75, 50, 25, 0].map((v) => <span key={v}>{v}%</span>)}
        </div>
        <div
          ref={plot}
          role="img"
          tabIndex={0}
          aria-label={`${label}. ${series.map((s) => `${s.label}: ${summary(s)}`).join('. ')}`}
          className="relative min-w-0 flex-1 cursor-crosshair touch-pan-y"
          style={{ height }}
          onPointerMove={(e) => point(e.clientX)}
          onPointerDown={(e) => point(e.clientX)}
          onPointerLeave={() => setHoverT(null)}
          onKeyDown={onKey}
          onBlur={() => setHoverT(null)}
        >
          <svg viewBox="0 0 1000 100" preserveAspectRatio="none" className="h-full w-full" aria-hidden="true">
            {[0, 25, 50, 75, 100].map((v) => <path key={v} d={`M0 ${v}H1000`} stroke="rgb(var(--surface-700))" strokeWidth="1" vectorEffect="non-scaling-stroke" />)}
            {series.map((s, i) => {
              const runs: ChartPoint[][] = [];
              s.points.forEach((p, at) => {
                if (at === 0 || p.t - s.points[at - 1].t > gapMs) runs.push([]);
                runs[runs.length - 1].push(p);
              });
              const line = (run: ChartPoint[]) => run.map((p, at) => `${at ? 'L' : 'M'}${x(p.t).toFixed(1)},${y(p.value).toFixed(2)}`).join('');
              return (
                <g key={s.id}>
                  <defs>
                    <linearGradient id={`${uid}-${i}`} x1="0" y1="0" x2="0" y2="1">
                      <stop offset="0" stopColor={s.color} stopOpacity="0.24" />
                      <stop offset="1" stopColor={s.color} stopOpacity="0.02" />
                    </linearGradient>
                  </defs>
                  {runs.filter((r) => r.length > 1).map((r) => <path key={r[0].t} d={`${line(r)}L${x(r[r.length - 1].t).toFixed(1)},100L${x(r[0].t).toFixed(1)},100Z`} fill={`url(#${uid}-${i})`} />)}
                  <path d={runs.map((r) => (r.length > 1 ? line(r) : `${line(r)}h1`)).join('')} fill="none" stroke={s.color} strokeWidth="2" strokeLinejoin="round" strokeLinecap="round" vectorEffect="non-scaling-stroke" />
                </g>
              );
            })}
          </svg>
          {hoverT !== null && (
            <>
              <span className="pointer-events-none absolute inset-y-0 w-px bg-ink-400" style={{ left: `${hoverLeft}%` }} />
              <div className="pointer-events-none absolute top-1 z-10 whitespace-nowrap rounded-md bg-inverse px-2.5 py-1.5 text-xs text-inverse-on shadow-card" style={{ left: `${hoverLeft}%`, transform: `translateX(${hoverLeft > 60 ? 'calc(-100% - 8px)' : '8px'})` }}>
                <p className="mb-0.5 text-inverse-muted">{new Date(hoverT).toLocaleString([], { dateStyle: 'short', timeStyle: 'short' })}</p>
                {series.map((s) => {
                  const p = nearest(s.points, hoverT);
                  return <p key={s.id} className="flex items-center gap-1.5"><span className="h-0.5 w-3" style={{ background: s.color }} />{s.label} <b className="ml-auto pl-3 tabular-nums">{p ? pct(p.value) : '—'}</b></p>;
                })}
              </div>
            </>
          )}
        </div>
      </div>
      <div className="ml-11 mt-1.5 flex justify-between text-[11px] tabular-nums text-ink-400" aria-hidden="true">
        {[0, 1, 2, 3, 4, 5, 6].map((i) => <span key={i} className={i % 2 ? 'hidden sm:inline' : ''}>{tick(from + (span * i) / 6)}</span>)}
      </div>
      <figcaption className="ml-11 mt-2 flex flex-wrap gap-x-5 gap-y-1 text-xs text-ink-300">
        {series.map((s) => <span key={s.id} className="inline-flex items-center gap-2"><span className="h-2 w-2 rounded-[50%]" style={{ background: s.color }} />{s.label} <span className="text-ink-400">({summary(s)})</span></span>)}
      </figcaption>
    </figure>
  );
}
