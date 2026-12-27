import { memo, useEffect, useLayoutEffect, useMemo, useRef, useState, type FormEvent, type ReactNode } from 'react';
import { t } from '../../i18n/index.js';
import { motion } from 'framer-motion';
import { useServerDetail } from './ServerContext.js';
import { useConsoleSocket, type Stats, type StatsSample } from '../../hooks/useConsoleSocket.js';
import { api } from '../../api/client.js';
import { Button, Card, CardTitle, Input, Spinner } from '../../components/ui.js';
import { Icon, type IconName } from '../../components/icons.js';
import { CHART, Sparkline, type ChartPoint } from '../../components/charts.js';
import { formatBytes, formatDuration } from '../../components/HostOverview.js';
import { ConsoleHistory } from './ConsoleHistory.js';
import { ConnectedPlayersCard } from './ConnectedPlayersCard.js';
import { InstanceDetailsCard } from './InstanceDetailsCard.js';

// Terminal palette: status hues follow the MD3 scheme; plain output stays a neutral light gray.
/** Console line colors — fixed light-on-dark, since the terminal stays dark in every theme. */
export function lineColor(stream: string, line: string): string {
  if (stream === 'stderr') return 'text-red-400';
  if (stream === 'system') return 'text-sky-400';
  if (/\bWARN\b/.test(line)) return 'text-yellow-400';
  if (/\bERROR\b/.test(line)) return 'text-red-400';
  return 'text-slate-300';
}

// A printed "[2025-01-26 14:37:18]", "[14:37:18]" or bare ISO timestamp at the start of a line, then an optional
// level tag such as "[INFO]:" or "[Server thread/WARN]:". Only what the server printed is styled; nothing is added.
const PREFIX = /^(\[?(?:\d{4}-\d\d-\d\d[T ])?\d\d:\d\d:\d\d(?:[.,]\d+)?Z?(?=[\]\s])\]?)?(\s*\[?(?:[^\][]{1,40}\/)?(?:INFO|WARN(?:ING)?|ERROR|FATAL|DEBUG|TRACE|SEVERE)\b\]?:?)?/;

const ConsoleRow = memo(function ConsoleRow({ stream, line, match }: { stream: string; line: string; match: string }) {
  const color = lineColor(stream, line);
  let content: ReactNode = line;
  if (match) {
    const parts: ReactNode[] = [];
    const lower = line.toLowerCase();
    let at = 0;
    // Case folding can change a string's length (İ); then the offsets don't apply and the line stays plain.
    for (let hit = lower.length === line.length ? lower.indexOf(match) : -1; hit >= 0; hit = lower.indexOf(match, at)) {
      parts.push(line.slice(at, hit), <mark key={hit} className="rounded-sm bg-yellow-400 text-surface-1000">{line.slice(hit, hit + match.length)}</mark>);
      at = hit + match.length;
    }
    if (parts.length) content = <>{parts}{line.slice(at)}</>;
  } else {
    const m = PREFIX.exec(line);
    if (m?.[0]) content = <>{m[1] && <span className="text-slate-500">{m[1]}</span>}{m[2] && <span className={color === 'text-slate-300' ? 'text-sky-400' : ''}>{m[2]}</span>}{line.slice(m[0].length)}</>;
  }
  return <div className={`console-line whitespace-pre-wrap [overflow-wrap:anywhere] ${color}`}>{content}</div>;
});

