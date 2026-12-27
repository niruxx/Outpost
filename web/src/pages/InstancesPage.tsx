import { Fragment, useCallback, useEffect, useState, type ReactNode } from 'react';
import { setVisibleInterval } from '../lib/perf.js';
import { t } from '../i18n/index.js';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { AnimatePresence, LayoutGroup, motion } from 'framer-motion';
import { Layout, PageHeader } from '../components/Layout.js';
import { StatusBadge, SuspendedBadge } from '../components/StatusBadge.js';
import { Button, Card, Input, Select, Notice, Skeleton, Spinner } from '../components/ui.js';
import { NewInstanceModal } from '../components/NewInstanceModal.js';
import { GameTile, gameKindOf, gameLabel, instanceCategory, type InstanceCategory } from '../components/GameArt.js';
import { HostOverview, formatBytes, formatDuration } from '../components/HostOverview.js';
import { CHART, MiniBar } from '../components/charts.js';
import { HostPerformance } from '../components/HostPerformance.js';
import { RecentEvents } from '../components/RecentEvents.js';
import { GameBanner } from '../components/GameBanner.js';
import { EMPHASIZED } from '../components/motion.js';
import { Icon, type IconName } from '../components/icons.js';
import { useToast } from '../components/Toast.js';
import { api, ApiError } from '../api/client.js';
import type { InstanceListMetrics, ServerRecord } from '../api/types.js';
import { useAuth } from '../state/AuthContext.js';
import { useConfirm } from '../components/ConfirmDialog.js';
import { usePinnedInstances } from '../lib/pins.js';
import { MoreButton, copyToClipboard, useContextMenu, type MenuItems } from '../components/ContextMenu.js';
import { instanceMenu } from '../components/instanceMenu.js';
import { useInstanceViews, INSTANCE_COLUMNS } from '../components/InstanceViews.js';

type ViewMode = 'list' | 'grid' | 'box';
const VIEW_KEY = 'outpost_instances_view';
const VIEWS: { mode: ViewMode; icon: IconName; label: string }[] = [
  { mode: 'list', icon: 'list', label: 'List' },
  { mode: 'grid', icon: 'grid', label: 'Grid' },
  { mode: 'box', icon: 'box', label: 'Box' },
];

const FILTERS: { id: 'all' | InstanceCategory; label: string }[] = [
  { id: 'all', label: 'All' },
  { id: 'game', label: 'Games' },
  { id: 'custom', label: 'Custom' },
];
const FILTER_KEY = 'outpost_instances_filter';

function readFilter(): 'all' | InstanceCategory {
  try {
    const v = localStorage.getItem(FILTER_KEY);
    return FILTERS.some((f) => f.id === v) ? (v as 'all' | InstanceCategory) : 'all';
  } catch {
    return 'all';
  }
}

function readView(): ViewMode {
  try {
    const v = localStorage.getItem(VIEW_KEY);
    return v === 'list' || v === 'grid' || v === 'box' ? v : 'list';
  } catch {
    return 'list';
  }
}

function ViewSwitcher({ mode, onChange }: { mode: ViewMode; onChange: (m: ViewMode) => void }) {
  return (
    <div className="ui-segmented" role="radiogroup" aria-label={t('View mode')}>
      {VIEWS.map((v) => (
        <button key={v.mode} type="button" role="radio" aria-checked={mode === v.mode} aria-label={t(v.label)} title={t(v.label)} onClick={() => onChange(v.mode)}>
          <Icon name={v.icon} className="h-4 w-4" />
        </button>
      ))}
    </div>
  );
}

/** Square icon button for instance actions: primary starts, danger stops, plain for the rest. */
function IconAction({
  icon,
  label,
  onClick,
  disabled,
  danger = false,
  primary = false,
}: {
  icon: IconName;
  label: string;
  onClick: () => void;
  disabled?: boolean;
  danger?: boolean;
  primary?: boolean;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      title={t(label)}
      aria-label={t(label)}
      className={`state-layer flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border disabled:opacity-[0.38] ${
        danger ? 'border-red-500/60 bg-red-500/10 text-red-400' : primary ? 'border-success-500/60 bg-success-500/10 text-success-400' : 'border-surface-600 text-ink-200'
      }`}
    >
      <Icon name={icon} className="h-4 w-4" />
    </button>
  );
}

interface RowProps {
  columns?: string[];
  server: ServerRecord;
  metrics: InstanceListMetrics | undefined;
  hostMemMb: number | null;
  canAct: boolean;
  busy: boolean;
  act: (id: string, action: 'start' | 'stop' | 'restart' | 'retry-install') => void;
  pinned: boolean;
  togglePin: (id: string) => void;
  /** Selection mode: the card toggles selection instead of opening the instance. */
  selecting: boolean;
  selected: boolean;
  toggleSelect: (id: string) => void;
  /** Builds this instance's right-click / "⋯" menu. */
  menu: () => MenuItems;
}

