import { GameWorkflowsTab } from './server/GameWorkflowsTab.js';
import { beammpInfo } from '../lib/beammp.js';
import { ReliabilityTab } from './server/ReliabilityTab.js';
import { useEffect, useRef, useState } from 'react';
import { Cs2Tab } from './server/Cs2Tab.js';
import { Tf2Tab } from './server/Tf2Tab.js';
import { WorldHealthTab } from './server/WorldHealthTab.js';
import { GamerulesTab } from './server/GamerulesTab.js';
import { GameSettingsTab } from './server/GameSettingsTab.js';
import { CapabilitiesTab, CapabilityGate } from './server/CapabilitiesTab.js';
import { setVisibleInterval } from '../lib/perf.js';
import { Link, Navigate, NavLink, Route, Routes, useLocation, useNavigate } from 'react-router-dom';
import { motion } from 'framer-motion';
import { Layout } from '../components/Layout.js';
import { t } from '../i18n/index.js';
import { StatusBadge, SuspendedBadge } from '../components/StatusBadge.js';
import { Button, Card } from '../components/ui.js';
import { Logo } from '../components/Logo.js';
import { gameLabel, GameTile, gameKindOf } from '../components/GameArt.js';
import { GameBanner } from '../components/GameBanner.js';
import { copyToClipboard, useContextMenuApi } from '../components/ContextMenu.js';
import { Icon, type IconName } from '../components/icons.js';
import { useToast } from '../components/Toast.js';
import { ServerDetailProvider, useServerDetail } from './server/ServerContext.js';
import { StatusTab } from './server/StatusTab.js';
import { ConsoleTab } from './server/ConsoleTab.js';
import { PlayersTab } from './server/PlayersTab.js';
import { OperatorTab } from './server/OperatorTab.js';
import { WhitelistTab } from './server/WhitelistTab.js';
import { PluginsTab, addonNavLabel } from './server/PluginsTab.js';
import { InstalledAddonTab } from './server/InstalledAddonTab.js';
import { MapsTab } from './server/MapsTab.js';
import { SettingsTab } from './server/SettingsTab.js';
import { FilesTab } from './server/FilesTab.js';
import { BackupsTab } from './server/BackupsTab.js';
import { CoreKeeperTab } from './server/CoreKeeperTab.js';
import { UpdateTab } from './server/UpdateTab.js';
import { UpnpTab } from './server/UpnpTab.js';
import { ActivityTab } from './server/ActivityTab.js';
import { TasksTab } from './server/TasksTab.js';
import { WorkshopTab } from './server/WorkshopTab.js';
import { WineTab } from './server/WineTab.js';
import { RewindTab } from './server/RewindTab.js';
import { useEndpoint } from '../hooks/useEndpoint.js';
import { usePublicAddress } from '../hooks/usePublicAddress.js';
import { usePinnedInstances } from '../lib/pins.js';
import { api, ApiError } from '../api/client.js';
import { isMinecraftPlatform, isProxyLoader, type ServerRecord } from '../api/types.js';
import { ProxyTab } from './server/ProxyTab.js';
import { GmodTab, isGmodServer } from './server/GmodTab.js';
import { SteamPlayersTab, hasBrowserStats } from './server/BrowserStats.js';

interface TabLink { to: string; label: string; icon: IconName }
interface TabGroup { title: string; items: TabLink[] }