/** Current usage with its last few minutes. Network is counted for the whole host, and says so. */
function LiveResources({ stats, samples, running }: { stats: Stats; samples: StatsSample[]; running: boolean }) {
  const { server, runtime } = useServerDetail();
  const points = (pick: (s: StatsSample) => number | null) => samples.flatMap((s) => { const value = pick(s); return value === null ? [] : [{ t: s.t, value }]; });
  const bytes = (v: number) => formatBytes(v);
  const rate = (v: number) => `${formatBytes(v)}/s`;
  const limit = server?.platform === 'java' ? server.max_memory_mb : null;
  const rows: { icon: IconName; label: string; value: string; sub?: string; color: string; data: ChartPoint[]; format: (v: number) => string }[] = [
    { icon: 'cpu', label: 'CPU', value: stats.cpuPercent !== null ? `${stats.cpuPercent}%` : '—', color: CHART.cpu, data: points((s) => s.cpuPercent), format: (v) => `${v.toFixed(1)}%` },
    { icon: 'memory', label: 'Memory', value: stats.memoryMb !== null ? bytes(stats.memoryMb * 1048576) : '—', sub: stats.memoryMb !== null && limit ? `/ ${bytes(limit * 1048576)} (${Math.round((stats.memoryMb / limit) * 100)}%)` : undefined, color: CHART.memory, data: points((s) => (s.memoryMb === null ? null : s.memoryMb * 1048576)), format: bytes },
    { icon: 'disk', label: 'Disk I/O', value: stats.diskReadRate !== null || stats.diskWriteRate !== null ? rate((stats.diskReadRate ?? 0) + (stats.diskWriteRate ?? 0)) : '—', color: CHART.diskRead, data: points((s) => (s.diskReadRate === null && s.diskWriteRate === null ? null : (s.diskReadRate ?? 0) + (s.diskWriteRate ?? 0))), format: rate },
    { icon: 'network', label: 'Network (whole host)', value: stats.netRxRate !== null || stats.netTxRate !== null ? `↓ ${rate(stats.netRxRate ?? 0)} ↑ ${rate(stats.netTxRate ?? 0)}` : '—', color: CHART.netIn, data: points((s) => (s.netRxRate === null && s.netTxRate === null ? null : (s.netRxRate ?? 0) + (s.netTxRate ?? 0))), format: rate },
  ];
  return (
    <Card className="p-4" aria-label={t('Live resources')}>
      <CardTitle action={<span className={`text-xs ${running ? 'text-success-400' : 'text-ink-400'}`}>● {t(running ? 'Running' : 'Not running')}</span>}>Live resources</CardTitle>
      <div className="grid grid-cols-2 gap-px overflow-hidden rounded-lg bg-surface-700 xl:block xl:divide-y xl:divide-surface-700 xl:bg-transparent">
        {rows.map((r) => (
          <div key={r.label} className="flex min-w-0 items-center gap-3 bg-surface-850 p-2.5 xl:bg-transparent xl:px-0">
            <Icon name={r.icon} className="h-5 w-5 shrink-0 self-start text-ink-400" />
            <div className="min-w-0 flex-1">
              <p className="text-xs text-ink-400">{t(r.label)}</p>
              <p className="break-words text-sm font-semibold tabular-nums text-ink-50">{r.value}{r.sub && <span className="font-normal text-ink-400"> {r.sub}</span>}</p>
            </div>
            {r.data.length > 1 && <div className="hidden w-24 shrink-0 sm:block"><Sparkline data={r.data} color={r.color} formatValue={r.format} emptyLabel="" height={32} /></div>}
          </div>
        ))}
      </div>
      {running && runtime && <p className="mt-2 flex items-center gap-3 border-t border-surface-700 pt-3 text-xs text-ink-400"><Icon name="clock" className="h-5 w-5" />{t('Uptime')} <span className="text-sm font-semibold tabular-nums text-ink-50">{formatDuration(runtime.uptimeMs / 1000)}</span></p>}
    </Card>
  );
}

