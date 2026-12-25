export const UI_THEMES = {
  MIDNIGHT_GOLD: {
    key: 'MIDNIGHT_GOLD',
    label: 'Midnight Gold',
    desc: 'Classic obsidian & championship gold',
    swatch: '#eab308',
    accentHex: '#f59e0b',
    darkBg: '#0b0d12',
    darkCard: '#131722',
    glow: 'radial-gradient(circle at 18% 12%, rgba(245, 158, 11, 0.14), transparent 45%), radial-gradient(circle at 85% 22%, rgba(16, 185, 129, 0.08), transparent 45%)',
  },
  ROYAL_SAPPHIRE: {
    key: 'ROYAL_SAPPHIRE',
    label: 'Royal Sapphire',
    desc: 'Deep indigo arena & silver-cyan sheen',
    swatch: '#38bdf8',
    accentHex: '#38bdf8',
    darkBg: '#070b18',
    darkCard: '#0e162b',
    glow: 'radial-gradient(circle at 20% 10%, rgba(56, 189, 248, 0.16), transparent 48%), radial-gradient(circle at 85% 20%, rgba(99, 102, 241, 0.15), transparent 48%)',
  },
  EMERALD_TURF: {
    key: 'EMERALD_TURF',
    label: 'Stadium Turf',
    desc: 'Floodlit pitch emerald & gold crest',
    swatch: '#10b981',
    accentHex: '#10b981',
    darkBg: '#06120e',
    darkCard: '#0c1f19',
    glow: 'radial-gradient(circle at 18% 15%, rgba(16, 185, 129, 0.18), transparent 50%), radial-gradient(circle at 82% 20%, rgba(245, 158, 11, 0.1), transparent 45%)',
  },
  CRIMSON_ARENA: {
    key: 'CRIMSON_ARENA',
    label: 'Crimson Arena',
    desc: 'High-energy scarlet floodlights & gold',
    swatch: '#f43f5e',
    accentHex: '#fb7185',
    darkBg: '#12080d',
    darkCard: '#1e0f17',
    glow: 'radial-gradient(circle at 18% 12%, rgba(244, 63, 94, 0.18), transparent 48%), radial-gradient(circle at 85% 18%, rgba(251, 191, 36, 0.12), transparent 45%)',
  },
  CYBER_VIOLET: {
    key: 'CYBER_VIOLET',
    label: 'Violet Storm',
    desc: 'Royal purple broadcast & electric glow',
    swatch: '#a855f7',
    accentHex: '#c084fc',
    darkBg: '#0d0818',
    darkCard: '#170f29',
    glow: 'radial-gradient(circle at 18% 14%, rgba(168, 85, 247, 0.2), transparent 48%), radial-gradient(circle at 85% 18%, rgba(56, 189, 248, 0.12), transparent 45%)',
  },
  CLASSIC_SILVER: {
    key: 'CLASSIC_SILVER',
    label: 'Platinum Slate',
    desc: 'Clean metallic broadcast finish',
    swatch: '#94a3b8',
    accentHex: '#cbd5e1',
    darkBg: '#090d14',
    darkCard: '#121824',
    glow: 'radial-gradient(circle at 20% 10%, rgba(148, 163, 184, 0.14), transparent 48%), radial-gradient(circle at 82% 25%, rgba(245, 158, 11, 0.08), transparent 42%)',
  },
};

export const CARD_THEMES = {
  ROYAL_GOLD: {
    key: 'ROYAL_GOLD',
    label: 'Gold Foil',
    surfaceClass: 'bg-gradient-to-br from-[#191d2b] via-[#131722] to-[#1a150b] border-amber-500/35',
    badgeClass: 'text-amber-400',
    soldBannerClass: 'from-emerald-600/90 via-emerald-500/90 to-amber-500/90',
    swatch: '#f59e0b',
  },
  SAPPHIRE_ELITE: {
    key: 'SAPPHIRE_ELITE',
    label: 'Sapphire Pro',
    surfaceClass: 'bg-gradient-to-br from-[#0e1a35] via-[#0c1428] to-[#0a2239] border-sky-400/35',
    badgeClass: 'text-sky-400',
    soldBannerClass: 'from-sky-500/90 via-indigo-500/90 to-emerald-500/90',
    swatch: '#38bdf8',
  },
  STADIUM_TURF: {
    key: 'STADIUM_TURF',
    label: 'Stadium Turf',
    surfaceClass: 'bg-gradient-to-br from-[#0a241b] via-[#0d1c16] to-[#132919] border-emerald-400/35',
    badgeClass: 'text-emerald-400',
    soldBannerClass: 'from-emerald-500/95 via-teal-500/90 to-amber-400/90',
    swatch: '#10b981',
  },
  CRIMSON_PRO: {
    key: 'CRIMSON_PRO',
    label: 'Crimson Flame',
    surfaceClass: 'bg-gradient-to-br from-[#2a0f18] via-[#180d14] to-[#261310] border-rose-500/35',
    badgeClass: 'text-rose-400',
    soldBannerClass: 'from-rose-600/90 via-amber-500/90 to-emerald-500/90',
    swatch: '#f43f5e',
  },
  NEON_PRISM: {
    key: 'NEON_PRISM',
    label: 'Violet Prism',
    surfaceClass: 'bg-gradient-to-br from-[#1f1235] via-[#130e24] to-[#102038] border-purple-400/35',
    badgeClass: 'text-purple-300',
    soldBannerClass: 'from-purple-600/90 via-fuchsia-500/90 to-amber-400/90',
    swatch: '#a855f7',
  },
  CLASSIC: {
    key: 'CLASSIC',
    label: 'Classic Dark',
    surfaceClass: 'bg-[#131722] border-slate-800',
    badgeClass: 'text-amber-400',
    soldBannerClass: 'from-emerald-600 to-emerald-500',
    swatch: '#64748b',
  },
};

