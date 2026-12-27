/**
 * UI themes. Each one is a `data-theme` value on <html>: index.css swaps the color tokens for it
 * and, for the retro themes, restyles the shared components (cards, buttons, fields, dialogs…)
 * through their `ui-*` class hooks. The choice is per browser; an admin can also give an account
 * a theme that is applied whenever it signs in.
 */
export type ThemeId = 'signal' | 'outpost' | 'classic' | 'xp' | 'minecraft' | 'vista' | 'aero';

export interface ThemeOption {
  id: ThemeId;
  label: string;
  description: string;
  /** Browser UI color (mobile address bar). */
  chrome: string;
  /** Swatches for the picker preview: page, panel, accent, text. */
  swatch: [string, string, string, string];
  /** How the picker's mini window is drawn: sidebar and page backgrounds (any CSS), corner radius, panel border. */
  preview: { sidebar: string; page?: string; radius: number; border?: string };
}

export const THEMES: ThemeOption[] = [
  {
    id: 'outpost',
    label: 'Nightfall',
    description: 'The default Outpost look: black with a purple accent. Also has a light version and ten accent colors.',
    chrome: '#000000',
    swatch: ['#0a0a0c', '#16161a', '#bd9df0', '#f2f2f2'],
    preview: { sidebar: '#000000', radius: 10, border: '1px solid #2c2c34' },
  },
  {
    id: 'signal',
    label: 'Signal',
    description: 'Slate surfaces with a teal accent, in light and dark, with ten accent colors.',
    chrome: '#182229',
    swatch: ['#11171c', '#1c2931', '#8dd8d1', '#edf2f4'],
    preview: { sidebar: '#182229', radius: 5, border: '1px solid #2d3d47' },
  },
  {
    id: 'classic',
    label: 'Outpost Classic',
    description: 'The original forest-green Outpost look.',
    chrome: '#0f1515',
    swatch: ['#151d1c', '#1c2523', '#b5e89b', '#e1e4da'],
    preview: { sidebar: '#0f1515', radius: 8 },
  },
  {
    id: 'xp',
    label: 'Windows XP',
    description: 'Luna blue task panes, beige windows and glossy buttons.',
    chrome: '#0a5fe8',
    swatch: ['#ece9d8', '#ffffff', '#0054e3', '#000000'],
    preview: { sidebar: 'linear-gradient(#7ba2e7, #6375d6)', radius: 3 },
  },
  {
    id: 'minecraft',
    label: 'Minecraft',
    description: 'Square inventory panels, stone buttons and a pixel font.',
    chrome: '#593d29',
    swatch: ['#aaaaaa', '#c6c6c6', '#5d9c3a', '#3f3f3f'],
    preview: { sidebar: '#4a3524', radius: 0, border: '2px solid #000' },
  },
  {
    id: 'vista',
    label: 'Windows Vista / 7',
    description: 'Aero glass, a deep blue desktop and glossy Explorer buttons.',
    chrome: '#0c3266',
    swatch: ['#eaf1f9', '#ffffff', '#2a7bd4', '#1e395b'],
    preview: {
      sidebar: 'linear-gradient(180deg, rgba(60,110,170,.9), rgba(10,35,70,.95))',
      page: 'radial-gradient(ellipse at 70% 35%, #6fb4ee, transparent 70%), linear-gradient(160deg, #1d5594, #071f45)',
      radius: 4,
      border: '1px solid rgba(110,140,180,.6)',
    },
  },
  {
    id: 'aero',
    label: 'Frutiger Aero',
    description: 'Glossy sky, bubbles and grass — frosted glass everywhere.',
    chrome: '#3fb8f2',
    swatch: ['#8fdcff', 'rgba(255,255,255,.75)', '#79cf3a', '#07466f'],
    preview: {
      sidebar: 'linear-gradient(rgba(255,255,255,.75), rgba(255,255,255,.45))',
      page: 'radial-gradient(circle at 80% 30%, rgba(255,255,255,.9) 0 6%, transparent 7%), linear-gradient(180deg, #3fb8f2, #b9ecff 70%, #7fd14a 71%)',
      radius: 12,
      border: '1px solid rgba(255,255,255,.95)',
    },
  },
];

const STORAGE_KEY = 'outpost_theme';
/** Used until someone picks a theme in this browser. */
export const DEFAULT_THEME: ThemeId = 'outpost';

export function isThemeId(value: unknown): value is ThemeId {
  return THEMES.some((t) => t.id === value);
}