export function ConsoleTab() {
  const { serverId, server, can } = useServerDetail();
  const canWrite = can('console');
  const { lines: received, status, stats, statsHistory, connected, installProgress } = useConsoleSocket(serverId);
  const [command, setCommand] = useState('');
  const [history, setHistory] = useState<string[]>([]);
  const [historyIdx, setHistoryIdx] = useState(-1);
  const scrollRef = useRef<HTMLDivElement>(null);
  // Follow the newest output unless the user has scrolled away from the bottom.
  // A ref drives the pinning so it never lags a render; the state only drives the "Jump to latest" button.
  const followRef = useRef(true);
  const [following, setFollowing] = useState(true);
  const lastPinnedTop = useRef<number | null>(null);
  const [showHistory, setShowHistory] = useState(false);
  const [query, setQuery] = useState('');
  // "Clear" only hides what this screen has shown so far; the server's log is untouched.
  const [clearedTo, setClearedTo] = useState(-1);
  const panel = useRef<HTMLDivElement>(null);
  const [fullscreen, setFullscreen] = useState(false);
  const match = query.trim().toLowerCase();
  const { lines, kept } = useMemo(() => {
    const shown = clearedTo < 0 ? received : received.filter((l) => l.id > clearedTo);
    return { lines: match ? shown.filter((l) => l.line.toLowerCase().includes(match)) : shown, kept: shown };
  }, [received, clearedTo, match]);

  useEffect(() => {
    const change = () => setFullscreen(document.fullscreenElement === panel.current && !!panel.current);
    document.addEventListener('fullscreenchange', change);
    return () => document.removeEventListener('fullscreenchange', change);
  }, []);

  function download() {
    const url = URL.createObjectURL(new Blob([`${received.map((l) => l.line).join('\n')}\n`], { type: 'text/plain' }));
    const a = document.createElement('a');
    a.href = url;
    a.download = `${(server?.name ?? 'instance').replace(/[^\w.-]+/g, '-')}-console.log`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 10_000);
  }
  async function openHistory() {
    // The history dialog lives outside the fullscreen element and would open unseen.
    if (document.fullscreenElement) await document.exitFullscreen().catch(() => {});
    setShowHistory(true);
  }

  function setFollow(next: boolean) {
    followRef.current = next;
    setFollowing(next);
  }

  function pinToBottom() {
    const el = scrollRef.current;
    if (!el) return;
    el.scrollTop = el.scrollHeight;
    lastPinnedTop.current = el.scrollTop;
  }

  // Pin before paint so new lines never flash in above the fold.
  useLayoutEffect(() => {
    if (followRef.current) pinToBottom();
  }, [lines]);

  // Stay pinned when the panel resizes (window resize, install progress card appearing, etc.).
  useEffect(() => {
    const el = scrollRef.current;
    if (!el || typeof ResizeObserver === 'undefined') return;
    const ro = new ResizeObserver(() => {
      if (followRef.current) pinToBottom();
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  function onConsoleScroll(e: React.UIEvent<HTMLDivElement>) {
    const el = e.currentTarget;
    // Ignore the scroll event our own pinning produced.
    if (lastPinnedTop.current !== null && Math.abs(el.scrollTop - lastPinnedTop.current) < 2) return;
    lastPinnedTop.current = null;
    const atBottom = el.scrollHeight - el.scrollTop - el.clientHeight < 40;
    if (atBottom !== followRef.current) setFollow(atBottom);
  }

  function onConsoleWheel(e: React.WheelEvent<HTMLDivElement>) {
    // Scrolling up is an explicit request to stop following, even before the position changes.
    if (e.deltaY < 0 && followRef.current) setFollow(false);
  }

  function jumpToLatest() {
    setFollow(true);
    pinToBottom();
  }

  async function submitCommand(e: FormEvent) {
    e.preventDefault();
    const trimmed = command.trim();
    if (!trimmed) return;
    setHistory((h) => [...h, trimmed]);
    setHistoryIdx(-1);
    setCommand('');
    try {
      await api.post(`/servers/${serverId}/command`, { command: trimmed });
    } catch {
      // errors already appear in the console output stream
    }
  }

  function onKeyDown(e: React.KeyboardEvent<HTMLInputElement>) {
    if (e.key === 'ArrowUp') {
      e.preventDefault();
      if (history.length === 0) return;
      const next = historyIdx === -1 ? history.length - 1 : Math.max(0, historyIdx - 1);
      setHistoryIdx(next);
      setCommand(history[next]);
    } else if (e.key === 'ArrowDown') {
      e.preventDefault();
      if (historyIdx === -1) return;
      const next = historyIdx + 1;
      if (next >= history.length) {
        setHistoryIdx(-1);
        setCommand('');
      } else {
        setHistoryIdx(next);
        setCommand(history[next]);
      }
    }
  }

  const isRunningLike = status === 'running' || status === 'starting';

  const tool = 'state-layer inline-flex min-h-9 items-center gap-2 rounded-lg px-2.5 text-[13px] text-ink-200 disabled:opacity-40';

  return (
    <div className="grid gap-4 xl:h-full xl:min-h-[420px] xl:grid-cols-[minmax(0,1fr)_21rem]" data-console-layout>
      <div ref={panel} className="flex h-[56dvh] min-h-[340px] sm:h-[70dvh] min-w-0 flex-col gap-3 xl:h-full xl:min-h-0" data-console-main>
      {installProgress && (
        <Card className="p-3">
          <div className="mb-1 flex justify-between text-xs text-ink-400">
            <span className="inline-flex items-center gap-1.5">
              <Spinner className="h-3 w-3 text-accent-400" />
              {installProgress.message}
            </span>
            <span>{installProgress.pct}%</span>
          </div>
          <div className="h-2 overflow-hidden rounded-full bg-surface-700">
            <motion.div
              className="h-full bg-gradient-to-r from-accent-500 to-accent-400"
              animate={{ width: `${installProgress.pct}%` }}
              transition={{ type: 'spring', stiffness: 120, damping: 20 }}
            />
          </div>
        </Card>
      )}

      <Card className="flex min-h-0 flex-1 flex-col overflow-hidden">
        <div className="flex flex-wrap items-center gap-x-1 gap-y-2 border-b border-surface-700 p-2 sm:p-2.5">
          <div className="relative min-w-0 flex-1 basis-40">
            <Icon name="search" className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-ink-400" />
            <Input type="search" value={query} onChange={(e) => setQuery(e.target.value)} aria-label={t('Search live output')} placeholder={t('Search live output…')} className="!pl-9" />
          </div>
          <span role="status" className={`mx-2 inline-flex items-center gap-1.5 text-xs ${connected ? 'text-success-400' : 'text-red-400'}`}>
            <span className={`h-2 w-2 rounded-[50%] ${connected ? 'bg-success-400' : 'bg-red-400'}`} />
            <span>{t(connected ? 'live' : 'reconnecting')}</span>
          </span>
          <label className={`${tool} cursor-pointer`}>
            <input type="checkbox" checked={following} onChange={(e) => (e.target.checked ? jumpToLatest() : setFollow(false))} className="h-4 w-4 accent-accent-400" />
            {t('Auto-scroll')}
          </label>
          <button type="button" className={tool} disabled={!received.length} onClick={download} title={t('Download the lines loaded here')}><Icon name="download" className="h-4 w-4" /><span className="max-sm:sr-only">{t('Download')}</span></button>
          <button type="button" className={tool} disabled={!kept.length && clearedTo < 0} onClick={() => setClearedTo(clearedTo >= 0 && !kept.length ? -1 : received[received.length - 1]?.id ?? -1)} title={t('Only clears this screen; the log is kept')}><Icon name="close" className="h-4 w-4" /><span className="max-sm:sr-only">{t(clearedTo >= 0 && !kept.length ? 'Undo clear' : 'Clear view')}</span></button>
          {canWrite && <button type="button" className={tool} onClick={() => void openHistory()}><Icon name="file" className="h-4 w-4" /><span className="max-sm:sr-only">{t('Log history')}</span></button>}
          {document.fullscreenEnabled && <button type="button" className={tool} aria-pressed={fullscreen} aria-label={t(fullscreen ? 'Exit fullscreen' : 'Fullscreen')} title={t(fullscreen ? 'Exit fullscreen' : 'Fullscreen')} onClick={() => void (fullscreen ? document.exitFullscreen() : panel.current?.requestFullscreen())?.catch(() => {})}><Icon name="expand" className="h-4 w-4" /></button>}
        </div>
        <div className="ui-terminal relative min-h-0 flex-1 !bg-surface-1000">
        <div
          ref={scrollRef}
          onScroll={onConsoleScroll}
          onWheel={onConsoleWheel}
          className="console-view h-full overflow-y-auto px-4 py-3 text-[13px] leading-relaxed [overflow-anchor:none]"
        >
          {lines.length === 0 ? (
            <p className="text-slate-500">{t(match ? 'No loaded line matches.' : clearedTo >= 0 ? 'View cleared. New output appears here.' : 'No console output yet.')}</p>
          ) : (
            // The newest 1,000 lines stay on screen (everything is in Log history).
            lines.slice(-1000).map((l) => (
              <ConsoleRow key={l.id} stream={l.stream} line={l.line} match={match} />
            ))
          )}
        </div>
        {!following && lines.length > 0 && (
          <button
            type="button"
            onClick={jumpToLatest}
            className="absolute bottom-3 right-4 rounded-full bg-accent-400 px-3 py-1.5 text-xs font-medium text-accent-on shadow-lg"
          >
            {t('Jump to latest')} ↓
          </button>
        )}
        </div>
        {canWrite && (
          <form onSubmit={submitCommand} className="flex gap-2 border-t border-surface-700 p-2 sm:p-2.5">
            <div className="relative min-w-0 flex-1">
              <Icon name="console" className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-ink-400" />
              <Input
                value={command}
                onChange={(e) => setCommand(e.target.value)}
                onKeyDown={onKeyDown}
                aria-label={t('Server command')}
                placeholder={t(isRunningLike ? 'Type a command…' : 'Server is not running')}
                disabled={!isRunningLike}
                autoCapitalize="none"
                autoCorrect="off"
                spellCheck={false}
                enterKeyHint="send"
                className="console-view !pl-9"
              />
            </div>
            <Button type="submit" variant="primary" disabled={!isRunningLike || !command.trim()}>
              <Icon name="send" className="h-4 w-4" /> {t('Send')}
            </Button>
          </form>
        )}
      </Card>

      <ConsoleHistory serverId={serverId} open={showHistory} onClose={() => setShowHistory(false)} canDelete={can('settings')} />

      <p className="text-xs text-ink-400">{canWrite ? 'Use ↑ / ↓ for command history. Output follows new lines until you scroll up.' : 'Console is read-only for this account. Output follows new lines until you scroll up.'}</p>
      </div>
      <aside aria-label="Console information" className="min-w-0 space-y-4 xl:min-h-0 xl:overflow-y-auto xl:pr-1">
        <LiveResources stats={stats} samples={statsHistory} running={isRunningLike} />
        <ConnectedPlayersCard />
        <InstanceDetailsCard compact />
      </aside>
    </div>
  );
}
