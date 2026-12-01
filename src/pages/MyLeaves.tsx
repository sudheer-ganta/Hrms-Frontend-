import React, { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Palmtree, CalendarClock, Plus } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { api } from '../services/api';
import { useDataVersion } from '../services/dataSync';
import { errorMessage } from '../lib/apiError';
import { formatBusinessDate, istToday } from '../lib/businessDate';
import type { AttendanceRegularizationRequest, LeaveBalance } from '../types';

const STATUS_STYLE: Record<string, string> = {
  PENDING: 'bg-amber-50 text-amber-700 border-amber-200',
  APPROVED: 'bg-emerald-50 text-emerald-700 border-emerald-200',
  APPLIED: 'bg-emerald-50 text-emerald-700 border-emerald-200',
  REJECTED: 'bg-rose-50 text-rose-700 border-rose-200',
  REVOKED: 'bg-slate-100 text-slate-600 border-slate-200',
  CANCELLED: 'bg-slate-100 text-slate-600 border-slate-200',
};
const statusLabel = (s: string) => (s === 'APPLIED' ? 'Approved' : s.charAt(0) + s.slice(1).toLowerCase());

/** Employee's own leave balance: what is left this year, how it was made up, their leave history, and when new leaves are added. */
export const MyLeaves: React.FC = () => {
  const { user } = useAuth();
  const empCode = user?.empCode || '';
  const year = Number(istToday().slice(0, 4));
  const [balance, setBalance] = useState<LeaveBalance | null>(null);
  const [leaves, setLeaves] = useState<AttendanceRegularizationRequest[]>([]);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    if (!empCode) return;
    setError(null);
    try {
      const [b, reqs] = await Promise.all([api.getLeaveBalance(empCode, year), api.getRequests({ empCode })]);
      setBalance(b);
      setLeaves(reqs.filter((r) => r.requestType === 'LEAVE').sort((a, b2) => b2.date.localeCompare(a.date)));
    } catch (e) { setError(errorMessage(e)); }
  }, [empCode, year]);

  const dataVersion = useDataVersion();
  useEffect(() => { void load(); }, [load, dataVersion]);

  const renewal = `1 January ${year + 1}`;

  return (
    <div className="space-y-6 font-sans">
      {error && <div className="p-3.5 bg-rose-50 border border-rose-200 rounded-xl text-rose-800 text-xs font-semibold">{error}</div>}

      <div className="bg-gradient-to-r from-[#011638] via-[#093554] to-[#1184b0] rounded-3xl p-6 sm:p-8 text-white shadow-xl shadow-[#011638]/20">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-5">
          <div className="flex items-center gap-4">
            <div className="w-14 h-14 rounded-2xl bg-white/10 border border-white/20 flex items-center justify-center"><Palmtree className="w-7 h-7" /></div>
            <div>
              <p className="text-[10px] uppercase font-bold tracking-wider text-sky-200">My leave balance · {year}</p>
              <p className="text-4xl font-extrabold font-heading">{balance ? balance.available : '–'} <span className="text-base font-medium text-sky-100/80">day(s) left</span></p>
            </div>
          </div>
          <Link to="/portal?action=leave" className="inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-white text-[#011638] text-sm font-bold hover:bg-sky-50">
            <Plus className="w-4 h-4" /> Apply for leave
          </Link>
        </div>
      </div>

      <div className="flex items-start gap-3 p-4 rounded-2xl border border-sky-200 bg-sky-50 text-sky-900">
        <CalendarClock className="w-5 h-5 mt-0.5 shrink-0" />
        <div className="text-xs sm:text-sm leading-relaxed">
          <p className="font-bold">Next renewal: {renewal}</p>
          <p>
            New leaves will be updated on {renewal}: <strong>12 new days</strong> are added, and any days you have not used by then carry over.
            {balance ? <> If you use no more leave, you will start {year + 1} with <strong>{Math.round((balance.available + 12) * 10) / 10} days</strong>.</> : null}
          </p>
        </div>
      </div>

      {balance && (
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3.5">
          {([
            ['Total this year', balance.entitled, balance.quota ? `${balance.quota} new + ${balance.carriedOver} carried over` : `Balance brought in from the leave sheet`],
            ['Used', balance.used, 'Approved leave'],
            ['Waiting for approval', balance.pending, 'Not deducted yet'],
            ['Left', balance.available, 'You can still take'],
          ] as const).map(([label, value, hint]) => (
            <div key={label} className="p-4 bg-white rounded-2xl border border-slate-200/80 shadow-xs">
              <span className="text-[10px] font-bold text-slate-400 uppercase tracking-wider block">{label}</span>
              <span className="text-2xl font-heading font-extrabold text-sky-600 mt-1 block">{value}</span>
              <span className="text-[10px] text-slate-500">{hint}</span>
            </div>
          ))}
        </div>
      )}

      <div className="bg-white rounded-2xl border border-slate-200/80 shadow-xs">
        <div className="px-5 py-3.5 border-b border-slate-100"><h3 className="text-sm font-bold text-slate-900 font-heading">My leave requests</h3></div>
        {leaves.length === 0 ? (
          <p className="p-5 text-xs text-slate-500">You have not applied for any leave yet.</p>
        ) : (
          <ul className="divide-y divide-slate-100">
            {leaves.map((r) => (
              <li key={r.id} className="px-5 py-3 flex items-center justify-between gap-3 text-xs">
                <div>
                  <p className="font-semibold text-slate-800">
                    {formatBusinessDate(r.date)}{r.endDate && r.endDate !== r.date ? ` to ${formatBusinessDate(r.endDate)}` : ''}
                    <span className="font-normal text-slate-500"> · {r.days ?? 1} day(s){r.halfDay ? ' (half day)' : ''}{r.leaveType === 'UNPAID_LEAVE' ? ' · unpaid' : ''}</span>
                  </p>
                  {r.reason && <p className="text-slate-500 mt-0.5">{r.reason}</p>}
                </div>
                <span className={`shrink-0 px-2 py-0.5 rounded-full border font-bold text-[10px] ${STATUS_STYLE[r.status] ?? STATUS_STYLE.REVOKED}`}>{statusLabel(r.status)}</span>
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>
  );
};
