import React, { useState } from 'react';
import { FileText, Lock } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useReleasedPayslips } from '../hooks/useReleasedPayslips';
import { PayslipModal } from '../components/payroll/PayslipModal';
import { monthLabel } from '../lib/businessDate';

/** The employee's own payslips: only the months HR has released to them, nothing else. */
export const MyPayslip: React.FC = () => {
  const { user, isEmployee } = useAuth();
  const empCode = user?.empCode || '';
  const months = useReleasedPayslips(empCode, isEmployee);
  const [open, setOpen] = useState<string | null>(null);

  return (
    <div className="space-y-6 font-sans">
      <div className="bg-gradient-to-r from-[#011638] via-[#093554] to-[#1184b0] rounded-3xl p-6 sm:p-8 text-white shadow-xl shadow-[#011638]/20">
        <div className="flex items-center gap-4">
          <div className="w-14 h-14 rounded-2xl bg-white/10 border border-white/20 flex items-center justify-center"><FileText className="w-7 h-7" /></div>
          <div>
            <p className="text-[10px] uppercase font-bold tracking-wider text-sky-200">My payslip</p>
            <p className="text-2xl font-extrabold font-heading">Your released payslips</p>
          </div>
        </div>
      </div>

      {months === null ? (
        <p className="text-sm text-slate-500">Loading...</p>
      ) : months.length === 0 ? (
        <div className="flex items-start gap-3 p-4 rounded-2xl border border-slate-200 bg-slate-50 text-slate-700">
          <Lock className="w-5 h-5 mt-0.5 shrink-0" />
          <p className="text-sm">Your payslip has not been released yet. It will appear here once HR activates it.</p>
        </div>
      ) : (
        <div className="grid gap-3 sm:grid-cols-2">
          {months.map((m) => (
            <button key={m} type="button" onClick={() => setOpen(m)} className="flex items-center justify-between p-4 rounded-2xl border border-slate-200 bg-white hover:border-[#1184b0] hover:shadow-md transition text-left">
              <span><span className="block text-sm font-bold text-slate-900">{monthLabel(m)}</span><span className="text-xs text-slate-500">Payslip</span></span>
              <span className="px-3 py-1.5 rounded-lg bg-[#011638] text-white text-xs font-semibold">View payslip</span>
            </button>
          ))}
        </div>
      )}

      {open && <PayslipModal isOpen onClose={() => setOpen(null)} empCode={empCode} month={open} />}
    </div>
  );
};
