import { useEffect, useState, type ReactNode } from 'react';
import { api } from '../api/client.js';
import type { ServerRecord, SystemInfo } from '../api/types.js';
import { LanguageSelect, t } from '../i18n/index.js';
import { resetEffects, saveEffects, useEffectsMode } from '../lib/perf.js';
import {
  ACCENTS, THEMES, hasColorModes, resetTheme, saveAccent, saveColorMode, saveDensity, saveTheme, storedAccent, storedColorMode, storedDensity, storedTheme,
  type ThemeOption,
} from '../lib/theme.js';
import { gameKindOf, GameTile } from './GameArt.js';
import { Icon, type IconName } from './icons.js';
import { saveRail, storedRail } from './Layout.js';
import { Logo } from './Logo.js';
import { StatusBadge } from './StatusBadge.js';
import { useToast } from './Toast.js';
import { Button, Card, CardTitle, Select } from './ui.js';
import { UserThemesPanel } from './UserThemesPanel.js';
import { WallpaperPicker } from './WallpaperPicker.js';

/** A tiny mock window in the theme's own colors: sidebar, panel, accent button, text lines. */
function ThemeThumb({ theme }: { theme: ThemeOption }) {
  const [page, panel, accent, text] = theme.swatch;
  const { radius, border } = theme.preview;
  return (
    <div className="flex h-14 overflow-hidden rounded-lg" style={{ background: theme.preview.page ?? page }} aria-hidden="true">
      <div className="w-1/4" style={{ background: theme.preview.sidebar }} />
      <div className="flex-1 p-1.5">
        <div className="h-full p-1.5" style={{ background: panel, borderRadius: radius, border }}>
          <div className="mb-1 h-1 w-1/2" style={{ background: text, opacity: 0.8 }} />
          <div className="mb-1.5 h-1 w-3/4" style={{ background: text, opacity: 0.4 }} />
          <div className="h-2.5 w-8" style={{ background: accent, borderRadius: radius }} />
        </div>
      </div>
    </div>
  );
}

function Segmented<T extends string>({ label, value, options, onChange }: { label: string; value: T; options: { id: T; label: string; icon?: IconName }[]; onChange: (id: T) => void }) {
  return (
    <div className="ui-segmented" role="radiogroup" aria-label={t(label)}>
      {options.map((o) => (
        <button key={o.id} type="button" role="radio" aria-checked={value === o.id} onClick={() => onChange(o.id)}>
          {o.icon && <Icon name={o.icon} className="h-4 w-4" />}
          {t(o.label)}
        </button>
      ))}
    </div>
  );
}

function Setting({ title, description, children }: { title: string; description: string; children: ReactNode }) {
  return (
    <div className="flex flex-col gap-3 py-4 sm:flex-row sm:items-center sm:justify-between sm:gap-8">
      <div className="min-w-0">
        <h3 className="text-sm font-semibold text-ink-50">{t(title)}</h3>
        <p className="mt-0.5 max-w-xl text-xs text-ink-400">{t(description)}</p>
      </div>
      <div className="min-w-0 shrink-0 sm:max-w-[60%]">{children}</div>
    </div>
  );
}

