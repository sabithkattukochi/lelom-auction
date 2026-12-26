import { useEffect, useState } from 'react';
import { User } from 'lucide-react';

function withRetryParam(src, attempt) {
  if (!src || attempt <= 0) return src;
  const sep = src.includes('?') ? '&' : '?';
  return `${src}${sep}_retry=${attempt}`;
}

export function SafeImg({
  src,
  alt = '',
  name = '',
  className = '',
  eager = false,
  fallbackText = '',
  ...rest
}) {
  const [attempt, setAttempt] = useState(0);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    setAttempt(0);
    setFailed(false);
  }, [src]);

  if (!src || failed) {
    const label = String(fallbackText || name || alt || '').trim();
    const initials = label
      .split(/\s+/)
      .filter(Boolean)
      .slice(0, 2)
      .map((w) => w[0]?.toUpperCase() || '')
      .join('');
    return (
      <div
        role="img"
        aria-label={alt || label || 'Player image'}
        className={`flex flex-col items-center justify-center bg-gradient-to-br from-slate-800 via-slate-900 to-slate-950 text-amber-400 font-black select-none keep-white ${className}`}
      >
        <div className="flex h-12 w-12 items-center justify-center rounded-full border-2 border-amber-400/50 bg-amber-400/15 shadow-inner">
          {initials ? (
            <span className="text-base font-black tracking-wider text-amber-300">{initials}</span>
          ) : (
            <User className="h-6 w-6 text-amber-300" />
          )}
        </div>
      </div>
    );
  }

  return (
    <img
      src={withRetryParam(src, attempt)}
      alt={alt}
      loading={eager ? 'eager' : 'lazy'}
      decoding="async"
      onError={() => {
        if (attempt < 2) {
          const nextAttempt = attempt + 1;
          setTimeout(() => {
            setAttempt(nextAttempt);
          }, nextAttempt * 800);
        } else {
          setFailed(true);
        }
      }}
      className={className}
      {...rest}
    />
  );
}
