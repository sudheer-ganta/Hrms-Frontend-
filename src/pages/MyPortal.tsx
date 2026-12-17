import { AttendanceCheckBanner } from '../components/common/AttendanceCheckBanner';
import React, { useState, useEffect, useCallback, useMemo, useRef } from 'react';
import {
  Calendar as CalendarIcon, Clock, Download, FileText, Plus, Search, Send, Building2, DollarSign, CheckCircle2, CalendarCheck2, AlertCircle, X, ChevronLeft, ChevronRight,
} from 'lucide-react';
import { useSearchParams } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import { api } from '../services/api';
import { useDataVersion } from '../services/dataSync';
import { errorMessage } from '../lib/apiError';
import { addMonths, formatBusinessDate, formatBusinessDay, istMonth, istToday, monthLabel, monthOptions } from '../lib/businessDate';
import { formatMinutes, metaFor } from '../lib/attendanceDisplay';
import { inr } from '../lib/utils';
import { AttendanceCalendar } from '../components/attendance/AttendanceCalendar';
import { DayAdjustmentModal } from '../components/attendance/DayAdjustmentModal';
import { TimeInput12 } from '../components/TimeInput12';
import { PayslipModal } from '../components/payroll/PayslipModal';
import type {
  AttendanceDay, AttendanceRegularizationRequest, EmployeePayrollSummary, EmployeeProfile, LeaveBalance, LeaveType, RequestType,
} from '../types';

const LEAVE_LABELS: Record<LeaveType, string> = {
  CASUAL_LEAVE: 'Leave', SICK_LEAVE: 'Sick Leave (SL)', EARNED_LEAVE: 'Earned Leave (EL)', COMP_OFF: 'Comp Off', UNPAID_LEAVE: 'Unpaid Leave (LWP)',
};
const REQUEST_LABELS: Record<RequestType, string> = {
  LEAVE: 'Leave', MISSED_PUNCH: 'Forgot to punch', WORK_FROM_HOME: 'Work From Home', ON_DUTY: 'On Duty',
};
const STATUS_STYLE: Record<AttendanceRegularizationRequest['status'], string> = {
  PENDING: 'bg-amber-100 text-amber-800 border-amber-200',
  APPROVED: 'bg-sky-100 text-sky-800 border-sky-200',
  APPLIED: 'bg-emerald-100 text-emerald-800 border-emerald-200',
  REJECTED: 'bg-rose-100 text-rose-800 border-rose-200',
  CANCELLED: 'bg-slate-100 text-slate-600 border-slate-200',
  REVOKED: 'bg-slate-100 text-slate-600 border-slate-200',
};
const STATUS_TEXT: Record<AttendanceRegularizationRequest['status'], string> = {
  PENDING: 'Awaiting approval', APPROVED: 'Approved', APPLIED: 'Approved', REJECTED: 'Rejected', CANCELLED: 'Cancelled', REVOKED: 'Revoked',
};

const inputCls = 'w-full bg-slate-50 border border-slate-200 rounded-xl px-3 py-2 text-slate-800 focus:outline-none';

