import React, { useState, useEffect, useRef } from 'react';
import { createPortal } from 'react-dom';
import { X, Mail, CheckCircle2, AlertCircle, Printer, DollarSign, Calendar, Download, Unlock, EyeOff } from 'lucide-react';
import { EmployeePayrollSummary } from '../../types';
import { api } from '../../services/api';
import { errorMessage } from '../../lib/apiError';
import { istMonth, monthLabel, monthOptions } from '../../lib/businessDate';
import { payslipCompany, buildSlipView, buildPaidDaysBreakup, dotDate, periodLabel } from '../../lib/payslipLayout';
import { useAuth } from '../../context/AuthContext';
import { downloadPayslipPdf } from '../../lib/payslipPdf';

interface PayslipModalProps {
  isOpen: boolean;
  onClose: () => void;
  empCode: string;
  month?: string; // YYYY-MM (IST); defaults to the current business month
}

/**
 * DISPLAY ONLY. Every amount on the payslip is read from `summary.payslip`, which the backend builds so that
 * earnings - deductions = net pay by construction. Nothing is recalculated here (no PF/PT/LOP math).
 */
export const PayslipModal: React.FC<PayslipModalProps> = ({ isOpen, onClose, empCode, month: initialMonth }) => {
  const { isEmployee } = useAuth();
  const [month, setMonth] = useState<string>(initialMonth ?? istMonth());
  const [loading, setLoading] = useState(false);
  const [summary, setSummary] = useState<EmployeePayrollSummary | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [emailSending, setEmailSending] = useState(false);
  const [emailStatus, setEmailStatus] = useState<{ type: 'success' | 'error'; message: string } | null>(null);
  const payslipRef = useRef<HTMLDivElement>(null);
  const [activeMonths, setActiveMonths] = useState<string[]>([]); // months HR has released to this employee
  const [activating, setActivating] = useState(false);
  const [downloading, setDownloading] = useState(false); // (a hook: it must sit above the early return below)

  useEffect(() => { if (initialMonth) setMonth(initialMonth); }, [initialMonth]);

  useEffect(() => {
    if (!isOpen || !empCode) return;
    let alive = true;
    setLoading(true);
    setEmailStatus(null);
    setLoadError(null);
    api.getEmployeePayroll(empCode, month)
      .then((data) => { if (alive) setSummary(data); })
      .catch((err) => { if (alive) { setSummary(null); setLoadError(errorMessage(err, 'Could not load the payslip.')); } })
      .finally(() => { if (alive) setLoading(false); });
    return () => { alive = false; };
  }, [isOpen, empCode, month]);

  // Which months of this employee's payslip are released to them (the employee can open only these and the current month).
  useEffect(() => {
    if (!isOpen || !empCode) return;
    let alive = true;
    api.getPayslipActivation(empCode).then((r) => { if (alive) setActiveMonths(r.months); }).catch(() => { if (alive) setActiveMonths([]); });
    return () => { alive = false; };
  }, [isOpen, empCode]);

  if (!isOpen) return null;

  const isActivated = activeMonths.includes(month);
  const handleActivation = async () => {
    setActivating(true);
    setEmailStatus(null);
    try {
      const next = !isActivated;
      await api.setPayslipActivation({ empCode, month, active: next });
      setActiveMonths((prev) => (next ? [...prev, month] : prev.filter((m) => m !== month)));
      setEmailStatus({ type: 'success', message: next ? `The ${monthLabel(month)} payslip is now visible to the employee.` : `The ${monthLabel(month)} payslip is hidden from the employee again.` });
    } catch (err) {
      setEmailStatus({ type: 'error', message: errorMessage(err, 'Could not change the payslip access.') });
    } finally {
      setActivating(false);
    }
  };
  // An employee can pick only the months HR released; HR sees every month.
  const monthChoices = isEmployee ? Array.from(new Set(activeMonths.length ? activeMonths : [month])).sort().reverse() : monthOptions(12);

  const handleSendEmail = async () => {
    if (!summary) return;
    if (!summary.email) {
      setEmailStatus({ type: 'error', message: 'No email address registered for this employee. Please update their profile first.' });
      return;
    }
    setEmailSending(true);
    setEmailStatus(null);
    try {
      const res = await api.sendPayslipEmail({ empCode: summary.empCode, month: summary.month, recipientEmail: summary.email });
      setEmailStatus({ type: 'success', message: res.message });
    } catch (err) {
      setEmailStatus({ type: 'error', message: errorMessage(err, 'Failed to dispatch email') });
    } finally {
      setEmailSending(false);
    }
  };

  const handleDownload = async () => {
    if (!summary) return;
    setDownloading(true);
    setEmailStatus(null);
    try {
      const safeName = summary.name.replace(/[^A-Za-z0-9]+/g, '_').replace(/^_|_$/g, '');
      await downloadPayslipPdf(summary, `Payslip_${summary.empCode}_${safeName}_${summary.month}.pdf`);
    } catch (err) {
      setEmailStatus({ type: 'error', message: errorMessage(err, 'Could not create the PDF. Use Print / PDF instead.') });
    } finally {
      setDownloading(false);
    }
  };

  const p = summary?.payslip;
  const slip = summary && p ? buildSlipView(summary) : null;
  const money = (n: number) => n.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 });

  // Rendered straight under <body> (outside the app shell) so printing can output just the slip, across as many pages as it needs.
  return createPortal(
    <div className="payslip-overlay fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-sm animate-fadeIn">
      <div className="payslip-modal relative w-full max-w-3xl bg-white rounded-2xl shadow-2xl border border-slate-100 overflow-hidden flex flex-col max-h-[92vh]">
        <div className="px-6 py-4 bg-[#011638] text-white flex flex-wrap items-center justify-between gap-3 print:hidden">
          <div className="flex items-center space-x-3">
            <div className="p-2 rounded-xl bg-sky-500/20 text-sky-400 border border-sky-400/30"><DollarSign className="w-5 h-5" /></div>
            <div>
              <h3 className="font-heading font-bold text-base leading-tight">Monthly Salary Payslip</h3>
              <p className="text-xs text-sky-200 flex items-center gap-1.5"><Calendar className="w-3 h-3" />{monthLabel(month)}</p>
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <select
              value={month}
              onChange={(e) => setMonth(e.target.value)}
              className="px-2 py-1.5 text-xs font-semibold text-slate-800 bg-white rounded-lg border border-slate-200"
              aria-label="Payslip month"
            >
              {monthChoices.map((m) => (<option key={m} value={m}>{monthLabel(m)}</option>))}
            </select>
            {!isEmployee && (
              <button
                onClick={handleActivation}
                disabled={activating || !summary}
                className={`px-3 py-1.5 text-xs font-semibold rounded-lg flex items-center space-x-1.5 transition disabled:opacity-50 ${isActivated ? 'text-amber-900 bg-amber-200 hover:bg-amber-300' : 'text-white bg-violet-600 hover:bg-violet-700'}`}
                title={isActivated ? 'The employee can see this month. Click to hide it again.' : 'Let the employee see the payslip of this month. Other past months stay hidden.'}
              >
                {isActivated ? <EyeOff className="w-3.5 h-3.5" /> : <Unlock className="w-3.5 h-3.5" />}
                <span>{activating ? 'Saving...' : isActivated ? 'Hide payslip' : 'Activate payslip'}</span>
              </button>
            )}
            {!isEmployee && (
              <button
                onClick={handleSendEmail}
                disabled={emailSending || !summary || summary.isProvisional}
                className="px-3 py-1.5 text-xs font-semibold text-white bg-[#1184b0] hover:bg-[#0d6c92] rounded-lg flex items-center space-x-1.5 transition disabled:opacity-50"
                title={summary?.isProvisional ? 'Payslips are emailed only after the month is closed' : 'Email the payslip to the employee'}
              >
                <Mail className="w-3.5 h-3.5" />
                <span>{emailSending ? 'Sending...' : 'Email Payslip'}</span>
              </button>
            )}
            <button
              onClick={handleDownload}
              disabled={downloading || !summary}
              className="px-3 py-1.5 text-xs font-semibold text-white bg-emerald-600 hover:bg-emerald-700 rounded-lg flex items-center space-x-1.5 transition disabled:opacity-50"
              title="Download this payslip as a PDF file"
            >
              <Download className="w-3.5 h-3.5" />
              <span>{downloading ? 'Preparing...' : 'Download PDF'}</span>
            </button>
            <button onClick={() => window.print()} className="px-3 py-1.5 text-xs font-semibold text-slate-700 bg-white hover:bg-slate-100 rounded-lg flex items-center space-x-1.5 transition border border-slate-200" title="Print or save as PDF">
              <Printer className="w-3.5 h-3.5" />
              <span>Print / PDF</span>
            </button>
            <button onClick={onClose} className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800 transition ml-auto"><X className="w-5 h-5" /></button>
          </div>
        </div>

        {emailStatus && (
          <div className={`px-6 py-2.5 text-xs font-medium flex items-center space-x-2 print:hidden ${emailStatus.type === 'success' ? 'bg-emerald-50 text-emerald-800 border-b border-emerald-100' : 'bg-rose-50 text-rose-800 border-b border-rose-100'}`}>
            {emailStatus.type === 'success' ? <CheckCircle2 className="w-4 h-4 text-emerald-600 flex-shrink-0" /> : <AlertCircle className="w-4 h-4 text-rose-600 flex-shrink-0" />}
            <span>{emailStatus.message}</span>
          </div>
        )}

        <div className="payslip-scroll p-6 md:p-8 overflow-y-auto bg-slate-50/50 print:bg-white print:p-0">
          {loading ? (
            <div className="p-16 text-center text-slate-500">
              <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-[#1184b0] mx-auto mb-3" />
              Loading payslip...
            </div>
          ) : loadError || !summary || !p ? (
            <div className="p-12 text-center text-sm text-rose-700">{loadError ?? 'No payslip available.'}</div>
          ) : (
            <div ref={payslipRef} id="payslip-print" className="payslip-sheet bg-white border border-slate-300 shadow-sm text-black">
              {summary.isProvisional && (
                <div className="p-2 bg-amber-50 border-b border-amber-200 text-amber-800 text-xs font-semibold print:hidden">
                  Provisional: this month is still open, so these figures can change until payroll is closed.
                </div>
              )}

              <div className="px-6 pt-5 pb-3">
                <div className="flex items-center gap-4">
                  <img src={payslipCompany(summary.company).logo} alt="" className="h-16 w-16 shrink-0 object-contain" />
                  <div className="flex-1 text-center pr-16">
                    <h2 className="text-3xl font-bold tracking-wide">{payslipCompany(summary.company).name}</h2>
                    {payslipCompany(summary.company).address && <p className="text-[11px] mt-1.5">{payslipCompany(summary.company).address}</p>}
                  </div>
                </div>
                <p className="text-sm font-semibold mt-3 text-center">Pay Slip for the period of {periodLabel(summary.month)}</p>
              </div>

              <div className="px-6 pb-3 text-[13px]">
                <table className="w-full"><tbody>
                  {([
                    ['Employee Id', summary.empCode],
                    ['Name', summary.name],
                    ['Date Of Joining', dotDate(summary.doj)],
                    ['UAN number', summary.uanNumber],
                    ['ESI IP Number', summary.esiNumber || '0'], // the template prints 0 when the employee has no ESI number
                    ['Designation', summary.designation],
                    ['Total Days', summary.monthDays],
                    ['Days Paid (incl. Sundays & holidays)', summary.payableDays],
                    ['Days Absent / Unpaid', summary.lopDays],
                  ] as const).map(([label, value]) => (
                    <tr key={label}>
                      <td className="py-0.5 w-[55%]">{label}</td>
                      <td className="py-0.5 w-4">:</td>
                      <td className="py-0.5 font-semibold">{value === undefined || value === '' ? '—' : value}</td>
                    </tr>
                  ))}
                </tbody></table>
              </div>

              {(() => {
                const bk = buildPaidDaysBreakup(summary);
                const rows: [string, number][] = [
                  ['Days worked', bk.workedDays], ['Sundays / weekly offs (paid)', bk.weeklyOffDays],
                  ['Paid holidays', bk.holidayDays], ['Paid leave', bk.paidLeaveDays],
                ];
                return (
                  <div className="px-6 pb-3 text-[12px]">
                    <table className="w-full border-collapse"><tbody>
                      <tr><th colSpan={2} className="border border-black px-2 py-1 text-left">How the {bk.paidDays} paid days are made up</th></tr>
                      {rows.map(([l, v]) => (
                        <tr key={l}><td className="border-x border-black px-2 py-0.5">{l}</td><td className="border-x border-black px-2 py-0.5 text-right">{v}</td></tr>
                      ))}
                      <tr className="font-semibold"><td className="border border-black px-2 py-0.5">Total days paid</td><td className="border border-black px-2 py-0.5 text-right">{bk.paidDays}</td></tr>
                    </tbody></table>
                    {bk.extraPay.rows.length > 0 && (
                      <table className="w-full border-collapse mt-3"><tbody>
                        <tr>
                          <th className="border border-black px-2 py-1 text-left">Extra pay (weekday overtime, Sunday / holiday work)</th>
                          <th className="border border-black px-2 py-1 text-right">Worked</th>
                          <th className="border border-black px-2 py-1 text-right">Rate</th>
                          <th className="border border-black px-2 py-1 text-right">Amount</th>
                        </tr>
                        {bk.extraPay.rows.map((r) => (
                          <tr key={r.code}>
                            <td className="border-x border-black px-2 py-0.5">{r.label}</td>
                            <td className="border-x border-black px-2 py-0.5 text-right">{r.quantity}</td>
                            <td className="border-x border-black px-2 py-0.5 text-right">{r.rate}</td>
                            <td className="border-x border-black px-2 py-0.5 text-right">{money(r.amount)}</td>
                          </tr>
                        ))}
                        <tr className="font-semibold"><td colSpan={3} className="border border-black px-2 py-0.5">Total extra pay</td><td className="border border-black px-2 py-0.5 text-right">{money(bk.extraPay.total)}</td></tr>
                      </tbody></table>
                    )}
                  </div>
                );
              })()}

              <div className="overflow-x-auto print:overflow-visible">
              <table className="w-full min-w-[560px] text-[13px] border-collapse">
                <thead>
                  <tr className="font-semibold">
                    <th className="border border-black px-2 py-1 text-left w-[28%]">Earnings</th>
                    <th className="border border-black px-2 py-1 text-right w-[11%]">Fixed Wages</th>
                    <th className="border border-black px-2 py-1 text-right w-[11%]">Amount</th>
                    <th className="border border-black px-2 py-1 text-left w-[28%]">Deductions</th>
                    <th className="border border-black px-2 py-1 text-right w-[11%]">Amount</th>
                  </tr>
                </thead>
                <tbody>
                  {Array.from({ length: Math.max(slip!.earnings.length, slip!.deductions.length) }).map((_, i) => {
                    const e = slip!.earnings[i];
                    const d = slip!.deductions[i];
                    return (
                      <tr key={i}>
                        <td className="border-x border-black px-2 py-0.5">{e?.label ?? ''}</td>
                        <td className="border-x border-black px-2 py-0.5 text-right">{e ? (e.fixed ?? 0) : ''}</td>
                        <td className="border-x border-black px-2 py-0.5 text-right">{e ? e.amount : ''}</td>
                        <td className="border-x border-black px-2 py-0.5">{d?.label ?? ''}</td>
                        <td className="border-x border-black px-2 py-0.5 text-right">{d ? d.amount : ''}</td>
                      </tr>
                    );
                  })}
                  <tr className="font-semibold slip-total">
                    <td className="border border-black px-2 py-1">Total Earnings</td>
                    <td className="border border-black px-2 py-1 text-right">{money(slip!.totalFixed)}</td>
                    <td className="border border-black px-2 py-1 text-right">{money(slip!.totalEarnings)}</td>
                    <td className="border border-black px-2 py-1">Total Deductions</td>
                    <td className="border border-black px-2 py-1 text-right">{money(slip!.totalDeductions)}</td>
                  </tr>
                  <tr className="font-semibold slip-net">
                    <td className="border border-black px-2 py-1" colSpan={2}>Net Pay</td>
                    <td className="border border-black px-2 py-1 text-right" colSpan={3}>{money(slip!.netPay)}</td>
                  </tr>
                </tbody>
              </table>
              </div>

              {/* Employer-side PF for the month: information only, none of it is deducted from the employee's net pay. */}
              {summary.pfWages !== undefined && summary.employerPf > 0 && (
                <div className="px-6 pt-4 text-[13px]">
                  <p className="font-semibold mb-1">Employer Contributions (not deducted from salary)</p>
                  <table className="w-full border-collapse"><tbody>
                    {([
                      ['PF Wages', summary.pfWages],
                      ['Employee PF (deducted above)', summary.pfDeduction],
                      ['Employer EPF', summary.employerEpf],
                      ['Employer Pension (EPS)', summary.employerEps],
                      ['PF Admin Charge', summary.employerPfAdmin],
                      ['EDLI', summary.employerEdli],
                      ...(summary.employerEsic > 0 ? [['Employer ESIC', summary.employerEsic] as const] : []),
                    ] as const).filter(([, v]) => v !== undefined).map(([label, value]) => (
                      <tr key={label}>
                        <td className="border border-black px-2 py-0.5 w-[70%]">{label}</td>
                        <td className="border border-black px-2 py-0.5 text-right">{money(value as number)}</td>
                      </tr>
                    ))}
                  </tbody></table>
                </div>
              )}

              <div className="px-6 py-4 text-[13px]">
                <span className="font-semibold">Amount in Words: </span>
                <div className="mt-1">{summary.netPayableWords}</div>
              </div>

              <p className="text-center text-[12px] font-semibold pb-4 pt-10">{payslipCompany(summary.company).footer}</p>
            </div>
          )}
        </div>
      </div>
    </div>,
    document.body
  );
};
