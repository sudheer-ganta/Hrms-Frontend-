import React, { useEffect, useState } from 'react';

interface TimeInput12Props {
  /** 24-hour "HH:MM" (what the server stores) or '' when empty. */
  value: string;
  onChange: (value24: string) => void;
  required?: boolean;
  className?: string;
}

const HOURS = Array.from({ length: 12 }, (_, i) => String(i + 1));
const MINUTES = Array.from({ length: 60 }, (_, i) => String(i).padStart(2, '0'));

const split = (v: string): { h: string; m: string; p: string } => {
  const match = /^(\d{1,2}):(\d{2})/.exec(v || '');
  if (!match) return { h: '', m: '', p: '' };
  const h24 = Number(match[1]);
  return { h: String(h24 % 12 === 0 ? 12 : h24 % 12), m: match[2], p: h24 >= 12 ? 'PM' : 'AM' };
};

const join = (h: string, m: string, p: string): string => {
  if (!h || !m || !p) return '';
  const base = Number(h) % 12;
  return `${String(p === 'PM' ? base + 12 : base).padStart(2, '0')}:${m}`;
};

/** A 12-hour time picker (hour, minute, AM/PM). The browser's own time box follows the PC's 24-hour setting, which a page cannot change. */
export const TimeInput12: React.FC<TimeInput12Props> = ({ value, onChange, required, className }) => {
  const [parts, setParts] = useState(() => split(value));

  // Follow outside changes (a form reset, or a value loaded from the server) without wiping a half-picked time.
  useEffect(() => {
    if (value) setParts(split(value));
    else setParts((cur) => (cur.h && cur.m && cur.p ? { h: '', m: '', p: '' } : cur));
  }, [value]);

  const update = (next: Partial<typeof parts>) => {
    const merged = { ...parts, ...next };
    setParts(merged);
    onChange(join(merged.h, merged.m, merged.p));
  };

  const cls = className ?? 'bg-slate-50 border border-slate-200 rounded-xl px-2 py-2 text-slate-800 focus:outline-none';
  return (
    <div className="flex items-center gap-1.5">
      <select aria-label="Hour" required={required} value={parts.h} onChange={(e) => update({ h: e.target.value })} className={`${cls} flex-1 min-w-0`}>
        <option value="">Hr</option>
        {HOURS.map((h) => <option key={h} value={h}>{h}</option>)}
      </select>
      <span className="font-bold text-slate-400">:</span>
      <select aria-label="Minute" required={required} value={parts.m} onChange={(e) => update({ m: e.target.value })} className={`${cls} flex-1 min-w-0`}>
        <option value="">Min</option>
        {MINUTES.map((m) => <option key={m} value={m}>{m}</option>)}
      </select>
      <select aria-label="AM or PM" required={required} value={parts.p} onChange={(e) => update({ p: e.target.value })} className={`${cls} flex-1 min-w-0`}>
        <option value="">--</option>
        <option value="AM">AM</option>
        <option value="PM">PM</option>
      </select>
    </div>
  );
};
