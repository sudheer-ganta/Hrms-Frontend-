import React, { useState } from 'react';
import { X, Calendar, Clock, Home, Building, Palmtree, CheckCircle2, RotateCcw, Ban, AlertTriangle, LogIn, LogOut, Check, Trash2 } from 'lucide-react';
import { AttendanceDay, LeaveType } from '../../types';
import { api } from '../../services/api';
import { notifyDataChanged } from '../../services/dataSync';
import { formatMinutes, metaFor } from '../../lib/attendanceDisplay';
import { formatBusinessDate, formatBusinessDay } from '../../lib/businessDate';
import { errorMessage } from '../../lib/apiError';
import { TimeInput12 } from '../TimeInput12';
import { useAuth } from '../../context/AuthContext';

interface DayAdjustmentModalProps {
  isOpen: boolean;
  onClose: () => void;
  day: AttendanceDay | null;
  onSaved?: () => void;
}

const LEAVE_TYPES: { type: LeaveType; label: string }[] = [
  { type: 'CASUAL_LEAVE', label: 'Leave' },
  { type: 'UNPAID_LEAVE', label: 'Unpaid Leave (LWP)' },
];

export const DayAdjustmentModal: React.FC<DayAdjustmentModalProps> = ({
  isOpen,
  onClose,
  day,
  onSaved,
}) => {
  const { isEmployee, isSuperAdmin } = useAuth();
  const [activeAction, setActiveAction] = useState<'WFH' | 'LEAVE' | 'MISSED_PUNCH' | 'ON_DUTY' | 'CANCEL_PAY'>('WFH');
  const [reason, setReason] = useState('Approved Work From Home');
  const [leaveType, setLeaveType] = useState<LeaveType>('CASUAL_LEAVE');
  const [isHalfDay, setIsHalfDay] = useState(false);
  const [inTime, setInTime] = useState('09:30');
  const [outTime, setOutTime] = useState('18:30');
  const [setTimes, setSetTimes] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);

  if (!isOpen || !day) return null;

  const meta = metaFor(day.status);
  // A weekly off or holiday nobody worked can have its pay cancelled (one day of loss of pay).
  const canCancelPay = (day.isWeeklyOff || day.isHoliday) && !day.unpaidOffDay && !(day.offDayWorkFraction > 0);

  const handleActionChange = (action: 'WFH' | 'LEAVE' | 'MISSED_PUNCH' | 'ON_DUTY' | 'CANCEL_PAY') => {
    setActiveAction(action);
    setSetTimes(false);
    setError(null);
    if (action === 'WFH') setReason('Approved Work From Home');
    else if (action === 'LEAVE') setReason('Approved Paid Leave');
    else if (action === 'MISSED_PUNCH') setReason('Biometric machine punch regularized');
    else if (action === 'ON_DUTY') setReason('Official client visit / on-duty assignment');
    else if (action === 'CANCEL_PAY') setReason('Pay cancelled: employee was absent this week');
  };

  const handleApplyAdjustment = async () => {
    if (!reason.trim()) {
      setError('Please provide a reason for the adjustment.');
      return;
    }
    setLoading(true);
    setError(null);
    setSuccess(null);

    try {
      if ((activeAction === 'WFH' || activeAction === 'ON_DUTY') && setTimes && (!inTime || !outTime)) {
        setError('Please provide valid Check-In and Check-Out times.');
        setLoading(false);
        return;
      }
      const timesPayload = setTimes ? { inTime, outTime } : {};
      if (activeAction === 'WFH') {
        await api.adjustAttendanceDay({
          employeeCode: day.employeeCode,
          businessDate: day.businessDate,
          kind: 'WORK_FROM_HOME',
          ...timesPayload,
          reason: reason.trim(),
        });
      } else if (activeAction === 'LEAVE') {
        await api.adjustAttendanceDay({
          employeeCode: day.employeeCode,
          businessDate: day.businessDate,
          kind: 'LEAVE',
          leaveType,
          paid: leaveType !== 'UNPAID_LEAVE',
          fraction: isHalfDay ? 0.5 : 1,
          reason: reason.trim(),
        });
      } else if (activeAction === 'MISSED_PUNCH') {
        if (!inTime || !outTime) {
          setError('Please provide valid Check-In and Check-Out times.');
          setLoading(false);
          return;
        }
        await api.adjustAttendanceDay({
          employeeCode: day.employeeCode,
          businessDate: day.businessDate,
          kind: 'MISSED_PUNCH',
          inTime,
          outTime,
          reason: reason.trim(),
        });
      } else if (activeAction === 'CANCEL_PAY') {
        await api.adjustAttendanceDay({
          employeeCode: day.employeeCode,
          businessDate: day.businessDate,
          kind: 'UNPAID_OFF',
          reason: reason.trim(),
        });
      } else if (activeAction === 'ON_DUTY') {
        await api.adjustAttendanceDay({
          employeeCode: day.employeeCode,
          businessDate: day.businessDate,
          kind: 'ON_DUTY',
          ...timesPayload,
          reason: reason.trim(),
        });
      }

      setSuccess(activeAction === 'CANCEL_PAY' ? `Pay for ${day.businessDate} is cancelled. It now counts as 1 day of loss of pay.` : `Successfully updated ${day.businessDate} to ${activeAction === 'WFH' ? 'Work From Home' : activeAction}!`);
      notifyDataChanged();
      onSaved?.();
      setTimeout(() => {
        onClose();
      }, 900);
    } catch (err) {
      setError(errorMessage(err, 'Failed to apply attendance adjustment'));
    } finally {
      setLoading(false);
    }
  };

  const handleDeletePunches = async (scope: 'OUT' | 'ALL') => {
    const what = scope === 'OUT' ? 'the check-out' : 'the check-in and the check-out';
    if (!window.confirm(`Are you sure you want to delete ${what} of ${day.employeeName} on ${formatBusinessDate(day.businessDate)}?`)) return;
    setLoading(true);
    setError(null);
    setSuccess(null);
    try {
      await api.resetPunches({ employeeCode: day.employeeCode, businessDate: day.businessDate, scope, reason: 'Reset by administrator' });
      setSuccess(`Deleted ${what}. The employee can punch again.`);
      notifyDataChanged();
      onSaved?.();
      setTimeout(() => onClose(), 900);
    } catch (err) {
      setError(errorMessage(err, 'Could not delete the punches'));
    } finally {
      setLoading(false);
    }
  };

  const handleRevokeAdjustment = async () => {
    setLoading(true);
    setError(null);
    try {
      await api.revokeAttendanceAdjustment({
        id: day.adjustmentId ?? undefined,
        employeeCode: day.employeeCode,
        businessDate: day.businessDate,
        reason: 'Revoked by administrator to restore system calculation',
      });
      setSuccess(`Restored default attendance calculation for ${day.businessDate}.`);
      notifyDataChanged();
      onSaved?.();
      setTimeout(() => {
        onClose();
      }, 900);
    } catch (err) {
      setError(errorMessage(err, 'Failed to revoke adjustment'));
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-xs animate-in fade-in duration-200">
      <div className="w-full max-w-lg bg-white rounded-3xl shadow-2xl border border-slate-200 overflow-hidden flex flex-col max-h-[90vh]">
        {/* Header */}
        <div className="p-5 border-b border-slate-100 bg-gradient-to-r from-slate-50 to-sky-50/50 flex items-center justify-between">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-2xl bg-brand-50 border border-brand-100 flex items-center justify-center text-brand-600 shadow-xs">
              <Calendar className="w-5 h-5" />
            </div>
            <div>
              <h3 className="font-heading font-extrabold text-slate-900 text-base">
                {formatBusinessDay(day.businessDate)}
              </h3>
              <p className="text-xs text-slate-500 font-medium flex items-center gap-2 mt-0.5">
                <span className="font-bold text-brand-600">{day.employeeName}</span>
                <span>•</span>
                <span className="font-mono font-bold text-slate-600">ID: {day.employeeCode}</span>
                {day.siteName && (
                  <>
                    <span>•</span>
                    <span>{day.siteName}</span>
                  </>
                )}
              </p>
            </div>
          </div>
          <button
            onClick={onClose}
            type="button"
            className="p-2 text-slate-400 hover:text-slate-700 rounded-xl hover:bg-slate-200/60 transition-colors"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Content Body */}
        <div className="p-5 space-y-4 overflow-y-auto text-xs text-slate-700">
          {error && (
            <div className="p-3 bg-rose-50 border border-rose-200 rounded-2xl text-rose-800 text-xs font-semibold flex items-center gap-2">
              <AlertTriangle className="w-4 h-4 shrink-0 text-rose-600" />
              <span>{error}</span>
            </div>
          )}

          {success && (
            <div className="p-3 bg-emerald-50 border border-emerald-200 rounded-2xl text-emerald-800 text-xs font-semibold flex items-center gap-2">
              <CheckCircle2 className="w-4 h-4 shrink-0 text-emerald-600" />
              <span>{success}</span>
            </div>
          )}

          {/* Current Day Status Card */}
          <div className="p-4 rounded-2xl bg-slate-50 border border-slate-200/80 space-y-3">
            <div className="flex items-center justify-between">
              <span className="text-[11px] font-bold text-slate-500 uppercase tracking-wider">Status Now</span>
              <span className={`px-2.5 py-1 rounded-full text-xs font-bold border ${meta.badge}`}>
                {day.statusLabel || 'Upcoming'}
              </span>
            </div>

            {isSuperAdmin && (day.firstIn || day.lastOut) && (
              <p className="text-[10px] text-rose-700/80 -mb-1">Super admin: click Check-In or Check-Out to revoke it.</p>
            )}
            <div className="grid grid-cols-3 gap-2">
              <div
                role={isSuperAdmin && day.firstIn ? 'button' : undefined}
                title={isSuperAdmin && day.firstIn ? 'Click to revoke the check-in and check-out' : undefined}
                onClick={isSuperAdmin && day.firstIn && !loading ? () => handleDeletePunches('ALL') : undefined}
                className={`bg-white p-2.5 rounded-xl border text-center ${isSuperAdmin && day.firstIn ? 'border-rose-200 cursor-pointer hover:bg-rose-50' : 'border-slate-200/70'}`}>
                <span className="text-[10px] text-slate-400 font-semibold uppercase tracking-wider block flex items-center justify-center gap-1">
                  <LogIn className="w-3 h-3 text-emerald-600" /> Check-In
                </span>
                <span className="font-mono font-bold text-slate-800 mt-1 block text-sm">
                  {day.firstIn || '--:--'}
                </span>
              </div>
              <div
                role={isSuperAdmin && day.lastOut ? 'button' : undefined}
                title={isSuperAdmin && day.lastOut ? 'Click to revoke the check-out' : undefined}
                onClick={isSuperAdmin && day.lastOut && !loading ? () => handleDeletePunches('OUT') : undefined}
                className={`bg-white p-2.5 rounded-xl border text-center ${isSuperAdmin && day.lastOut ? 'border-rose-200 cursor-pointer hover:bg-rose-50' : 'border-slate-200/70'}`}>
                <span className="text-[10px] text-slate-400 font-semibold uppercase tracking-wider block flex items-center justify-center gap-1">
                  <LogOut className="w-3 h-3 text-cyan-600" /> Check-Out
                </span>
                <span className="font-mono font-bold text-slate-800 mt-1 block text-sm">
                  {day.lastOut || '--:--'}
                </span>
              </div>
              <div className="bg-white p-2.5 rounded-xl border border-slate-200/70 text-center">
                <span className="text-[10px] text-slate-400 font-semibold uppercase tracking-wider block flex items-center justify-center gap-1">
                  <Clock className="w-3 h-3 text-brand-500" /> Duration
                </span>
                <span className="font-mono font-bold text-brand-600 mt-1 block text-sm">
                  {formatMinutes(day.workMinutes)}
                </span>
              </div>
            </div>

            {day.breakMinutes > 0 && (
              <div className="p-3 bg-violet-50 border border-violet-200 rounded-xl">
                <div className="flex items-center justify-between text-[11px] font-bold text-violet-800">
                  <span>Time out between punches (prayer, lunch…)</span>
                  <span className="font-mono">{formatMinutes(day.breakMinutes)} in total</span>
                </div>
                <ul className="mt-1.5 space-y-0.5 text-[11px] font-mono text-violet-900">
                  {(day.breaks ?? []).map((b, i) => (<li key={i}>Out {b.outAt} → back {b.inAt} <span className="text-violet-600">({formatMinutes(b.minutes)})</span></li>))}
                </ul>
                <p className="mt-1 text-[10px] text-violet-700/80">Shown for information. It is not taken off the working hours or the pay.</p>
              </div>
            )}

            {day.manualOverride && (
              <div className="p-3 bg-indigo-50 border border-indigo-200 rounded-xl flex items-center justify-between gap-3">
                <div className="text-[11px] text-indigo-900 font-medium">
                  <strong>Changed by hand</strong>: this day was edited and is not the machine result.
                </div>
                {!isEmployee && (
                  <button
                    type="button"
                    disabled={loading}
                    onClick={handleRevokeAdjustment}
                    className="shrink-0 px-2.5 py-1.5 bg-white hover:bg-rose-50 text-rose-700 border border-rose-200 text-[11px] font-bold rounded-xl shadow-xs flex items-center gap-1 transition"
                  >
                    <RotateCcw className="w-3.5 h-3.5" />
                    <span>Reset</span>
                  </button>
                )}
              </div>
            )}
          </div>

          {/* Action Options (For HR / Admin or converting Absent -> WFH) */}
          {!isEmployee ? (
            <div className="space-y-3 pt-1">
              <div className="flex items-center justify-between">
                <label className="text-xs font-bold text-slate-900 font-heading">
                  Change Status / Regularize this Day:
                </label>
              </div>

              {/* Action Tabs */}
              <div className={`grid ${canCancelPay ? 'grid-cols-5' : 'grid-cols-4'} gap-1.5 p-1 bg-slate-100 rounded-2xl`}>
                {[
                  { id: 'WFH', label: 'WFH', icon: Home, color: 'text-teal-600' },
                  { id: 'LEAVE', label: 'Leave', icon: Palmtree, color: 'text-sky-600' },
                  { id: 'MISSED_PUNCH', label: 'Missed Punch', icon: Clock, color: 'text-amber-600' },
                  { id: 'ON_DUTY', label: 'On Duty', icon: Building, color: 'text-indigo-600' },
                  ...(canCancelPay ? [{ id: 'CANCEL_PAY', label: 'Cancel Pay', icon: Ban, color: 'text-rose-600' }] : []),
                ].map((act) => {
                  const Icon = act.icon;
                  const isSelected = activeAction === act.id;
                  return (
                    <button
                      key={act.id}
                      type="button"
                      onClick={() => handleActionChange(act.id as any)}
                      className={`py-2 px-1 rounded-xl font-bold text-xs flex flex-col items-center justify-center gap-1 transition-all ${
                        isSelected
                          ? 'bg-white text-slate-900 shadow-sm ring-1 ring-slate-200'
                          : 'text-slate-500 hover:text-slate-800'
                      }`}
                    >
                      <Icon className={`w-4 h-4 ${isSelected ? act.color : 'text-slate-400'}`} />
                      <span className="text-[11px]">{act.label}</span>
                    </button>
                  );
                })}
              </div>

              {/* Action Form Details */}
              <div className="p-4 bg-slate-50 border border-slate-200/80 rounded-2xl space-y-3">
                {activeAction === 'WFH' && (
                  <div className="space-y-2">
                    <div className="flex items-center gap-2 text-teal-800 font-bold text-xs">
                      <Home className="w-4 h-4 text-teal-600" />
                      <span>Mark as Work From Home (WFH)</span>
                    </div>
                    <p className="text-[11px] text-slate-500">
                      Credits <strong>1.0 full payable day</strong> in payroll and attendance records.
                    </p>
                  </div>
                )}

                {activeAction === 'CANCEL_PAY' && (
                  <div className="space-y-2">
                    <div className="flex items-center gap-2 text-rose-800 font-bold text-xs">
                      <Ban className="w-4 h-4 text-rose-600" />
                      <span>Cancel pay for this {day.isHoliday ? 'holiday' : 'weekly off'}</span>
                    </div>
                    <p className="text-[11px] text-slate-500">
                      This day will <strong>not be paid</strong>: <strong>1 day of loss of pay</strong> is taken from the salary. You can undo it later with "Reset" on this day.
                    </p>
                  </div>
                )}

                {activeAction === 'LEAVE' && (
                  <div className="space-y-3">
                    <div>
                      <label className="block text-[11px] font-bold text-slate-600 mb-1">Leave Type</label>
                      <select
                        value={leaveType}
                        onChange={(e) => setLeaveType(e.target.value as LeaveType)}
                        className="w-full bg-white border border-slate-200 rounded-xl px-3 py-2 text-xs font-semibold text-slate-800 focus:outline-none focus:ring-2 focus:ring-brand-500"
                      >
                        {LEAVE_TYPES.map((lt) => (
                          <option key={lt.type} value={lt.type}>{lt.label}</option>
                        ))}
                      </select>
                    </div>
                    <label className="flex items-center gap-2 text-xs font-semibold text-slate-700 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={isHalfDay}
                        onChange={(e) => setIsHalfDay(e.target.checked)}
                        className="w-4 h-4 rounded text-brand-600 focus:ring-brand-500 border-slate-300"
                      />
                      <span>Half Day Leave (0.5 payable day)</span>
                    </label>
                  </div>
                )}

                {activeAction === 'MISSED_PUNCH' && (
                  <div className="space-y-3">
                    <div className="grid grid-cols-2 gap-2">
                      <div>
                        <label className="block text-[11px] font-bold text-slate-600 mb-1">Check-In Time</label>
                        <TimeInput12 value={inTime} onChange={setInTime} className="bg-white border border-slate-200 rounded-xl px-2 py-2 text-xs font-bold text-slate-800 focus:outline-none focus:ring-2 focus:ring-brand-500" />
                      </div>
                      <div>
                        <label className="block text-[11px] font-bold text-slate-600 mb-1">Check-Out Time</label>
                        <TimeInput12 value={outTime} onChange={setOutTime} className="bg-white border border-slate-200 rounded-xl px-2 py-2 text-xs font-bold text-slate-800 focus:outline-none focus:ring-2 focus:ring-brand-500" />
                      </div>
                    </div>
                    <p className="text-[11px] text-slate-500">
                      Regularizes missing biometric punch to calculate work hours and presence.
                    </p>
                  </div>
                )}

                {activeAction === 'ON_DUTY' && (
                  <div className="space-y-2">
                    <div className="flex items-center gap-2 text-indigo-800 font-bold text-xs">
                      <Building className="w-4 h-4 text-indigo-600" />
                      <span>Mark as On Duty (OD)</span>
                    </div>
                    <p className="text-[11px] text-slate-500">
                      Credits full presence for client visits, field work, or company business.
                    </p>
                  </div>
                )}

                {(activeAction === 'WFH' || activeAction === 'ON_DUTY') && (
                  <div className="space-y-2">
                    <label className="flex items-center gap-2 text-xs font-semibold text-slate-700 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={setTimes}
                        onChange={(e) => setSetTimes(e.target.checked)}
                        className="w-4 h-4 rounded text-brand-600 focus:ring-brand-500 border-slate-300"
                      />
                      <span>Set Check-In and Check-Out time</span>
                    </label>
                    {setTimes && (
                      <div className="grid grid-cols-2 gap-2">
                        <div>
                          <label className="block text-[11px] font-bold text-slate-600 mb-1">Check-In Time</label>
                          <TimeInput12 value={inTime} onChange={setInTime} className="bg-white border border-slate-200 rounded-xl px-2 py-2 text-xs font-bold text-slate-800 focus:outline-none focus:ring-2 focus:ring-brand-500" />
                        </div>
                        <div>
                          <label className="block text-[11px] font-bold text-slate-600 mb-1">Check-Out Time</label>
                          <TimeInput12 value={outTime} onChange={setOutTime} className="bg-white border border-slate-200 rounded-xl px-2 py-2 text-xs font-bold text-slate-800 focus:outline-none focus:ring-2 focus:ring-brand-500" />
                        </div>
                      </div>
                    )}
                  </div>
                )}

                <div>
                  <label className="block text-[11px] font-bold text-slate-600 mb-1">Reason</label>
                  <input
                    type="text"
                    value={reason}
                    onChange={(e) => setReason(e.target.value)}
                    placeholder="Write the reason"
                    className="w-full bg-white border border-slate-200 rounded-xl px-3 py-2 text-xs font-medium text-slate-800 focus:outline-none focus:ring-2 focus:ring-brand-500"
                  />
                </div>
              </div>
            </div>
          ) : null}

          {/* Admin: delete web check-in / check-out so the employee can punch again */}
          {!isEmployee && (day.firstIn || day.lastOut) && (
            <div className="p-4 rounded-2xl bg-rose-50/60 border border-rose-200/80 space-y-2.5">
              <div className="flex items-center gap-2 text-rose-800 font-bold text-xs">
                <Trash2 className="w-4 h-4 text-rose-600" />
                <span>Delete punches (reset this day)</span>
              </div>
              <p className="text-[11px] text-slate-600">
                Removes the check-in / check-out of this day, including machine (biometric) punches. They will not come back on the next machine update.
              </p>
              <div className="flex flex-wrap items-center gap-2">
                <button type="button" disabled={loading || !day.lastOut} onClick={() => handleDeletePunches('OUT')} className="px-3 py-1.5 bg-white hover:bg-rose-100 text-rose-700 border border-rose-200 text-[11px] font-bold rounded-xl disabled:opacity-40">
                  Delete check-out only
                </button>
                <button type="button" disabled={loading} onClick={() => handleDeletePunches('ALL')} className="px-3 py-1.5 bg-rose-600 hover:bg-rose-700 text-white text-[11px] font-bold rounded-xl disabled:opacity-50">
                  Delete check-in and check-out
                </button>
              </div>
            </div>
          )}

          {isEmployee && (
            <div className="p-4 rounded-2xl bg-sky-50 border border-sky-200/80 space-y-2">
              <span className="text-xs font-bold text-sky-900 block">Need to regularize this day?</span>
              <p className="text-[11px] text-sky-700">
                You can apply for Leave, Missed Punch regularization, or Work From Home directly from the Requests tab or Quick Actions in your portal.
              </p>
            </div>
          )}
        </div>

        {/* Footer Actions */}
        <div className="p-4 border-t border-slate-100 bg-slate-50 flex items-center justify-between gap-3">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 bg-white hover:bg-slate-100 text-slate-700 text-xs font-bold rounded-xl border border-slate-200 shadow-xs transition"
          >
            Close
          </button>

          {!isEmployee && (
            <button
              type="button"
              disabled={loading}
              onClick={handleApplyAdjustment}
              className="px-5 py-2.5 bg-gradient-to-r from-[#011638] via-[#093554] to-[#1184b0] hover:opacity-95 text-white text-xs font-heading font-extrabold rounded-xl shadow-md flex items-center gap-2 transition active:scale-95 disabled:opacity-50"
            >
              {loading ? (
                <span>Applying…</span>
              ) : (
                <>
                  <Check className="w-4 h-4 text-sky-300" />
                  <span>
                    {activeAction === 'WFH' ? 'Change to WFH' : `Apply ${activeAction}`}
                  </span>
                </>
              )}
            </button>
          )}
        </div>
      </div>
    </div>
  );
};