function PinButton({ server, pinned, togglePin, className = '' }: Pick<RowProps, 'server' | 'pinned' | 'togglePin'> & { className?: string }) {
  const label = pinned ? 'Unpin' : 'Pin to top';
  return (
    <button
      type="button"
      onClick={() => togglePin(server.id)}
      title={t(label)}
      aria-label={`${t(label)}: ${server.name}`}
      aria-pressed={pinned}
      className={`ui-pin state-layer relative z-10 flex h-8 w-8 shrink-0 items-center justify-center rounded-full transition-opacity ${
        pinned ? 'text-accent-400' : 'text-ink-500 opacity-0 focus-visible:opacity-100 group-hover/card:opacity-100 [@media(hover:none)]:opacity-100'
      } ${className}`}
    >
      <Icon name="pin" className={`h-4 w-4 ${pinned ? 'fill-current' : ''}`} />
    </button>
  );
}

/** Hidden until the card is hovered/focused; always shown on touch screens. */
const HOVER_REVEAL = 'opacity-0 transition-opacity focus-visible:opacity-100 group-hover/card:opacity-100 [@media(hover:none)]:opacity-100';

/** Round check indicator shown on every card while selecting. */
function SelectMark({ selected }: { selected: boolean }) {
  return (
    <span
      aria-hidden="true"
      className={`pointer-events-none relative z-10 flex h-6 w-6 shrink-0 items-center justify-center rounded-full border-2 transition-colors ${
        selected ? 'border-accent-400 bg-accent-400 text-accent-on' : 'border-surface-500 bg-surface-900'
      }`}
    >
      {selected && <Icon name="check" className="h-3.5 w-3.5" />}
    </span>
  );
}

/** CPU / RAM / players / uptime for one instance, computed once for every view. */
function useInstanceFigures({ server, metrics, hostMemMb }: Pick<RowProps, 'server' | 'metrics' | 'hostMemMb'>) {
  const stats = metrics?.runtime?.stats;
  const memLimit = server.platform === 'java' ? server.max_memory_mb : hostMemMb;
  return {
    live: !!metrics?.runtime,
    cpu: stats?.cpuPercent ?? null,
    memMb: stats?.memoryMb ?? null,
    memPct: stats?.memoryMb != null && memLimit ? (stats.memoryMb / memLimit) * 100 : null,
    memLimit,
    players: metrics?.playersOnline ?? null,
    uptime: metrics?.runtime ? formatDuration(metrics.runtime.uptimeMs / 1000) : null,
  };
}

function Actions({ server, canAct, busy, act, selecting }: Pick<RowProps, 'server' | 'canAct' | 'busy' | 'act' | 'selecting'>) {
  if (!canAct || server.suspended || selecting) return null;
  if (server.status === 'install_failed')
    return <IconAction icon="restart" label="Retry install" disabled={busy} onClick={() => act(server.id, 'retry-install')} />;
  if (server.status === 'stopped' || server.status === 'crashed')
    return <IconAction icon="play" label="Start" primary disabled={busy} onClick={() => act(server.id, 'start')} />;
  if (server.status === 'running')
    return (
      <>
        <IconAction icon="restart" label="Restart" disabled={busy} onClick={() => act(server.id, 'restart')} />
        <IconAction icon="stop" label="Stop" danger disabled={busy} onClick={() => act(server.id, 'stop')} />
      </>
    );
  return null;
}

/** Whole-card link without nesting buttons in an anchor: the link covers the card, actions sit above it.
 *  While selecting, it becomes a checkbox-like toggle instead. */
function StretchedLink({ server, selecting, selected, toggleSelect }: Pick<RowProps, 'server' | 'selecting' | 'selected' | 'toggleSelect'>) {
  if (selecting) {
    return (
      <button
        type="button"
        role="checkbox"
        aria-checked={selected}
        aria-label={`${t('Select')} ${server.name}`}
        onClick={() => toggleSelect(server.id)}
        className="absolute inset-0 z-0 rounded-[inherit]"
      />
    );
  }
  return <Link to={`/instances/${server.id}`} aria-label={`Open ${server.name}`} className="absolute inset-0 z-0 rounded-[inherit]" />;
}

/** Selected cards get an accent ring. */
const selectedRing = (props: RowProps) => (props.selecting && props.selected ? 'ring-2 ring-accent-400' : '');

function Badge({ server }: { server: ServerRecord }) {
  return server.suspended ? <SuspendedBadge /> : <StatusBadge status={server.status} />;
}

function subtitle(server: ServerRecord) {
  const kind = gameKindOf(server);
  const version = server.platform === 'java' || server.platform === 'bedrock' ? ` · ${server.loader} ${server.version}` : '';
  return `${gameLabel(kind)}${version} · port ${server.server_port}`;
}

function Metric({ icon, value, title }: { icon: IconName; value: string; title: string }) {
  return (
    <span className="inline-flex items-center gap-1 tabular-nums" title={t(title)}>
      <Icon name={icon} className="h-3.5 w-3.5 text-ink-500" />
      {value}
    </span>
  );
}

/** Table columns: fixed widths, so the header and every row line up. Narrow tables drop some (index.css). */
const COLUMN: Record<string, { label: string; width: string }> = {
  status: { label: 'Status', width: 'w-28' },
  players: { label: 'Players', width: 'w-16' },
  cpu: { label: 'CPU', width: 'w-20' },
  memory: { label: 'Memory', width: 'w-32' },
  port: { label: 'Port', width: 'w-24' },
  uptime: { label: 'Uptime', width: 'w-20' },
};
const columnClass = (id: string) => `ui-col-${id} hidden shrink-0 md:block ${COLUMN[id].width}`;

