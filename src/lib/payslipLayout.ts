import type { EmployeePayrollSummary, PayslipLine } from '../types';

/**
 * Company letterhead printed on every payslip. Presentation only: no payroll rule lives here.
 */
export const PAYSLIP_COMPANY = {
  name: 'COLOR MYLES',
  address: 'Flat No: 43-44/345, 1st Main Road, Banashankari Layout, Bengaluru, Bengaluru Urban, Karnataka - 560049',
  logo: '/payslip-logo.jpg',
  footer: 'Computer Generated, Signature Not Required',
} as const;

/** Wellbeing's payslip prints its own name and the Budigere address. (Mirrored in the backend's payroll/email.service.ts.) */
export const WELLBEING_ADDRESS = ''; // TODO: the Budigere address, as it should print on Wellbeing payslips

/** The letterhead for an employee's payslip: Wellbeing staff get Wellbeing, everyone else ColorMyles. */
export const payslipCompany = (company?: string): { name: string; address: string; logo: string; footer: string } =>
  company === 'wellbeing'
    ? { ...PAYSLIP_COMPANY, name: 'WELLBEING', address: WELLBEING_ADDRESS }
    : { ...PAYSLIP_COMPANY };

/**
 * One row of the two-column earnings / deductions table. The payslip layout is a fixed set of
 * headings; every amount still comes from `summary.payslip` (backend), grouped under the heading
 * whose `codes` it carries. Lines no heading claims are appended so the columns always foot to the
 * totals the backend computed.
 */
export interface SlipRow { label: string; amount: number; fixed?: number }

interface Heading { label: string; codes: string[]; fixed?: (s: EmployeePayrollSummary) => number }

const EARNING_HEADINGS: Heading[] = [
  { label: 'Basic Pay', codes: ['BASIC'], fixed: (s) => s.basicSalary },
  { label: 'VDA', codes: ['DA'], fixed: (s) => s.da },
  { label: 'HRA', codes: ['HRA'], fixed: (s) => s.hra },
  { label: 'LTA', codes: [] },
  { label: 'Other Allowances', codes: ['OTHER'], fixed: (s) => s.otherAllowance },
  { label: 'Sunday working Allowance', codes: ['WEEKLY_OFF_WORK', 'HOLIDAY_WORK', 'SUNDAY'] },
  { label: 'Conveyance', codes: [] },
  { label: 'Increments-Re-Imbursements', codes: [] },
  { label: 'incentive', codes: [] }, // labelled with the month below
  { label: 'Other / Attn Bonus', codes: [] },
  { label: 'Special Allowance', codes: ['SPECIAL'], fixed: (s) => s.allowances },
];

const DEDUCTION_HEADINGS: Heading[] = [
  { label: 'ESI', codes: ['ESI'] },
  { label: 'PF', codes: ['PF'] },
  { label: 'PT', codes: ['PT'] },
  { label: 'Salary Advance', codes: [] },
  { label: 'Other deduction', codes: [] },
  { label: 'LWF', codes: [] },
];

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

/** "2026-09" -> "Sep_26" (used by the monthly incentive heading). */
export const shortMonth = (month: string): string => {
  const [y, m] = month.split('-').map(Number);
  return `${MONTHS[(m || 1) - 1]}_${String(y).slice(-2)}`;
};

/** "2026-09" -> "Sep- 2026" (the title's period). */
export const periodLabel = (month: string): string => {
  const [y, m] = month.split('-').map(Number);
  return `${MONTHS[(m || 1) - 1]}- ${y}`;
};

/** "2026-09-01" -> "01.09.2026". */
export const dotDate = (iso?: string): string => {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(iso ?? '');
  return m ? `${m[3]}.${m[2]}.${m[1]}` : '';
};

const r2 = (n: number) => Math.round(n * 100) / 100;

const group = (lines: PayslipLine[], headings: Heading[], s: EmployeePayrollSummary, withFixed: boolean): SlipRow[] => {
  const claimed = new Set<string>();
  const rows: SlipRow[] = headings.map((h) => {
    const mine = lines.filter((l) => h.codes.includes(l.code));
    mine.forEach((l) => claimed.add(l.code));
    const label = h.label === 'incentive' ? `incentive for ${shortMonth(s.month)}` : h.label;
    const row: SlipRow = { label, amount: r2(mine.reduce((a, l) => a + l.amount, 0)) };
    if (withFixed && h.fixed) row.fixed = h.fixed(s);
    return row;
  });
  for (const l of lines) if (!claimed.has(l.code)) rows.push({ label: l.note ? `${l.label} (${l.note})` : l.label, amount: l.amount });
  return rows;
};

