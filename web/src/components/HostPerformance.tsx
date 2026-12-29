import { useEffect, useState } from 'react';
import { api } from '../api/client.js';
import { setVisibleInterval } from '../lib/perf.js';
import { t } from '../i18n/index.js';
import { CHART, TimeChart, type ChartPoint } from './charts.js';
import { Card, CardTitle, Skeleton } from './ui.js';

const RANGES = [['1h', '1 h'], ['6h', '6 h'], ['24h', '24 h'], ['7d', '7 d']] as const;
type Range = (typeof RANGES)[number][0];

export interface HostHistory {
  from: number;
  to: number;
  host: ({ at: number } & Record<string, number | null>)[];
  totalMemoryMb: number;
}

/** CPU and memory history as percentages, from the recorded host metrics. */
export function HostPerformance({ height }: { height?: number }) {
  const [range, setRange] = useState<Range>('24h');
  const [data, setData] = useState<HostHistory | null>(null);
  const [error, setError] = useState('');
  useEffect(() => {
    let active = true;
    const load = () => api.get<HostHistory>(`/host/metrics?range=${range}`).then((d) => {
      if (!active) return;
      setData(d);
      setError('');
    }).catch((e) => active && setError(e instanceof Error ? e.message : 'Metrics history unavailable'));
    void load();
    const stop = setVisibleInterval(() => void load(), 60_000);
    return () => { active = false; stop(); };
  }, [range]);

  const points = (pick: (p: HostHistory['host'][number]) => number | null): ChartPoint[] =>
    (data?.host ?? []).flatMap((p) => { const value = pick(p); return value === null || value === undefined ? [] : [{ t: p.at, value }]; });
  const total = data?.totalMemoryMb;
  // History is averaged into wider buckets for longer ranges, so what counts as a gap grows with it.
  const gapMs = data ? Math.max(3 * 60_000, ((data.to - data.from) / 1000) * 12) : 0;

  return (
    <Card className="p-4">
      <CardTitle
        action={
          <div className="ui-segmented" role="radiogroup" aria-label={t('Time range')}>
            {RANGES.map(([id, label]) => <button key={id} type="button" role="radio" aria-checked={range === id} onClick={() => setRange(id)}>{label}</button>)}
          </div>
        }
      >
        Host performance
      </CardTitle>
      {error && <p role="status" className="mb-2 text-xs text-yellow-400">{error}</p>}
      {!data ? !error && <Skeleton className="h-44 w-full" /> : (
        <TimeChart
          label={t('CPU and memory usage')}
          domain={[data.from, data.to]}
          gapMs={gapMs}
          height={height}
          series={[
            { id: 'cpu', label: t('CPU'), color: CHART.cpu, points: points((p) => p.cpu) },
            { id: 'memory', label: t('Memory'), color: CHART.memory, points: points((p) => (p.mem_mb === null || !total ? null : (p.mem_mb / total) * 100)) },
          ]}
        />
      )}
    </Card>
  );
}
