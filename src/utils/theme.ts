export interface UserTheme {
  mode: 'dark' | 'light';
  accent: string;
}

const THEME_STORAGE_KEY = 'captura_upscale_theme_v1';

export const DEFAULT_THEME: UserTheme = {
  mode: 'dark',
  accent: '#3b82f6',
};

export const PRESET_ACCENTS = [
  { name: 'Azul', hex: '#3b82f6' },
  { name: 'Índigo', hex: '#6366f1' },
  { name: 'Roxo', hex: '#8b5cf6' },
  { name: 'Esmeralda', hex: '#10b981' },
  { name: 'Rosa', hex: '#ec4899' },
  { name: 'Laranja', hex: '#f97316' },
  { name: 'Vermelho', hex: '#ef4444' },
  { name: 'Ciano', hex: '#06b6d4' },
];

function hexToRgb(hex: string): { r: number; g: number; b: number } | null {
  const clean = hex.replace('#', '').trim();
  if (!/^[0-9a-fA-F]{6}$/.test(clean)) return null;
  return {
    r: parseInt(clean.slice(0, 2), 16),
    g: parseInt(clean.slice(2, 4), 16),
    b: parseInt(clean.slice(4, 6), 16),
  };
}

function darkenHex(hex: string, factor = 0.84): string {
  const rgb = hexToRgb(hex);
  if (!rgb) return '#2563eb';
  const r = Math.max(0, Math.min(255, Math.round(rgb.r * factor)));
  const g = Math.max(0, Math.min(255, Math.round(rgb.g * factor)));
  const b = Math.max(0, Math.min(255, Math.round(rgb.b * factor)));
  return `#${[r, g, b].map((v) => v.toString(16).padStart(2, '0')).join('')}`;
}

export function loadUserTheme(): UserTheme {
  try {
    const raw = localStorage.getItem(THEME_STORAGE_KEY);
    if (!raw) return { ...DEFAULT_THEME };
    const parsed = JSON.parse(raw) as Partial<UserTheme>;
    return {
      mode: parsed.mode === 'light' ? 'light' : 'dark',
      accent: parsed.accent && hexToRgb(parsed.accent) ? parsed.accent : DEFAULT_THEME.accent,
    };
  } catch {
    return { ...DEFAULT_THEME };
  }
}

export function saveUserTheme(theme: UserTheme): void {
  try {
    localStorage.setItem(THEME_STORAGE_KEY, JSON.stringify(theme));
  } catch {
    // ignore storage errors
  }
}

export function applyUserTheme(theme: UserTheme): void {
  const root = document.documentElement;
  root.setAttribute('data-theme', theme.mode);

  const rgb = hexToRgb(theme.accent) || { r: 59, g: 130, b: 246 };
  root.style.setProperty('--accent', theme.accent);
  root.style.setProperty('--accent-hover', darkenHex(theme.accent, 0.84));
  root.style.setProperty(
    '--accent-soft',
    `rgba(${rgb.r}, ${rgb.g}, ${rgb.b}, ${theme.mode === 'light' ? 0.14 : 0.2})`
  );
  root.style.setProperty(
    '--accent-border',
    `rgba(${rgb.r}, ${rgb.g}, ${rgb.b}, ${theme.mode === 'light' ? 0.45 : 0.55})`
  );
  root.style.setProperty(
    '--accent-text',
    theme.mode === 'light' ? darkenHex(theme.accent, 0.72) : theme.accent
  );
}
