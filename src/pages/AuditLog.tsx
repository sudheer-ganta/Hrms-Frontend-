import React, { useCallback, useEffect, useState } from 'react';
import { ClipboardList, Search, RefreshCw, ChevronDown, ChevronRight, Download } from 'lucide-react';
import { useSearchParams } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import { SyncHistory } from './SyncHistory';
import { ManualChanges } from '../components/attendance/ManualChanges';
import { api } from '../services/api';
import { errorMessage } from '../lib/apiError';
import type { AuditRow, AuditMeta, AuditAction, AuditSession, AttendanceSource } from '../types';

interface ActivityLogProps {
  sources: AttendanceSource[];
  activeSourceId: string;
  onSelectSource: (id: string) => void;
  onOpenSync: (sourceId?: string) => void;
}

type LogTab = 'sessions' | 'changes' | 'machine' | 'manual';

const ACTION_WORDS: Record<AuditAction, { label: string; cls: string }> = {
  CREATE: { label: 'Added', cls: 'bg-emerald-50 text-emerald-700 border-emerald-200' },
  UPDATE: { label: 'Changed', cls: 'bg-sky-50 text-sky-700 border-sky-200' },
  DELETE: { label: 'Deleted', cls: 'bg-rose-50 text-rose-700 border-rose-200' },
  ACTION: { label: 'Did', cls: 'bg-violet-50 text-violet-700 border-violet-200' },
  LOGIN: { label: 'Signed in', cls: 'bg-slate-50 text-slate-600 border-slate-200' },
  LOGIN_FAILED: { label: 'Failed sign-in', cls: 'bg-amber-50 text-amber-700 border-amber-200' },
  LOGOUT: { label: 'Signed out', cls: 'bg-slate-50 text-slate-600 border-slate-200' },
  OTP_SENT: { label: 'Code sent', cls: 'bg-slate-50 text-slate-600 border-slate-200' },
  OTP_FAILED: { label: 'Wrong code', cls: 'bg-amber-50 text-amber-700 border-amber-200' },
};
const ROLE_WORDS: Record<string, string> = { SUPER_ADMIN: 'Admin', FOUNDER: 'Founder', HR: 'HR', EMPLOYEE: 'Employee' };
const ENTITY_WORDS: Record<string, string> = {
  employees: 'Employee', users: 'Login', machine_sync: 'Machine update', payslips: 'Payslip', policy_settings: 'Company settings', attendance_adjustments: 'Attendance correction',
  requests: 'Leave / request', payroll_adjustments: 'Monthly pay items', payroll_runs: 'Payroll month', sites: 'Location',
};
const entityWord = (e?: string) => (e ? ENTITY_WORDS[e] ?? e.replace(/_/g, ' ') : '');
const show = (v: unknown) => (v === null || v === undefined || v === '' ? '—' : String(v));
const when = (iso: string) => new Date(iso).toLocaleString('en-IN', { timeZone: 'Asia/Kolkata', day: '2-digit', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit', second: '2-digit' });
const PAGE_SIZE = 50;
const duration = (a: string, b?: string | null) => {
  const mins = Math.max(0, Math.round((new Date(b ?? a).getTime() - new Date(a).getTime()) / 60000));
  return mins < 60 ? `${mins} min` : `${Math.floor(mins / 60)} h ${mins % 60} min`;
};

export const AuditLog: React.FC<ActivityLogProps> = ({ sources, activeSourceId, onSelectSource, onOpenSync }) => {
  const { isSuperAdmin } = useAuth();
  const [params, setParams] = useSearchParams();
  // Everything that happened, in one place. Only the Super Admin sees who-changed-what; the attendance lists are for admins too.
  const allowed: LogTab[] = isSuperAdmin ? ['sessions', 'changes', 'machine', 'manual'] : ['machine', 'manual'];
  const wanted = params.get('tab') as LogTab | null;
  const topTab: LogTab = wanted && allowed.includes(wanted) ? wanted : allowed[0];
  const setTopTab = (t: LogTab) => setParams({ tab: t }, { replace: true });
  const [rows, setRows] = useState<AuditRow[]>([]);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(1);
  const [meta, setMeta] = useState<AuditMeta>({ entities: [], actors: [] });
  const [search, setSearch] = useState('');
  const [actor, setActor] = useState('');
  const [entity, setEntity] = useState('');
  const [action, setAction] = useState('');
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const [open, setOpen] = useState<Set<string>>(new Set());
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // "By sign-in" shows one row per login-to-logout; "All changes" is the detailed list (optionally for one sign-in).
  const view: 'changes' | 'sessions' = topTab === 'changes' ? 'changes' : 'sessions';
  const setView = (v: 'changes' | 'sessions') => setTopTab(v);
  const [sessions, setSessions] = useState<AuditSession[]>([]);
  const [sessionTotal, setSessionTotal] = useState(0);
  const [sessionPage, setSessionPage] = useState(1);
  const [onlySession, setOnlySession] = useState<AuditSession | null>(null);

  const loadSessions = useCallback(async (p = 1) => {
    setLoading(true); setError(null);
    try {
      const r = await api.getAuditSessions({ page: p, pageSize: 30, actor: actor || undefined, from: from ? `${from}T00:00:00+05:30` : undefined, to: to ? `${to}T23:59:59.999+05:30` : undefined });
      setSessions(r.rows); setSessionTotal(r.total); setSessionPage(p);
    } catch (e) { setError(errorMessage(e)); } finally { setLoading(false); }
  }, [actor, from, to]);

  const query = useCallback((p: number, size = PAGE_SIZE) => ({
    page: p, pageSize: size, search: search || undefined, actor: actor || undefined, entity: entity || undefined, action: action || undefined, session: onlySession?.sessionId,
    // IST day boundaries
    from: from ? `${from}T00:00:00+05:30` : undefined, to: to ? `${to}T23:59:59.999+05:30` : undefined,
  }), [search, actor, entity, action, from, to, onlySession]);

  const load = useCallback(async (p = 1) => {
    setLoading(true); setError(null);
    try {
      const r = await api.getAuditLog(query(p));
      setRows(r.rows); setTotal(r.total); setPage(p);
    } catch (e) { setError(errorMessage(e)); } finally { setLoading(false); }
  }, [query]);

  useEffect(() => { if (topTab === 'changes') void load(1); }, [load, topTab]);
  useEffect(() => { if (topTab === 'sessions') void loadSessions(1); }, [loadSessions, topTab]);
  useEffect(() => { if (isSuperAdmin) api.getAuditMeta().then(setMeta).catch(() => undefined); }, [isSuperAdmin]);

  const toggle = (id: string) => setOpen((s) => { const n = new Set(s); n.has(id) ? n.delete(id) : n.add(id); return n; });

  const exportCsv = async () => {
    const r = await api.getAuditLog(query(1, 200));
    const esc = (v: unknown) => `"${String(v ?? '').replace(/"/g, '""')}"`;
    const lines = ['When,Who,Role,What,Record,Field,Old value,New value'];
    for (const row of r.rows) {
      const base = [when(row.at), row.actorName ?? row.actorEmail ?? '', ROLE_WORDS[row.actorRole ?? ''] ?? '', ACTION_WORDS[row.action]?.label ?? row.action, `${entityWord(row.entity)} ${row.entityLabel ?? ''}`.trim()];
      if (row.changes.length) for (const c of row.changes) lines.push([...base, c.field, show(c.oldValue), show(c.newValue)].map(esc).join(','));
      else lines.push([...base, row.summary ?? '', '', ''].map(esc).join(','));
    }
    const url = URL.createObjectURL(new Blob([lines.join('\n')], { type: 'text/csv;charset=utf-8' }));
    const a = document.createElement('a'); a.href = url; a.download = 'activity-log.csv'; a.click(); URL.revokeObjectURL(url);
  };

  const pages = Math.max(1, Math.ceil(total / PAGE_SIZE));
  const field = 'rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs focus:border-[#1184b0] focus:outline-none';

  const TAB_WORDS: Record<LogTab, string> = {
    sessions: 'By sign-in', changes: 'All changes', machine: 'Machine updates', manual: 'Manual attendance changes',
  };
  const showAuditTools = topTab === 'sessions' || topTab === 'changes';

  const header = (
    <div className="flex flex-wrap items-center justify-between gap-3">
      <div className="flex items-center gap-3">
        <div className="rounded-xl bg-[#011638] p-2.5 text-white"><ClipboardList className="h-5 w-5" /></div>
        <div>
          <h1 className="font-heading text-xl font-extrabold text-slate-900">Activity Log</h1>
          <p className="text-xs text-slate-500">Everything in one place: who signed in and what they changed, what the machines delivered, and what people changed by hand. Nobody can edit this log.</p>
        </div>
      </div>
      {showAuditTools && (
        <div className="flex gap-2">
          <button type="button" onClick={() => void exportCsv()} className="flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"><Download className="h-3.5 w-3.5" /> Download (latest 200)</button>
          <button type="button" onClick={() => void (topTab === 'sessions' ? loadSessions(sessionPage) : load(page))} className="flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"><RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} /> Refresh</button>
        </div>
      )}
    </div>
  );

  const tabStrip = (
    <div className="flex flex-wrap gap-1 rounded-2xl bg-slate-100 p-1 text-xs font-semibold w-fit" role="tablist">
      {allowed.map((id) => (
        <button key={id} type="button" role="tab" aria-selected={topTab === id} onClick={() => { setTopTab(id); if (id === 'sessions') setOnlySession(null); }}
          className={`rounded-xl px-4 py-2 transition ${topTab === id ? 'bg-white text-[#1184b0] shadow-xs' : 'text-slate-600 hover:text-slate-900'}`}>{TAB_WORDS[id]}</button>
      ))}
    </div>
  );

  // The two attendance lists live in the same log, as their own tabs.
  if (topTab === 'machine' || topTab === 'manual') {
    return (
      <div className="space-y-5">
        {header}
        {tabStrip}
        {topTab === 'machine'
          ? <SyncHistory sources={sources} activeSourceId={activeSourceId} onSelectSource={onSelectSource} onOpenSync={onOpenSync} />
          : <ManualChanges />}
      </div>
    );
  }

  return (
    <div className="space-y-5">
      {header}
      {tabStrip}

      {view === 'changes' && onlySession && (
        <div className="flex flex-wrap items-center gap-2 rounded-xl border border-sky-200 bg-sky-50 px-3 py-2 text-xs text-sky-900">
          <span>Showing one sign-in: <strong>{onlySession.actorName || onlySession.actorEmail}</strong>, {when(onlySession.startedAt)}{onlySession.signedOutAt ? ` to ${when(onlySession.signedOutAt)}` : ' (no sign-out recorded)'}</span>
          <button type="button" onClick={() => setOnlySession(null)} className="ml-auto rounded-lg border border-sky-300 bg-white px-2.5 py-1 font-semibold">Show everything</button>
        </div>
      )}

      <div className="flex flex-wrap items-end gap-2 rounded-2xl border border-slate-200 bg-white p-3">
        {view === 'changes' && <label className="relative">
          <Search className="pointer-events-none absolute left-2.5 top-2.5 h-3.5 w-3.5 text-slate-400" />
          <input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search name, employee, field…" aria-label="Search" className={`${field} w-56 pl-8`} />
        </label>}
        <select value={actor} onChange={(e) => setActor(e.target.value)} aria-label="Person" className={field}>
          <option value="">Everyone</option>
          {meta.actors.map((a) => <option key={a.id} value={a.id}>{a.name || a.email} ({ROLE_WORDS[a.role ?? ''] ?? a.role})</option>)}
        </select>
        {view === 'changes' && <select value={entity} onChange={(e) => setEntity(e.target.value)} aria-label="Record type" className={field}>
          <option value="">All records</option>
          {meta.entities.map((e) => <option key={e} value={e}>{entityWord(e)}</option>)}
        </select>}
        {view === 'changes' && <select value={action} onChange={(e) => setAction(e.target.value)} aria-label="What happened" className={field}>
          <option value="">Everything</option>
          {(Object.keys(ACTION_WORDS) as AuditAction[]).map((a) => <option key={a} value={a}>{ACTION_WORDS[a].label}</option>)}
        </select>}
        <label className="flex items-center gap-1 text-[11px] text-slate-500">From <input type="date" value={from} onChange={(e) => setFrom(e.target.value)} className={field} /></label>
        <label className="flex items-center gap-1 text-[11px] text-slate-500">To <input type="date" value={to} onChange={(e) => setTo(e.target.value)} className={field} /></label>
      </div>

      {error && <div role="alert" className="rounded-xl border border-rose-200 bg-rose-50 p-3 text-xs font-semibold text-rose-700">{error}</div>}

      {view === 'sessions' && (
        <div className="overflow-x-auto rounded-2xl border border-slate-200 bg-white">
          <table className="w-full min-w-[820px] text-left text-xs">
            <thead className="bg-slate-50 text-[11px] uppercase tracking-wide text-slate-500">
              <tr><th className="px-3 py-2">Who</th><th className="px-3 py-2">Signed in (IST)</th><th className="px-3 py-2">Signed out</th><th className="px-3 py-2">Time in</th><th className="px-3 py-2 text-center">Added</th><th className="px-3 py-2 text-center">Changed</th><th className="px-3 py-2 text-center">Deleted</th><th className="px-3 py-2" /></tr>
            </thead>
            <tbody>
              {sessions.length === 0 && !loading && <tr><td colSpan={8} className="px-3 py-10 text-center text-slate-400">No sign-ins recorded for these filters yet.</td></tr>}
              {sessions.map((s) => (
                <tr key={s.sessionId} className="border-t border-slate-100 align-top hover:bg-slate-50/60">
                  <td className="px-3 py-2"><div className="font-semibold text-slate-800">{s.actorName || s.actorEmail || 'Unknown'}</div><div className="text-[10px] text-slate-400">{ROLE_WORDS[s.actorRole ?? ''] ?? s.actorRole ?? ''}{s.ip ? ` · ${s.ip}` : ''}</div></td>
                  <td className="whitespace-nowrap px-3 py-2 text-slate-600">{when(s.startedAt)}</td>
                  <td className="whitespace-nowrap px-3 py-2">{s.signedOutAt ? <span className="text-slate-600">{when(s.signedOutAt)}</span> : <span className="rounded-full border border-amber-200 bg-amber-50 px-2 py-0.5 text-[10px] font-bold text-amber-700" title="Closed the tab, or the session expired, without pressing Sign out">No sign-out</span>}</td>
                  <td className="whitespace-nowrap px-3 py-2 text-slate-600">{duration(s.startedAt, s.signedOutAt ?? s.lastActivityAt)}</td>
                  <td className="px-3 py-2 text-center font-semibold text-emerald-700">{s.created}</td>
                  <td className="px-3 py-2 text-center font-semibold text-sky-700">{s.updated}</td>
                  <td className="px-3 py-2 text-center font-semibold text-rose-700">{s.deleted}</td>
                  <td className="px-3 py-2 text-right"><button type="button" onClick={() => { setOnlySession(s); setView('changes'); }} className="rounded-lg border border-slate-200 bg-white px-2.5 py-1 font-semibold text-[#1184b0] hover:bg-sky-50">See what they did</button></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {view === 'sessions' && (
        <div className="flex items-center justify-between text-xs text-slate-500">
          <span>{sessionTotal} sign-in{sessionTotal === 1 ? '' : 's'}</span>
          <div className="flex items-center gap-2">
            <button type="button" disabled={sessionPage <= 1 || loading} onClick={() => void loadSessions(sessionPage - 1)} className="rounded-lg border border-slate-200 bg-white px-3 py-1 disabled:opacity-40">Previous</button>
            <span>Page {sessionPage} of {Math.max(1, Math.ceil(sessionTotal / 30))}</span>
            <button type="button" disabled={sessionPage >= Math.ceil(sessionTotal / 30) || loading} onClick={() => void loadSessions(sessionPage + 1)} className="rounded-lg border border-slate-200 bg-white px-3 py-1 disabled:opacity-40">Next</button>
          </div>
        </div>
      )}

      {view === 'changes' && <>
      <div className="overflow-x-auto rounded-2xl border border-slate-200 bg-white">
        <table className="w-full min-w-[820px] text-left text-xs">
          <thead className="bg-slate-50 text-[11px] uppercase tracking-wide text-slate-500">
            <tr><th className="w-8 px-3 py-2" /><th className="px-3 py-2">When (IST)</th><th className="px-3 py-2">Who</th><th className="px-3 py-2">What</th><th className="px-3 py-2">Record</th><th className="px-3 py-2">Change</th></tr>
          </thead>
          <tbody>
            {rows.length === 0 && !loading && <tr><td colSpan={6} className="px-3 py-10 text-center text-slate-400">Nothing recorded for these filters.</td></tr>}
            {rows.map((r) => {
              const a = ACTION_WORDS[r.action] ?? { label: r.action, cls: 'bg-slate-50 text-slate-600 border-slate-200' };
              const expandable = r.changes.length > 0;
              const isOpen = open.has(r.id);
              return (
                <React.Fragment key={r.id}>
                  <tr className="border-t border-slate-100 align-top hover:bg-slate-50/60">
                    <td className="px-3 py-2">{expandable && <button type="button" onClick={() => toggle(r.id)} aria-label={isOpen ? 'Hide details' : 'Show details'}>{isOpen ? <ChevronDown className="h-3.5 w-3.5" /> : <ChevronRight className="h-3.5 w-3.5" />}</button>}</td>
                    <td className="whitespace-nowrap px-3 py-2 text-slate-600">{when(r.at)}</td>
                    <td className="px-3 py-2"><div className="font-semibold text-slate-800">{r.actorName || r.actorEmail || 'Unknown'}</div><div className="text-[10px] text-slate-400">{ROLE_WORDS[r.actorRole ?? ''] ?? r.actorRole ?? ''}{r.ip ? ` · ${r.ip}` : ''}</div></td>
                    <td className="px-3 py-2"><span className={`rounded-full border px-2 py-0.5 text-[10px] font-bold ${a.cls}`}>{a.label}</span></td>
                    <td className="px-3 py-2 text-slate-700">{entityWord(r.entity)}{r.entityLabel ? <span className="font-semibold"> · {r.entityLabel}</span> : null}</td>
                    <td className="px-3 py-2 text-slate-600">
                      {r.changes.length === 0 ? (r.summary ?? '')
                        : r.changes.length === 1 && r.action === 'UPDATE' ? <><span className="font-semibold">{r.changes[0].field}</span>: <span className="text-rose-600 line-through">{show(r.changes[0].oldValue)}</span> → <span className="font-semibold text-emerald-700">{show(r.changes[0].newValue)}</span></>
                        : `${r.changes.length} field${r.changes.length > 1 ? 's' : ''}`}
                    </td>
                  </tr>
                  {isOpen && (
                    <tr className="bg-slate-50/70"><td /><td colSpan={5} className="px-3 pb-3">
                      <table className="w-full max-w-3xl text-[11px]">
                        <thead className="text-slate-400"><tr><th className="py-1 text-left">Field</th><th className="py-1 text-left">Old value</th><th className="py-1 text-left">New value</th></tr></thead>
                        <tbody>{r.changes.map((c) => (
                          <tr key={c.field} className="border-t border-slate-200/70"><td className="py-1 pr-3 font-mono text-slate-700">{c.field}</td><td className="py-1 pr-3 break-all text-rose-600">{show(c.oldValue)}</td><td className="py-1 break-all text-emerald-700">{show(c.newValue)}</td></tr>
                        ))}</tbody>
                      </table>
                    </td></tr>
                  )}
                </React.Fragment>
              );
            })}
          </tbody>
        </table>
      </div>

      <div className="flex items-center justify-between text-xs text-slate-500">
        <span>{total} entr{total === 1 ? 'y' : 'ies'}</span>
        <div className="flex items-center gap-2">
          <button type="button" disabled={page <= 1 || loading} onClick={() => void load(page - 1)} className="rounded-lg border border-slate-200 bg-white px-3 py-1 disabled:opacity-40">Previous</button>
          <span>Page {page} of {pages}</span>
          <button type="button" disabled={page >= pages || loading} onClick={() => void load(page + 1)} className="rounded-lg border border-slate-200 bg-white px-3 py-1 disabled:opacity-40">Next</button>
        </div>
      </div>
      </>}
    </div>
  );
};
