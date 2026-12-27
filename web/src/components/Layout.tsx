import { createContext, useContext, useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { setVisibleInterval } from '../lib/perf.js';
import { PanelUpdateBanner } from './PanelUpdateBanner.js';
import { t, tc } from '../i18n/index.js';
import { Link, NavLink, useLocation, useNavigate } from 'react-router-dom';
import { AnimatePresence, LayoutGroup, motion } from 'framer-motion';
import { useAuth } from '../state/AuthContext.js';
import { Logo } from './Logo.js';
import { Icon, type IconName } from './icons.js';
import { api } from '../api/client.js';
import type { ServerRecord, SystemInfo } from '../api/types.js';
import { GameTile, gameKindOf } from './GameArt.js';
import { StatusDot } from './StatusBadge.js';
import { Wallpaper } from './Wallpaper.js';
import { PALETTE_SHORTCUT, openCommandPalette } from './CommandPalette.js';
import { usePinnedInstances } from '../lib/pins.js';
import { useContextMenu } from './ContextMenu.js';
import { instanceMenu } from './instanceMenu.js';
import { useToast } from './Toast.js';
import { NotificationBell } from './NotificationBell.js';
import { AdminModeButton } from './AdminModeButton.js';
import { hasColorModes, saveColorMode, storedColorMode, storedTheme, type ColorMode } from '../lib/theme.js';
import { setHostTarget, useHostTarget } from '../state/hostTarget.js';
import { useDialogFocus } from '../lib/dialogFocus.js';

/**
 * The app shell:
 *
 *   ┌──────────┬─────────────────────────────────────────────────────┐
 *   │ Outpost  │ ▤ [ Search… ]                       🔒 + 🔔 ⋮⋮⋮ (A) │
 *   │ [ host ] ├─────────────────────────────────────────────────────┤
 *   │ nav      │                                                     │
 *   │          │                        page                         │
 *   └──────────┴─────────────────────────────────────────────────────┘
 *
 * On desktop the sidebar folds to an icon rail. On phones the main destinations sit in a bottom bar,
 * whose "More" button opens the full menu as a drawer.
 */

/** Everything rendered inside a collapsed (icon-only) sidebar reads this to draw its compact form. */
const RailContext = createContext(false);
const useRail = () => useContext(RailContext);
const RAIL_KEY = 'outpost_sidebar_rail';
const RAIL_EVENT = 'outpost:sidebar-rail';

/** Sidebar behavior on large screens: expanded, or folded to icons (Settings → Appearance and the header button). */
export const storedRail = () => readFlag(RAIL_KEY);
export function saveRail(on: boolean) {
  writeFlag(RAIL_KEY, on);
  window.dispatchEvent(new Event(RAIL_EVENT));
}

function readFlag(key: string): boolean {
  try {
    return localStorage.getItem(key) === '1';
  } catch {
    return false;
  }
}

function writeFlag(key: string, on: boolean) {
  try {
    localStorage.setItem(key, on ? '1' : '0');
  } catch {
    /* per-browser preference only */
  }
}

// ---------------------------------------------------------------------------
// Destinations: one list feeds the sidebar and the apps launcher
// ---------------------------------------------------------------------------

type Group = 'workspace' | 'infrastructure' | 'administration';

interface Destination {
  to: string;
  label: string;
  icon: IconName;
  group: Group;
  end?: boolean;
}

const GROUP_LABEL: Record<Group, string> = { workspace: 'Workspace', infrastructure: 'Infrastructure', administration: 'Administration' };

/** The pages this account can open, in sidebar order. */
function useDestinations(): Destination[] {
  const { user } = useAuth();
  const admin = user?.role === 'admin';
  const storage = admin || !!user?.storagePermissions?.length;
  const list: (Destination | false)[] = [
    { to: '/', end: true, label: 'Overview', icon: 'home', group: 'workspace' },
    { to: '/instances', label: 'Instances', icon: 'layers', group: 'workspace' },
    { to: '/dashboard', label: 'Dashboard', icon: 'grid', group: 'workspace' },
    { to: '/files', label: 'File Management', icon: 'folder', group: 'workspace' },
    { to: '/compatibility', label: 'Compatibility', icon: 'checklist', group: 'workspace' },
    { to: '/extensions', label: 'Extensions', icon: 'plugin', group: 'workspace' },
    admin && { to: '/host', label: 'Host', icon: 'cpu', group: 'infrastructure' },
    storage && { to: '/storage', label: 'Storage', icon: 'disk', group: 'infrastructure' },
    admin && { to: '/host-files', label: 'Host Files', icon: 'storage', group: 'infrastructure' },
    admin && { to: '/host-console', label: 'Host Console', icon: 'terminal', group: 'infrastructure' },
    { to: '/configuration/operations', label: 'Operations', icon: 'node', group: 'administration' },
    { to: '/jobs', label: 'Job center', icon: 'clock', group: 'administration' },
    admin && { to: '/users', label: 'Users', icon: 'users', group: 'administration' },
    admin && { to: '/activity', label: 'Activity', icon: 'status', group: 'administration' },
    { to: '/configuration', end: true, label: 'Settings', icon: 'settings', group: 'administration' },
    admin && { to: '/audit', label: 'Audit Log', icon: 'file', group: 'administration' },
  ];
  return list.filter((d): d is Destination => !!d);
}

// ---------------------------------------------------------------------------
// Navigation items
// ---------------------------------------------------------------------------

/** One sidebar entry: a full-width pill, filled when it's the current page. */
function NavItem({
  to,
  icon,
  label,
  end = false,
  onClick,
}: {
  to: string;
  icon: IconName;
  label: string;
  end?: boolean;
  onClick?: () => void;
}) {
  const rail = useRail();
  return (
    <NavLink to={to} end={end} onClick={onClick} className="group block" title={rail ? t(label) : undefined} aria-label={rail ? t(label) : undefined}>
      {({ isActive }) => (
        <span
          className={`ui-nav-item state-layer relative flex h-9 items-center gap-3 rounded-full text-sm transition-colors duration-150 ${
            rail ? 'mx-auto w-11 justify-center px-0' : 'px-3'
          } ${isActive ? 'font-semibold text-secondary-on-container' : 'font-medium text-ink-300'}`}
        >
          {isActive && (
            // One shared indicator that slides between items.
            <motion.span
              layoutId="nav-active-indicator"
              className="absolute inset-0 rounded-full bg-secondary-container"
              transition={{ type: 'spring', stiffness: 520, damping: 40 }}
            />
          )}
          <Icon name={icon} className="relative z-10 h-5 w-5" />
          {!rail && <span className="relative z-10 truncate">{t(label)}</span>}
        </span>
      )}
    </NavLink>
  );
}

function NavSectionLabel({ children }: { children: ReactNode }) {
  // In the rail a group label becomes a short divider.
  if (useRail()) return <div className="mx-auto my-2 h-px w-8 bg-surface-700" role="separator" />;
  return <p className="ui-nav-label px-3 pb-1.5 pt-4 text-xs font-medium text-ink-400">{tc(children)}</p>;
}

/** The instances this user can open (all of them for admins), polled so status dots stay current. */
function useSidebarInstances(): ServerRecord[] | null {
  const [servers, setServers] = useState<ServerRecord[] | null>(null);
  useEffect(() => {
    let cancelled = false;
    const load = () =>
      api
        .get<{ servers: ServerRecord[] }>('/servers')
        .then((res) => !cancelled && setServers(res.servers))
        .catch(() => {});
    load();
    const stop = setVisibleInterval(load, 10000);
    return () => {
      cancelled = true;
      stop();
    };
  }, []);
  return servers;
}

function InstanceNavItem({ server, onClick }: { server: ServerRecord; onClick?: () => void }) {
  const navigate = useNavigate();
  const toast = useToast();
  const { isPinned, toggle } = usePinnedInstances();
  const contextMenu = useContextMenu(() => instanceMenu({ server, navigate, notify: toast, pinned: isPinned(server.id), togglePin: toggle }));
  if (useRail()) {
    return (
      <NavLink {...contextMenu} to={`/instances/${server.id}`} onClick={onClick} className="block" title={server.name} aria-label={server.name}>
        <span className="ui-nav-item state-layer relative mx-auto flex h-9 w-11 items-center justify-center rounded-full">
          <span className="relative">
            <GameTile kind={gameKindOf(server)} className="h-7 w-7 !rounded-lg" />
            <span className="absolute -bottom-0.5 -right-0.5"><StatusDot status={server.status} suspended={!!server.suspended} /></span>
          </span>
        </span>
      </NavLink>
    );
  }
  return (
    <NavLink {...contextMenu} to={`/instances/${server.id}`} onClick={onClick} className="group block" title={server.name}>
      {({ isActive }) => (
        <span
          className={`ui-nav-item state-layer relative flex h-9 items-center gap-3 rounded-full px-3 text-sm ${
            isActive ? 'bg-secondary-container font-semibold text-secondary-on-container' : 'text-ink-300'
          }`}
        >
          <GameTile kind={gameKindOf(server)} className="h-6 w-6 !rounded-md" />
          <span className="min-w-0 flex-1 truncate">{server.name}</span>
          <StatusDot status={server.status} suspended={!!server.suspended} />
        </span>
      )}
    </NavLink>
  );
}

const COLLAPSED_KEY = 'outpost_sidebar_instances_collapsed';
const SIDEBAR_LIMIT = 6;
// Survives the drawer remounting on every page, but not a reload: a long list starts trimmed.
let sidebarShowAll = false;

/** A sidebar group label that folds its group away. */
function CollapsibleSectionLabel({ open, onToggle, count, children }: { open: boolean; onToggle: () => void; count: number; children: ReactNode }) {
  if (useRail()) return <div className="mx-auto my-2 h-px w-8 bg-surface-700" role="separator" />;
  return (
    <button
      type="button"
      onClick={onToggle}
      aria-expanded={open}
      className="ui-nav-label group flex w-full items-center gap-1 rounded-full px-3 pb-1.5 pt-4 text-left text-xs font-medium text-ink-400 hover:text-ink-200"
    >
      <span className="flex-1">{tc(children)}</span>
      <span className="tabular-nums opacity-70">{count}</span>
      <Icon name="chevronDown" className={`h-3.5 w-3.5 transition-transform duration-200 ${open ? '' : '-rotate-90'}`} />
    </button>
  );
}

/** Pinned instances get their own group; the rest fold away and trim to the first few. */
function SidebarInstances({ servers, onNavigate }: { servers: ServerRecord[]; onNavigate?: () => void }) {
  const { pinned } = usePinnedInstances();
  const [collapsed, setCollapsed] = useState(() => readFlag(COLLAPSED_KEY));
  const [showAll, setShowAll] = useState(sidebarShowAll);
  const rail = useRail();
  const byId = new Map(servers.map((s) => [s.id, s]));
  const pinnedServers = pinned.map((id) => byId.get(id)).filter((s): s is ServerRecord => !!s);
  const rest = servers.filter((s) => !pinned.includes(s.id));
  const shown = showAll ? rest : rest.slice(0, SIDEBAR_LIMIT);

  function toggleCollapsed() {
    setCollapsed((c) => {
      writeFlag(COLLAPSED_KEY, !c);
      return !c;
    });
  }

  return (
    <>
      {pinnedServers.length > 0 && (
        <>
          <NavSectionLabel>Pinned</NavSectionLabel>
          {pinnedServers.map((s) => <InstanceNavItem key={s.id} server={s} onClick={onNavigate} />)}
        </>
      )}
      {rest.length > 0 && (
        <>
          <CollapsibleSectionLabel open={!collapsed} onToggle={toggleCollapsed} count={rest.length}>
            {pinnedServers.length ? 'Other instances' : 'Your servers'}
          </CollapsibleSectionLabel>
          {(!collapsed || rail) && (
            <>
              {shown.map((s) => <InstanceNavItem key={s.id} server={s} onClick={onNavigate} />)}
              {rest.length > SIDEBAR_LIMIT && (
                <button
                  type="button"
                  onClick={() => {
                    sidebarShowAll = !showAll;
                    setShowAll(!showAll);
                  }}
                  title={rail ? (showAll ? t('Show fewer') : `${t('Show')} ${rest.length - SIDEBAR_LIMIT} ${t('more')}`) : undefined}
                  className={`state-layer flex h-9 w-full items-center gap-3 rounded-full text-xs font-medium text-accent-400 ${rail ? 'justify-center' : 'px-3'}`}
                >
                  <Icon name={showAll ? 'chevronUp' : 'chevronDown'} className="h-4 w-4" />
                  {!rail && (showAll ? t('Show fewer') : `${t('Show')} ${rest.length - SIDEBAR_LIMIT} ${t('more')}`)}
                </button>
              )}
            </>
          )}
        </>
      )}
    </>
  );
}

interface NodeSummary {
  id: string;
  name: string;
  url: string;
}

/**
 * Which host you're on. Workspace pages always show this panel's own host; the Host pages can also act on a
 * linked one, so there — and only there — the picker names the linked host instead.
 */
function HostPicker({ system }: { system: SystemInfo | null }) {
  const rail = useRail();
  const { user } = useAuth();
  const target = useHostTarget();
  const navigate = useNavigate();
  const { pathname } = useLocation();
  const [open, setOpen] = useState(false);
  const [nodes, setNodes] = useState<NodeSummary[] | null>(null);
  const [failed, setFailed] = useState(false);
  const button = useRef<HTMLButtonElement>(null);
  const admin = user?.role === 'admin';
  const onHostPages = pathname === '/host' || pathname.startsWith('/host/');
  const remote = onHostPages && !!target.nodeId;
  const name = (remote ? target.name : system?.hostname) ?? '…';
  useEffect(() => {
    if (!open) return;
    setFailed(false);
    api.get<{ nodes: NodeSummary[] }>('/nodes').then((r) => setNodes(r.nodes)).catch(() => { setNodes([]); setFailed(true); });
  }, [open]);

  function choose(node: NodeSummary | null) {
    setHostTarget(node ? { nodeId: node.id, name: node.name } : { nodeId: null, name: null });
    setOpen(false);
    navigate(onHostPages ? pathname : '/host');
  }

  const box = `ui-sidebar-panel ui-host-picker flex items-center gap-2.5 rounded-lg border border-surface-600 bg-surface-850 text-left text-sm font-medium text-ink-100 ${rail ? 'mx-auto h-10 w-11 justify-center' : 'h-10 w-full px-3'}`;
  const inner = (
    <>
      <Icon name="storage" className="h-4 w-4 text-ink-300" />
      {!rail && <span className="min-w-0 flex-1 truncate">{name}</span>}
    </>
  );
  const label = `${t(remote ? 'Linked host' : 'This host')}: ${name}`;
  if (!admin) return <div className={box} title={label}>{inner}</div>;
  const row = (selected: boolean, title: string, detail: string, pick: () => void, key: string) => (
    <button key={key} type="button" onClick={pick} aria-current={selected ? 'true' : undefined} className={`state-layer flex w-full items-center gap-3 rounded-lg px-3 py-2 text-left ${selected ? 'bg-secondary-container text-secondary-on-container' : 'text-ink-200'}`}>
      <Icon name="storage" className="h-4 w-4" />
      <span className="min-w-0 flex-1"><span className="block truncate text-sm font-medium">{title}</span><span className="block truncate text-xs opacity-75">{detail}</span></span>
      {selected && <Icon name="check" className="h-4 w-4" />}
    </button>
  );
  return (
    <>
      <button ref={button} type="button" onClick={() => setOpen((o) => !o)} aria-expanded={open} aria-label={label} title={label} className={`state-layer ${box}`}>
        {inner}
        {!rail && <Icon name="chevronDown" className="h-4 w-4 text-ink-400" />}
      </button>
      <AnimatePresence>
        {open && (
          <Popover anchor={button.current} onClose={() => setOpen(false)} label="Hosts" width={280}>
            <p className="px-3 pb-1.5 pt-1 text-xs text-ink-400">{t('Administer a host')}</p>
            {row(!target.nodeId, system?.hostname ?? t('This host'), t('This panel'), () => choose(null), 'local')}
            {nodes?.map((n) => row(target.nodeId === n.id, n.name, n.url, () => choose(n), n.id))}
            {failed && <p className="px-3 py-2 text-xs text-red-400">{t('Linked hosts could not be loaded.')}</p>}
            <Link to="/configuration?section=integrations" onClick={() => setOpen(false)} className="state-layer mt-1 flex items-center gap-3 rounded-lg px-3 py-2 text-sm text-accent-400">
              <Icon name="plus" className="h-4 w-4" />{t('Link another host')}
            </Link>
          </Popover>
        )}
      </AnimatePresence>
    </>
  );
}

function MainNav({ onNavigate }: { onNavigate?: () => void }) {
  const destinations = useDestinations();
  const servers = useSidebarInstances();
  const groups: Group[] = ['workspace', 'infrastructure', 'administration'];
  return (
    // Each menu gets its own layout group: two menus on screen sharing one layoutId made framer-motion
    // treat their highlights as one element and re-animate it on every render.
    <LayoutGroup id="main-nav">
      <nav className="space-y-0.5" aria-label={t('Main')}>
        {groups.map((group) => {
          const items = destinations.filter((d) => d.group === group);
          if (!items.length) return null;
          return (
            <div key={group} className="space-y-0.5">
              <NavSectionLabel>{GROUP_LABEL[group]}</NavSectionLabel>
              {items.map((d) => <NavItem key={d.to} to={d.to} end={d.end} icon={d.icon} label={d.label} onClick={onNavigate} />)}
            </div>
          );
        })}
        {servers && servers.length > 0 && <SidebarInstances servers={servers} onNavigate={onNavigate} />}
      </nav>
    </LayoutGroup>
  );
}

// ---------------------------------------------------------------------------
// Top bar popovers: apps launcher and account
// ---------------------------------------------------------------------------

/** A panel anchored under a top-bar button; closes on Escape, outside clicks and navigation. */
function Popover({ anchor, onClose, label, width, children }: { anchor: HTMLElement | null; onClose: () => void; label: string; width: number; children: ReactNode }) {
  const panel = useRef<HTMLDivElement>(null);
  const [pos, setPos] = useState({ top: 64, left: 8 });
  useLayoutEffect(() => {
    const place = () => {
      const r = anchor?.getBoundingClientRect();
      const w = Math.min(width, window.innerWidth - 16);
      if (!r) return setPos({ top: 64, left: 8 });
      // Right-aligned to the button, kept on screen.
      setPos({ top: r.bottom + 8, left: Math.max(8, Math.min(r.right - w, window.innerWidth - w - 8)) });
    };
    place();
    window.addEventListener('resize', place);
    return () => window.removeEventListener('resize', place);
  }, [anchor, width]);
  useEffect(() => {
    const focus = window.setTimeout(() => panel.current?.querySelector<HTMLElement>('a[href],button:not(:disabled),[tabindex="0"]')?.focus(), 0);
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') { e.preventDefault(); onClose(); anchor?.focus(); } };
    const onDown = (e: MouseEvent) => {
      if (!panel.current?.contains(e.target as Node) && !anchor?.contains(e.target as Node)) onClose();
    };
    window.addEventListener('keydown', onKey);
    window.addEventListener('mousedown', onDown);
    return () => {
      window.clearTimeout(focus);
      window.removeEventListener('keydown', onKey);
      window.removeEventListener('mousedown', onDown);
    };
  }, [anchor, onClose]);
  return createPortal(
    <motion.div
      ref={panel}
      role="dialog"
      aria-label={t(label)}
      onBlurCapture={event => { if (event.relatedTarget && !event.currentTarget.contains(event.relatedTarget as Node) && event.relatedTarget !== anchor) onClose(); }}
      className="ui-modal ui-popover fixed z-[55] max-h-[calc(100dvh-80px)] overflow-y-auto rounded-3xl bg-surface-800 p-2 shadow-card ring-1 ring-surface-700"
      style={{ top: pos.top, left: pos.left, width: Math.min(width, window.innerWidth - 16) }}
      initial={{ opacity: 0, y: -6, scale: 0.98 }}
      animate={{ opacity: 1, y: 0, scale: 1 }}
      exit={{ opacity: 0, y: -4, scale: 0.98 }}
      transition={{ duration: 0.16, ease: [0.2, 0, 0, 1] }}
    >
      {children}
    </motion.div>,
    document.body,
  );
}

function TopBarButton({ label, onClick, active, children, buttonRef }: { label: string; onClick: () => void; active?: boolean; children: ReactNode; buttonRef?: React.Ref<HTMLButtonElement> }) {
  return (
    <button
      ref={buttonRef}
      type="button"
      onClick={onClick}
      title={t(label)}
      aria-label={t(label)}
      aria-expanded={active}
      className={`state-layer flex h-10 w-10 shrink-0 items-center justify-center rounded-full ${active ? 'bg-surface-800 text-ink-50' : 'text-ink-300'}`}
    >
      {children}
    </button>
  );
}

/** "⋮⋮⋮" — every page as a coloured tile, the way suite launchers list their apps. */
function AppsLauncher() {
  const [open, setOpen] = useState(false);
  const button = useRef<HTMLButtonElement>(null);
  const destinations = useDestinations();
  const location = useLocation();
  useEffect(() => setOpen(false), [location.pathname]);
  return (
    <>
      <TopBarButton label="Outpost apps" onClick={() => setOpen((o) => !o)} active={open} buttonRef={button}>
        <Icon name="apps" className="h-5 w-5" />
      </TopBarButton>
      <AnimatePresence>
        {open && (
          <Popover anchor={button.current} onClose={() => setOpen(false)} label="Outpost apps" width={340}>
            <div className="ui-launcher grid grid-cols-3 gap-1 rounded-2xl bg-surface-850 p-2">
              {destinations.map((d) => (
                <Link key={d.to} to={d.to} className="state-layer flex flex-col items-center gap-2 rounded-2xl px-1 py-3 text-center">
                  <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-secondary-container text-secondary-on-container">
                    <Icon name={d.icon} className="h-5 w-5" />
                  </span>
                  <span className="line-clamp-2 text-xs leading-tight text-ink-200">{t(d.label)}</span>
                </Link>
              ))}
            </div>
          </Popover>
        )}
      </AnimatePresence>
    </>
  );
}

const MODES: { mode: ColorMode; label: string; icon: IconName }[] = [
  { mode: 'light', label: 'Light', icon: 'sun' },
  { mode: 'dark', label: 'Dark', icon: 'moon' },
  { mode: 'system', label: 'System', icon: 'monitor' },
];

function Avatar({ name, className }: { name: string; className: string }) {
  return (
    <span className={`flex shrink-0 items-center justify-center rounded-[50%] bg-accent-400 font-medium uppercase text-accent-on ${className}`} aria-hidden="true">
      {name.slice(0, 1)}
    </span>
  );
}

/** The signed-in account: who you are, light/dark, settings, sign out — and which host this is. */
function AccountMenu({ system }: { system: SystemInfo | null }) {
  const { user, logout } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const [open, setOpen] = useState(false);
  const [mode, setMode] = useState<ColorMode>(storedColorMode);
  const button = useRef<HTMLButtonElement>(null);
  useEffect(() => setOpen(false), [location.pathname, location.search]);
  if (!user) return null;
  // Only Signal and Nightfall have light and dark palettes; the retro themes have a fixed look.
  const modes = hasColorModes(storedTheme());
  return (
    <>
      <button
        ref={button}
        type="button"
        onClick={() => setOpen((o) => !o)}
        title={`${user.username} (${user.role})`}
        aria-label={t('Account')}
        aria-expanded={open}
        className="state-layer ml-1 flex h-10 w-10 shrink-0 items-center justify-center rounded-full"
      >
        <Avatar name={user.username} className="h-8 w-8 text-sm" />
      </button>
      <AnimatePresence>
        {open && (
          <Popover anchor={button.current} onClose={() => setOpen(false)} label="Account" width={340}>
            <div className="rounded-2xl bg-surface-850 p-5 text-center">
              <Avatar name={user.username} className="mx-auto h-16 w-16 text-2xl" />
              <p className="mt-3 text-lg text-ink-50">{t('Hi')}, {user.username}!</p>
              <p className="text-xs capitalize text-ink-400">{user.role}</p>
              <Link
                to="/configuration?section=account"
                className="state-layer mt-4 inline-flex items-center rounded-full border border-surface-500 px-5 py-2 text-sm font-medium text-accent-400"
              >
                {t('Manage your account')}
              </Link>
            </div>
            {modes && (
              <div className="mt-2 flex gap-1 rounded-2xl bg-surface-850 p-1.5" role="radiogroup" aria-label={t('Appearance')}>
                {MODES.map((m) => (
                  <button
                    key={m.mode}
                    type="button"
                    role="radio"
                    aria-checked={mode === m.mode}
                    onClick={() => {
                      saveColorMode(m.mode);
                      setMode(m.mode);
                    }}
                    className={`state-layer flex flex-1 items-center justify-center gap-1.5 rounded-xl py-2 text-xs font-medium ${
                      mode === m.mode ? 'bg-secondary-container text-secondary-on-container' : 'text-ink-300'
                    }`}
                  >
                    <Icon name={m.icon} className="h-4 w-4" />
                    {t(m.label)}
                  </button>
                ))}
              </div>
            )}
            <div className="mt-2 overflow-hidden rounded-2xl bg-surface-850">
              <Link to="/configuration" className="state-layer flex items-center gap-3 px-5 py-3 text-sm text-ink-200">
                <Icon name="settings" className="h-5 w-5 text-ink-400" />
                {t('Settings')}
              </Link>
              <button
                type="button"
                onClick={() => {
                  logout();
                  navigate('/login');
                }}
                className="state-layer flex w-full items-center gap-3 px-5 py-3 text-left text-sm text-ink-200"
              >
                <Icon name="logout" className="h-5 w-5 text-ink-400" />
                {t('Sign out')}
              </button>
            </div>
            {system && (
              <p className="px-4 pb-1 pt-3 text-center text-[11px] text-ink-500" title={`Node ${system.nodeVersion} on ${system.hostname}`}>
                {system.hostname} · {system.platformLabel} {system.arch}
                {system.panel && (
                  <>
                    <br />
                    Outpost v{system.panel.version}
                    {system.panel.commit ? <span className="font-mono"> · {system.panel.commit}</span> : null}
                  </>
                )}
              </p>
            )}
          </Popover>
        )}
      </AnimatePresence>
    </>
  );
}

/** The search field at the start of the header; it opens the command palette. */
function SearchField() {
  return (
    <button
      type="button"
      onClick={openCommandPalette}
      className="ui-search-trigger state-layer hidden h-10 min-w-0 max-w-[40rem] flex-1 items-center gap-3 rounded-lg border border-surface-600 bg-surface-900 px-3 text-left text-ink-400 md:flex"
    >
      <Icon name="search" className="h-4 w-4 shrink-0 text-ink-300" />
      <span className="flex-1 truncate text-sm">{t('Search instances, pages and settings')}</span>
      <kbd className="rounded border border-surface-600 px-1.5 py-0.5 font-sans text-[11px] text-ink-400">{PALETTE_SHORTCUT}</kbd>
    </button>
  );
}

function Brand({ compact = false }: { compact?: boolean }) {
  return (
    <Link to="/" aria-label="Outpost home" className="flex min-w-0 shrink-0 items-center gap-2.5 rounded-lg">
      <Logo className="h-8 w-8 shrink-0" />
      {!compact && <span className="ui-brand hidden truncate text-xl font-semibold leading-none text-ink-50 min-[360px]:inline">Outpost</span>}
    </Link>
  );
}

function TopBar({ onRail, onAction, rail, system }: { onRail: () => void; onAction: () => void; rail: boolean; system: SystemInfo | null }) {
  const navigate = useNavigate();
  const { creation } = useAuth();
  return (
    <header onClickCapture={(event) => { if ((event.target as Element).closest('button')) onAction(); }} className="ui-topbar relative z-[2] flex h-14 shrink-0 items-center gap-2 bg-surface-950 px-3 sm:px-4">
      <span className="hidden md:block">
        <TopBarButton label={rail ? 'Expand menu' : 'Collapse menu'} onClick={onRail}>
          <Icon name="sidebar" className="h-5 w-5" />
        </TopBarButton>
      </span>
      <span className="md:hidden"><Brand /></span>
      <SearchField />
      <div className="ml-auto flex items-center gap-0.5">
        <AdminModeButton />
        <span className="md:hidden">
          <TopBarButton label="Search" onClick={openCommandPalette}>
            <Icon name="search" className="h-5 w-5" />
          </TopBarButton>
        </span>
        {creation?.canCreate && (
          <span className="hidden md:block">
            <TopBarButton label="New instance" onClick={() => navigate('/?new=1')}>
              <Icon name="plus" className="h-5 w-5" />
            </TopBarButton>
          </span>
        )}
        <NotificationBell compact />
        <AppsLauncher />
        <AccountMenu system={system} />
      </div>
    </header>
  );
}

/** Phone navigation: four main destinations, and "More" for the full menu. */
function BottomNav({ open, onMore }: { open: boolean; onMore: () => void }) {
  const { user } = useAuth();
  const { pathname } = useLocation();
  const admin = user?.role === 'admin';
  const items: { to: string; label: string; icon: IconName; active: boolean }[] = [
    { to: '/', label: 'Overview', icon: 'home', active: pathname === '/' },
    { to: '/instances', label: 'Instances', icon: 'layers', active: pathname.startsWith('/instances') },
    admin
      ? { to: '/host', label: 'Host', icon: 'monitor', active: pathname === '/host' || pathname.startsWith('/host/') }
      : { to: '/files', label: 'Files', icon: 'folder', active: pathname.startsWith('/files') },
    admin
      ? { to: '/activity', label: 'Activity', icon: 'status', active: pathname.startsWith('/activity') }
      : { to: '/jobs', label: 'Jobs', icon: 'clock', active: pathname === '/jobs' },
  ];
  const moreActive = open || !items.some((i) => i.active);
  const cell = (active: boolean) => `flex min-h-[3.75rem] min-w-0 flex-1 flex-col items-center justify-center gap-1 px-1 text-[11px] font-medium ${active ? 'text-accent-400' : 'text-ink-300'}`;
  return (
    <nav aria-label={t('Primary')} className="ui-bottom-nav relative z-[2] flex shrink-0 bg-surface-900 md:hidden">
      {items.map((i) => (
        <Link key={i.to} to={i.to} aria-current={i.active ? 'page' : undefined} className={cell(i.active && !open)}>
          <Icon name={i.icon} className="h-5 w-5" />
          <span className="max-w-full truncate">{t(i.label)}</span>
        </Link>
      ))}
      <button type="button" aria-label={t('More')} aria-expanded={open} onClick={onMore} className={cell(moreActive)}>
        <Icon name={open ? 'close' : 'moreHorizontal'} className="h-5 w-5" />
        <span>{t('More')}</span>
      </button>
    </nav>
  );
}

// ---------------------------------------------------------------------------
// Shell
// ---------------------------------------------------------------------------

// Keep sidebar scroll positions across page-owned Layout remounts. Desktop and mobile have
// different viewport sizes, and each account/menu needs its own position.
const drawerPositions = new Map<string, number>();

function DrawerScroll({ positionKey, children }: { positionKey: string; children: ReactNode }) {
  const viewport = useRef<HTMLDivElement>(null);
  const content = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const element = viewport.current!;
    const restore = () => {
      if (element.clientHeight > 0) element.scrollTop = drawerPositions.get(positionKey) ?? 0;
    };
    restore();
    // Instance links arrive asynchronously. Retry when the menu grows, and when
    // a hidden desktop sidebar becomes visible after a viewport resize.
    const observer = new ResizeObserver(restore);
    observer.observe(element);
    observer.observe(content.current!);
    return () => observer.disconnect();
  }, [positionKey]);
  return (
    <div
      ref={viewport}
      className="min-h-0 flex-1 overflow-y-auto overflow-x-hidden"
      onScroll={(event) => {
        const element = event.currentTarget;
        const saved = drawerPositions.get(positionKey) ?? 0;
        const maximum = Math.max(0, element.scrollHeight - element.clientHeight);
        // A partially loaded menu can clamp restoration; keep the full target
        // until its instance links arrive, unless the user scrolls elsewhere.
        if (saved > maximum && element.scrollTop === maximum) return;
        if (element.clientHeight > 0) drawerPositions.set(positionKey, element.scrollTop);
      }}
    >
      <div ref={content} className="pb-4">{children}</div>
    </div>
  );
}

