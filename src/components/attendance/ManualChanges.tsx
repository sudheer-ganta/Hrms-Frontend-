import React, { useCallback, useEffect, useState } from 'react';
import { RefreshCw } from 'lucide-react';
import { api, refreshApiData } from '../../services/api';
import { useDataVersion } from '../../services/dataSync';
import { errorMessage } from '../../lib/apiError';
import { formatBusinessDate, formatInstantIst } from '../../lib/businessDate';
import { TableSkeleton } from '../common/TableSkeleton';
import { EmptyState } from '../common/EmptyState';
import { ErrorAlert } from '../common/ErrorAlert';
import type { AttendanceAdjustmentRow } from '../../types';

const KIND_WORDS: Record<AttendanceAdjustmentRow['kind'], { label: string; cls: string }> = {
  ON_DUTY: { label: 'On Duty', cls: 'bg-indigo-50 text-indigo-700 border-indigo-200' },
  WORK_FROM_HOME: { label: 'Work From Home', cls: 'bg-emerald-50 text-emerald-700 border-emerald-200' },
  LEAVE: { label: 'Leave', cls: 'bg-sky-50 text-sky-700 border-sky-200' },
  MISSED_PUNCH: { label: 'Punch fixed', cls: 'bg-orange-50 text-orange-700 border-orange-200' },
  UNPAID_OFF: { label: 'Pay cancelled', cls: 'bg-rose-50 text-rose-700 border-rose-200' },
};
const PAGE = 50;

/**
 * Every manual change to a day's attendance (absent to on duty, work from home, leave, a fixed punch): who made it, for
 * whom, which day, why, and whether it was undone. The machine-update list does not show these.
 */