const MODE_STORAGE_KEY = 'lelom_color_mode';
const THEME_OVERRIDE_KEY = 'lelom_ui_theme_override';
const CARD_OVERRIDE_KEY = 'lelom_card_theme_override';

export function getStoredColorMode() {
  if (typeof window === 'undefined') return 'dark';
  const saved = window.localStorage.getItem(MODE_STORAGE_KEY);
  return saved === 'light' ? 'light' : 'dark';
}

export function setStoredColorMode(mode) {
  if (typeof window === 'undefined') return;
  const clean = mode === 'light' ? 'light' : 'dark';
  window.localStorage.setItem(MODE_STORAGE_KEY, clean);
  applyDocumentTheme(clean, getStoredUiThemeOverride());
  window.dispatchEvent(new CustomEvent('lelom-theme-changed'));
}

export function getStoredUiThemeOverride() {
  if (typeof window === 'undefined') return '';
  return window.localStorage.getItem(THEME_OVERRIDE_KEY) || '';
}

export function setStoredUiThemeOverride(themeKey) {
  if (typeof window === 'undefined') return;
  if (!themeKey) window.localStorage.removeItem(THEME_OVERRIDE_KEY);
  else window.localStorage.setItem(THEME_OVERRIDE_KEY, themeKey);
  applyDocumentTheme(getStoredColorMode(), themeKey || 'MIDNIGHT_GOLD');
  window.dispatchEvent(new CustomEvent('lelom-theme-changed'));
}

export function getStoredCardThemeOverride() {
  if (typeof window === 'undefined') return '';
  return window.localStorage.getItem(CARD_OVERRIDE_KEY) || '';
}

export function setStoredCardThemeOverride(cardKey) {
  if (typeof window === 'undefined') return;
  if (!cardKey) window.localStorage.removeItem(CARD_OVERRIDE_KEY);
  else window.localStorage.setItem(CARD_OVERRIDE_KEY, cardKey);
  window.dispatchEvent(new CustomEvent('lelom-theme-changed'));
}

export function resolveUiTheme(tournamentTheme) {
  const override = getStoredUiThemeOverride();
  const key = UI_THEMES[override] ? override : UI_THEMES[tournamentTheme] ? tournamentTheme : 'MIDNIGHT_GOLD';
  return UI_THEMES[key];
}

export function resolveCardTheme(tournamentCardTheme) {
  const override = getStoredCardThemeOverride();
  const key = CARD_THEMES[override] ? override : CARD_THEMES[tournamentCardTheme] ? tournamentCardTheme : 'ROYAL_GOLD';
  return CARD_THEMES[key];
}

export function applyDocumentTheme(mode = getStoredColorMode(), uiThemeKey = 'MIDNIGHT_GOLD') {
  if (typeof document === 'undefined') return;
  const cleanMode = mode === 'light' ? 'light' : 'dark';
  const theme = UI_THEMES[uiThemeKey] || UI_THEMES.MIDNIGHT_GOLD;
  const root = document.documentElement;
  root.setAttribute('data-mode', cleanMode);
  root.setAttribute('data-ui-theme', theme.key);
  root.style.setProperty('--lelom-accent', theme.accentHex);
  root.style.setProperty('--lelom-bg-dark', theme.darkBg);
  root.style.setProperty('--lelom-card-dark', theme.darkCard);
  root.style.setProperty('--lelom-glow', theme.glow);
}