export function Layout({
  children,
  fill = false,
}: {
  children: ReactNode;
  /** Pin the page to the viewport height (instead of growing with its content) so an inner
   *  panel — the console — can scroll on its own. */
  fill?: boolean;
}) {
  const [system, setSystem] = useState<SystemInfo | null>(null);
  const [mobileOpen, setMobileOpen] = useState(false);
  const mobileDrawer = useRef<HTMLElement>(null);
  const [rail, setRail] = useState(storedRail);
  const location = useLocation();
  const { user } = useAuth();

  useEffect(() => {
    api
      .get<SystemInfo>('/system')
      .then(setSystem)
      .catch(() => setSystem(null));
  }, []);

  useEffect(() => {
    const sync = () => setRail(storedRail());
    window.addEventListener(RAIL_EVENT, sync);
    return () => window.removeEventListener(RAIL_EVENT, sync);
  }, []);

  useEffect(() => setMobileOpen(false), [location.pathname]);
  // The phone drawer's contents are only built once it's first opened (it then stays, to slide shut).
  const [drawerMounted, setDrawerMounted] = useState(false);
  useEffect(() => {
    if (mobileOpen) setDrawerMounted(true);
  }, [mobileOpen]);

  const close = () => setMobileOpen(false);
  useDialogFocus(mobileOpen, mobileDrawer, close);
  useEffect(() => {
    const wide = window.matchMedia('(min-width: 768px)');
    const resized = () => { if (wide.matches) setMobileOpen(false); };
    wide.addEventListener('change', resized);
    return () => wide.removeEventListener('change', resized);
  }, []);

  // /instances/<id>/status → /instances/<id>: subpage changes are animated by the instance view itself.
  const pageKey = location.pathname.split('/').slice(0, 3).join('/') || '/';

  const nav = (device: 'desktop' | 'mobile') => {
    const compact = device === 'desktop' && rail;
    return (
      <RailContext.Provider value={compact}>
        <div className={`flex h-full flex-col ${compact ? 'px-2' : 'px-3'}`}>
          {device === 'desktop' && <div className={`flex h-14 shrink-0 items-center ${compact ? 'justify-center' : 'px-1'}`}><Brand compact={compact} /></div>}
          <div className="shrink-0 py-2"><HostPicker system={system} /></div>
          <DrawerScroll positionKey={`${user?.id}:${device}`}>
            <MainNav onNavigate={close} />
          </DrawerScroll>
        </div>
      </RailContext.Provider>
    );
  };

  return (
    <div className="ui-app relative isolate flex h-screen bg-surface-950">
      <Wallpaper />
      <aside
        className={`ui-sidebar relative z-[1] hidden shrink-0 bg-surface-950 transition-[width] duration-200 ease-out md:block ${rail ? 'w-[4.25rem]' : 'w-60'}`}
        data-rail={rail ? 'true' : undefined}
      >
        {/* Separate highlight namespaces, so the indicator doesn't fly across when the rail toggles. */}
        <LayoutGroup id={rail ? 'rail' : 'drawer'}>{nav('desktop')}</LayoutGroup>
      </aside>

      <div className="relative z-[1] flex min-w-0 flex-1 flex-col">
        <TopBar onRail={() => saveRail(!rail)} onAction={close} rail={rail} system={system} />

        <div className="relative flex min-h-0 flex-1">
          {/* Phone drawer. It stays mounted and slides with CSS: when closed it ignores every touch, so
              its backdrop can never be left covering the page (an interrupted exit animation used to
              leave an invisible layer that swallowed taps and scrolling until a reload). */}
          {/* It opens between the header and the bottom bar, whose "More" button can close it again. */}
          <div ref={node => { if (node) node.inert = !mobileOpen; }} className={`absolute inset-0 z-40 overflow-hidden md:hidden ${mobileOpen ? '' : 'pointer-events-none'}`} aria-hidden={!mobileOpen}>
            <div className={`absolute inset-0 bg-black/50 transition-opacity duration-200 ${mobileOpen ? 'opacity-100' : 'opacity-0'}`} onClick={close} />
            <aside
              ref={mobileDrawer} role={mobileOpen ? 'dialog' : undefined} aria-modal={mobileOpen ? 'true' : undefined} aria-label="Main navigation" tabIndex={-1}
              className={`ui-sidebar absolute inset-y-0 right-0 w-72 max-w-[85vw] bg-surface-950 shadow-card transition-transform duration-200 ease-out ${
                mobileOpen ? 'translate-x-0' : 'translate-x-full'
              }`}
            >
              {/* Own namespace for the sliding "active item" highlight, separate from the desktop sidebar's. */}
              {drawerMounted && <LayoutGroup id="mobile-drawer">{nav('mobile')}</LayoutGroup>}
            </aside>
          </div>

          <div ref={node => { if (node) node.inert = mobileOpen; }} className="ui-sheet relative flex min-w-0 flex-1 flex-col">
            <PanelUpdateBanner />
            <a href="#main-content" className="ui-skip-link">Skip to main content</a>
            <main id="main-content" tabIndex={-1} className="ui-main min-h-0 flex-1 overflow-y-auto">
              <div
                key={pageKey}
                className={fill ? 'h-full' : 'min-h-full'}
              >
                {children}
              </div>
            </main>
          </div>
        </div>

        <BottomNav open={mobileOpen} onMore={() => setMobileOpen((o) => !o)} />
      </div>
    </div>
  );
}

/** Standard page header for top-level pages: a plain title, a short description, the page's main action. */
export function PageHeader({ title, subtitle, action }: { title: string; subtitle?: string; action?: ReactNode }) {
  return (
    <motion.div initial={{ opacity: 0, y: -4 }} animate={{ opacity: 1, y: 0 }} className="ui-page-header mb-5 flex flex-wrap items-end justify-between gap-4">
      <div className="min-w-0 flex-1 basis-36">
        <h1 className="ui-page-title break-words text-[1.75rem] font-normal leading-9 text-ink-50">{t(title)}</h1>
        {subtitle && <p className="mt-1 max-w-2xl text-sm leading-relaxed text-ink-400">{t(subtitle)}</p>}
      </div>
      {action}
    </motion.div>
  );
}