export function storedTheme(): ThemeId {
  try {
    const v = localStorage.getItem(STORAGE_KEY);
    return isThemeId(v) ? v : DEFAULT_THEME;
  } catch {
    return DEFAULT_THEME;
  }
}

/** Themes with their own light and dark palettes; the retro themes have one fixed look. */
export const hasColorModes = (id: ThemeId) => id === 'signal' || id === 'outpost';

/** Color mode: follow the OS, or force dark or light. Dark until someone chooses. */
export type ColorMode = 'system' | 'dark' | 'light';
const MODE_KEY = 'outpost_color_mode';

export function storedColorMode(): ColorMode {
  try {
    const v = localStorage.getItem(MODE_KEY);
    return v === 'system' || v === 'light' ? v : 'dark';
  } catch {
    return 'dark';
  }
}

const systemLight = () => typeof window !== 'undefined' && !!window.matchMedia?.('(prefers-color-scheme: light)').matches;

let appliedTheme: ThemeId = DEFAULT_THEME;
let systemListener = false;

/**
 * Sets <html data-theme> (and data-palette for the Outpost family). Classic shares Outpost's
 * shell styling, so it's data-theme="outpost" with the classic palette.
 */
export function applyTheme(id: ThemeId) {
  appliedTheme = id;
  const root = document.documentElement;
  root.dataset.theme = id === 'classic' ? 'outpost' : id;
  let chrome = THEMES.find((t) => t.id === id)?.chrome ?? THEMES[0].chrome;
  if (id === 'classic') root.dataset.palette = 'classic';
  else if (hasColorModes(id)) {
    const mode = storedColorMode();
    const light = mode === 'light' || (mode === 'system' && systemLight());
    root.dataset.palette = light ? 'light' : 'dark';
    if (light) chrome = id === 'signal' ? '#ffffff' : '#f8fafd';
  } else delete root.dataset.palette;
  applyAccent();
  document.querySelector('meta[name="theme-color"]')?.setAttribute('content', chrome);
  // Follow OS light/dark switches live while in system mode.
  if (!systemListener && typeof window !== 'undefined' && window.matchMedia) {
    systemListener = true;
    window.matchMedia('(prefers-color-scheme: light)').addEventListener('change', () => {
      if (hasColorModes(appliedTheme) && storedColorMode() === 'system') applyTheme(appliedTheme);
    });
  }
}

export function saveColorMode(mode: ColorMode) {
  try {
    localStorage.setItem(MODE_KEY, mode);
  } catch {
    // per-browser preference only
  }
  applyTheme(appliedTheme);
}

const WALLPAPER_KEY = 'outpost_wallpaper';
export type WallpaperMode = 'animated' | 'static';

export function storedWallpaper(): WallpaperMode {
  try {
    return localStorage.getItem(WALLPAPER_KEY) === 'static' ? 'static' : 'animated';
  } catch {
    return 'animated';
  }
}

export function applyWallpaper(mode: WallpaperMode) {
  document.documentElement.dataset.wallpaper = mode;
}

export function saveWallpaper(mode: WallpaperMode) {
  applyWallpaper(mode);
  try {
    localStorage.setItem(WALLPAPER_KEY, mode);
  } catch {
    // per-browser preference only
  }
}

const ASSIGNED_KEY = 'outpost_theme_assigned';

/**
 * Applies the theme an admin gave this account — once per assignment, so the user can still switch
 * afterwards and is only overridden again when the admin picks something new.
 */
export function applyAssignedTheme(assigned: string | null | undefined) {
  let last: string | null = null;
  try {
    last = localStorage.getItem(ASSIGNED_KEY);
  } catch {
    // storage unavailable — apply every time
  }
  if (!isThemeId(assigned)) {
    if (last) {
      try {
        localStorage.removeItem(ASSIGNED_KEY);
      } catch {
        // ignore
      }
    }
    return;
  }
  if (assigned === last) return;
  saveTheme(assigned);
  try {
    localStorage.setItem(ASSIGNED_KEY, assigned);
  } catch {
    // ignore
  }
}

export function saveTheme(id: ThemeId) {
  applyTheme(id);
  try {
    localStorage.setItem(STORAGE_KEY, id);
  } catch {
    // private window or blocked storage — the theme still applies for this visit
  }
}

// ---------------------------------------------------------------------------
// Accent colors (Nightfall and Signal)
// ---------------------------------------------------------------------------