/** Drawn with the page's own tokens, so it shows exactly what was chosen — with this host's real instances. */
function LivePreview() {
  const [servers, setServers] = useState<ServerRecord[] | null>(null);
  const [host, setHost] = useState('');
  useEffect(() => {
    api.get<{ servers: ServerRecord[] }>('/servers').then((r) => setServers(r.servers)).catch(() => setServers([]));
    api.get<SystemInfo>('/system').then((s) => setHost(s.hostname)).catch(() => {});
  }, []);
  const running = servers?.filter((s) => s.status === 'running').length ?? 0;
  const nav: [IconName, string][] = [['home', 'Overview'], ['instances', 'Instances'], ['monitor', 'Host'], ['settings', 'Settings']];
  return (
    <figure className="min-w-0">
      <div className="overflow-hidden rounded-xl bg-surface-950 ring-1 ring-surface-600">
        <div className="flex items-center gap-2 border-b border-surface-700 px-3 py-2">
          <Logo className="h-5 w-5" />
          <span className="text-sm font-semibold text-ink-50">Outpost</span>
          <Icon name="search" className="ml-auto h-4 w-4 text-ink-400" />
          <Icon name="bell" className="h-4 w-4 text-ink-400" />
        </div>
        <div className="flex">
          <ul className="hidden w-32 shrink-0 space-y-1 border-r border-surface-700 bg-surface-900 p-2 text-xs text-ink-300 sm:block">
            {nav.map(([icon, label], i) => (
              <li key={label} className={`flex items-center gap-2 rounded-md px-2 py-1.5 ${i ? '' : 'bg-secondary-container text-secondary-on-container'}`}><Icon name={icon} className="h-3.5 w-3.5" />{t(label)}</li>
            ))}
          </ul>
          <div className="min-w-0 flex-1 p-3">
            <p className="truncate text-sm font-semibold text-ink-50">{host || t('This host')}</p>
            <p className="mb-2 text-xs text-ink-400">{running} / {servers?.length ?? 0} {t('instances')} · {t('Running')}</p>
            <ul className="divide-y divide-surface-700 rounded-lg bg-surface-850 ring-1 ring-surface-700">
              {servers?.slice(0, 4).map((s) => (
                <li key={s.id} className="flex items-center gap-2 px-2 py-1.5 text-xs text-ink-100">
                  <GameTile kind={gameKindOf(s)} className="h-5 w-5 !rounded" />
                  <span className="min-w-0 flex-1 truncate">{s.name}</span>
                  <StatusBadge status={s.status} />
                </li>
              ))}
              {servers?.length === 0 && <li className="px-3 py-3 text-xs text-ink-400">{t('No instances yet')}</li>}
            </ul>
            <span className="mt-3 inline-flex items-center gap-1.5 rounded-lg bg-accent-400 px-2.5 py-1 text-xs font-semibold text-accent-on"><Icon name="plus" className="h-3.5 w-3.5" />{t('New instance')}</span>
          </div>
        </div>
      </div>
      <figcaption className="mt-2 text-xs text-ink-400">{t('Preview of the selected theme, accent and density.')}</figcaption>
    </figure>
  );
}

