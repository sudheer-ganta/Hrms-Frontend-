import React, { useState } from 'react';
import { CalendarCheck2 } from 'lucide-react';
import { istMonth } from '../../lib/businessDate';

const SHOW_MONTH = '2026-12';
const KEY = 'hrms.popup.checkDecember2026';

/** Employee popup: check December attendance only; November is already closed. Shown during December 2026 until the employee presses OK. */
export const AttendanceCheckBanner: React.FC = () => {
  const [hidden, setHidden] = useState(() => { try { return localStorage.getItem(KEY) === '1'; } catch { return false; } });
  if (hidden || istMonth() !== SHOW_MONTH) return null;
  const close = () => { setHidden(true); try { localStorage.setItem(KEY, '1'); } catch { /* ignore */ } };
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4" role="dialog" aria-modal="true" aria-labelledby="dec-check-title">
      <div className="w-full max-w-md rounded-2xl bg-white p-6 shadow-2xl text-center">
        <div className="mx-auto mb-4 flex h-14 w-14 items-center justify-center rounded-2xl bg-amber-100 text-amber-700"><CalendarCheck2 className="h-7 w-7" /></div>
        <h2 id="dec-check-title" className="text-lg font-bold text-slate-900">Please check your December attendance</h2>
        <p className="mt-2 text-sm leading-relaxed text-slate-600">
          Review your punches for <strong>December 2026</strong> and send a request if anything is wrong.
          November is already closed, so there is no need to check or change November.
        </p>
        <button type="button" onClick={close} className="mt-5 w-full rounded-xl bg-[#011638] px-4 py-2.5 text-sm font-bold text-white hover:bg-[#093554]">OK, got it</button>
      </div>
    </div>
  );
};