function ListHeader({ columns }: { columns: string[] }) {
  return (
    <div className="hidden items-center gap-4 border-b border-surface-700 px-4 py-2.5 text-[11px] font-semibold uppercase tracking-wider text-ink-400 md:flex" aria-hidden="true">
      <span className="min-w-0 flex-1">{t('Instance')}</span>
      {INSTANCE_COLUMNS.filter((c) => columns.includes(c)).map((c) => <span key={c} className={columnClass(c)}>{t(COLUMN[c].label)}</span>)}
      <span className="ui-row-actions w-[11.5rem] shrink-0 text-right">{t('Actions')}</span>
    </div>
  );
}

function PortCopy({ port }: { port: number }) {
  const toast = useToast();
  return (
    <button
      type="button"
      title={t('Copy port')}
      aria-label={`${t('Copy port')} ${port}`}
      onClick={() => void copyToClipboard(String(port)).then((ok) => (ok ? toast.success(`Copied ${port}`) : toast.error('Clipboard unavailable')))}
      className="state-layer relative z-10 inline-flex items-center gap-2 rounded-lg border border-surface-600 px-2 py-1 font-mono text-xs text-ink-200"
    >
      {port}
      <Icon name="copy" className="h-3.5 w-3.5 text-ink-400" />
    </button>
  );
}

function ListRow(props: RowProps) {
  const { server } = props;
  const columns = props.columns ?? INSTANCE_COLUMNS;
  const f = useInstanceFigures(props);
  const contextMenu = useContextMenu(props.menu);
  const kind = gameKindOf(server);
  const cells: Record<string, ReactNode> = {
    status: <Badge server={server} />,
    players: <span className="tabular-nums">{f.players !== null && f.live ? f.players : '—'}</span>,
    cpu: <><span className="mb-1 block tabular-nums">{f.cpu !== null ? `${f.cpu}%` : '—'}</span><MiniBar percent={f.cpu} color={CHART.cpu} /></>,
    memory: <><span className="mb-1 block truncate tabular-nums">{f.memMb !== null ? formatBytes(f.memMb * 1048576) : '—'}{f.memMb !== null && f.memLimit ? <span className="text-ink-400"> / {formatBytes(f.memLimit * 1048576)}</span> : ''}</span><MiniBar percent={f.memPct} color={CHART.memory} /></>,
    port: <PortCopy port={server.server_port} />,
    uptime: <span className="tabular-nums">{f.uptime ?? '—'}</span>,
  };
  return (
    <div {...contextMenu} className={`group/card relative px-3 py-3 transition-colors hover:bg-surface-800/60 md:px-4 md:py-2.5 ${selectedRing(props)}`}>
      <StretchedLink {...props} />
      <div className="flex items-center gap-3 md:gap-4">
        {props.selecting && <SelectMark selected={props.selected} />}
        <div className="flex min-w-0 flex-1 items-center gap-3">
          <span className="ui-row-art relative hidden h-12 w-[5.25rem] shrink-0 items-center justify-center overflow-hidden rounded-lg sm:flex">
            <GameBanner kind={kind} seed={server.id} serverId={server.id} artwork={server.banner} fade={false} />
            {!server.banner && <GameTile kind={kind} className="h-7 w-7 !rounded-md shadow-card" />}
          </span>
          <span className="sm:hidden"><GameTile kind={kind} className="h-10 w-10" /></span>
          <div className="min-w-0 flex-1">
            <p className="truncate text-sm font-semibold text-ink-50">{server.name}</p>
            <p className="truncate text-xs text-ink-400">{subtitle(server)}</p>
            <div className="mt-1 md:hidden"><Badge server={server} /></div>
          </div>
        </div>
        {INSTANCE_COLUMNS.filter((c) => columns.includes(c)).map((c) => <div key={c} className={`text-xs text-ink-200 ${columnClass(c)}`}>{cells[c]}</div>)}
        <div className="ui-row-actions relative z-10 flex shrink-0 items-center justify-end gap-1.5 md:w-[11.5rem]">
          {!props.selecting && <PinButton {...props} className="ui-row-pin hidden md:flex" />}
          <Actions {...props} />
          {!props.selecting && <MoreButton items={props.menu} />}
        </div>
      </div>
      {/* Phones: the same figures under the name. */}
      {f.live && (
        <div className="mt-3 grid grid-cols-3 gap-4 text-xs text-ink-300 md:hidden">
          <div><p className="mb-1 truncate">CPU <span className="tabular-nums">{f.cpu !== null ? `${f.cpu}%` : '—'}</span></p><MiniBar percent={f.cpu} color={CHART.cpu} /></div>
          <div><p className="mb-1 truncate">RAM <span className="tabular-nums">{f.memMb !== null ? formatBytes(f.memMb * 1048576) : '—'}</span></p><MiniBar percent={f.memPct} color={CHART.memory} /></div>
          <p className="truncate text-right">{f.players !== null ? `${f.players} ${t('online')}` : f.uptime}</p>
        </div>
      )}
    </div>
  );
}