export const ManualChanges: React.FC = () => {
  const [rows, setRows] = useState<AttendanceAdjustmentRow[]>([]);
  const [page, setPage] = useState(1);
  const [totalPages, setTotalPages] = useState(1);
  const [total, setTotal] = useState(0);
  const [status, setStatus] = useState('');
  const [kind, setKind] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const dataVersion = useDataVersion();

  const load = useCallback(async (p = 1) => {
    setLoading(true); setError(null);
    try {
      const r = await api.getAttendanceAdjustments({ page: p, limit: PAGE, status: status || undefined, kind: kind || undefined });
      setRows(r.data); setTotal(r.pagination.total); setTotalPages(r.pagination.totalPages); setPage(p);
    } catch (e) { setError(errorMessage(e, 'Could not load the manual changes.')); } finally { setLoading(false); }
  }, [status, kind]);

  useEffect(() => { void load(1); }, [load, dataVersion]);

  const sel = 'bg-slate-50 border border-slate-200 rounded-xl px-3 py-1.5 text-xs text-slate-800 font-semibold focus:outline-none focus:border-brand-500';

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3 bg-white border border-slate-200/80 rounded-2xl p-4 shadow-card">
        <div className="flex flex-wrap items-center gap-3">
          <span className="text-xs text-slate-500 font-semibold uppercase tracking-wider">Show:</span>
          <select value={kind} onChange={(e) => setKind(e.target.value)} className={sel} aria-label="Type of change">
            <option value="">All changes</option>
            <option value="ON_DUTY">On Duty</option>
            <option value="WORK_FROM_HOME">Work From Home</option>
            <option value="LEAVE">Leave</option>
            <option value="MISSED_PUNCH">Punch fixed</option>
            <option value="UNPAID_OFF">Pay cancelled</option>
          </select>
          <select value={status} onChange={(e) => setStatus(e.target.value)} className={sel} aria-label="Still in effect or undone">
            <option value="">In effect and undone</option>
            <option value="ACTIVE">In effect</option>
            <option value="REVOKED">Undone</option>
          </select>
        </div>
        <button type="button" onClick={() => { refreshApiData(); void load(page); }} disabled={loading} className="p-2 bg-slate-50 border border-slate-200 hover:bg-slate-100 rounded-xl text-slate-600 transition-all shadow-xs" title="Refresh the list">
          <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin text-brand-500' : ''}`} />
        </button>
      </div>

      {error && <ErrorAlert title="Could not load the list" message={error} onRetry={() => void load(page)} />}

      <div className="rounded-2xl bg-white border border-slate-200/80 shadow-card overflow-hidden">
        {loading ? (
          <TableSkeleton rows={6} cols={7} />
        ) : rows.length === 0 ? (
          <div className="p-6"><EmptyState title="No manual changes yet" description="When someone changes a day (for example absent to on duty), it is listed here with who did it and why." /></div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-50 text-slate-500 uppercase tracking-wider font-bold border-b border-slate-200 text-[10px]">
                <tr>
                  <th className="py-3.5 px-4">Changed on</th><th className="py-3.5 px-4">Changed by</th><th className="py-3.5 px-4">Employee</th>
                  <th className="py-3.5 px-4">Day</th><th className="py-3.5 px-4">Now marked as</th><th className="py-3.5 px-4">Reason</th><th className="py-3.5 px-4">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 font-medium text-slate-700">
                {rows.map((r) => {
                  const k = KIND_WORDS[r.kind] ?? { label: r.kind, cls: 'bg-slate-50 text-slate-600 border-slate-200' };
                  return (
                    <tr key={r.id} className="hover:bg-sky-50/40">
                      <td className="py-3 px-4 whitespace-nowrap font-mono text-slate-600">{formatInstantIst(r.approvedAt)}</td>
                      <td className="py-3 px-4 font-semibold text-slate-900">{r.approvedBy}</td>
                      <td className="py-3 px-4"><div className="font-semibold text-slate-900">{r.employeeName ?? '—'}</div><div className="text-[10px] font-mono text-slate-400">{r.employeeCode}</div></td>
                      <td className="py-3 px-4 whitespace-nowrap">{formatBusinessDate(r.businessDate)}</td>
                      <td className="py-3 px-4"><span className={`rounded-full border px-2 py-0.5 text-[10px] font-bold ${k.cls}`}>{k.label}</span>{r.fraction === 0.5 ? <span className="ml-1 text-[10px] text-slate-400">half day</span> : null}</td>
                      <td className="py-3 px-4 max-w-[260px] text-slate-600">{r.reason ?? '—'}</td>
                      <td className="py-3 px-4">
                        {r.status === 'ACTIVE'
                          ? <span className="rounded-full border border-emerald-200 bg-emerald-50 px-2 py-0.5 text-[10px] font-bold text-emerald-700">In effect</span>
                          : <div><span className="rounded-full border border-slate-200 bg-slate-50 px-2 py-0.5 text-[10px] font-bold text-slate-500">Undone</span>
                              <div className="mt-1 text-[10px] text-slate-400">{r.revokedBy ? `by ${r.revokedBy}` : ''}{r.revokedAt ? `, ${formatInstantIst(r.revokedAt)}` : ''}{r.revokeReason ? ` · ${r.revokeReason}` : ''}</div></div>}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {!loading && rows.length > 0 && (
        <div className="flex items-center justify-between text-xs text-slate-500">
          <span>{total} change{total === 1 ? '' : 's'}</span>
          <div className="flex items-center gap-2">
            <button type="button" disabled={page <= 1} onClick={() => void load(page - 1)} className="px-3.5 py-1.5 rounded-xl bg-white border border-slate-200 disabled:opacity-40 font-semibold">Previous</button>
            <span className="px-3 py-1 font-bold text-slate-900 bg-white border border-slate-200 rounded-xl">Page {page} of {totalPages}</span>
            <button type="button" disabled={page >= totalPages} onClick={() => void load(page + 1)} className="px-3.5 py-1.5 rounded-xl bg-white border border-slate-200 disabled:opacity-40 font-semibold">Next</button>
          </div>
        </div>
      )}
    </div>
  );
};