export interface SlipView {
  earnings: SlipRow[];
  deductions: SlipRow[];
  totalFixed: number;
  totalEarnings: number;
  totalDeductions: number;
  netPay: number;
}

/** Everything the payslip table needs, derived from the backend's `payslip` block (nothing recomputed). */
export const buildSlipView = (s: EmployeePayrollSummary): SlipView => {
  const p = s.payslip;
  return {
    earnings: group(p.earnings, EARNING_HEADINGS, s, true),
    deductions: group(p.deductions, DEDUCTION_HEADINGS, s, false),
    totalFixed: s.grossSalary,
    totalEarnings: p.totalEarnings,
    totalDeductions: p.totalDeductions,
    netPay: p.netPay,
  };
};

export interface PaidDaysBreakup {
  totalDays: number;
  paidDays: number;
  workedDays: number;
  weeklyOffDays: number;
  holidayDays: number;
  paidLeaveDays: number;
  unpaidDays: number;
  offDayWork: { code: string; label: string; days: number; amount: number }[];
  /** Overtime on working days and Sunday / holiday work, each with what it was paid on and the rate, then their sum. */
  extraPay: { rows: { code: string; label: string; quantity: string; rate: string; amount: number }[]; total: number };
}

/**
 * How the paid days are made up. Display arithmetic only (mirrors the backend's payroll/paidDaysBreakup.ts, which the
 * payslip email uses): "worked" is the remainder, so the lines always foot to the paid days.
 */
export const buildPaidDaysBreakup = (s: EmployeePayrollSummary): PaidDaysBreakup => {
  const weeklyOffDays = s.weeklyOffs ?? 0;
  const holidayDays = s.holidays ?? 0;
  const paidLeaveDays = s.leaveDays ?? 0;
  const offDayWork: PaidDaysBreakup['offDayWork'] = [];
  if ((s.weeklyOffWorkDays ?? 0) > 0) offDayWork.push({ code: 'WEEKLY_OFF_WORK', label: 'Worked on Sunday / weekly off', days: s.weeklyOffWorkDays, amount: s.weeklyOffWorkEarnings ?? 0 });
  if ((s.weeklyOffNormalDays ?? 0) > 0) offDayWork.push({ code: 'WEEKLY_OFF_NORMAL', label: 'Worked on Sunday after an absent day (paid as a normal day)', days: s.weeklyOffNormalDays!, amount: s.weeklyOffNormalEarnings ?? 0 });
  if ((s.holidayWorkDays ?? 0) > 0) offDayWork.push({ code: 'HOLIDAY_WORK', label: 'Worked on a paid holiday', days: s.holidayWorkDays, amount: s.holidayWorkEarnings ?? 0 });
  const inr2 = (n: number) => `₹${n.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
  const extra: PaidDaysBreakup['extraPay']['rows'] = [];
  if ((s.otEarnings ?? 0) > 0 && (s.totalOtHours ?? 0) > 0) {
    extra.push({ code: 'OT', label: 'Overtime on working days (after shift hours)', quantity: `${r2(s.totalOtHours)} hrs`, rate: `${inr2(s.otRatePerHour > 0 ? s.otRatePerHour : s.otEarnings / s.totalOtHours)} / hr`, amount: s.otEarnings });
  }
  for (const r of offDayWork) extra.push({ code: r.code, label: r.label, quantity: `${r.days} day(s)`, rate: `${inr2(r.amount / r.days)} / day`, amount: r.amount });
  return {
    totalDays: s.monthDays,
    paidDays: s.payableDays,
    workedDays: Math.max(0, r2(s.payableDays - weeklyOffDays - holidayDays - paidLeaveDays)),
    weeklyOffDays, holidayDays, paidLeaveDays,
    unpaidDays: r2(s.lopDays),
    offDayWork,
    extraPay: { rows: extra, total: r2(extra.reduce((a, r) => a + r.amount, 0)) },
  };
};