function GridCard(props: RowProps) {
  const { server } = props;
  const f = useInstanceFigures(props);
  const contextMenu = useContextMenu(props.menu);
  return (
    <Card {...contextMenu} hover className={`ui-instance-card group/card relative flex h-full flex-col gap-4 p-4 ${selectedRing(props)}`}>
      <StretchedLink {...props} />
        <div className="flex items-center gap-3">
          {props.selecting && <SelectMark selected={props.selected} />}
          <GameTile kind={gameKindOf(server)} className="h-12 w-12" running={server.status === 'running'} />
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="truncate text-base font-medium text-ink-50">{server.name}</h2>
              <Badge server={server} />
            </div>
            <p className="mt-0.5 truncate text-xs text-ink-400">{subtitle(server)}</p>
          </div>
          <div className="relative z-10 flex shrink-0 items-center gap-1">
            {!props.selecting && <PinButton {...props} />}
            <Actions {...props} />
            {!props.selecting && <MoreButton items={props.menu} className={HOVER_REVEAL} />}
          </div>
        </div>
        <div className="flex flex-wrap gap-x-4 gap-y-1 border-t border-surface-700 pt-3 text-xs text-ink-300">
          {f.live ? (
            <>
              <Metric icon="cpu" title="CPU" value={f.cpu !== null ? `${f.cpu}%` : '…'} />
              <Metric icon="memory" title="Memory" value={f.memMb !== null ? formatBytes(f.memMb * 1048576) : '…'} />
              {f.players !== null && <Metric icon="player" title="Players online" value={`${f.players} online`} />}
              <Metric icon="clock" title="Uptime" value={f.uptime ?? '…'} />
            </>
          ) : (
            <span className="text-ink-500">{t('Not running')}</span>
          )}
        </div>
    </Card>
  );
}

function BoxCard(props: RowProps) {
  const { server } = props;
  const f = useInstanceFigures(props);
  const kind = gameKindOf(server);
  const contextMenu = useContextMenu(props.menu);
  return (
    <Card {...contextMenu} hover className={`group/card relative flex h-full flex-col overflow-hidden ${selectedRing(props)}`}>
      <StretchedLink {...props} />
        <div className="relative flex h-28 items-center justify-center bg-surface-900">
          <GameBanner kind={kind} seed={server.id} serverId={server.id} artwork={server.banner} fade={false} />
          <div className="absolute left-2 top-2">
            {props.selecting ? <span className="m-1 block"><SelectMark selected={props.selected} /></span> : <PinButton {...props} />}
          </div>
          <GameTile kind={kind} className="h-16 w-16 !rounded-3xl shadow-card ring-4 ring-black/10" running={server.status === 'running'} />
          <div className="absolute right-3 top-3">
            <Badge server={server} />
          </div>
        </div>
        <div className="flex flex-1 flex-col gap-3 p-4">
          <div className="min-w-0">
            <h2 className="truncate text-base font-medium text-ink-50">{server.name}</h2>
            <p className="truncate text-xs text-ink-400">{subtitle(server)}</p>
          </div>
          <div className="space-y-2 text-xs text-ink-300">
            <div>
              <div className="mb-1 flex justify-between">
                <span>CPU</span>
                <span className="tabular-nums">{f.cpu !== null ? `${f.cpu}%` : '—'}</span>
              </div>
              <MiniBar percent={f.cpu} color={CHART.cpu} />
            </div>
            <div>
              <div className="mb-1 flex justify-between">
                <span>Memory</span>
                <span className="tabular-nums">
                  {f.memMb !== null ? formatBytes(f.memMb * 1048576) : '—'}
                  {f.memLimit ? ` / ${formatBytes(f.memLimit * 1048576)}` : ''}
                </span>
              </div>
              <MiniBar percent={f.memPct} color={CHART.memory} />
            </div>
            <div className="flex justify-between pt-1 text-ink-400">
              <span>{f.players !== null && f.live ? `${f.players} players online` : f.live ? 'Running' : 'Offline'}</span>
              <span className="tabular-nums">{f.uptime ?? ''}</span>
            </div>
          </div>
          <div className="relative z-10 mt-auto flex items-center justify-end gap-1">
            <Actions {...props} />
            {!props.selecting && <MoreButton items={props.menu} className={HOVER_REVEAL} />}
          </div>
        </div>
    </Card>
  );
}

const CONTAINER: Record<ViewMode, string> = {
  list: 'divide-y divide-surface-700',
  grid: 'grid grid-cols-1 gap-3 md:grid-cols-2 2xl:grid-cols-3 min-[2200px]:grid-cols-4',
  box: 'grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3 2xl:grid-cols-4 min-[2200px]:grid-cols-6',
};

type BulkAction = 'start' | 'restart' | 'stop' | 'backup';

