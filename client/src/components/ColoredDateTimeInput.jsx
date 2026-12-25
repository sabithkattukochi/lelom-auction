import { Calendar, Clock } from 'lucide-react';

function splitDateTime(raw) {
  const s = String(raw || '').trim();
  if (!s) return { date: '', time: '' };
  const match = s.match(/^(\d{4}-\d{2}-\d{2})(?:[T ](\d{2}:\d{2}))?/);
  if (match) {
    return { date: match[1] || '', time: match[2] || '' };
  }
  const d = new Date(s);
  if (!Number.isNaN(d.getTime())) {
    const pad = (n) => String(n).padStart(2, '0');
    return {
      date: `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`,
      time: `${pad(d.getHours())}:${pad(d.getMinutes())}`,
    };
  }
  return { date: '', time: '' };
}

export function ColoredDateTimeInput({
  value,
  onChange,
  dateLabel = 'Tournament Date',
  timeLabel = 'Tournament Time',
  compact = false,
}) {
  const { date, time } = splitDateTime(value);

  function update(nextDate, nextTime) {
    if (!nextDate && !nextTime) {
      onChange('');
      return;
    }
    if (nextDate && nextTime) {
      onChange(`${nextDate} ${nextTime}`);
    } else if (nextDate) {
      onChange(nextDate);
    } else {
      onChange(nextTime);
    }
  }

  return (
    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
      <div className="min-w-0">
        <label className="block text-xs font-bold uppercase text-slate-400 mb-1">{dateLabel}</label>
        <div className="flex items-center gap-2 rounded-xl border border-amber-400/35 bg-slate-900 px-2.5 py-1.5 focus-within:border-amber-400 transition">
          <span
            className={`flex shrink-0 items-center justify-center rounded-lg bg-gradient-to-br from-amber-400 to-orange-500 text-slate-950 shadow ${
              compact ? 'h-7 w-7' : 'h-8 w-8'
            }`}
          >
            <Calendar className={compact ? 'h-3.5 w-3.5' : 'h-4 w-4'} />
          </span>
          <input
            type="date"
            value={date}
            onChange={(e) => update(e.target.value, time)}
            className="min-w-0 w-full bg-transparent text-xs sm:text-sm font-semibold text-slate-100 focus:outline-none"
          />
        </div>
      </div>

      <div className="min-w-0">
        <label className="block text-xs font-bold uppercase text-slate-400 mb-1">{timeLabel}</label>
        <div className="flex items-center gap-2 rounded-xl border border-sky-400/35 bg-slate-900 px-2.5 py-1.5 focus-within:border-sky-400 transition">
          <span
            className={`flex shrink-0 items-center justify-center rounded-lg bg-gradient-to-br from-sky-400 to-indigo-500 text-slate-950 shadow ${
              compact ? 'h-7 w-7' : 'h-8 w-8'
            }`}
          >
            <Clock className={compact ? 'h-3.5 w-3.5' : 'h-4 w-4'} />
          </span>
          <input
            type="time"
            value={time}
            onChange={(e) => update(date, e.target.value)}
            className="min-w-0 w-full bg-transparent text-xs sm:text-sm font-semibold text-slate-100 focus:outline-none"
          />
        </div>
      </div>
    </div>
  );
}
