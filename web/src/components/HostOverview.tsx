import { useEffect, useRef, useState, type ReactNode } from 'react';
import { setVisibleInterval } from '../lib/perf.js';
import { t } from '../i18n/index.js';
import { AnimatePresence, motion } from 'framer-motion';
import { api } from '../api/client.js';
import type { SystemInfo, SystemMetrics } from '../api/types.js';
import { Card } from './ui.js';
import { Icon, type IconName } from './icons.js';
import { CHART, MiniBar, Sparkline, type ChartPoint } from './charts.js';
import { AnimatedNumber, EMPHASIZED } from './motion.js';
import { HostTemperatures } from './HostTemperatures.js';

const HISTORY = 45; // ~90s at the 2s poll
const COLORS = { cpu: CHART.cpu, memory: CHART.memory, disk: CHART.disk, rx: CHART.netIn, tx: CHART.netOut, read: CHART.diskRead, write: CHART.diskWrite };

export function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${Math.round(bytes)} B`;
  const units = ['KB', 'MB', 'GB', 'TB'];
  let v = bytes / 1024;
  let i = 0;
  while (v >= 1024 && i < units.length - 1) {
    v /= 1024;
    i++;
  }
  return `${v.toFixed(v < 10 ? 2 : 1)} ${units[i]}`;
}
const formatRate = (v: number) => `${formatBytes(v)}/s`;

export function formatDuration(sec: number): string {
  const d = Math.floor(sec / 86400);
  const h = Math.floor((sec % 86400) / 3600);
  const m = Math.floor((sec % 3600) / 60);
  if (d > 0) return `${d}d ${h}h`;
  if (h > 0) return `${h}h ${m}m`;
  return `${m}m ${Math.floor(sec % 60)}s`;
}

/** One cell of the resource strip: icon and label, the figure, its last few minutes, and how full it is. */
function StripMetric({ icon, label, primary, secondary, percent, color, points, format }: { icon: IconName; label: string; primary: ReactNode; secondary: ReactNode; percent?: number | null; color: string; points?: ChartPoint[]; format?: (v: number) => string }) {
  return (
    <div className="flex min-w-0 flex-col gap-1.5 bg-surface-850 p-3 sm:p-4">
      <p className="flex items-center gap-2 text-sm text-ink-300">
        <Icon name={icon} className="h-[1.125rem] w-[1.125rem]" />
        {t(label)}
      </p>
      <div className="flex items-end justify-between gap-3">
        <p className="min-w-0 truncate text-xl font-semibold tabular-nums text-ink-50 sm:text-2xl">{primary}</p>
        {points && format && points.length > 1 && <div className="hidden w-24 shrink-0 xl:block"><Sparkline data={points} color={color} formatValue={format} emptyLabel="" height={32} /></div>}
      </div>
      {percent !== undefined && <MiniBar percent={percent} color={color} />}
      <p className="min-w-0 truncate text-xs text-ink-400">{secondary}</p>
    </div>
  );
}

function RateCard({ icon, label, a, b, series }: { icon: IconName; label: string; a: { label: string; value: number | null; color: string }; b: { label: string; value: number | null; color: string }; series: [ChartPoint[], ChartPoint[]] }) {
  return (
    <Card className="flex h-full flex-col p-4">
      <p className="mb-3 flex items-center gap-1.5 text-sm font-medium text-ink-300">
        <Icon name={icon} className="h-4 w-4" />
        {t(label)}
      </p>
      <div className="mb-2 grid grid-cols-2 gap-3">
        {[a, b].map((x) => (
          <div key={x.label}>
            <p className="flex items-center gap-1.5 text-xs text-ink-400">
              <span className="h-2 w-2 rounded-[50%]" style={{ background: x.color }} />
              {t(x.label)}
            </p>
            <p className="text-lg text-ink-50">
              <AnimatedNumber value={x.value} format={formatRate} />
            </p>
          </div>
        ))}
      </div>
      <div className="mt-auto grid grid-cols-2 gap-3">
        <Sparkline data={series[0]} color={a.color} formatValue={formatRate} emptyLabel={t('Sampling…')} height={32} />
        <Sparkline data={series[1]} color={b.color} formatValue={formatRate} emptyLabel={t('Sampling…')} height={32} />
      </div>
    </Card>
  );
}

function StatusPill({ label, value, tone }: { label: string; value: number; tone: string }) {
  return (
    <div className="rounded-2xl bg-surface-900 px-3 py-2">
      <p className="text-xl text-ink-50">
        <AnimatedNumber value={value} />
      </p>
      <p className={`text-[11px] font-medium ${tone}`}>{t(label)}</p>
    </div>
  );
}

/** Live host + fleet metrics shown above the instance list. */
export function HostOverview() {
  const [metrics, setMetrics] = useState<SystemMetrics | null>(null);
  const [system, setSystem] = useState<SystemInfo | null>(null);
  const [showDetails, setShowDetails] = useState(() => {
    try {
      return localStorage.getItem('outpost_host_details') === '1';
    } catch {
      return false;
    }
  });
  const history = useRef<{ t: number; cpu: number | null; mem: number | null; rx: number | null; tx: number | null; read: number | null; write: number | null }[]>([]);
  const [, force] = useState(0);
  const [online, setOnline] = useState(true);

  useEffect(() => {
    api.get<SystemInfo>('/system').then(setSystem).catch(() => {});
    let cancelled = false;
    async function poll() {
      try {
        const m = await api.get<SystemMetrics>('/system/metrics');
        if (cancelled) return;
        setMetrics(m);
        setOnline(true);
        history.current = [
          ...history.current,
          { t: Date.now(), cpu: m.host.cpu.percent, mem: m.host.memory.totalMb ? (m.host.memory.usedMb / m.host.memory.totalMb) * 100 : null, rx: m.host.network.rxRate, tx: m.host.network.txRate, read: m.host.disk.readRate, write: m.host.disk.writeRate },
        ].slice(-HISTORY);
        force((n) => n + 1);
      } catch {
        // transient; next poll retries. The last figures stay up, marked as not live.
        if (!cancelled) setOnline(false);
      }
    }
    poll();
    const t = setVisibleInterval(poll, 4000);
    return () => {
      cancelled = true;
      t();
    };
  }, []);

  function toggleDetails() {
    setShowDetails((v) => {
      try {
        localStorage.setItem('outpost_host_details', v ? '0' : '1');
      } catch {
        // per-viewer preference only
      }
      return !v;
    });
  }

  const series = (key: 'cpu' | 'mem' | 'rx' | 'tx' | 'read' | 'write'): ChartPoint[] =>
    history.current.filter((h) => h[key] !== null).map((h) => ({ t: h.t, value: h[key] as number }));

  if (!metrics) {
    return online ? <Card className="mb-6 h-32 animate-pulse-soft" /> : <Card className="mb-6 p-5 text-sm text-ink-400">{t('Host metrics are unavailable. Trying again…')}</Card>;
  }

  const { host, instances } = metrics;
  const memPct = host.memory.totalMb ? (host.memory.usedMb / host.memory.totalMb) * 100 : null;
  const diskPct = host.disk.totalBytes && host.disk.usedBytes !== null ? (host.disk.usedBytes / host.disk.totalBytes) * 100 : null;

  const details: [string, string][] = [
    ['Hostname', system?.hostname ?? '…'],
    ['Primary address', system?.primaryAddress ?? '…'],
    ['Operating system', system ? `${system.platformLabel} ${system.osRelease ?? ''} (${system.arch})` : '…'],
    ['CPU', `${host.cpu.model} · ${host.cpu.cores} threads`],
    ['Load average', host.cpu.loadAvg ? host.cpu.loadAvg.join(' / ') : 'n/a'],
    ['Swap', host.memory.swapTotalMb ? `${formatBytes((host.memory.swapUsedMb ?? 0) * 1048576)} of ${formatBytes(host.memory.swapTotalMb * 1048576)}` : 'none'],
    ['Host uptime', formatDuration(host.uptimeSec)],
    ['Panel uptime', formatDuration(host.panelUptimeSec)],
    ['Network since boot', host.network.rxTotal !== null ? `↓ ${formatBytes(host.network.rxTotal)} · ↑ ${formatBytes(host.network.txTotal ?? 0)}` : 'n/a'],
    ['Data folder', host.disk.path],
    ['Node.js', system?.nodeVersion ?? '…'],
    ['Java', system ? (system.java.available ? system.java.version ?? 'detected' : 'not found') : '…'],
  ];

  const cpuTemp = host.temperatures?.sensors.filter((x) => x.category === 'cpu').reduce<number | null>((max, x) => Math.max(max ?? x.celsius, x.celsius), null) ?? null;
  const traffic = history.current.filter((h) => h.rx !== null || h.tx !== null).map((h) => ({ t: h.t, value: (h.rx ?? 0) + (h.tx ?? 0) }));
  const percent = (v: number) => `${Math.round(v)}%`;

  return (
    <section className="space-y-3" aria-label="Host metrics">
      <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-sm text-ink-300">
        <span className="min-w-0 break-words">{system?.hostname ?? t('This host')}{system && <span className="text-ink-400"> · {system.platformLabel}</span>}</span>
        <span role="status" className={`inline-flex items-center gap-2 ${online ? 'text-success-400' : 'text-yellow-400'}`}>
          <span className={`h-2 w-2 rounded-[50%] ${online ? 'bg-success-400' : 'bg-yellow-400'}`} />
          {t(online ? 'Host online' : 'Not responding — showing the last figures')}
        </span>
        <span>{t('Uptime')}: <span className="tabular-nums">{formatDuration(host.uptimeSec)}</span></span>
        {cpuTemp !== null && <span>{t('CPU temperature')}: <span className="tabular-nums">{Math.round(cpuTemp)} °C</span></span>}
        <button type="button" onClick={toggleDetails} aria-expanded={showDetails} className="state-layer ml-auto inline-flex items-center gap-1 rounded-full px-3 py-1.5 text-xs font-medium text-accent-400">
          {t(showDetails ? 'Hide details' : 'Show details')}
          <Icon name={showDetails ? 'chevronUp' : 'chevronDown'} className="h-3.5 w-3.5" />
        </button>
      </div>

      {/* One panel; the 1px gaps let the divider color through. */}
      <Card className="grid grid-cols-2 gap-px overflow-hidden !bg-surface-700 lg:grid-cols-4">
        <StripMetric
          icon="cpu" label="CPU" color={COLORS.cpu} percent={host.cpu.percent} points={series('cpu')} format={percent}
          primary={<AnimatedNumber value={host.cpu.percent} format={percent} />}
          secondary={<>{t('{n} threads', { n: host.cpu.cores })} · {host.cpu.loadAvg ? t('load {load} · instances {pct}%', { load: host.cpu.loadAvg[0], pct: instances.cpuPercent }) : t('instances {pct}%', { pct: instances.cpuPercent })}</>}
        />
        <StripMetric
          icon="memory" label="Memory" color={COLORS.memory} percent={memPct} points={series('mem')} format={percent}
          primary={<>{formatBytes(host.memory.usedMb * 1048576)}<span className="text-sm font-normal text-ink-400"> / {formatBytes(host.memory.totalMb * 1048576)}</span></>}
          secondary={t('instances use {mem}', { mem: formatBytes(instances.memoryMb * 1048576) })}
        />
        <StripMetric
          icon="disk" label="Storage" color={COLORS.disk} percent={diskPct}
          primary={host.disk.usedBytes !== null ? <>{formatBytes(host.disk.usedBytes)}<span className="text-sm font-normal text-ink-400"> / {formatBytes(host.disk.totalBytes ?? 0)}</span></> : 'n/a'}
          secondary={host.disk.freeBytes !== null ? t('{free} free', { free: formatBytes(host.disk.freeBytes) }) : t('Not reported on this host')}
        />
        <StripMetric
          icon="network" label="Network" color={COLORS.rx} points={traffic} format={formatRate}
          primary={host.network.rxRate === null && host.network.txRate === null ? '—' : <AnimatedNumber value={(host.network.rxRate ?? 0) + (host.network.txRate ?? 0)} format={formatRate} />}
          secondary={host.network.rxRate === null ? t('Sampling…') : <>↓ {formatRate(host.network.rxRate)} · ↑ {formatRate(host.network.txRate ?? 0)}</>}
        />
      </Card>

      <AnimatePresence initial={false}>
        {showDetails && (
          <motion.div
            key="details"
            initial={{ height: 0, opacity: 0 }}
            animate={{ height: 'auto', opacity: 1 }}
            exit={{ height: 0, opacity: 0 }}
            transition={{ duration: 0.2, ease: EMPHASIZED }}
            className="-m-px space-y-3 overflow-hidden p-px"
          >
            <div className="grid gap-3 lg:grid-cols-3">
              <RateCard
                icon="network"
                label="Network"
                a={{ label: 'Inbound', value: host.network.rxRate, color: COLORS.rx }}
                b={{ label: 'Outbound', value: host.network.txRate, color: COLORS.tx }}
                series={[series('rx'), series('tx')]}
              />
              <RateCard
                icon="disk"
                label="Disk I/O"
                a={{ label: 'Read', value: host.disk.readRate, color: COLORS.read }}
                b={{ label: 'Write', value: host.disk.writeRate, color: COLORS.write }}
                series={[series('read'), series('write')]}
              />
              <Card className="flex h-full flex-col p-4">
                <p className="mb-3 flex items-center gap-1.5 text-sm font-medium text-ink-300">
                  <Icon name="layers" className="h-4 w-4" />
                  {t('Instances')}
                </p>
                <div className="mt-auto grid grid-cols-3 gap-2">
                  <StatusPill label="Running" value={instances.running} tone="text-success-400" />
                  <StatusPill label="Stopped" value={instances.stopped} tone="text-ink-400" />
                  <StatusPill label="Crashed" value={instances.crashed} tone="text-red-400" />
                  <StatusPill label="Busy" value={instances.starting + instances.installing} tone="text-sky-400" />
                  <StatusPill label="Suspended" value={instances.suspended} tone="text-yellow-400" />
                  <StatusPill label="Total" value={instances.total} tone="text-ink-300" />
                </div>
              </Card>
            </div>
            <HostTemperatures data={host.temperatures} />
            <Card className="p-5">
              <dl className="grid grid-cols-1 gap-x-6 gap-y-3 sm:grid-cols-2 lg:grid-cols-4">
                {details.map(([k, v]) => (
                  <div key={k} className="min-w-0">
                    <dt className="text-xs text-ink-400">{k}</dt>
                    <dd className="truncate text-sm text-ink-100" title={v}>
                      {v}
                    </dd>
                  </div>
                ))}
              </dl>
              {host.cpu.perCore.length > 1 && (
                <div className="mt-5">
                  <p className="mb-2 text-xs text-ink-400">{t('Per-thread CPU')}</p>
                  <div className="flex h-12 items-end gap-1">
                    {host.cpu.perCore.map((p, i) => (
                      <div
                        key={i}
                        className="flex-1 rounded-t-sm"
                        style={{ backgroundColor: COLORS.cpu, opacity: 0.35 + (p / 100) * 0.65, height: `${Math.max(4, p)}%`, transition: 'height 400ms cubic-bezier(0.2, 0, 0, 1)' }}
                        title={`Thread ${i}: ${p}%`}
                      />
                    ))}
                  </div>
                </div>
              )}
            </Card>
          </motion.div>
        )}
      </AnimatePresence>
    </section>
  );
}