export const MyPortal: React.FC = () => {
  const { user, isSuperAdmin, isEmployee } = useAuth();
  const currentMonth = istMonth();
  const today = istToday();
  const [month, setMonth] = useState(currentMonth);
  const monthChoices = useMemo(() => monthOptions(24, currentMonth), [currentMonth]);

  const [allEmployees, setAllEmployees] = useState<EmployeeProfile[]>([]);
  const [selectedEmpCode, setSelectedEmpCode] = useState<string>(() => (isEmployee && user?.empCode ? user.empCode : ''));
  const [searchTerm, setSearchTerm] = useState('');
  const [departmentFilter, setDepartmentFilter] = useState('ALL');

  const [profile, setProfile] = useState<EmployeeProfile | null>(null);
  const [payroll, setPayroll] = useState<EmployeePayrollSummary | null>(null);
  const [days, setDays] = useState<AttendanceDay[]>([]);
  const [todayDay, setTodayDay] = useState<AttendanceDay | null>(null);
  const [requests, setRequests] = useState<AttendanceRegularizationRequest[]>([]);
  const [balance, setBalance] = useState<LeaveBalance | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [isLoading, setIsLoading] = useState(true);

  const [activeTab, setActiveTab] = useState<'attendance' | 'requests' | 'salary'>('attendance');
  const [isPayslipOpen, setIsPayslipOpen] = useState(false);
  const [dayModal, setDayModal] = useState<AttendanceDay | null>(null);
  const [notice, setNotice] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  // Request modals
  const [modal, setModal] = useState<null | 'leave' | 'other'>(null);
  const [modalError, setModalError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [form, setForm] = useState({ requestType: 'LEAVE' as RequestType, leaveType: 'CASUAL_LEAVE' as LeaveType, date: '', endDate: '', halfDay: false, inTime: '', outTime: '', reason: '' });

  useEffect(() => {
    if (isEmployee && user?.empCode) setSelectedEmpCode(user.empCode);
  }, [isEmployee, user?.empCode]);

  // For "Forgot to punch": look up what is already recorded on the chosen date, so only the missing time is asked.
  const [punchLookup, setPunchLookup] = useState<{ date: string; firstIn: string | null; lastOut: string | null } | null>(null);
  useEffect(() => {
    if (modal !== 'other' || form.requestType !== 'MISSED_PUNCH' || !form.date || !selectedEmpCode) { setPunchLookup(null); return; }
    let cancelled = false;
    const date = form.date;
    setPunchLookup(null);
    api.getAttendanceCalendar(date.slice(0, 7), selectedEmpCode)
      .then((cal) => {
        if (cancelled) return;
        const d = cal.days.find((x) => x.businessDate === date);
        setPunchLookup({ date, firstIn: d?.firstIn || null, lastOut: d?.lastOut || null });
      })
      .catch(() => { if (!cancelled) setPunchLookup({ date, firstIn: null, lastOut: null }); });
    return () => { cancelled = true; };
  }, [modal, form.requestType, form.date, selectedEmpCode]);
  const lookupReady = punchLookup?.date === form.date;
  const hasIn = !!punchLookup?.firstIn, hasOut = !!punchLookup?.lastOut;
  const askIn = !lookupReady || !hasIn || hasOut;   // missing in, or both present (correction), or still loading
  const askOut = !lookupReady || !hasOut || hasIn;
  const needIn = !lookupReady || !hasIn;
  const needOut = !lookupReady || !hasOut;

  // Admins pick an employee from the roster the server returns (no hard-coded default employee).
  useEffect(() => {
    if (isEmployee) return;
    api.getAllEmployees().then((emps) => {
      setAllEmployees(emps);
      setSelectedEmpCode((cur) => cur || emps[0]?.empCode || '');
    }).catch((e) => setLoadError(errorMessage(e)));
  }, [isEmployee]);

  // Only the newest load may write state, so quickly flipping months or staff never shows an older response.
  const loadSeq = useRef(0);
  const load = useCallback(async (empCode: string) => {
    if (!empCode) { setIsLoading(false); return; }
    const seq = ++loadSeq.current;
    setIsLoading(true);
    setLoadError(null);
    const settle = async <T,>(p: Promise<T>): Promise<T | null> => p.catch((e) => { if (seq === loadSeq.current) setLoadError(errorMessage(e)); return null; });
    // "Today" always comes from the current month, even while an earlier month is on screen.
    const [prof, pay, cal, reqs, bal, nowCal] = await Promise.all([
      settle(api.getEmployeeProfile(empCode)),
      settle(api.getEmployeePayroll(empCode, month)),
      settle(api.getAttendanceCalendar(month, empCode)),
      settle(api.getRequests({ empCode })),
      settle(api.getLeaveBalance(empCode, Number(month.slice(0, 4)))),
      month === currentMonth ? Promise.resolve(null) : settle(api.getAttendanceCalendar(currentMonth, empCode)),
    ]);
    if (seq !== loadSeq.current) return;
    setProfile(prof);
    setPayroll(pay);
    setDays(cal?.days ?? []);
    setTodayDay((month === currentMonth ? cal : nowCal)?.days.find((d) => d.businessDate === today) ?? null);
    setRequests(reqs ?? []);
    setBalance(bal);
    setIsLoading(false);
  }, [month, currentMonth, today]);

  const dataVersion = useDataVersion();
  useEffect(() => { void load(selectedEmpCode); }, [selectedEmpCode, dataVersion, load]);

  // Admin: set how many paid leave days are left (shown in the "Leave & attendance summary" panel).
  const [editLeave, setEditLeave] = useState<string | null>(null);
  const [savingLeave, setSavingLeave] = useState(false);
  useEffect(() => { setEditLeave(null); }, [selectedEmpCode, month]);
  const saveLeave = async () => {
    const value = Number(editLeave);
    if (editLeave === null || editLeave.trim() === '' || !Number.isFinite(value) || value < 0 || Math.round(value * 2) !== value * 2) {
      setNotice({ type: 'error', text: 'Enter paid leave left as a number in steps of half a day, for example 7 or 7.5.' });
      return;
    }
    setSavingLeave(true);
    try {
      await api.setLeaveBalance(selectedEmpCode, Number(month.slice(0, 4)), value);
      setEditLeave(null);
      setNotice({ type: 'success', text: 'Paid leave left updated.' });
      setTimeout(() => setNotice(null), 5000);
      await load(selectedEmpCode);
    } catch (err) {
      setNotice({ type: 'error', text: errorMessage(err, 'Could not update the paid leave.') });
    } finally {
      setSavingLeave(false);
    }
  };

  const openModal = (kind: 'leave' | 'other') => {
    setModalError(null);
    setForm((f) => ({ ...f, requestType: kind === 'leave' ? 'LEAVE' : 'MISSED_PUNCH', date: '', endDate: '', halfDay: false, reason: '' }));
    setModal(kind);
  };

  // The sidebar's "Leave & Requests" block opens this page with ?action=leave or ?action=other; open that form, then clear the flag.
  const [searchParams, setSearchParams] = useSearchParams();
  const requestedAction = searchParams.get('action');
  useEffect(() => {
    if (requestedAction !== 'leave' && requestedAction !== 'other') return;
    if (!selectedEmpCode) return; // wait until the employee is known
    setActiveTab('requests');
    openModal(requestedAction);
    setSearchParams({}, { replace: true });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [requestedAction, selectedEmpCode]);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    setModalError(null);
    try {
      const created = await api.createRequest({
        autoUnpaid: form.requestType === 'LEAVE' && form.leaveType !== 'UNPAID_LEAVE' ? true : undefined,
        empCode: selectedEmpCode,
        requestType: form.requestType,
        date: form.date,
        endDate: form.endDate && form.endDate !== form.date ? form.endDate : undefined,
        halfDay: form.requestType === 'LEAVE' && form.halfDay ? true : undefined,
        leaveType: form.requestType === 'LEAVE' ? form.leaveType : undefined,
        inTime: (form.requestType === 'MISSED_PUNCH' ? askIn : form.requestType !== 'LEAVE') && form.inTime ? form.inTime : undefined,
        outTime: (form.requestType === 'MISSED_PUNCH' ? askOut : form.requestType !== 'LEAVE') && form.outTime ? form.outTime : undefined,
        reason: form.reason.trim(),
      });
      setModal(null);
      const split = created.autoUnpaid;
      const splitText = !split ? '' : split.paidDays > 0
        ? ` Your paid leave was not enough, so ${split.paidDays} day(s) are paid leave and ${split.unpaidDays} day(s) were made unpaid leave (no pay).`
        : ` You have no paid leave left, so ${split.unpaidDays} day(s) were made unpaid leave (no pay).`;
      setNotice({ type: 'success', text: `Request submitted. It is pending approval; your attendance and leave balance change only after it is approved.${splitText}` });
      setTimeout(() => setNotice(null), split ? 12000 : 6000);
      await load(selectedEmpCode);
    } catch (err) {
      setModalError(errorMessage(err, 'Could not submit the request.'));
    } finally {
      setSubmitting(false);
    }
  };

  const cancelRequest = async (id: string) => {
    try {
      await api.cancelRequest(id);
      await load(selectedEmpCode);
    } catch (err) {
      setNotice({ type: 'error', text: errorMessage(err, 'Could not cancel the request.') });
    }
  };

  const filteredEmployees = allEmployees.filter((emp) => {
    const q = searchTerm.trim().toLowerCase();
    const matchesSearch = !q || emp.name.toLowerCase().includes(q) || emp.empCode.toLowerCase().includes(q) || (emp.department ?? '').toLowerCase().includes(q);
    return matchesSearch && (departmentFilter === 'ALL' || emp.department === departmentFilter);
  });
  // Typing in the search box (or changing department) jumps to the first match, so the page follows what was typed.
  useEffect(() => {
    if (isEmployee || filteredEmployees.length === 0) return;
    if (!filteredEmployees.some((e) => e.empCode === selectedEmpCode)) setSelectedEmpCode(filteredEmployees[0].empCode);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [searchTerm, departmentFilter, allEmployees]);
  const departments = Array.from(new Set(allEmployees.map((e) => e.department).filter(Boolean))) as string[];

  // Pending leave (any type) that falls in a year other than the one on screen, as [year, days] pairs.
  const otherYearPending = useMemo(() => {
    const shownYear = month.slice(0, 4);
    const byYear = new Map<string, number>();
    for (const r of requests) {
      if (r.requestType !== 'LEAVE' || r.status !== 'PENDING') continue;
      const y = String(r.leaveYear ?? r.date.slice(0, 4));
      if (y === shownYear) continue;
      byYear.set(y, (byYear.get(y) ?? 0) + (r.days ?? 1));
    }
    return Array.from(byYear.entries()).sort(([a], [b]) => a.localeCompare(b));
  }, [requests, month]);

  const isPastMonth = month !== currentMonth;
  const initials = (profile?.name || 'User').split(' ').filter(Boolean).slice(0, 2).map((n) => n[0]).join('').toUpperCase() || 'EM';
  const recorded = days.filter((d) => d.status !== null && (d.firstIn || d.lastOut || d.manualOverride || d.status === 'HOLIDAY' || d.status === 'WEEKLY_OFF' || d.status === 'ABSENT')).reverse();
  const hasSalary = !!payroll && payroll.monthlyCtc > 0;

  if (!selectedEmpCode && !isLoading && !isEmployee) {
    return <div className="p-8 text-center text-sm text-slate-500">{loadError ?? 'No employees yet. Update attendance from the machines or add an employee first.'}</div>;
  }

  return (
    <div className="space-y-5 sm:space-y-6 animate-in fade-in duration-300 w-full">
      {!isEmployee ? (
        <div className="bg-gradient-to-r from-[#011638] via-[#093554] to-[#1184b0] rounded-3xl p-6 sm:p-7 text-white shadow-xl shadow-[#011638]/20 relative overflow-hidden">
          <div className="relative z-10 flex flex-col gap-5">
            <div>
              <span className="text-[10px] uppercase font-bold tracking-wider px-2 py-0.5 rounded-full bg-sky-400/20 text-sky-200 border border-sky-400/30">
                {isSuperAdmin ? 'Super Admin Mode' : 'Founder Mode'}
              </span>
              <h1 className="text-xl sm:text-2xl font-bold tracking-tight text-white font-heading mt-2">Employee Details: {profile?.name ?? selectedEmpCode}</h1>
              <p className="text-xs text-sky-100/80 font-medium mt-0.5">Attendance, leave balance, overtime and salary breakdown for any staff member.</p>
            </div>
            <div className="bg-white/95 rounded-2xl p-3 border border-white/20 shadow-lg flex flex-col md:flex-row items-center gap-2.5 text-slate-800">
              <div className="relative flex-1 w-full">
                <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                <input
                  type="text" placeholder="Search staff name, code or department..." value={searchTerm} onChange={(e) => setSearchTerm(e.target.value)}
                  className="w-full bg-slate-50 border border-slate-200 text-slate-900 text-xs rounded-xl pl-10 pr-4 py-2.5 focus:outline-none font-medium"
                />
              </div>
              {departments.length > 0 && (
                <select value={departmentFilter} onChange={(e) => setDepartmentFilter(e.target.value)} className="bg-slate-50 border border-slate-200 text-xs font-semibold rounded-xl px-3 py-2.5 w-full md:w-auto">
                  <option value="ALL">All Departments</option>
                  {departments.map((d) => (<option key={d} value={d}>{d}</option>))}
                </select>
              )}
              <select value={selectedEmpCode} onChange={(e) => setSelectedEmpCode(e.target.value)} className="bg-gradient-to-r from-[#011638] to-[#1184b0] text-white font-bold text-xs rounded-xl px-3.5 py-2.5 w-full md:w-auto">
                {filteredEmployees.length === 0 && <option value="">No staff match</option>}
                {filteredEmployees.map((emp) => (<option key={emp.empCode} value={emp.empCode} className="bg-slate-900 text-white">#{emp.empCode}: {emp.name}{emp.department ? ` (${emp.department})` : ''}</option>))}
              </select>
            </div>
          </div>
        </div>
      ) : null}

      {notice && (
        <div className={`p-3.5 border rounded-xl text-xs font-semibold flex items-center gap-2 ${notice.type === 'success' ? 'bg-emerald-50 border-emerald-200 text-emerald-800' : 'bg-rose-50 border-rose-200 text-rose-800'}`}>
          {notice.type === 'success' ? <CheckCircle2 className="w-4 h-4 shrink-0" /> : <AlertCircle className="w-4 h-4 shrink-0" />}
          <span>{notice.text}</span>
        </div>
      )}
      {loadError && !isLoading && <div className="p-3.5 bg-rose-50 border border-rose-200 rounded-xl text-rose-800 text-xs font-semibold">{loadError}</div>}

      {isEmployee && <AttendanceCheckBanner />}
      {isEmployee ? null : (
        <div className="bg-white rounded-2xl border border-slate-200/80 p-5 shadow-xs flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="flex items-center gap-3.5">
            <div className="w-10 h-10 rounded-xl bg-sky-50 border border-sky-100 flex items-center justify-center text-[#1184b0] shrink-0"><Clock className="w-5 h-5" /></div>
            <div>
              <div className="flex items-center gap-2">
                <span className="text-xs font-bold text-slate-800">Today ({formatBusinessDate(today)})</span>
                <span className={`text-[10px] font-bold px-2 py-0.5 rounded-full border ${metaFor(todayDay?.status).badge}`}>{todayDay?.inProgress ? 'Checked in' : todayDay?.statusLabel || '—'}</span>
              </div>
              <p className="text-[11px] text-slate-500 font-medium mt-0.5">
                IN: <strong className="text-slate-800 font-mono">{todayDay?.firstIn ?? '--:--'}</strong> • OUT: <strong className="text-slate-800 font-mono">{todayDay?.lastOut ?? '--:--'}</strong> • Worked: <strong className="text-slate-800">{formatMinutes(todayDay?.workMinutes)} hrs</strong>
              </p>
            </div>
          </div>
          <div className="text-xs text-slate-500 flex items-center gap-2 bg-slate-50 px-3 py-2 rounded-xl border border-slate-200 shrink-0">
            <Building2 className="w-3.5 h-3.5 text-[#1184b0]" /><span>Unit: <strong className="text-slate-800">{todayDay?.siteName ?? profile?.location ?? '—'}</strong></span>
          </div>
        </div>
      )}

      <div className="flex flex-wrap items-center gap-2 bg-slate-100 p-1 rounded-2xl text-xs font-semibold">
        {([['attendance', CalendarCheck2, `My Attendance (${recorded.length})`], ['requests', Send, `Requests (${requests.length})`], ['salary', DollarSign, 'Salary Breakup (Annexure K)']] as const).filter(([key]) => !(isEmployee && key === 'salary')).map(([key, Icon, label]) => (
          <button key={key} type="button" onClick={() => setActiveTab(key)} className={`flex-1 py-2.5 rounded-xl transition flex items-center justify-center gap-2 ${activeTab === key ? 'bg-white text-[#1184b0] shadow-xs font-bold' : 'text-slate-600 hover:text-slate-900'}`}>
            <Icon className="w-4 h-4" /><span>{label}</span>
          </button>
        ))}
      </div>

      <div className="flex flex-wrap items-center justify-between gap-3 bg-white rounded-2xl border border-slate-200/80 px-4 py-3 shadow-xs">
        <div className="flex items-center gap-2 text-xs font-bold text-slate-800">
          <CalendarIcon className="w-4 h-4 text-[#1184b0]" />
          <span>Viewing {monthLabel(month)}</span>
          {isPastMonth && <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-amber-50 text-amber-700 border border-amber-200">Past month</span>}
        </div>
        <div className="flex items-center gap-1.5">
          <button type="button" aria-label="Previous month" disabled={month <= monthChoices[monthChoices.length - 1]} onClick={() => setMonth((m) => addMonths(m, -1))} className="p-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 disabled:opacity-40 disabled:cursor-not-allowed"><ChevronLeft className="w-4 h-4" /></button>
          <select aria-label="Month" value={month} onChange={(e) => setMonth(e.target.value)} className="bg-slate-50 border border-slate-200 text-xs font-semibold rounded-xl px-3 py-2">
            {monthChoices.map((m) => (<option key={m} value={m}>{monthLabel(m)}</option>))}
          </select>
          <button type="button" aria-label="Next month" disabled={!isPastMonth} onClick={() => setMonth((m) => addMonths(m, 1))} className="p-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 disabled:opacity-40 disabled:cursor-not-allowed"><ChevronRight className="w-4 h-4" /></button>
          {isPastMonth && <button type="button" onClick={() => setMonth(currentMonth)} className="px-3 py-2 text-xs font-bold rounded-xl bg-[#1184b0] hover:bg-[#0d6c92] text-white">This month</button>}
        </div>
      </div>

      {/* Overtime is shown only for people whose Overtime switch is on (Employees page). */}
      {((profile && profile.otEligible !== false) || !isEmployee) && (
      <div className={`grid grid-cols-2 sm:grid-cols-3 ${profile && profile.otEligible !== false ? 'lg:grid-cols-5' : 'lg:grid-cols-4'} gap-3.5`}>
        {profile && profile.otEligible !== false && (
        <div className="p-4 bg-white rounded-2xl border border-slate-200/80 shadow-xs">
          <span className="text-[10px] font-bold text-slate-400 uppercase tracking-wider block">Overtime</span>
          <span className="text-2xl font-heading font-extrabold text-violet-600 mt-1 block">{payroll ? `${payroll.totalOtHours}h` : '—'}</span>
          <span className="text-[10px] text-violet-600 font-semibold block mt-0.5">{payroll && payroll.otEarnings > 0 ? `+${inr(payroll.otEarnings)} earned` : '0 OT pay'}</span>
        </div>
        )}
        {/* Hidden for now when an employee is signed in; admins still see it. */}
        {!isEmployee && (
        <div className="p-4 bg-gradient-to-br from-[#011638] to-[#1184b0] text-white rounded-2xl shadow-md flex flex-col justify-between col-span-2 sm:col-span-1">
          <div>
            <span className="text-[10px] font-bold uppercase tracking-wider text-sky-200 block">{payroll?.isProvisional === false ? 'Net Pay' : 'Pay so far'}</span>
            <span className="text-2xl font-heading font-extrabold mt-1 block">{hasSalary ? inr(payroll!.netPayable) : '—'}</span>
            {payroll?.isProvisional && <span className="text-[10px] text-sky-200">Can still change until the month is locked</span>}
          </div>
          <button type="button" onClick={() => setIsPayslipOpen(true)} className="mt-2 py-1.5 px-3 bg-white/15 hover:bg-white/25 text-white rounded-xl text-[11px] font-semibold flex items-center justify-center gap-1.5 transition"><Download className="w-3.5 h-3.5" /><span>View Payslip</span></button>
        </div>
        )}
      </div>
      )}

      {!isEmployee && (
        <div className="bg-white rounded-2xl border border-slate-200/80 shadow-xs p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-3">
            <h2 className="text-sm font-heading font-bold text-slate-900 flex items-center gap-2"><CalendarCheck2 className="w-4 h-4 text-[#1184b0]" /> Leave & attendance summary</h2>
            <span className="text-[11px] text-slate-500 font-medium">Days for {monthLabel(month)}; leave for {month.slice(0, 4)}</span>
          </div>

          <div>
            <span className="text-[10px] font-bold text-slate-400 uppercase tracking-wider block mb-2">Leave ({month.slice(0, 4)})</span>
            <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-3">
              {([
                ['Paid leave total', balance?.entitled, balance ? (balance.quota ? `${balance.quota} new + ${balance.carriedOver} carried over` : 'Opening balance') : ''],
                ['Paid leave used', balance?.used, 'Approved'],
                ['Waiting approval', balance?.pending, 'Not deducted yet'],
                ['Unpaid leave taken', balance?.unpaid ?? 0, 'No pay for these days'],
              ] as const).map(([label, value, hint]) => (
                <div key={label} className="p-3 rounded-xl bg-slate-50 border border-slate-200/70">
                  <span className="text-[10px] font-bold text-slate-400 uppercase tracking-wider block">{label}</span>
                  <span className="text-xl font-heading font-extrabold text-slate-900 block mt-0.5">{value ?? '—'}</span>
                  <span className="text-[10px] text-slate-500">{hint}</span>
                </div>
              ))}
              <div className="p-3 rounded-xl bg-sky-50 border border-sky-200">
                <span className="text-[10px] font-bold text-sky-700 uppercase tracking-wider block">Paid leave left</span>
                {editLeave === null ? (
                  <>
                    <span className="text-xl font-heading font-extrabold text-sky-800 block mt-0.5">{balance?.available ?? '—'}</span>
                    <button type="button" disabled={!balance} onClick={() => setEditLeave(String(balance?.available ?? 0))} className="text-[11px] font-bold text-[#1184b0] hover:underline disabled:opacity-40">Change</button>
                  </>
                ) : (
                  <div className="mt-1 flex items-center gap-1.5">
                    <input
                      type="number" min={0} step={0.5} autoFocus value={editLeave} onChange={(e) => setEditLeave(e.target.value)}
                      onKeyDown={(e) => { if (e.key === 'Enter') void saveLeave(); if (e.key === 'Escape') setEditLeave(null); }}
                      aria-label="Paid leave days left" className="w-16 bg-white border border-sky-300 rounded-lg px-2 py-1 text-sm font-bold text-slate-900 focus:outline-none"
                    />
                    <button type="button" disabled={savingLeave} onClick={() => void saveLeave()} className="px-2 py-1 rounded-lg bg-[#1184b0] text-white text-[11px] font-bold disabled:opacity-50">Save</button>
                    <button type="button" onClick={() => setEditLeave(null)} className="px-1.5 py-1 text-[11px] font-semibold text-slate-500">Cancel</button>
                  </div>
                )}
              </div>
            </div>
          </div>

          {otherYearPending.length > 0 && (
            <p className="text-[11px] font-semibold text-amber-800 bg-amber-50 border border-amber-200 rounded-xl px-3 py-2">
              Also waiting for approval in other years: {otherYearPending.map(([y, d]) => `${d} day${d === 1 ? '' : 's'} in ${y}`).join(', ')}. Change the month to that year to see them.
            </p>
          )}

          <div>
            <span className="text-[10px] font-bold text-slate-400 uppercase tracking-wider block mb-2">Attendance ({monthLabel(month)})</span>
            <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-6 gap-3">
              {([
                ['Present', payroll?.presentDays, 'text-emerald-700'],
                ['Absent', payroll?.absentDays, 'text-rose-700'],
                ['Half days', payroll?.halfDays, 'text-amber-700'],
                ['Leave days', payroll?.leaveDays, 'text-sky-700'],
                ['Unpaid (no pay)', payroll?.lopDays, 'text-rose-700'],
                ['Weekly offs', payroll?.weeklyOffs, 'text-slate-700'],
                ['Holidays', payroll?.holidays, 'text-violet-700'],
                ['Work from home', payroll?.wfhDays, 'text-teal-700'],
                ['On duty', payroll?.onDutyDays, 'text-indigo-700'],
                ['Missed punch', payroll?.missedPunchDays, 'text-fuchsia-700'],
                ['Late arrivals', payroll?.lateArrivals, 'text-amber-700'],
                ['Paid days', payroll?.payableDays, 'text-slate-900'],
              ] as const).map(([label, value, tone]) => (
                <div key={label} className="p-3 rounded-xl bg-white border border-slate-200/80">
                  <span className="text-[10px] font-bold text-slate-400 uppercase tracking-wider block">{label}</span>
                  <span className={`text-xl font-heading font-extrabold block mt-0.5 ${tone}`}>{value ?? '—'}</span>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {activeTab === 'attendance' && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 items-start">
          <div className="bg-white p-5 rounded-2xl border border-slate-200/80 shadow-card space-y-4">
            <span className="font-heading font-bold text-slate-900 text-sm flex items-center gap-2"><CalendarIcon className="w-4 h-4 text-[#1184b0]" />{monthLabel(month)}</span>
            <AttendanceCalendar days={days} showTimes />
          </div>

          <div className="bg-white p-5 rounded-2xl border border-slate-200/80 shadow-card space-y-4">
            <h2 className="text-sm font-heading font-bold text-slate-900 flex items-center gap-2 border-b border-slate-100 pb-3"><Clock className="w-4 h-4 text-[#1184b0]" /> Day-by-day record</h2>
            <div className="space-y-2.5 max-h-[420px] overflow-y-auto pr-1">
              {recorded.length === 0 && <p className="text-xs text-slate-400 text-center py-8">{isPastMonth ? 'No attendance recorded for this month.' : 'No attendance recorded this month yet.'}</p>}
              {recorded.map((d) => {
                const meta = metaFor(d.status);
                return (
                  <div
                    key={d.businessDate}
                    onClick={() => setDayModal(d)}
                    className="p-3.5 rounded-xl border border-slate-200/80 bg-white flex items-center justify-between shadow-xs cursor-pointer hover:bg-sky-50/40 hover:border-sky-300 transition-all group"
                  >
                    <div className="flex items-center gap-3">
                      <div className={`w-10 h-9 rounded-xl border flex items-center justify-center font-bold text-xs ${meta.cell}`}>{d.inProgress ? 'IN' : `${meta.short}${d.unpaidOffDay ? ' ×' : ''}`}</div>
                      <div>
                        <div className="flex items-center gap-2 flex-wrap">
                          <span className="text-xs font-extrabold text-slate-900 font-heading group-hover:text-brand-600 transition-colors">{formatBusinessDay(d.businessDate)}</span>
                          <span className={`text-[9px] font-bold px-1.5 py-0.5 rounded border ${meta.badge}`}>{d.inProgress ? 'Checked in' : d.statusLabel}</span>
                          {d.isLate && <span className="text-[9px] font-bold px-1.5 py-0.5 rounded bg-amber-50 text-amber-700 border border-amber-200">Late +{formatMinutes(d.lateMinutes)}</span>}
                          {d.manualOverride && <span className="text-[9px] font-bold px-1.5 py-0.5 rounded bg-indigo-50 text-indigo-700 border border-indigo-200">Approved request</span>}
                        </div>
                        <div className="text-[11px] text-slate-500 mt-0.5">In: <strong className="text-slate-800">{d.firstIn ?? '--:--'}</strong> • Out: <strong className="text-slate-800">{d.lastOut ?? '--:--'}</strong></div>
                      </div>
                    </div>
                    <div className="text-right">
                      <span className="text-xs font-extrabold text-slate-900 font-heading block">{formatMinutes(d.workMinutes)}</span>
                      <span className="text-[10px] text-brand-600 font-semibold group-hover:underline">Click to change</span>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      )}

      {activeTab === 'requests' && (
        <div className="space-y-6">
          <div className="bg-white p-5 rounded-2xl border border-slate-200/80 shadow-card space-y-4">
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <h2 className="text-sm font-heading font-bold text-slate-900">Submitted Applications & Status</h2>
              <span className="text-xs font-bold text-slate-500">{requests.length} requests</span>
            </div>
            {requests.length === 0 ? (
              <div className="py-12 text-center text-slate-400 text-xs bg-slate-50 rounded-xl border border-dashed border-slate-200"><Send className="w-8 h-8 text-slate-300 mx-auto mb-1.5" /><p className="font-bold text-slate-700">No applications submitted</p></div>
            ) : (
              <div className="space-y-2.5">
                {requests.map((req) => (
                  <div key={req.id} className="p-3.5 rounded-xl border border-slate-200/80 bg-white flex items-center justify-between gap-3 shadow-xs">
                    <div className="min-w-0">
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className="text-xs font-bold text-slate-900 font-heading">{req.requestType === 'LEAVE' && req.leaveType ? LEAVE_LABELS[req.leaveType] : REQUEST_LABELS[req.requestType]}{req.halfDay ? ' (half day)' : ''}</span>
                        <span className={`text-[9px] font-bold px-2 py-0.5 rounded-full border ${STATUS_STYLE[req.status]}`}>{STATUS_TEXT[req.status]}</span>
                      </div>
                      <p className="text-[11px] text-slate-500 mt-0.5 truncate">
                        <strong className="text-slate-700">{formatBusinessDate(req.date)}{req.endDate ? ` to ${formatBusinessDate(req.endDate)}` : ''}</strong>{req.days !== undefined ? ` (${req.days} day${req.days === 1 ? '' : 's'})` : ''} • {req.reason}
                      </p>
                      {req.reviewedBy && <p className="text-[10px] text-slate-400 mt-1">Reviewed by <strong className="text-slate-600">{req.reviewedBy}</strong>{req.reviewComment ? `: ${req.reviewComment}` : ''}</p>}
                    </div>
                    {req.status === 'PENDING' && (
                      <button type="button" onClick={() => void cancelRequest(req.id)} className="shrink-0 py-1.5 px-3 text-[11px] font-bold text-slate-600 bg-slate-100 hover:bg-slate-200 rounded-xl">Cancel</button>
                    )}
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {activeTab === 'salary' && !isEmployee && (
        <div className="bg-white p-6 rounded-2xl border border-slate-200/80 shadow-card space-y-6">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-slate-100 pb-4">
            <div>
              <div className="flex items-center gap-2"><span className="px-2 py-0.5 text-[10px] font-extrabold uppercase tracking-wider bg-[#1184b0] text-white rounded">Official Document</span><h2 className="text-base font-heading font-extrabold text-slate-900">Annexure K: Breakup of CTC</h2></div>
              <p className="text-xs text-slate-500 mt-0.5">Compensation and statutory cost breakdown</p>
            </div>
            {!isEmployee && <button type="button" onClick={() => setIsPayslipOpen(true)} className="px-4 py-2 bg-[#011638] hover:bg-[#02245b] text-white rounded-xl text-xs font-semibold flex items-center gap-2"><FileText className="w-4 h-4 text-sky-400" /><span>Monthly Payslip</span></button>}
          </div>
          {hasSalary && payroll && profile ? (
            <div className="space-y-6">
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 p-4 rounded-xl bg-slate-50 border border-slate-200/80 text-xs">
                {[['Employee Name', profile.name], ['Department', profile.department], ['Designation', profile.designation], ['Date of Joining', profile.doj ? formatBusinessDate(profile.doj) : undefined]].map(([label, value]) => (
                  <div key={label}><span className="text-slate-400 block text-[10px] uppercase font-bold tracking-wider">{label}</span><span className="font-bold text-slate-900">{value || '—'}</span></div>
                ))}
              </div>
              <div className="rounded-2xl border border-slate-200 overflow-hidden shadow-xs overflow-x-auto">
                <table className="w-full text-left text-xs border-collapse">
                  <thead><tr className="bg-slate-900 text-white uppercase text-[10px] tracking-wider font-extrabold"><th className="py-3 px-4">PARTICULARS</th><th className="py-3 px-4 text-right w-44">Per Annum (₹)</th><th className="py-3 px-4 text-right w-44">Per Month (₹)</th></tr></thead>
                  <tbody className="divide-y divide-slate-100 font-medium text-slate-700">
                    {(() => {
                      // Annexure K is the salary STRUCTURE for a full month, so every row is the designed figure. This month's actual
                      // (prorated) PF / ESIC / PT are shown in "What is being cut from your pay" below, never mixed into this table.
                      const st = payroll.salaryStructure;
                      const pick = (fromStructure: number | undefined, fromProfile: number | undefined) => fromStructure ?? fromProfile ?? 0;
                      return ([
                        ['Basic (A)', payroll.basicSalary, 'font-semibold'],
                        ['Dearness Allowance', payroll.da, 'font-semibold'],
                        ['HRA (C1)', payroll.hra, 'font-semibold'],
                        ['Special Allowance (C2)', payroll.allowances, 'font-semibold'],
                        ['Other Allowance', payroll.otherAllowance, 'font-semibold'],
                        ['Gross Salary (D)', payroll.grossSalary, 'bg-slate-100 font-extrabold'],
                        ['Employee PF (E)', pick(st?.employeePf, profile.employeePf), 'text-rose-700'],
                        ['Employee ESIC (F)', pick(st?.employeeEsic, profile.employeeEsic), 'text-slate-600'],
                        ['Total Net Salary (G)', payroll.totalNetSalary, 'bg-sky-50/80 font-extrabold text-sky-950'],
                        ['Employer PF (H)', pick(st?.employerPf, profile.employerPf), 'text-indigo-700'],
                        ['Employer ESIC (I)', pick(st?.employerEsic, profile.employerEsic), 'text-slate-600'],
                        ['Professional Tax (J)', pick(st?.professionalTax, profile.professionalTax), 'text-slate-700'],
                        ['Minimum Bonus (K)', pick(st?.minimumBonus, profile.minimumBonus), 'text-slate-700'],
                        ['Total Gross CTC (L)', payroll.monthlyCtc, 'bg-slate-900 text-white font-extrabold'],
                      ] as const);
                    })().filter(([label, amount]) => amount > 0 || label.startsWith('Gross Salary') || label.startsWith('Total')).map(([label, amount, style]) => (
                      <tr key={label} className={style}><td className="py-2.5 px-4">{label}</td><td className="py-2.5 px-4 text-right font-mono">{inr(amount * 12)}</td><td className="py-2.5 px-4 text-right font-mono font-bold">{inr(amount)}</td></tr>
                    ))}
                  </tbody>
                </table>
              </div>
              {(() => {
                // What is actually taken out of this month's pay, with the reason the payroll engine gave for each line.
                const CUTS = ['LOP', 'PF', 'ESI', 'PT', 'ADVANCE', 'OTHER_DEDUCTION', 'LWF'];
                const cuts = (payroll.payslip?.deductions ?? []).filter((l) => CUTS.includes(l.code) && l.amount > 0);
                const total = cuts.reduce((a, l) => a + l.amount, 0);
                return (
                  <div className="rounded-2xl border border-rose-200 bg-rose-50/40 overflow-hidden">
                    <div className="px-4 py-3 border-b border-rose-200 flex items-center justify-between gap-3">
                      <div>
                        <span className="text-[10px] uppercase font-bold tracking-wider text-rose-800 block">What is being cut from your pay</span>
                        <span className="text-[11px] text-rose-700">{payroll.isProvisional ? 'So far this month: the final figures come when payroll is closed.' : 'For this month.'}</span>
                      </div>
                      <span className="text-lg font-heading font-extrabold font-mono text-rose-800">{cuts.length ? `-${inr(total)}` : inr(0)}</span>
                    </div>
                    {cuts.length === 0 ? (
                      <p className="px-4 py-3 text-xs text-slate-500">Nothing is being cut from your pay this month.</p>
                    ) : (
                      <ul className="divide-y divide-rose-100">
                        {cuts.map((l) => (
                          <li key={l.code} className="px-4 py-2.5 flex items-start justify-between gap-4 text-xs">
                            <div>
                              <span className="font-bold text-slate-800">{l.label}</span>
                              {l.note && <span className="block text-[11px] text-slate-500">{l.note}</span>}
                            </div>
                            <span className="font-mono font-bold text-rose-700 whitespace-nowrap">-{inr(l.amount)}</span>
                          </li>
                        ))}
                      </ul>
                    )}
                    {(payroll.employerPf ?? 0) > 0 && (
                      <p className="px-4 py-2.5 text-[11px] text-indigo-800 bg-indigo-50 border-t border-indigo-100">
                        Your employer also puts {inr(payroll.employerPf)} into your provident fund on top of your own {inr(payroll.pfDeduction)}. This is not taken from your pay.
                      </p>
                    )}
                  </div>
                );
              })()}
              <div className="p-4 rounded-xl bg-emerald-50 border border-emerald-200 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div className="space-y-0.5">
                  <span className="text-[10px] uppercase font-bold text-emerald-800 tracking-wider">{payroll.isProvisional ? 'Net pay so far this month' : 'Net pay for the month'}</span>
                  <p className="text-xs text-emerald-700">{payroll.elapsedDays}/{payroll.monthDays} days accrued • {payroll.lopDays} LOP day(s) • see the payslip for the full line-by-line breakdown.</p>
                </div>
                <span className="text-2xl font-heading font-extrabold text-emerald-800 font-mono">{inr(payroll.netPayable)}</span>
              </div>
            </div>
          ) : (
            <div className="p-6 rounded-xl border border-dashed border-slate-300 bg-slate-50 text-center"><p className="text-xs font-semibold text-slate-600">Salary not set yet</p><p className="text-[11px] text-slate-400 mt-1">Salary has not been set for this person yet. Please ask HR.</p></div>
          )}
        </div>
      )}

      {modal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 backdrop-blur-xs p-4">
          <div className="bg-white rounded-2xl max-w-md w-full p-6 shadow-2xl space-y-4">
            <div className="flex items-center justify-between">
              <h2 className="text-base font-heading font-bold text-slate-900">{modal === 'leave' ? 'Apply for Leave' : 'Forgot to punch, Work from home or On duty'}</h2>
              <button type="button" onClick={() => setModal(null)} className="p-1 text-slate-400 hover:text-slate-700"><X className="w-4 h-4" /></button>
            </div>
            {modalError && <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-xs font-semibold">{modalError}</div>}
            <form onSubmit={submit} className="space-y-3.5 text-xs">
              {modal === 'other' && (
                <div>
                  <label className="font-semibold text-slate-700 block mb-1">Request type</label>
                  <select value={form.requestType} onChange={(e) => setForm((f) => ({ ...f, requestType: e.target.value as RequestType }))} className={inputCls}>
                    <option value="MISSED_PUNCH">Forgot to punch</option>
                    <option value="WORK_FROM_HOME">Work from home</option>
                    <option value="ON_DUTY">On duty</option>
                  </select>
                </div>
              )}
              {modal === 'leave' && (
                <div>
                  <label className="font-semibold text-slate-700 block mb-1">Leave type</label>
                  <select
                    value={form.requestType === 'WORK_FROM_HOME' ? 'WORK_FROM_HOME' : form.leaveType}
                    onChange={(e) => {
                      const v = e.target.value;
                      setForm((f) => v === 'WORK_FROM_HOME'
                        ? { ...f, requestType: 'WORK_FROM_HOME' as RequestType, halfDay: false }
                        : { ...f, requestType: 'LEAVE' as RequestType, leaveType: v as LeaveType });
                    }}
                    className={inputCls}
                  >
                    {(['CASUAL_LEAVE', 'UNPAID_LEAVE'] as LeaveType[]).map((t) => (<option key={t} value={t}>{LEAVE_LABELS[t]}</option>))}
                    <option value="WORK_FROM_HOME">Work from home (WFH)</option>
                  </select>
                  {form.requestType === 'LEAVE' && form.leaveType === 'UNPAID_LEAVE' && (
                    <p className="mt-1 text-[11px] text-amber-700">Unpaid leave is not counted as paid leave. The day's salary is deducted.</p>
                  )}
                  {form.requestType === 'LEAVE' && form.leaveType !== 'UNPAID_LEAVE' && (
                    <p className="mt-1 text-[11px] text-slate-500">If you do not have enough paid leave, the extra days are made unpaid leave automatically (salary is deducted for those days).</p>
                  )}
                </div>
              )}
              <div className="grid grid-cols-2 gap-2">
                <div><label className="font-semibold text-slate-700 block mb-1">{form.requestType === 'MISSED_PUNCH' ? 'Date you forgot to punch' : 'From date'}</label><input type="date" required value={form.date} max={form.requestType === 'MISSED_PUNCH' ? today : undefined} onChange={(e) => setForm((f) => ({ ...f, date: e.target.value }))} className={inputCls} /></div>
                {form.requestType !== 'MISSED_PUNCH' && (<div><label className="font-semibold text-slate-700 block mb-1">To date (optional)</label><input type="date" value={form.endDate} min={form.date || undefined} onChange={(e) => setForm((f) => ({ ...f, endDate: e.target.value }))} className={inputCls} /></div>)}
              </div>
              {form.requestType === 'LEAVE' && (
                <label className="flex items-center gap-2 font-medium text-slate-700"><input type="checkbox" checked={form.halfDay} disabled={!!form.endDate && form.endDate !== form.date} onChange={(e) => setForm((f) => ({ ...f, halfDay: e.target.checked }))} /> Half day (single date only)</label>
              )}
              {form.requestType === 'MISSED_PUNCH' && form.date && (
                <div className="space-y-2">
                  {!lookupReady ? (
                    <p className="text-[11px] text-slate-500">Checking what is recorded for this date…</p>
                  ) : hasIn && !hasOut ? (
                    <p className="p-2.5 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-800 font-medium">You checked in at <strong>{punchLookup?.firstIn}</strong> but did not check out. Enter your check-out time.</p>
                  ) : !hasIn && hasOut ? (
                    <p className="p-2.5 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-800 font-medium">Your check-out is recorded at <strong>{punchLookup?.lastOut}</strong> but there is no check-in. Enter your check-in time.</p>
                  ) : hasIn && hasOut ? (
                    <p className="p-2.5 rounded-xl bg-amber-50 border border-amber-200 text-amber-800 font-medium">This day already has check-in {punchLookup?.firstIn} and check-out {punchLookup?.lastOut}. Enter only the time that is wrong.</p>
                  ) : (
                    <p className="text-[11px] text-slate-500">No punches are recorded for this date. Enter both times.</p>
                  )}
                  <div className="grid grid-cols-2 gap-2">
                    {askIn && <div><label className="font-semibold text-slate-700 block mb-1">Check-in time</label><TimeInput12 required={needIn} value={form.inTime} onChange={(v) => setForm((f) => ({ ...f, inTime: v }))} /></div>}
                    {askOut && <div><label className="font-semibold text-slate-700 block mb-1">Check-out time</label><TimeInput12 required={needOut} value={form.outTime} onChange={(v) => setForm((f) => ({ ...f, outTime: v }))} /></div>}
                  </div>
                </div>
              )}
              {(form.requestType === 'WORK_FROM_HOME' || form.requestType === 'ON_DUTY') && (
                <div className="grid grid-cols-2 gap-2">
                  <div><label className="font-semibold text-slate-700 block mb-1">From time (optional)</label><TimeInput12 value={form.inTime} onChange={(v) => setForm((f) => ({ ...f, inTime: v }))} /></div>
                  <div><label className="font-semibold text-slate-700 block mb-1">To time (optional)</label><TimeInput12 value={form.outTime} onChange={(v) => setForm((f) => ({ ...f, outTime: v }))} /></div>
                </div>
              )}
              <div><label className="font-semibold text-slate-700 block mb-1">Reason</label><textarea required rows={3} value={form.reason} onChange={(e) => setForm((f) => ({ ...f, reason: e.target.value }))} className="w-full bg-slate-50 border border-slate-200 rounded-xl p-3 text-slate-800 focus:outline-none" /></div>
              <p className="text-[11px] text-slate-500">Weekly offs and company holidays in the range are not counted. Your request is reviewed by an administrator before it affects attendance or leave balance.</p>
              <div className="flex items-center justify-end gap-2 pt-2">
                <button type="button" onClick={() => setModal(null)} className="px-4 py-2 bg-slate-100 hover:bg-slate-200 text-slate-700 font-bold rounded-xl">Cancel</button>
                <button type="submit" disabled={submitting} className="px-4 py-2 bg-[#1184b0] hover:bg-[#0d6c92] text-white font-bold rounded-xl shadow-xs disabled:opacity-50">{submitting ? 'Submitting…' : 'Submit request'}</button>
              </div>
            </form>
          </div>
        </div>
      )}

      {isPayslipOpen && <PayslipModal isOpen onClose={() => setIsPayslipOpen(false)} empCode={selectedEmpCode} month={month} />}
      <DayAdjustmentModal isOpen={Boolean(dayModal)} onClose={() => setDayModal(null)} day={dayModal} />
    </div>
  );
};
