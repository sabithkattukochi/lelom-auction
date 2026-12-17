import { useEffect, useRef, useState } from 'react';
import { Timer } from 'lucide-react';
import { playCountdownTick } from '../lib/sound.js';

export function ShotClockBadge({ deadlineAt, totalSeconds = 0, soundOn = false, compact = false }) {
  const [now, setNow] = useState(() => Date.now());
  const lastSecondRef = useRef(null);

  useEffect(() => {
    if (!deadlineAt) return undefined;
    setNow(Date.now());
    const id = setInterval(() => setNow(Date.now()), 250);
    return () => clearInterval(id);
  }, [deadlineAt]);

  const remainingMs = deadlineAt ? Math.max(0, Number(deadlineAt) - now) : 0;
  const remainingSec = Math.ceil(remainingMs / 1000);

  useEffect(() => {
    if (!soundOn || !deadlineAt || !totalSeconds) return;
    if (remainingSec > 0 && remainingSec <= 5 && remainingSec !== lastSecondRef.current) {
      lastSecondRef.current = remainingSec;
      playCountdownTick(remainingSec <= 2);
    } else if (remainingSec > 5) {
      lastSecondRef.current = null;
    }
  }, [remainingSec, deadlineAt, totalSeconds, soundOn]);

  if (!totalSeconds || !deadlineAt) return null;

  const urgent = remainingSec <= 5 && remainingSec > 0;
  const expired = remainingSec <= 0;
  const pct = Math.min(100, Math.max(0, (remainingMs / (totalSeconds * 1000)) * 100));

  return (
    <div
      className={`rounded-2xl border px-3 py-2 transition ${
        expired
          ? 'border-rose-500 bg-rose-500/20 text-rose-200 animate-pulse'
          : urgent
          ? 'border-amber-400 bg-amber-400/20 text-amber-200'
          : 'border-slate-700 bg-slate-900/90 text-slate-200'
      }`}
    >
      <div className="flex items-center justify-between gap-2 text-xs font-black uppercase">
        <span className="inline-flex items-center gap-1.5">
          <Timer className={`h-3.5 w-3.5 ${urgent || expired ? 'text-rose-400' : 'text-amber-400'}`} />
          {expired ? 'Going Once, Twice...' : urgent ? 'Final Call' : 'Shot Clock'}
        </span>
        <span className={`font-display ${compact ? 'text-base' : 'text-lg'}`}>
          {expired ? '0s' : `${remainingSec}s`}
        </span>
      </div>
      <div className="mt-1.5 h-1.5 w-full overflow-hidden rounded-full bg-black/50">
        <div
          className={`h-full transition-all duration-200 ${
            expired ? 'bg-rose-500' : urgent ? 'bg-amber-400' : 'bg-emerald-400'
          }`}
          style={{ width: `${pct}%` }}
        />
      </div>
    </div>
  );
}
