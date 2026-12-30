import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Home, Moon, Palette, Sun, Check, X } from 'lucide-react';
import {
  CARD_THEMES,
  UI_THEMES,
  applyDocumentTheme,
  getStoredCardThemeOverride,
  getStoredColorMode,
  getStoredUiThemeOverride,
  setStoredCardThemeOverride,
  setStoredColorMode,
  setStoredUiThemeOverride,
} from '../lib/themes.js';

export function HomeButton({ className = '', label = 'Home' }) {
  return (
    <Link
      to="/"
      className={`inline-flex items-center gap-1.5 rounded-xl border border-slate-700/80 bg-slate-900/90 px-2.5 py-1.5 text-xs font-extrabold uppercase tracking-wide text-slate-200 hover:border-amber-400/60 hover:text-amber-300 transition shrink-0 ${className}`}
      title="Go to LELOM Home"
    >
      <Home className="h-3.5 w-3.5 text-amber-400" />
      <span className="hidden sm:inline">{label}</span>
    </Link>
  );
}

export function ThemeControls({ tournamentUiTheme = 'MIDNIGHT_GOLD', showPalette = true }) {
  const [mode, setMode] = useState(() => getStoredColorMode());
  const [uiOverride, setUiOverride] = useState(() => getStoredUiThemeOverride());
  const [cardOverride, setCardOverride] = useState(() => getStoredCardThemeOverride());
  const [openPalette, setOpenPalette] = useState(false);

  useEffect(() => {
    applyDocumentTheme(mode, uiOverride || tournamentUiTheme);
  }, [mode, uiOverride, tournamentUiTheme]);

  useEffect(() => {
    const sync = () => {
      setMode(getStoredColorMode());
      setUiOverride(getStoredUiThemeOverride());
      setCardOverride(getStoredCardThemeOverride());
    };
    window.addEventListener('lelom-theme-changed', sync);
    return () => window.removeEventListener('lelom-theme-changed', sync);
  }, []);

  const activeUi = uiOverride || tournamentUiTheme || 'MIDNIGHT_GOLD';

  return (
    <div className="relative flex items-center gap-1.5 shrink-0">
      <button
        type="button"
        onClick={() => setStoredColorMode(mode === 'dark' ? 'light' : 'dark')}
        className="inline-flex items-center gap-1 rounded-xl border border-slate-700/80 bg-slate-900/90 p-1.5 sm:px-2.5 sm:py-1.5 text-xs font-bold text-slate-200 hover:border-amber-400/60 hover:text-amber-300 transition cursor-pointer"
        title={mode === 'dark' ? 'Switch to Light Mode' : 'Switch to Dark Mode'}
      >
        {mode === 'dark' ? (
          <Sun className="h-3.5 w-3.5 text-amber-400" />
        ) : (
          <Moon className="h-3.5 w-3.5 text-sky-400" />
        )}
        <span className="hidden md:inline text-[11px]">{mode === 'dark' ? 'Light' : 'Dark'}</span>
      </button>

      {showPalette && (
        <button
          type="button"
          onClick={() => setOpenPalette((o) => !o)}
          className="inline-flex items-center gap-1 rounded-xl border border-slate-700/80 bg-slate-900/90 p-1.5 sm:px-2.5 sm:py-1.5 text-xs font-bold text-slate-200 hover:border-amber-400/60 hover:text-amber-300 transition cursor-pointer"
          title="Themes & Card Styles"
        >
          <Palette className="h-3.5 w-3.5 text-amber-400" />
          <span className="hidden lg:inline text-[11px]">Themes</span>
        </button>
      )}

      {openPalette && (
        <>
          <div className="fixed inset-0 z-40" onClick={() => setOpenPalette(false)} />
          <div className="fixed left-3 right-3 top-14 sm:left-auto sm:absolute sm:right-0 sm:top-11 z-50 sm:w-72 max-h-[80dvh] overflow-y-auto rounded-2xl border border-slate-700 bg-[#131722] p-3.5 shadow-2xl space-y-3">
            <div className="flex items-center justify-between border-b border-slate-800 pb-2 gap-2">
              <span className="text-[11px] font-black uppercase tracking-wider text-amber-400">
                Interface &amp; Card Theme
              </span>
              <div className="flex items-center gap-2">
                {(uiOverride || cardOverride) && (
                  <button
                    type="button"
                    onClick={() => {
                      setStoredUiThemeOverride('');
                      setStoredCardThemeOverride('');
                    }}
                    className="text-[10px] font-bold text-slate-400 hover:text-white cursor-pointer"
                  >
                    Reset
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => setOpenPalette(false)}
                  className="rounded-lg p-1 text-slate-400 hover:bg-slate-800 hover:text-white cursor-pointer"
                  title="Close Theme Picker"
                  aria-label="Close Theme Picker"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              </div>
            </div>

            <div>
              <div className="text-[10px] font-bold uppercase text-slate-400 mb-1.5">Interface Background</div>
              <div className="grid grid-cols-2 gap-1.5">
                {Object.values(UI_THEMES).map((th) => {
                  const selected = activeUi === th.key;
                  return (
                    <button
                      key={th.key}
                      type="button"
                      onClick={() => setStoredUiThemeOverride(th.key)}
                      className={`flex items-center justify-between gap-1.5 rounded-xl border px-2 py-1.5 text-[11px] font-bold transition cursor-pointer ${
                        selected
                          ? 'border-amber-400 bg-amber-400/15 text-white'
                          : 'border-slate-800 bg-slate-900/70 text-slate-300 hover:border-slate-600'
                      }`}
                    >
                      <span className="flex items-center gap-1.5 truncate">
                        <span className="h-2.5 w-2.5 rounded-full shrink-0" style={{ backgroundColor: th.swatch }} />
                        <span className="truncate">{th.label}</span>
                      </span>
                      {selected && <Check className="h-3 w-3 text-amber-400 shrink-0" />}
                    </button>
                  );
                })}
              </div>
            </div>

            <div>
              <div className="text-[10px] font-bold uppercase text-slate-400 mb-1.5">Player &amp; Squad Card Theme</div>
              <div className="grid grid-cols-2 gap-1.5">
                {Object.values(CARD_THEMES).map((ct) => {
                  const selected = cardOverride === ct.key;
                  return (
                    <button
                      key={ct.key}
                      type="button"
                      onClick={() => setStoredCardThemeOverride(ct.key)}
                      className={`flex items-center justify-between gap-1.5 rounded-xl border px-2 py-1.5 text-[11px] font-bold transition cursor-pointer ${
                        selected
                          ? 'border-amber-400 bg-amber-400/15 text-white'
                          : 'border-slate-800 bg-slate-900/70 text-slate-300 hover:border-slate-600'
                      }`}
                    >
                      <span className="flex items-center gap-1.5 truncate">
                        <span className="h-2.5 w-2.5 rounded-full shrink-0" style={{ backgroundColor: ct.swatch }} />
                        <span className="truncate">{ct.label}</span>
                      </span>
                      {selected && <Check className="h-3 w-3 text-amber-400 shrink-0" />}
                    </button>
                  );
                })}
              </div>
            </div>

            <button
              type="button"
              onClick={() => setOpenPalette(false)}
              className="w-full inline-flex items-center justify-center gap-1.5 rounded-xl bg-amber-400 py-2 text-xs font-black uppercase text-slate-950 hover:bg-amber-300 cursor-pointer"
            >
              <Check className="h-3.5 w-3.5" /> Done &amp; Close
            </button>
          </div>
        </>
      )}
    </div>
  );
}