/** Every section this instance has. `primary` fills the tab row; `more` sits in the More panel, grouped. */
function instanceSections(server: ServerRecord, seesActivity: boolean): { primary: TabLink[]; more: TabGroup[] } {
  const steam = server.platform === 'steam';
  const isCs2 = steam && (server.steam_preset === 'cs2' || (!server.steam_preset && server.steam_app_id === '730'));
  const isTf2 = steam && (server.steam_preset === 'tf2' || (!server.steam_preset && server.steam_app_id === '232250'));
  // Proxies have no world: no players file, ops, whitelist, map or rewind.
  const proxy = isProxyLoader(server.loader);
  const world = isMinecraftPlatform(server.platform) && !proxy;
  const addons = server.platform === 'java' || server.platform === 'bedrock' || steam || !!beammpInfo(server);
  const link = (to: string, label: string, icon: IconName, when = true): TabLink[] => (when ? [{ to, label, icon }] : []);
  return {
    primary: [
      ...link('status', 'Overview', 'status'),
      ...link('console', 'Console', 'console'),
      ...link('files', 'Files', 'folder'),
      ...link('configuration', 'Configuration', 'configuration'),
      ...link('plugins', addonNavLabel(server), 'plugin', addons),
      ...link('players', 'Players', 'player', world || hasBrowserStats(server)),
      ...link('backups', 'Backups', 'backup'),
      ...link('tasks', 'Tasks', 'clock'),
      ...link('update', 'Updates', 'update'),
    ],
    more: [
      {
        title: gameLabel(gameKindOf(server)),
        items: [
          ...link('operator', 'Operators', 'shield', world),
          ...link('whitelist', 'Whitelist', 'checklist', world),
          ...link('workshop', 'Workshop', 'box', steam && server.steam_preset !== 'core_keeper'),
          ...link('core-keeper', 'Worlds & characters', 'map', steam && server.steam_preset === 'core_keeper'),
          ...link('network', 'Network', 'node', proxy),
          ...link('cs2', 'CS2', 'bolt', isCs2),
          ...link('game-settings', 'Game settings', 'configuration', steam && !['cs2', 'tf2', 'gmod'].includes(server.steam_preset ?? '') && !(!server.steam_preset && ['730', '232250', '4020'].includes(server.steam_app_id ?? ''))),
          ...link('tf2', 'TF2', 'bolt', isTf2),
          ...link('gamerules', 'Gamerules', 'configuration', world),
          ...link('gmod', "Garry's Mod", 'bolt', isGmodServer(server)),
          ...link('maps', 'Map', 'map', world),
          ...link('world-health', 'World Health', 'shieldCheck', (server.platform === 'java' && !proxy) || (steam && (server.steam_preset === 'terraria' || server.steam_app_id === '105600'))),
          ...link('rewind', 'World Rewind', 'refresh', world),
          ...link('game-workflows', 'Game workflows', 'bolt'),
        ],
      },
      {
        title: 'Instance',
        items: [
          ...link('reliability', 'Reliability', 'shieldCheck'),
          ...link('activity', 'Activity', 'eye', seesActivity),
          ...link('capabilities', 'Capabilities', 'checklist'),
          ...link('wine', 'Wine', 'wine', steam || server.platform === 'custom'),
          ...link('upnp', 'UPnP', 'router'),
        ],
      },
    ],
  };
}

/** Phones keep the first three sections in the row and list the rest under More. */
const PHONE_TABS = 3;