/** Each accent has a light tone for dark surfaces and a deep tone for light ones (both readable as text). */
export const ACCENTS = [
  { id: 'teal', label: 'Teal', dark: '#8dd8d1', light: '#14706a' },
  { id: 'blue', label: 'Blue', dark: '#7db4ea', light: '#1f62b5' },
  { id: 'indigo', label: 'Indigo', dark: '#98a4ee', light: '#4a52b8' },
  { id: 'violet', label: 'Purple', dark: '#bd9df0', light: '#7442b8' },
  { id: 'pink', label: 'Pink', dark: '#ea95c4', light: '#a8327a' },
  { id: 'red', label: 'Coral', dark: '#ee9a98', light: '#b33a40' },
  { id: 'orange', label: 'Orange', dark: '#eab27a', light: '#9a5410' },
  { id: 'yellow', label: 'Yellow', dark: '#dccf7c', light: '#7a6208' },
  { id: 'green', label: 'Green', dark: '#9edb8f', light: '#2f7336' },
  { id: 'emerald', label: 'Emerald', dark: '#6fcfae', light: '#0f7055' },
] as const;
export type AccentId = (typeof ACCENTS)[number]['id'];
const ACCENT_KEY = 'outpost_accent';

/** Nightfall is purple and Signal teal until someone picks an accent, which then applies to both. */
export const defaultAccent = (theme: ThemeId): AccentId => (theme === 'signal' ? 'teal' : 'violet');

export function storedAccent(theme: ThemeId = appliedTheme): AccentId {
  try {
    const v = localStorage.getItem(ACCENT_KEY);
    return ACCENTS.find((a) => a.id === v)?.id ?? defaultAccent(theme);
  } catch {
    return defaultAccent(theme);
  }
}

type Rgb = [number, number, number];
const rgb = (hex: string): Rgb => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16)) as Rgb;
const mix = (a: Rgb, b: Rgb, amount: number) => a.map((v, i) => Math.round(v + (b[i] - v) * amount)).join(' ');
const WHITE: Rgb = [255, 255, 255];
const BLACK: Rgb = [0, 0, 0];

/** Sets every accent-derived token for Nightfall and Signal; other themes keep the accents in their stylesheet. */
function applyAccent() {
  const root = document.documentElement;
  const accent = ACCENTS.find((a) => a.id === storedAccent())!;
  const light = root.dataset.palette === 'light';
  const base = rgb(light ? accent.light : accent.dark);
  const panel: Rgb = light ? WHITE : appliedTheme === 'signal' ? [28, 41, 49] : [22, 22, 26];
  const tokens: Record<string, string> = {
    '--accent-400': base.join(' '),
    '--accent-500': mix(base, light ? WHITE : BLACK, 0.12),
    '--accent-600': mix(base, BLACK, light ? 0.2 : 0.35),
    '--accent-on': light ? '255 255 255' : mix(base, BLACK, 0.86),
    '--accent-container': mix(panel, base, light ? 0.18 : 0.34),
    '--accent-on-container': mix(base, light ? BLACK : WHITE, 0.45),
    '--secondary-container': mix(panel, base, light ? 0.13 : 0.2),
    '--secondary-on-container': mix(base, light ? BLACK : WHITE, light ? 0.4 : 0.6),
  };
  for (const [name, value] of Object.entries(tokens)) {
    if (hasColorModes(appliedTheme)) root.style.setProperty(name, value);
    else root.style.removeProperty(name);
  }
}

export function saveAccent(id: AccentId) {
  try {
    localStorage.setItem(ACCENT_KEY, id);
  } catch {
    // per-browser preference only
  }
  applyAccent();
}

// ---------------------------------------------------------------------------
// Interface density
// ---------------------------------------------------------------------------

export type Density = 'compact' | 'comfortable' | 'spacious';
const DENSITY_KEY = 'outpost_density';

export function storedDensity(): Density {
  try {
    const v = localStorage.getItem(DENSITY_KEY);
    return v === 'compact' || v === 'spacious' ? v : 'comfortable';
  } catch {
    return 'comfortable';
  }
}

/** Spacing and type are rem-based, so density is the root size (index.css) and applies to every theme. */
export function applyDensity(density: Density) {
  document.documentElement.dataset.density = density;
}

export function saveDensity(density: Density) {
  applyDensity(density);
  try {
    localStorage.setItem(DENSITY_KEY, density);
  } catch {
    // per-browser preference only
  }
}

/** Back to the default look for this browser. */
export function resetTheme() {
  for (const key of [STORAGE_KEY, MODE_KEY, ACCENT_KEY]) {
    try {
      localStorage.removeItem(key);
    } catch {
      // per-browser preference only
    }
  }
  applyTheme(DEFAULT_THEME);
  saveDensity('comfortable');
}
