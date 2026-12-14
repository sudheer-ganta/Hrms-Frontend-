import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { CalendarCheck2, Palmtree, FileText, X } from 'lucide-react';
import { api } from '../../services/api';
import { useAuth } from '../../context/AuthContext';
import { istMonth } from '../../lib/businessDate';
import type { LeaveBalance } from '../../types';

const SHOW_MONTH = '2026-12';
const KEY_CHECK = 'hrms.popup.checkDecember2026';
const KEY_PAYSLIP = 'hrms.banner.novPayslip2026';
const KEY_LEAVE = 'hrms.popup.leaveBalanceDecember2026';

const seen = (key: string) => { try { return localStorage.getItem(key) === '1'; } catch { return false; } };
const markSeen = (key: string) => { try { localStorage.setItem(key, '1'); } catch { /* ignore */ } };

const Popup: React.FC<{ icon: React.ReactNode; title: string; children: React.ReactNode; onClose: () => void }> = ({ icon, title, children, onClose }) => (
  <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4" role="dialog" aria-modal="true" aria-label={title}>
    <div className="w-full max-w-md rounded-2xl bg-white p-6 shadow-2xl text-center">
      <div className="mx-auto mb-4 flex h-14 w-14 items-center justify-center rounded-2xl bg-amber-100 text-amber-700">{icon}</div>
      <h2 className="text-lg font-bold text-slate-900">{title}</h2>
      <div className="mt-2 text-sm leading-relaxed text-slate-600">{children}</div>
      <button type="button" onClick={onClose} className="mt-5 w-full rounded-xl bg-[#011638] px-4 py-2.5 text-sm font-bold text-white hover:bg-[#093554]">OK, got it</button>
    </div>
  </div>
);

/**
 * Employee popups during December 2026, one after the other, each closed with OK:
 * 1. check your December attendance (November is closed); 2. leaves remaining this year, new leaves come on 1 January.
 */
export const AttendanceCheckBanner: React.FC = () => {
  const { user } = useAuth();
  const active = istMonth() === SHOW_MONTH;
  const [checkDone, setCheckDone] = useState(() => seen(KEY_CHECK));
  const [leaveDone, setLeaveDone] = useState(() => seen(KEY_LEAVE));
  const [payslipHidden, setPayslipHidden] = useState(() => seen(KEY_PAYSLIP));
  const [balance, setBalance] = useState<LeaveBalance | null>(null);

  useEffect(() => {
    if (!active || leaveDone || !user?.empCode) return;
    let alive = true;
    api.getLeaveBalance(user.empCode).then((b) => { if (alive) setBalance(b); }).catch(() => { /* no popup if the balance cannot be read */ });
    return () => { alive = false; };
  }, [active, leaveDone, user?.empCode]);

  if (!active) return null;

  const banner = payslipHidden ? null : (
    <div className="flex items-center gap-3 rounded-xl border border-emerald-200 bg-emerald-50 p-3.5 text-emerald-900">
      <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-emerald-100 text-emerald-700"><FileText className="h-5 w-5" /></div>
      <p className="flex-1 text-xs font-semibold sm:text-sm">
        Your <strong>November 2026 payslip</strong> is now activated. <Link to="/my-payslip" className="underline hover:text-emerald-700">View payslip</Link>
      </p>
      <button type="button" aria-label="Dismiss" onClick={() => { markSeen(KEY_PAYSLIP); setPayslipHidden(true); }} className="rounded-md p-1 text-emerald-700 hover:bg-emerald-100"><X className="h-4 w-4" /></button>
    </div>
  );

  if (!checkDone) {
    return (<>{banner}
      <Popup icon={<CalendarCheck2 className="h-7 w-7" />} title="Please check your December attendance" onClose={() => { markSeen(KEY_CHECK); setCheckDone(true); }}>
        Review your punches for <strong>December 2026</strong> and send a request if anything is wrong.
        November is already closed, so there is no need to check or change November.
      </Popup></>
    );
  }
  if (!leaveDone && balance) {
    return (<>{banner}
      <Popup icon={<Palmtree className="h-7 w-7" />} title="Your leaves for this year" onClose={() => { markSeen(KEY_LEAVE); setLeaveDone(true); }}>
        <p className="text-3xl font-extrabold text-sky-600">{balance.available}</p>
        <p>leave day(s) remaining for {balance.year}.</p>
        <p className="mt-2">New leaves will be added on <strong>1 January {balance.year + 1}</strong>, and any days you have not used will carry over.</p>
      </Popup></>
    );
  }
  return banner;
};