function InstanceTabs({ server }: { server: ServerRecord }) {
  const { isAdmin, isOwner } = useServerDetail();
  const { pathname } = useLocation();
  const [open, setOpen] = useState(false);
  const wrap = useRef<HTMLElement>(null);
  const row = useRef<HTMLDivElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const { primary, more } = instanceSections(server, isAdmin || isOwner);
  // Absolute: a relative link here would be added to the open tab's address instead of the instance's.
  const href = (tab: string) => `/instances/${server.id}/${tab}`;
  const current = pathname.split('/')[3] ?? 'status';
  const at = primary.findIndex((l) => l.to === current);
  const hidden = more.flatMap((g) => g.items).find((l) => l.to === current);

  useEffect(() => {
    setOpen(false);
    // Bring the active tab into view when the row scrolls; only the row moves, never the page.
    const el = row.current?.querySelector<HTMLElement>('[aria-current="page"]');
    if (el && row.current) row.current.scrollLeft = el.offsetLeft - (row.current.clientWidth - el.offsetWidth) / 2;
  }, [pathname]);
  useEffect(() => {
    if (!open) return;
    const outside = (e: PointerEvent) => { if (!wrap.current?.contains(e.target as Node)) setOpen(false); };
    const key = (e: KeyboardEvent) => { if (e.key === 'Escape') { setOpen(false); trigger.current?.focus(); } };
    document.addEventListener('pointerdown', outside);
    document.addEventListener('keydown', key);
    return () => { document.removeEventListener('pointerdown', outside); document.removeEventListener('keydown', key); };
  }, [open]);

  const panelLink = (l: TabLink) => (
    <NavLink key={l.to} to={href(l.to)} onClick={() => setOpen(false)} className={({ isActive }) => `state-layer flex min-h-11 items-center gap-3 rounded-lg px-3 py-2 text-sm ${isActive ? 'bg-secondary-container font-medium text-secondary-on-container' : 'text-ink-200'}`}>
      <Icon name={l.icon} className="h-[1.125rem] w-[1.125rem] shrink-0" />
      <span className="min-w-0 truncate">{t(l.label)}</span>
    </NavLink>
  );

  return (
    <nav ref={wrap} aria-label={t('Instance sections')} className="relative z-30 flex shrink-0 items-stretch shadow-[inset_0_-1px_0_rgb(var(--surface-700))]">
      <div ref={row} className="ui-tabs relative min-w-0 flex-1 !shadow-none">
        {primary.map((l, i) => (
          <NavLink key={l.to} to={href(l.to)} className={`ui-tab ${i >= PHONE_TABS ? 'max-sm:!hidden' : ''}`}>{t(l.label)}</NavLink>
        ))}
      </div>
      <button
        ref={trigger}
        type="button"
        onClick={() => setOpen((o) => !o)}
        aria-expanded={open}
        aria-controls="instance-more"
        data-active={!!hidden}
        className={`ui-tab max-w-[11rem] !shrink ${at >= PHONE_TABS ? 'max-sm:!border-accent-400' : ''}`}
      >
        <span className="truncate">
          {hidden ? t(hidden.label) : at >= PHONE_TABS ? <><span className="text-accent-400 sm:hidden">{t(primary[at].label)}</span><span className="hidden sm:inline">{t('More')}</span></> : t('More')}
        </span>
        <Icon name={open ? 'chevronUp' : 'chevronDown'} className="h-4 w-4 shrink-0" />
      </button>
      {/* Always in the page so links stay reachable to find-in-page and tests; `hidden` keeps it out of the tab order. */}
      <div id="instance-more" hidden={!open} className="ui-popover absolute right-0 top-full mt-2 max-h-[60dvh] w-[min(36rem,100%)] overflow-y-auto rounded-2xl bg-surface-800 p-3 shadow-card ring-1 ring-surface-600">
        <div className="mb-2 grid grid-cols-2 gap-1 border-b border-surface-700 pb-2 sm:hidden">{primary.slice(PHONE_TABS).map(panelLink)}</div>
        {more.map((g) => (
          <section key={g.title} className="mb-2 last:mb-0">
            <h2 className="px-3 py-1.5 text-xs font-medium text-ink-400">{t(g.title)}</h2>
            <div className="grid grid-cols-2 gap-1 sm:grid-cols-3">{g.items.map(panelLink)}</div>
          </section>
        ))}
      </div>
    </nav>
  );
}

function CopyChip({ icon, label, value, copyValue, hint }: { icon: IconName; label: string; value: string; copyValue?: string; hint?: string }) {
  const toast = useToast();
  return (
    <button
      type="button"
      disabled={!copyValue}
      onClick={() => void copyToClipboard(copyValue ?? value).then((ok) => (ok ? toast.success(`Copied ${copyValue ?? value}`) : toast.error('Clipboard unavailable')))}
      title={hint ?? `Copy ${label.toLowerCase()}`}
      className="state-layer inline-flex min-h-9 max-w-full items-center gap-2 rounded-lg border border-surface-600 bg-surface-900 px-2.5 py-1 text-left"
    >
      <Icon name={icon} className="h-4 w-4 shrink-0 text-ink-400" />
      <span className="text-xs text-ink-400">{t(label)}</span>
      <span className="min-w-0 truncate font-mono text-[13px] text-ink-100">{value}</span>
      {copyValue && <Icon name="copy" className="h-3.5 w-3.5 shrink-0 text-ink-400" />}
    </button>
  );
}