/** Settings → Appearance. Every choice applies as it is made. */
export function AppearancePanel({ isAdmin }: { isAdmin: boolean }) {
  const toast = useToast();
  const effects = useEffectsMode();
  const [theme, setTheme] = useState(storedTheme);
  const [mode, setMode] = useState(storedColorMode);
  const [accent, setAccent] = useState(storedAccent);
  const [density, setDensity] = useState(storedDensity);
  const [rail, setRail] = useState(storedRail);

  function reset() {
    resetTheme();
    setTheme(storedTheme()); setMode(storedColorMode()); setAccent(storedAccent()); setDensity(storedDensity());
    saveRail(false); setRail(false);
    resetEffects();
    toast.success(t('Appearance reset to defaults'));
  }

  return (
    <>
      <Card className="p-4 sm:p-5">
        <div className="grid gap-6 xl:grid-cols-2">
          <div className="min-w-0">
            <h3 className="text-sm font-semibold text-ink-50">{t('Theme')}</h3>
            <p className="mb-3 mt-0.5 text-xs text-ink-400">
              {t('Saved in this browser.')}{!isAdmin && ` ${t('An admin can also give your account a theme.')}`}
            </p>
            {hasColorModes(theme) && (
              <div className="mb-3">
                <Segmented
                  label="Color mode"
                  value={mode}
                  options={[{ id: 'system', label: 'System', icon: 'monitor' }, { id: 'light', label: 'Light', icon: 'sun' }, { id: 'dark', label: 'Dark', icon: 'moon' }]}
                  onChange={(m) => { setMode(m); saveColorMode(m); }}
                />
              </div>
            )}
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-3" role="radiogroup" aria-label={t('Theme')}>
              {THEMES.map((option) => {
                const active = theme === option.id;
                return (
                  <button
                    key={option.id}
                    type="button"
                    role="radio"
                    aria-checked={active}
                    title={option.description}
                    onClick={() => { saveTheme(option.id); setTheme(option.id); setAccent(storedAccent()); }}
                    className={`state-layer rounded-xl p-1.5 text-left ${active ? 'bg-secondary-container text-secondary-on-container ring-2 ring-accent-400' : 'text-ink-200 ring-1 ring-surface-600'}`}
                  >
                    <ThemeThumb theme={option} />
                    <span className="mt-1.5 flex items-center gap-1.5 px-1 pb-0.5 text-xs font-medium">
                      <span className="min-w-0 flex-1 truncate">{option.label}</span>
                      {active && <Icon name="check" className="h-3.5 w-3.5 shrink-0" />}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>
          <div className="min-w-0">
            <h3 className="mb-3 text-sm font-semibold text-ink-50">{t('Live preview')}</h3>
            <LivePreview />
          </div>
        </div>
      </Card>

      <Card className="divide-y divide-surface-700 px-4 sm:px-5">
        <Setting title="Accent color" description={hasColorModes(theme) ? 'Used for selection, focus and key actions.' : 'Applies to Nightfall and Signal; the other themes have their own.'}>
          <div className="flex flex-wrap gap-2" role="radiogroup" aria-label={t('Accent color')}>
            {ACCENTS.map((a) => (
              <button
                key={a.id}
                type="button"
                role="radio"
                aria-checked={accent === a.id}
                aria-label={t(a.label)}
                title={t(a.label)}
                disabled={!hasColorModes(theme)}
                onClick={() => { saveAccent(a.id); setAccent(a.id); }}
                className={`flex h-9 w-9 items-center justify-center rounded-lg ring-offset-2 ring-offset-surface-850 disabled:opacity-40 ${accent === a.id ? 'ring-2 ring-ink-50' : ''}`}
                style={{ background: a.dark, color: '#0d1418' }}
              >
                {accent === a.id && <Icon name="check" className="h-4 w-4" />}
              </button>
            ))}
          </div>
        </Setting>
        <Setting title="Interface density" description="Text size and spacing across the interface.">
          <Segmented
            label="Interface density"
            value={density}
            options={[{ id: 'compact', label: 'Compact' }, { id: 'comfortable', label: 'Comfortable' }, { id: 'spacious', label: 'Spacious' }]}
            onChange={(d) => { saveDensity(d); setDensity(d); }}
          />
        </Setting>
        <Setting title="Reduced effects" description="Turns off animations, glass blur and pulsing status dots — much lighter on laptops and older GPUs. On automatically when your device asks for reduced motion.">
          <label className="flex min-h-9 cursor-pointer items-center gap-2 text-sm text-ink-200">
            <input type="checkbox" checked={effects === 'reduced'} onChange={(e) => saveEffects(e.target.checked ? 'reduced' : 'full')} />
            {t('Reduce effects')}
          </label>
        </Setting>
        <Setting title="Sidebar behavior" description="How the sidebar sits on large screens.">
          <Select aria-label={t('Sidebar behavior')} value={rail ? 'rail' : 'full'} onChange={(e) => { saveRail(e.target.value === 'rail'); setRail(e.target.value === 'rail'); }}>
            <option value="full">{t('Expanded (always visible)')}</option>
            <option value="rail">{t('Collapsed to icons')}</option>
          </Select>
        </Setting>
        <Setting title="Language" description="The panel's language in this browser.">
          <LanguageSelect className="!w-auto" />
        </Setting>
        <div className="flex flex-wrap items-center justify-between gap-3 py-4">
          <p className="text-xs text-ink-400">{t('Changes apply right away. Reset covers everything above except language.')}</p>
          <Button onClick={reset}>{t('Reset to defaults')}</Button>
        </div>
      </Card>

      <Card className="p-4 sm:p-5">
        <CardTitle>Background</CardTitle>
        <div className="[&>section]:mt-0"><WallpaperPicker /></div>
      </Card>
      {isAdmin && <Card className="p-4 sm:p-5"><UserThemesPanel /></Card>}
    </>
  );
}