const BULK: Record<BulkAction, { label: string; icon: IconName; doing: string; done: string; eligible: (s: ServerRecord) => boolean; skipReason: string }> = {
  start: { label: 'Start', icon: 'play', doing: 'Starting', done: 'Started', eligible: (s) => s.status === 'stopped' || s.status === 'crashed', skipReason: 'already running or busy' },
  restart: { label: 'Restart', icon: 'restart', doing: 'Restarting', done: 'Restarted', eligible: (s) => s.status === 'running' || s.status === 'starting', skipReason: 'not running' },
  stop: { label: 'Stop', icon: 'stop', doing: 'Stopping', done: 'Stopped', eligible: (s) => s.status === 'running' || s.status === 'starting', skipReason: 'not running' },
  backup: { label: 'Back up', icon: 'backup', doing: 'Backing up', done: 'Backed up', eligible: (s) => !['installing', 'updating', 'install_failed'].includes(s.status), skipReason: 'installing or updating' },
};

/** Runs `task` over `items`, at most `limit` at a time; never rejects. */
async function runLimited<T>(items: T[], limit: number, task: (item: T) => Promise<void>): Promise<void> {
  const queue = [...items];
  await Promise.all(Array.from({ length: Math.min(limit, queue.length) }, async () => {
    for (let item = queue.shift(); item !== undefined; item = queue.shift()) await task(item);
  }));
}

/** Sticky bar shown while selecting instances. */
function BulkBar({
  count, visibleCount, busy, progress, onSelectAll, onClear, onRun, onDone,
}: {
  count: number; visibleCount: number; busy: BulkAction | null; progress: { done: number; total: number } | null;
  onSelectAll: () => void; onClear: () => void; onRun: (a: BulkAction) => void; onDone: () => void;
}) {
  const allSelected = visibleCount > 0 && count >= visibleCount;
  return (
    <motion.div
      initial={{ opacity: 0, y: 16 }}
      animate={{ opacity: 1, y: 0 }}
      exit={{ opacity: 0, y: 16 }}
      transition={{ duration: 0.25, ease: EMPHASIZED }}
      className="ui-bulk-bar sticky bottom-4 z-20 mx-auto mt-6 flex w-fit max-w-full flex-wrap items-center gap-2 rounded-2xl bg-surface-800 py-2 pl-5 pr-2 shadow-card ring-1 ring-surface-600"
      role="toolbar"
      aria-label={t('Bulk actions')}
    >
      <span className="text-sm font-medium tabular-nums text-ink-100" aria-live="polite">
        {busy && progress ? `${t(BULK[busy].doing)} ${progress.done}/${progress.total}…` : `${count} ${t('selected')}`}
      </span>
      <button type="button" onClick={allSelected ? onClear : onSelectAll} disabled={!!busy || !visibleCount} className="state-layer rounded-full px-3 py-1.5 text-xs font-medium text-accent-400 disabled:opacity-40">
        {allSelected ? t('Clear') : `${t('Select all')} (${visibleCount})`}
      </button>
      <span className="mx-1 hidden h-6 w-px bg-surface-600 sm:block" />
      {(Object.keys(BULK) as BulkAction[]).map((a) => (
        <Button key={a} variant={a === 'stop' ? 'danger' : 'default'} disabled={!count || !!busy} onClick={() => onRun(a)} className="!px-3 !py-1.5" title={t(BULK[a].label)}>
          {busy === a ? <Spinner className="h-4 w-4" /> : <Icon name={BULK[a].icon} className="h-4 w-4" />}
          <span className="hidden sm:inline">{t(BULK[a].label)}</span>
        </Button>
      ))}
      <button type="button" onClick={onDone} disabled={!!busy} aria-label={t('Done selecting')} title={t('Done selecting')} className="state-layer ml-1 rounded-full p-2 text-ink-300 disabled:opacity-40">
        <Icon name="close" className="h-4 w-4" />
      </button>
    </motion.div>
  );
}