/** "Restarting in 7s" with a cancel button while an auto-restart is scheduled. */
function AutoRestartCountdown({ onCancel, canCancel }: { onCancel: () => void; canCancel: boolean }) {
  const { autoRestart } = useServerDetail();
  const [now, setNow] = useState(Date.now());
  const pending = !!autoRestart?.pendingAt;
  useEffect(() => {
    if (!pending) return;
    const t = setVisibleInterval(() => setNow(Date.now()), 1000);
    return () => t();
  }, [pending]);
  if (!autoRestart?.pendingAt) return null;
  const secs = Math.max(0, Math.ceil((Date.parse(autoRestart.pendingAt) - now) / 1000));
  return (
    <motion.div
      initial={{ opacity: 0, scale: 0.95 }}
      animate={{ opacity: 1, scale: 1 }}
      className="flex items-center gap-2 rounded-full bg-tertiary-container py-1 pl-3 pr-1 text-sm text-tertiary-on-container"
    >
      <Icon name="restart" className="h-4 w-4 animate-spin [animation-duration:2.5s]" />
      Auto-restart {secs > 0 ? `in ${secs}s` : 'now'}
      {autoRestart.attempts > 1 && <span className="text-xs opacity-80">· attempt {autoRestart.attempts}</span>}
      {canCancel && (
        <button onClick={onCancel} className="state-layer rounded-full px-2.5 py-1 text-xs font-medium">
          Cancel
        </button>
      )}
    </motion.div>
  );
}

function LifecycleActions() {
  const { open: openMenu } = useContextMenuApi();
  const { isPinned, toggle } = usePinnedInstances();
  const navigate = useNavigate();
  const { server, serverId, can, refresh, autoRestart } = useServerDetail();
  const canWrite = can('power');
  const toast = useToast();
  const [busy, setBusy] = useState(false);
  if (!server) return null;

  async function act(action: 'start' | 'stop' | 'restart' | 'retry-install' | 'kill') {
    setBusy(true);
    try {
      if (action === 'kill') await api.post(`/servers/${serverId}/stop`, { force: true });
      else await api.post(`/servers/${serverId}/${action}`);
      await refresh();
    } catch (err) {
      toast.error(err instanceof ApiError ? err.message : `Failed to ${action}`);
    } finally {
      setBusy(false);
    }
  }

  const s = server.status;
  const runningLike = s === 'running' || s === 'starting';
  const locked = !canWrite || !!server.suspended;
  const more = (
    <Button
      onClick={(e) => {
        const r = e.currentTarget.getBoundingClientRect();
        openMenu({ x: r.left, y: r.bottom + 6 }, [
          { label: isPinned(serverId) ? 'Unpin from sidebar' : 'Pin to sidebar', icon: 'pin', onSelect: () => toggle(serverId) },
          { label: 'Copy instance ID', icon: 'copy', onSelect: () => void copyToClipboard(serverId).then((ok) => (ok ? toast.success('Copied instance ID') : toast.error('Clipboard unavailable'))) },
          can('settings') && { label: 'Configuration', icon: 'configuration', onSelect: () => navigate(`/instances/${serverId}/configuration`) },
          !locked && (runningLike || s === 'stopping') && 'separator',
          !locked && (runningLike || s === 'stopping') && { label: 'Force kill (no save)', icon: 'bolt', danger: true, disabled: busy, onSelect: () => void act('kill') },
        ]);
      }}
      aria-haspopup="menu"
      aria-label={t('More actions')}
      className="max-sm:!px-3"
    >
      <Icon name="moreHorizontal" className="h-4 w-4" />
      <span className="hidden sm:inline">{t('More actions')}</span>
    </Button>
  );
  if (locked) return more;
  if (autoRestart?.pendingAt && !runningLike) {
    return (
      <div className="flex flex-wrap items-center gap-2">
        <AutoRestartCountdown canCancel={canWrite} onCancel={() => act('stop')} />
        {canWrite && (
          <Button variant="primary" disabled={busy} onClick={() => act('start')}>
            <Icon name="play" className="h-4 w-4" /> {t('Start now')}
          </Button>
        )}
        {more}
      </div>
    );
  }
  const wide = 'flex-1 sm:flex-none';
  return (
    <div className="flex gap-2 sm:gap-3">
      {s === 'install_failed' ? (
        <Button variant="primary" className={wide} disabled={busy} onClick={() => act('retry-install')}>
          <Icon name="restart" className="h-4 w-4" /> {t('Retry install')}
        </Button>
      ) : s === 'stopped' || s === 'crashed' ? (
        <Button variant="primary" className={wide} disabled={busy} onClick={() => act('start')}>
          <Icon name="play" className="h-4 w-4" /> {t('Start')}
        </Button>
      ) : (
        <>
          <Button variant="danger" className={wide} disabled={busy || !runningLike} onClick={() => act('stop')}>
            <Icon name="stop" className="h-4 w-4" /> {t('Stop')}
          </Button>
          <Button className={wide} disabled={busy || !runningLike} onClick={() => act('restart')}>
            <Icon name="restart" className="h-4 w-4" /> {t('Restart')}
          </Button>
        </>
      )}
      {more}
    </div>
  );
}

function OwnerChip() {
  const { owner, isOwner } = useServerDetail();
  if (!owner) return null;
  return (
    <span className="inline-flex items-center gap-1.5 rounded-lg bg-surface-900 px-2.5 py-1 text-xs text-ink-300" title="Instance owner">
      <Icon name="player" className="h-3.5 w-3.5" />
      {isOwner ? 'You own this' : `Owner: ${owner.username}`}
    </span>
  );
}

function InstanceHeader({ server, compact }: { server: ServerRecord; compact: boolean }) {
  const { can } = useServerDetail();
  const kind = gameKindOf(server);
  const endpoint = useEndpoint(server.id, server.server_port);
  const publicAddress = usePublicAddress();
  const live = server.status === 'running' || server.status === 'starting';
  const publicIp = publicAddress?.address ?? null;
  return (
    <header className="ui-instance-header -m-1 shrink-0 p-1">
      <nav aria-label={t('Breadcrumb')} className="mb-3 flex min-w-0 items-center gap-2 text-sm text-ink-300">
        <Link to="/instances" className="inline-flex shrink-0 items-center gap-2 hover:text-ink-50"><Icon name="back" className="h-4 w-4 sm:hidden" />{t('Instances')}</Link>
        <Icon name="chevronRight" className="hidden h-3.5 w-3.5 shrink-0 text-ink-500 sm:block" />
        <span className="hidden min-w-0 truncate text-ink-50 sm:block" aria-current="page">{server.name}</span>
      </nav>
      <div className="flex flex-wrap items-start gap-x-4 gap-y-3 sm:gap-x-6">
        <div className="relative flex h-16 w-16 shrink-0 items-center justify-center overflow-hidden rounded-xl ring-1 ring-surface-700 sm:h-[5.25rem] sm:w-28">
          <GameBanner kind={kind} seed={server.id} serverId={server.id} artwork={server.banner} fade={false} />
          {!server.banner && <GameTile kind={kind} className="h-10 w-10 shadow-card" />}
          {can('settings') && (
            <Link to={`/instances/${server.id}/configuration?section=artwork`} title={t('Customize banner')} className="group absolute inset-0 flex items-end justify-end p-1.5 focus-visible:outline focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-accent-400">
              <span className="sr-only">{t('Customize banner')}</span>
              <Icon name="brush" className="h-6 w-6 rounded-md bg-surface-950/85 p-1 text-ink-100 opacity-0 transition-opacity group-hover:opacity-100 group-focus-visible:opacity-100 [@media(hover:none)]:opacity-100" />
            </Link>
          )}
        </div>
        <div className="min-w-0 flex-1 basis-40">
          <h1 title={server.name} className="ui-page-title line-clamp-2 min-w-0 break-words text-2xl text-ink-50 sm:text-[1.75rem] sm:leading-9">{server.name}</h1>
          <div className="mt-1.5 flex flex-wrap items-center gap-x-3 gap-y-1.5 text-sm text-ink-300">
            {server.suspended ? <SuspendedBadge /> : <StatusBadge status={server.status} />}
            <span className="inline-flex items-center gap-2">
              <GameTile kind={kind} className="h-5 w-5 !rounded" running={live} />
              {gameLabel(kind)}
              {isMinecraftPlatform(server.platform) && ` · ${server.loader} ${server.version}`}
            </span>
          </div>
        </div>
        <div className="w-full sm:w-auto"><LifecycleActions /></div>
      </div>
      {/* Phones show the addresses on Overview only, so the other sections start higher up. */}
      <div className={`mt-3 flex-wrap items-center gap-2 ${compact ? 'hidden sm:flex' : 'flex'}`}>
        <CopyChip
          icon="link"
          label="Local"
          value={endpoint ? `${endpoint.host}:${endpoint.port}` : '…'}
          copyValue={endpoint ? `${endpoint.host}:${endpoint.port}` : undefined}
          hint="Copy the LAN address — for players on the same network"
        />
        <CopyChip
          icon="globe"
          label="Public"
          value={publicAddress === undefined ? '…' : publicIp ?? 'Unavailable'}
          copyValue={publicIp && endpoint ? `${publicIp}:${endpoint.port}` : publicIp ?? undefined}
          hint={
            !publicIp
              ? "Couldn't determine this network's public address"
              : publicAddress?.behindNat
                ? 'Copy the public address — your router is behind another NAT/CGNAT, so outside players may not reach it'
                : 'Copy the public address — for players outside your network (needs the port forwarded)'
          }
        />
        <CopyChip icon="port" label="Port" value={`${server.server_port}/${(endpoint?.protocol ?? 'tcp').toUpperCase()}`} copyValue={String(server.server_port)} />
        {endpoint?.webUrl && (
          <a
            href={endpoint.webUrl}
            target="_blank"
            rel="noreferrer"
            className={`state-layer inline-flex min-h-9 items-center gap-2 rounded-lg px-3 py-1 text-sm font-medium ${
              live ? 'bg-accent-400 text-accent-on' : 'bg-secondary-container text-secondary-on-container'
            }`}
            title={live ? endpoint.webUrl : 'Start the instance to use its web interface'}
          >
            <Icon name="globe" className="h-4 w-4" /> Open web UI
          </a>
        )}
        <OwnerChip />
        {endpoint && endpoint.bindAddress !== '0.0.0.0' && (
          <span className="text-xs text-ink-400">bound to {endpoint.bindAddress}</span>
        )}
      </div>
    </header>
  );
}