/** `/` is the overview — host condition, instances and recent events. `/instances` is the instance list on its own. */
export function InstancesPage({ overview = false }: { overview?: boolean }) {
  const { user, creation, refreshCreation } = useAuth();
  const toast = useToast();
  const navigate = useNavigate();
  const [servers, setServers] = useState<ServerRecord[] | null>(null);
  const [unreachable, setUnreachable] = useState(false);
  const [metrics, setMetrics] = useState<Record<string, InstanceListMetrics>>({});
  const [owners, setOwners] = useState<Record<string, string>>({});
  const [hostMemMb, setHostMemMb] = useState<number | null>(null);
  const [createOpen, setCreateOpen] = useState(false);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [view, setView] = useState<ViewMode>(readView);
  const [query, setQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState('all');
  const [filter, setFilter] = useState<'all' | InstanceCategory>(readFilter);
  const [params, setParams] = useSearchParams();
  const instanceViews = useInstanceViews(servers ?? [], user?.id, { q: query, status: statusFilter, category: filter, view }, owners);
  function viewParam(key: string, value: string) { setParams(p => { const next = new URLSearchParams(p); next.set(key, value); return next; }, { replace: true }); }
  useEffect(() => {
    setQuery(params.get('q') ?? ''); setStatusFilter(params.get('status') ?? 'all');
    const category = params.get('category'); if (category && FILTERS.some(f => f.id === category)) setFilter(category as 'all' | InstanceCategory);
    const layout = params.get('view'); if (layout && ['list', 'grid', 'box'].includes(layout)) setView(layout as ViewMode);
  }, [params]);
  const confirm = useConfirm();
  const { isPinned, toggle: togglePin } = usePinnedInstances();
  const [selecting, setSelecting] = useState(false);
  const [selected, setSelected] = useState<Set<string>>(() => new Set());
  const [bulkBusy, setBulkBusy] = useState<BulkAction | null>(null);
  const [bulkProgress, setBulkProgress] = useState<{ done: number; total: number } | null>(null);

  function toggleSelect(id: string) {
    setSelected((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }

  function stopSelecting() {
    setSelecting(false);
    setSelected(new Set());
  }

  // Esc leaves selection mode (unless a bulk action is still running).
  useEffect(() => {
    if (!selecting) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !bulkBusy) stopSelecting();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [selecting, bulkBusy]);

  // `/?new=1` (the command palette's "New instance") opens the create dialog once.
  useEffect(() => {
    if (params.get('new') !== '1' || !creation) return;
    if (creation.canCreate && !(creation.maxInstances && creation.owned >= creation.maxInstances)) setCreateOpen(true);
    else toast.error(creation.canCreate ? 'You’ve reached your instance limit' : 'Your account can’t create instances');
    setParams((prev) => { const next = new URLSearchParams(prev); next.delete('new'); return next; }, { replace: true });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [params, creation]);

  function changeFilter(next: 'all' | InstanceCategory) {
    setFilter(next);
    viewParam('category', next);
    try {
      localStorage.setItem(FILTER_KEY, next);
    } catch {
      // per-viewer preference only
    }
  }

  const load = useCallback(async () => {
    try {
      const res = await api.get<{ servers: ServerRecord[]; metrics: Record<string, InstanceListMetrics>; owners?: Record<string, string> }>('/servers');
      setServers(res.servers);
      setUnreachable(false);
      setMetrics(res.metrics ?? {});
      setOwners(res.owners ?? {});
    } catch (err) {
      // A network failure (no HTTP response) means the panel server itself isn't reachable.
      if (err instanceof ApiError) toast.error(err.message);
      else setUnreachable(true);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    load();
    api.get<{ totalMemMb: number }>('/system').then((s) => setHostMemMb(s.totalMemMb)).catch(() => {});
    const interval = setVisibleInterval(load, 4000);
    return () => interval();
  }, [load]);

  function changeView(next: ViewMode) {
    setView(next);
    viewParam('view', next);
    try {
      localStorage.setItem(VIEW_KEY, next);
    } catch {
      // per-viewer preference only
    }
  }

  const canAct = user?.role === 'admin' || user?.role === 'moderator';
  const canCreate = !!creation?.canCreate;
  const atQuota = !!creation?.maxInstances && creation.owned >= creation.maxInstances;

  async function act(id: string, action: 'start' | 'stop' | 'restart' | 'retry-install') {
    setBusyId(id);
    try {
      await api.post(`/servers/${id}/${action}`);
      await load();
    } catch (err) {
      toast.error(err instanceof ApiError ? err.message : `Failed to ${action.replace('-', ' ')} instance`);
    } finally {
      setBusyId(null);
    }
  }

  async function runBulk(action: BulkAction) {
    const chosen = (servers ?? []).filter((s) => selected.has(s.id));
    const eligible = chosen.filter((s) => !s.suspended && BULK[action].eligible(s));
    const skipped = chosen.length - eligible.length;
    if (!eligible.length) {
      toast.error(`${t('Nothing to do')} — ${chosen.length === 1 ? chosen[0].name : `${chosen.length} ${t('instances')}`}: ${t(BULK[action].skipReason)}`);
      return;
    }
    if (action === 'stop' || action === 'restart') {
      const ok = await confirm({
        title: `${t(BULK[action].label)} ${eligible.length} ${eligible.length === 1 ? t('instance') : t('instances')}?`,
        message: `${eligible.map((s) => s.name).join(', ')}. ${t('Anyone connected will be disconnected.')}`,
        confirmLabel: t(BULK[action].label),
        tone: action === 'stop' ? 'danger' : undefined,
      });
      if (!ok) return;
    }
    setBulkBusy(action);
    setBulkProgress({ done: 0, total: eligible.length });
    const failures: string[] = [];
    // Backups are disk-heavy, so fewer at once.
    await runLimited(eligible, action === 'backup' ? 2 : 4, async (s) => {
      try {
        if (action === 'backup') await api.post(`/servers/${s.id}/backups`, { label: 'Bulk backup' });
        else await api.post(`/servers/${s.id}/${action}`);
      } catch (err) {
        failures.push(`${s.name}: ${err instanceof ApiError ? err.message : t('failed')}`);
      }
      setBulkProgress((p) => (p ? { ...p, done: p.done + 1 } : p));
    });
    setBulkBusy(null);
    setBulkProgress(null);
    const succeeded = eligible.length - failures.length;
    const summary = [
      succeeded ? `${t(BULK[action].done)} ${succeeded}` : '',
      skipped ? `${t('skipped')} ${skipped} (${t(BULK[action].skipReason)})` : '',
    ].filter(Boolean).join(' · ');
    if (failures.length) toast.error(`${summary ? `${summary} · ` : ''}${failures.length} ${t('failed')} — ${failures.join('; ')}`);
    else toast.success(summary);
    await load();
  }

  const Row = view === 'list' ? ListRow : view === 'grid' ? GridCard : BoxCard;
  const counts = (servers ?? []).reduce<Partial<Record<InstanceCategory, number>>>((acc, s) => {
    const c = instanceCategory(s);
    acc[c] = (acc[c] ?? 0) + 1;
    return acc;
  }, {});
  // If the remembered filter no longer matches anything, fall back to everything.
  const activeFilter = filter !== 'all' && !counts[filter] ? 'all' : filter;
  const visible = instanceViews.apply((servers ?? []).filter((s) =>
    (activeFilter === 'all' || instanceCategory(s) === activeFilter) &&
    (statusFilter === 'all' || (statusFilter === 'running' ? s.status === 'running' : s.status !== 'running')) &&
    `${s.name} ${subtitle(s)}`.toLocaleLowerCase().includes(query.trim().toLocaleLowerCase()),
  // Pinned instances first; otherwise keep the server's order (Array.sort is stable).
  ).sort((a, b) => Number(isPinned(b.id)) - Number(isPinned(a.id))));
  const canActOn = (s: ServerRecord) => canAct || s.created_by === user?.id;
  const selectableVisible = visible.filter((s) => canActOn(s) && !s.suspended);
  const selectedCount = (servers ?? []).filter((s) => selected.has(s.id)).length;

  const menuFor = (server: ServerRecord) => () =>
    instanceMenu({
      server,
      navigate,
      notify: toast,
      pinned: isPinned(server.id),
      togglePin,
      power: canActOn(server) ? { busy: busyId === server.id || !!bulkBusy, act } : undefined,
      extra: [
        canActOn(server) && !server.suspended && {
          label: selecting && selected.has(server.id) ? 'Deselect' : 'Select',
          icon: 'checklist',
          onSelect: () => {
            if (selecting) toggleSelect(server.id);
            else {
              setSelecting(true);
              setSelected(new Set([server.id]));
            }
          },
        },
      ],
    });

  return (
    <Layout>
      <div className="ui-dashboard ui-page">
        <PageHeader
          title={overview ? 'Overview' : 'Instances'}
          subtitle={overview ? undefined : 'Manage game servers and custom processes on this host.'}
          action={
            canCreate && (
              <div className="flex items-center gap-3">
                {creation?.maxInstances ? (
                  <span className={`text-xs ${atQuota ? 'text-yellow-400' : 'text-ink-400'}`}>
                    {creation.owned} of {creation.maxInstances} instances used
                  </span>
                ) : null}
                <Button variant="primary" onClick={() => setCreateOpen(true)} disabled={atQuota} title={atQuota ? 'You’ve reached your instance limit' : undefined}>
                  <Icon name="plus" className="h-4 w-4" />
                  New instance
                </Button>
              </div>
            )
          }
        />

        {unreachable && (
          <div className="mb-5">
            <Notice tone="error">
              Can't reach the Outpost server — it may have stopped or be restarting. Start it with <span className="font-mono">npm start</span> (or{' '}
              <span className="font-mono">sudo systemctl start outpost</span>), then this page reconnects by itself.
            </Notice>
          </div>
        )}

        {overview && (
          <div className="mb-6 space-y-3">
            <HostOverview />
            {user?.role === 'admin' && <HostPerformance local height={120} />}
          </div>
        )}

        <div className={overview ? 'grid items-start gap-4 min-[1800px]:grid-cols-[minmax(0,1fr)_20rem]' : ''}>
        <section aria-label={t('Your instances')} className="min-w-0">
        <div className="mb-3 flex flex-wrap items-center gap-2">
          {overview && <h2 className="mr-2 text-xl font-semibold text-ink-50">{t('Your instances')}</h2>}
          <div className="relative min-w-[12rem] flex-1">
            <Icon name="search" className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-ink-400" />
            <Input type="search" aria-label={t('Search instances')} placeholder={t('Search by name, game or port…')} value={query} onChange={(e) => { setQuery(e.target.value); viewParam('q', e.target.value); }} className="!pl-9" />
          </div>
          <Select aria-label={t('Filter by status')} value={statusFilter} onChange={(e) => { setStatusFilter(e.target.value); viewParam('status', e.target.value); }} className="!w-auto">
            <option value="all">{t('All statuses')}</option>
            <option value="running">{t('Running')}</option>
            <option value="offline">{t('Not running')}</option>
          </Select>
          <Select aria-label={t('Filter by type')} value={activeFilter} onChange={(e) => changeFilter(e.target.value as 'all' | InstanceCategory)} className="!w-auto">
            {FILTERS.filter((f) => f.id === 'all' || counts[f.id]).map((f) => <option key={f.id} value={f.id}>{f.id === 'all' ? t('All types') : t(f.label)} ({f.id === 'all' ? servers?.length ?? 0 : counts[f.id]})</option>)}
          </Select>
          {(servers ?? []).some((s) => canActOn(s) && !s.suspended) && (
            <Button onClick={() => (selecting ? stopSelecting() : setSelecting(true))} aria-pressed={selecting}>
              <Icon name="checklist" className="h-4 w-4" />
              {t(selecting ? 'Done' : 'Select')}
            </Button>
          )}
          <ViewSwitcher mode={view} onChange={changeView} />
        </div>
        <div className="flex flex-wrap items-start justify-between gap-x-4">
          <div className="min-w-0 flex-1">{instanceViews.tools}</div>
          <span className="py-1.5 text-xs text-ink-400" aria-live="polite">{visible.length} / {servers?.length ?? 0} {t('instances')}</span>
        </div>

        {servers === null ? (
          <div className={CONTAINER.grid}>
            {[0, 1, 2, 3].map((i) => (
              <Card key={i} className="flex items-center gap-4 p-4">
                <Skeleton className="h-12 w-12 shrink-0 rounded-2xl" />
                <div className="flex-1 space-y-2">
                  <Skeleton className="h-4 w-1/3" />
                  <Skeleton className="h-3 w-1/2" />
                </div>
              </Card>
            ))}
          </div>
        ) : servers.length === 0 ? (
          <Card className="p-12 text-center">
            <div className="mx-auto mb-4 flex w-fit gap-2">
              {(['valheim', 'minecraft-bedrock', 'minecraft-java', 'terraria', 'custom'] as const).map((k, i) => (
                <motion.div key={k} initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: i * 0.08, ease: EMPHASIZED }}>
                  <GameTile kind={k} className="h-12 w-12" />
                </motion.div>
              ))}
            </div>
            <p className="mb-1 text-base font-medium text-ink-100">{t('No instances yet')}</p>
            <p className="mb-5 text-sm text-ink-400">{t('Set up a dedicated game server or run a custom process.')}</p>
            {canCreate && !atQuota && (
              <Button variant="primary" onClick={() => setCreateOpen(true)}>
                Create your first instance
              </Button>
            )}
          </Card>
        ) : visible.length === 0 ? (
          <Card className="p-10 text-center">
            <Icon name="search" className="mx-auto mb-3 h-8 w-8 text-ink-400" />
            <h3 className="mb-2 text-lg font-medium text-ink-100">{t('No matching instances')}</h3>
            <p className="mb-5 text-sm text-ink-400">{t('Try another search or clear your filters.')}</p>
            <Button onClick={() => { setQuery(''); setStatusFilter('all'); setFilter('all'); setParams(p => { const next = new URLSearchParams(p); for (const key of ['q', 'status', 'category', 'owner', 'game', 'tag']) next.delete(key); return next; }); }}>{t('Clear filters')}</Button>
          </Card>
        ) : (
          <LayoutGroup>
            <div className={view === 'list' ? 'ui-card ui-instance-list overflow-hidden rounded-3xl bg-surface-850' : ''}>
            {view === 'list' && <ListHeader columns={instanceViews.columns} />}
            <motion.div layout className={CONTAINER[view]} transition={{ duration: 0.2, ease: EMPHASIZED }}>
              <AnimatePresence mode="popLayout">
                {visible.map((server, i) => (
                  <Fragment key={`${view}-${server.id}`}>
                    {instanceViews.groupOf(server) && (i === 0 || instanceViews.groupOf(visible[i - 1]) !== instanceViews.groupOf(server)) && <h3 className={`col-span-full text-sm font-medium text-ink-300 ${view === 'list' ? 'bg-surface-900 px-4 py-2' : 'mb-1 mt-4 border-b border-surface-600 pb-2'}`}>{instanceViews.groupOf(server)}</h3>}
                  <motion.div
                    key={`${view}-${server.id}`}
                    layout
                    initial={{ opacity: 0 }}
                    animate={{ opacity: 1 }}
                    exit={{ opacity: 0 }}
                    transition={{ duration: 0.2, ease: EMPHASIZED }}
                  >
                    <Row
                      columns={instanceViews.columns}
                      server={server}
                      metrics={metrics[server.id]}
                      hostMemMb={hostMemMb}
                      canAct={canActOn(server)}
                      busy={busyId === server.id}
                      act={act}
                      pinned={isPinned(server.id)}
                      togglePin={togglePin}
                      selecting={selecting && canActOn(server) && !server.suspended}
                      selected={selected.has(server.id)}
                      toggleSelect={toggleSelect}
                      menu={menuFor(server)}
                    />
                  </motion.div>
                  </Fragment>
                ))}
              </AnimatePresence>
            </motion.div>
            </div>
          </LayoutGroup>
        )}
        <AnimatePresence>
          {selecting && (
            <BulkBar
              count={selectedCount}
              visibleCount={selectableVisible.length}
              busy={bulkBusy}
              progress={bulkProgress}
              onSelectAll={() => setSelected(new Set(selectableVisible.map((s) => s.id)))}
              onClear={() => setSelected(new Set())}
              onRun={runBulk}
              onDone={stopSelecting}
            />
          )}
        </AnimatePresence>
        </section>
        {overview && <RecentEvents />}
        </div>
      </div>

      <NewInstanceModal
        open={createOpen}
        onClose={() => setCreateOpen(false)}
        onCreated={() => {
          load();
          refreshCreation();
        }}
      />
    </Layout>
  );
}