function SuspendedLock({ message }: { message: string }) {
  return (
    <div className="flex min-h-full items-center justify-center p-6">
      <Card className="max-w-md p-8 text-center">
        <div className="mx-auto mb-4 flex h-14 w-14 items-center justify-center rounded-full bg-error-container text-error-on-container">
          <Icon name="lock" className="h-7 w-7" />
        </div>
        <h1 className="mb-2 text-xl font-normal text-ink-50">Instance suspended</h1>
        <p className="mb-6 text-sm text-ink-300">{message}</p>
        <NavLink to="/">
          <Button>Return to Menu</Button>
        </NavLink>
      </Card>
    </div>
  );
}

function InstancePageInner() {
  const { server, suspendedMessage, loadError, isAdmin } = useServerDetail();
  const location = useLocation();

  if (suspendedMessage) {
    return (
      <Layout>
        <SuspendedLock message={suspendedMessage} />
      </Layout>
    );
  }

  if (!server) {
    return (
      <Layout>
        <div className="flex h-full flex-col items-center justify-center gap-4">
          {loadError ? (
            <>
              <p className="text-sm text-ink-300">{loadError}</p>
              <NavLink to="/">
                <Button>Return to Menu</Button>
              </NavLink>
            </>
          ) : (
            <motion.div animate={{ opacity: [1, 0.5, 1] }} transition={{ duration: 1.3, repeat: Infinity, ease: 'easeInOut' }}>
              <Logo className="h-8 w-8 rounded-lg" />
            </motion.div>
          )}
        </div>
      </Layout>
    );
  }

  const steam = !isMinecraftPlatform(server.platform);
  const proxy = isProxyLoader(server.loader);
  const world = !steam && !proxy;
  const onConsole = location.pathname.endsWith('/console');

  return (
    <Layout fill={onConsole}>
      <div className={`ui-page flex flex-col gap-4 ${onConsole ? 'xl:h-full' : ''}`}>
        <InstanceHeader server={server} compact={!location.pathname.endsWith('/status')} />
        <InstanceTabs server={server} />
        {server.suspended === 1 && isAdmin && (
          <div className="flex items-center gap-3 shrink-0 rounded-2xl bg-error-container px-4 py-3 text-sm text-error-on-container">
            <Icon name="lock" className="h-5 w-5" />
            <span className="flex-1">
              Suspended{server.suspended_reason ? `: ${server.suspended_reason}` : ''} — only admins can see or manage this instance.
              Lift it from Configuration.
            </span>
          </div>
        )}
        <motion.div
          key={location.pathname}
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          transition={{ duration: 0.2 }}
          className={onConsole ? 'min-h-0 flex-1' : 'min-w-0'}
        >
          <Routes>
            <Route index element={<Navigate to="status" replace />} />
            <Route path="status" element={<StatusTab />} />
            <Route path="console" element={<ConsoleTab />} />
            <Route path="game-workflows" element={<GameWorkflowsTab />} />
              <Route path="reliability" element={<ReliabilityTab />} />
              <Route path="backups" element={<BackupsTab />} />
            <Route path="tasks" element={<TasksTab />} />
            <Route path="capabilities" element={<CapabilitiesTab />} />
            <Route path="workshop" element={<CapabilityGate feature="workshop"><WorkshopTab /></CapabilityGate>} />
            {server.platform === 'steam' && server.steam_preset === 'core_keeper' && <Route path="core-keeper" element={<CoreKeeperTab />} />}
            <Route path="cs2" element={<CapabilityGate gameId="cs2"><Cs2Tab /></CapabilityGate>} />
            <Route path="tf2" element={<CapabilityGate gameId="tf2"><Tf2Tab /></CapabilityGate>} />
            <Route path="game-settings" element={<CapabilityGate feature="settings"><GameSettingsTab /></CapabilityGate>} />
            <Route path="gamerules" element={<CapabilityGate feature="gamerules"><GamerulesTab /></CapabilityGate>} />
            <Route path="wine" element={<WineTab />} />
            <Route path="configuration" element={<SettingsTab />} />
            <Route path="files" element={<FilesTab />} />
            <Route path="plugins" element={<PluginsTab />} />
            <Route path="plugins/:addonId" element={<InstalledAddonTab />} />
            {world && <Route path="players" element={<PlayersTab />} />}
            {hasBrowserStats(server) && <Route path="players" element={<SteamPlayersTab />} />}
            {world && <Route path="operator" element={<OperatorTab />} />}
            {world && <Route path="whitelist" element={<WhitelistTab />} />}
            {world && <Route path="maps" element={<MapsTab />} />}
            <Route path="world-health" element={<CapabilityGate feature="worldHealth"><WorldHealthTab /></CapabilityGate>} />
            {world && <Route path="rewind" element={<RewindTab />} />}
            {proxy && <Route path="network" element={<ProxyTab />} />}
            <Route path="gmod" element={<CapabilityGate gameId="gmod"><GmodTab /></CapabilityGate>} />
            <Route path="update" element={<UpdateTab />} />
            <Route path="upnp" element={<UpnpTab />} />
            <Route path="activity" element={<ActivityTab />} />
            {/* Old tab names, so existing bookmarks keep working. */}
            <Route path="settings" element={<Navigate to="../configuration" replace />} />
            <Route path="resources" element={<Navigate to="../status" replace />} />
            <Route path="*" element={<Navigate to="../status" replace />} />
          </Routes>
        </motion.div>
      </div>
    </Layout>
  );
}

export function InstancePage() {
  return (
    <ServerDetailProvider>
      <InstancePageInner />
    </ServerDetailProvider>
  );
}
