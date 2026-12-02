import type { Workbook, Worksheet, Fill } from 'exceljs';
import type { AttendanceDay, EmployeePayrollSummary, TimesheetEmployee } from '../types';
import type { PfExportRow } from './pfExport';
import { extraPayOf } from './payRun';
import { monthLabel } from './businessDate';

/**
 * The ONE Excel layout used for downloads: the company's monthly register.
 *
 *   title block | Emp code | Name | one column per date (weekday letter above the date) | summary columns
 *
 * - Weekly-off and holiday columns are light blue, with a red weekday letter and red figures.
 * - The attendance register shows 1 (worked), 0.5 (half day), 0 per day; the OT register has the same layout but
 *   shows overtime hours per day and OT figures at the end.
 * - Row colours: yellow = worked fewer than LOW_DAYS days, red name = no attendance at all.
 * Nothing is calculated from pay rules here: day values come from the backend's resolved days, money from the OT screen.
 */
const GREY = 'FFBFBFBF';
const BLUE = 'FFC9DAF8';
const YELLOW = 'FFFFFF00';
const RED_FILL = 'FFEA4335';
const RED = 'FFFF0000';
const LOW_DAYS = 15;
const WEEKDAY = ['S', 'M', 'T', 'W', 'T', 'F', 'S']; // Sunday first, as in the company sheet

const solid = (argb: string): Fill => ({ type: 'pattern', pattern: 'solid', fgColor: { argb } });
const thin = { style: 'thin' as const, color: { argb: 'FF000000' } };
const box = { top: thin, left: thin, bottom: thin, right: thin };

export interface RegisterSummaryColumn { header: string; width?: number; red?: boolean; fmt?: string; /** Adds a SUM of the column to the Total row. */ total?: boolean }
export interface RegisterRow {
  empCode: string;
  name: string;
  /** One value per date, same order as `dates`. null leaves the cell empty (future day). */
  values: (number | null)[];
  /** One value per summary column. */
  summary: (number | string)[];
  /** Days worked, used only for the row colour. */
  workedDays: number;
}
export interface RegisterSpec {
  sheetName: string;
  month: string;       // YYYY-MM
  location: string;
  dates: string[];     // YYYY-MM-DD
  offDates: Set<string>; // weekly offs and holidays (blue columns)
  rows: RegisterRow[];
  summaryColumns: RegisterSummaryColumn[];
  dayFormat: string;   // 'General' shows 1, 0.5 and 2.5 without a trailing dot
}

const weekdayOf = (date: string): number => new Date(`${date}T00:00:00Z`).getUTCDay();
const round2 = (n: number) => Math.round(n * 100) / 100;

export const buildRegisterWorkbook = async (spec: RegisterSpec): Promise<Workbook> => {
  const { default: ExcelJS } = await import('exceljs');
  const wb = new ExcelJS.Workbook();
  wb.creator = 'ColorMyles HRMS';
  const ws: Worksheet = wb.addWorksheet(spec.sheetName.slice(0, 31), { views: [{ state: 'frozen', xSplit: 2, ySplit: 2 }] });

  const FIRST_DAY_COL = 3;
  const firstSumCol = FIRST_DAY_COL + spec.dates.length;
  const lastCol = firstSumCol + spec.summaryColumns.length - 1;

  // Header rows: 1 = month / date numbers, 2 = location / weekday letters.
  ws.getColumn(1).width = 7;
  ws.getColumn(2).width = 28;
  const titleA = ws.getCell(1, 1); titleA.value = monthLabel(spec.month); titleA.font = { bold: true, size: 12 };
  const titleB = ws.getCell(2, 1); titleB.value = spec.location; titleB.font = { bold: true, size: 12 };
  ws.mergeCells(1, 1, 1, 2);
  ws.mergeCells(2, 1, 2, 2);
  for (let c = 1; c <= lastCol; c++) { ws.getCell(1, c).fill = solid(GREY); ws.getCell(2, c).fill = solid(GREY); }

  spec.dates.forEach((date, i) => {
    const col = FIRST_DAY_COL + i;
    const off = spec.offDates.has(date);
    ws.getColumn(col).width = 4.6;
    const top = ws.getCell(1, col);
    top.value = Number(date.slice(8, 10));
    top.font = { bold: true };
    top.alignment = { horizontal: 'center' };
    top.border = box;
    const letter = ws.getCell(2, col);
    letter.value = WEEKDAY[weekdayOf(date)];
    letter.font = { bold: true, color: off ? { argb: RED } : undefined };
    letter.alignment = { horizontal: 'center' };
    letter.border = box;
  });

  spec.summaryColumns.forEach((s, i) => {
    const col = firstSumCol + i;
    ws.getColumn(col).width = s.width ?? 11;
    ws.mergeCells(1, col, 2, col);
    const cell = ws.getCell(1, col);
    cell.value = s.header;
    cell.font = { bold: true, color: s.red ? { argb: RED } : undefined };
    cell.alignment = { horizontal: 'center', vertical: 'middle', wrapText: true };
    cell.border = box;
  });
  ws.getRow(1).height = 30;
  ws.getRow(2).height = 22;

  spec.rows.forEach((r, idx) => {
    const rowNo = 3 + idx;
    const row = ws.getRow(rowNo);
    const none = r.workedDays === 0;
    const low = !none && r.workedDays < LOW_DAYS;
    const rowFill = none ? RED_FILL : low ? YELLOW : null;

    const code = row.getCell(1);
    code.value = /^[1-9]\d*$/.test(r.empCode) ? Number(r.empCode) : r.empCode; // leading zeros kept: 022 and 0022 are different people
    code.font = { bold: true };
    code.alignment = { horizontal: 'right' };
    const name = row.getCell(2);
    name.value = r.name;
    name.font = { bold: true };
    if (rowFill) { code.fill = solid(rowFill); name.fill = solid(rowFill); }

    spec.dates.forEach((date, i) => {
      const cell = row.getCell(FIRST_DAY_COL + i);
      const v = r.values[i];
      const off = spec.offDates.has(date);
      if (v !== null && v !== undefined) { cell.value = v; cell.numFmt = spec.dayFormat; }
      cell.alignment = { horizontal: 'center' };
      cell.border = box;
      if (off) { cell.fill = solid(BLUE); if (!v) cell.font = { color: { argb: RED }, bold: true }; }
    });

    spec.summaryColumns.forEach((s, i) => {
      const cell = row.getCell(firstSumCol + i);
      cell.value = r.summary[i];
      if (s.fmt) cell.numFmt = s.fmt;
      cell.alignment = { horizontal: 'center' };
      cell.border = box;
      cell.font = { bold: i === 0 || !!s.red, color: s.red ? { argb: RED } : undefined };
      if (rowFill && !s.red) cell.fill = solid(rowFill);
    });
  });

  // Column totals for the date columns (live formulas, so edits in Excel stay consistent).
  const first = 3;
  const last = 2 + spec.rows.length;
  if (spec.rows.length) {
    const tot = ws.getRow(last + 1);
    tot.getCell(2).value = 'Total';
    tot.getCell(2).font = { bold: true };
    spec.summaryColumns.forEach((sc, i) => {
      if (!sc.total) return;
      const col = firstSumCol + i;
      const letter = ws.getColumn(col).letter;
      const cell = tot.getCell(col);
      cell.value = { formula: `SUM(${letter}${first}:${letter}${last})`, result: round2(spec.rows.reduce((a, r) => a + (Number(r.summary[i]) || 0), 0)) };
      if (sc.fmt) cell.numFmt = sc.fmt;
      cell.font = { bold: true };
      cell.alignment = { horizontal: 'center' };
    });
    spec.dates.forEach((_, i) => {
      const col = FIRST_DAY_COL + i;
      const letter = ws.getColumn(col).letter;
      const result = round2(spec.rows.reduce((s, r) => s + (r.values[i] ?? 0), 0));
      const cell = tot.getCell(col);
      cell.value = { formula: `SUM(${letter}${first}:${letter}${last})`, result };
      cell.numFmt = spec.dayFormat;
      cell.font = { bold: true };
      cell.alignment = { horizontal: 'center' };
    });
  }

  ws.pageSetup = { orientation: 'landscape', fitToPage: true, fitToWidth: 1, fitToHeight: 0 };
  return wb;
};

export const saveWorkbook = async (wb: Workbook, filename: string): Promise<void> => {
  const buffer = await wb.xlsx.writeBuffer();
  const blob = new Blob([buffer], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  link.style.visibility = 'hidden';
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
};

// ---------------------------------------------------------------- adapters

const WORKED_FULL = new Set(['PRESENT', 'WORK_FROM_HOME', 'ON_DUTY', 'MISSED_PUNCH']);

/** What the register shows for one day: 1 worked, 0.5 half day, 0 otherwise. A weekly off / holiday shows the work recognized on it. */
export const registerDayValue = (d: AttendanceDay | undefined): number | null => {
  if (!d || !d.status) return null;
  if (d.isWeeklyOff || d.isHoliday || d.status === 'WEEKLY_OFF' || d.status === 'HOLIDAY') return d.offDayWorkFraction || 0;
  if (WORKED_FULL.has(d.status)) return 1;
  if (d.status === 'HALF_DAY') return 0.5;
  return 0;
};

const offDatesOf = (sheets: TimesheetEmployee[], dates: string[]): Set<string> => {
  const off = new Set<string>();
  for (const date of dates) {
    // A date is a weekly off / holiday column when most employees see it that way (site calendars may differ a little).
    let yes = 0, total = 0;
    for (const s of sheets) {
      const d = s.days[date];
      if (!d) continue;
      total++;
      if (d.isWeeklyOff || d.isHoliday) yes++;
    }
    if (total > 0 && yes * 2 >= total) off.add(date);
  }
  return off;
};

const sortRows = <T extends { empCode: string }>(rows: T[]): T[] =>
  [...rows].sort((a, b) => {
    const na = Number(a.empCode), nb = Number(b.empCode);
    return Number.isFinite(na) && Number.isFinite(nb) && na !== nb ? na - nb : a.empCode.localeCompare(b.empCode);
  });

const monthOf = (dates: string[]): string => (dates[0] ?? '').slice(0, 7);

/** True when the dates are one whole calendar month: only then do the monthly payroll figures describe the same period. */
const isWholeMonth = (dates: string[]): boolean => {
  if (dates.length < 28) return false;
  const month = dates[0]!.slice(0, 7);
  const [y, m] = month.split('-').map(Number);
  const n = new Date(Date.UTC(y!, m!, 0)).getUTCDate();
  return dates.length === n && dates[0]!.endsWith('-01') && dates[n - 1]!.slice(0, 7) === month;
};

/**
 * The day grid and the summary figures for one employee.
 * For a whole month the summary comes from the payroll engine (the same numbers as the payslip), so the file can never
 * disagree with the portal. For any other range it is worked out from the days: every weekly off and paid holiday counts
 * as a paid day once the person worked at all.
 */
const attendanceFigures = (s: TimesheetEmployee, dates: string[], p?: EmployeePayrollSummary) => {
  const values = dates.map((date) => registerDayValue(s.days[date]));
  const present = round2(values.reduce<number>((a, v) => a + (v ?? 0), 0)); // days shown in the grid
  const worked = values.some((v) => (v ?? 0) > 0);

  let ot = 0, elapsed = 0, leaveDays = 0, offWorkExtra = 0, paidOffDays = 0;
  for (const date of dates) {
    const d = s.days[date];
    if (!d || !d.status) continue;
    if (p?.doj && date < p.doj) continue; // before the joining date: not their days
    elapsed++;
    ot += d.overtimeMinutes || 0;
    if (d.status === 'LEAVE_PAID') leaveDays += 1;
    if (d.isWeeklyOff || d.isHoliday) {
      const frac = Math.min(1, d.offDayWorkFraction || 0);
      offWorkExtra += frac;
      if (d.isWeeklyOff || d.isPaidHoliday) paidOffDays += 1 - frac; // the unworked part of a paid off day is still paid
    }
  }

  // OT, Days Present (worked + paid weekly offs / holidays), Days Absent, Sundays / Government Holidays worked (extra pay), PL Applied, Total Payable days
  let summary: number[];
  if (!worked && leaveDays === 0) {
    summary = [0, 0, round2(elapsed), 0, 0, 0]; // no attendance at all: nothing is paid
  } else if (p && typeof p.payableDays === 'number' && isWholeMonth(dates)) {
    const extra = (p.weeklyOffWorkDays || 0) + (p.weeklyOffNormalDays || 0) + (p.holidayWorkDays || 0);
    const daysPresent = round2(p.payableDays - p.leaveDays);
    summary = [round2(p.totalOtHours), daysPresent, round2(p.monthDays - daysPresent), round2(extra), p.leaveDays, round2(p.payableDays + extra)];
  } else {
    const daysPresent = round2(present + (worked ? paidOffDays : 0));
    summary = [round2(ot / 60), daysPresent, round2(elapsed - daysPresent), round2(offWorkExtra), leaveDays, round2(daysPresent + offWorkExtra + leaveDays)];
  }
  return { values, present, summary };
};

const ATTENDANCE_SUMMARY_COLUMNS: RegisterSummaryColumn[] = [
  { header: 'OT', width: 7, fmt: 'General' },
  { header: 'No. of Days Present', width: 12, fmt: 'General' },
  { header: 'No. of Days Absent', width: 12, red: true, fmt: 'General' },
  { header: 'Sundays/ Government Holidays', width: 15, fmt: 'General' },
  { header: 'PL Applied', width: 10, fmt: 'General' },
  { header: 'Total Payable days', width: 11, fmt: 'General' },
];

/** The location printed in the title block: the one place all these employees belong to, else "All locations". */
export const locationOf = (sheets: TimesheetEmployee[]): string => {
  const names = new Set(sheets.map((s) => s.siteName).filter(Boolean));
  return names.size === 1 ? [...names][0]! : 'All locations';
};

/** Attendance register: 1 / 0.5 / 0 for each day, then the summary columns. */
export const buildAttendanceRegister = async (sheets: TimesheetEmployee[], dates: string[], location: string, payroll: Record<string, EmployeePayrollSummary> = {}): Promise<Workbook> => {
  const rows: RegisterRow[] = sheets.map((s) => {
    const f = attendanceFigures(s, dates, payroll[s.employeeCode]);
    return { empCode: s.employeeCode, name: s.employeeName, values: f.values, workedDays: f.present, summary: f.summary };
  });
  return buildRegisterWorkbook({
    sheetName: 'Attendance', month: monthOf(dates), location, dates, offDates: offDatesOf(sheets, dates),
    rows: sortRows(rows), dayFormat: 'General', summaryColumns: ATTENDANCE_SUMMARY_COLUMNS,
  });
};

/** Payroll register: the attendance register plus each person's salary figures (from the backend payroll summaries). */
export const buildPayrollRegister = async (sheets: TimesheetEmployee[], dates: string[], location: string, payroll: Record<string, EmployeePayrollSummary>): Promise<Workbook> => {
  const rows: RegisterRow[] = sheets.map((s) => {
    const p = payroll[s.employeeCode];
    const f = attendanceFigures(s, dates, p);
    const paid = !!p && p.monthlyCtc > 0;
    const pt = paid && p!.ptDeductedFromNet ? p!.ptDeduction || 0 : 0;
    return {
      empCode: s.employeeCode, name: s.employeeName, values: f.values, workedDays: f.present,
      summary: [...f.summary,
        paid ? p!.grossSalary : 'Not set', paid ? p!.grossEarnings : '', paid ? p!.pfDeduction : '', paid ? p!.esiDeduction : '', paid ? pt : '',
        paid ? p!.lopDeduction : '', paid ? (p!.payslip?.totalDeductions ?? p!.totalDeductions) : '', paid ? p!.netPayable : '', p?.bankAccount ?? '', p?.ifscCode ?? ''],
    };
  });
  return buildRegisterWorkbook({
    sheetName: 'Payroll', month: monthOf(dates), location, dates, offDates: offDatesOf(sheets, dates),
    rows: sortRows(rows), dayFormat: 'General',
    summaryColumns: [
      ...ATTENDANCE_SUMMARY_COLUMNS,
      { header: 'Monthly Salary (₹)', width: 12, fmt: '#,##0.00', total: true },
      { header: 'Gross Earnings (₹)', width: 13, fmt: '#,##0.00', total: true },
      { header: 'PF (₹)', width: 10, fmt: '#,##0.00', total: true },
      { header: 'ESI (₹)', width: 10, fmt: '#,##0.00', total: true },
      { header: 'Prof. Tax (₹)', width: 10, fmt: '#,##0.00', total: true },
      { header: 'Loss of Pay Cut (₹)', width: 12, fmt: '#,##0.00', total: true },
      { header: 'Total Deductions (₹)', width: 13, fmt: '#,##0.00', total: true },
      { header: 'Net Pay (₹)', width: 13, red: true, fmt: '#,##0.00', total: true },
      { header: 'Bank A/C', width: 18 },
      { header: 'IFSC', width: 13 },
    ],
  });
};

/** Provident fund for the month, in the same register look (no day columns). */
export const buildPfRegister = async (rows: PfExportRow[], month: string, location: string): Promise<Workbook> => {
  const reg: RegisterRow[] = rows.map((r) => ({
    empCode: r.empCode, name: r.name, values: [], workedDays: LOW_DAYS,
    summary: [r.uan, r.pfWages, r.employeePf, r.employerEpf, r.employerEps, r.admin, r.edli, round2(r.employeePf + r.employerEpf + r.employerEps + r.admin + r.edli)],
  }));
  return buildRegisterWorkbook({
    sheetName: 'PF', month, location, dates: [], offDates: new Set(), rows: sortRows(reg), dayFormat: '0',
    summaryColumns: [
      { header: 'UAN', width: 15 },
      { header: 'PF Wages (₹)', width: 13, fmt: '#,##0.00', total: true },
      { header: 'Employee PF (₹)', width: 13, fmt: '#,##0.00', total: true },
      { header: 'Employer EPF (₹)', width: 13, fmt: '#,##0.00', total: true },
      { header: 'Employer Pension (₹)', width: 13, fmt: '#,##0.00', total: true },
      { header: 'Admin Charge (₹)', width: 13, fmt: '#,##0.00', total: true },
      { header: 'EDLI (₹)', width: 11, fmt: '#,##0.00', total: true },
      { header: 'Total to Remit (₹)', width: 14, red: true, fmt: '#,##0.00', total: true },
    ],
  });
};

/** One-page salary sheet for the month (Pay Run), in the same register look (no day columns). */
export const buildPayRunRegister = async (rows: EmployeePayrollSummary[], month: string, location: string, locked: boolean): Promise<Workbook> => {
  const reg: RegisterRow[] = rows.filter((r) => r.monthlyCtc > 0).map((r) => {
    const pt = r.ptDeductedFromNet ? r.ptDeduction || 0 : 0;
    const other = (r.salaryAdvance || 0) + (r.otherDeduction || 0) + (r.lwfDeduction || 0);
    return {
      empCode: r.empCode, name: r.name, values: [], workedDays: r.payableDays,
      summary: [r.department ?? '', r.monthDays, r.payableDays, r.lopDays, r.grossSalary, extraPayOf(r), r.lopDeduction, r.pfDeduction, r.esiDeduction, pt, other,
        (r.attendanceBonus || 0) + (r.incrementAmount || 0), r.payslip?.totalDeductions ?? r.totalDeductions, r.netPayable, r.bankAccount ?? '', r.ifscCode ?? ''],
    };
  });
  const wb = await buildRegisterWorkbook({
    sheetName: 'Salary', month, location, dates: [], offDates: new Set(), rows: sortRows(reg), dayFormat: '0',
    summaryColumns: [
      { header: 'Department', width: 16 },
      { header: 'Days in Month', width: 9, fmt: 'General' },
      { header: 'Days Paid', width: 8, fmt: 'General' },
      { header: 'Days Lost (LOP)', width: 9, red: true, fmt: 'General' },
      { header: 'Monthly Salary (₹)', width: 12, fmt: '#,##0.00', total: true },
      { header: 'Overtime & Extra Pay (₹)', width: 13, fmt: '#,##0.00', total: true },
      { header: 'Loss of Pay Cut (₹)', width: 12, fmt: '#,##0.00', total: true },
      { header: 'PF (₹)', width: 10, fmt: '#,##0.00', total: true },
      { header: 'ESI (₹)', width: 10, fmt: '#,##0.00', total: true },
      { header: 'Prof. Tax (₹)', width: 10, fmt: '#,##0.00', total: true },
      { header: 'Advance / Other Cuts (₹)', width: 13, fmt: '#,##0.00', total: true },
      { header: 'Bonus / Extras (₹)', width: 12, fmt: '#,##0.00', total: true },
      { header: 'Total Cuts (₹)', width: 12, fmt: '#,##0.00', total: true },
      { header: 'Pay to Bank (₹)', width: 14, red: true, fmt: '#,##0.00', total: true },
      { header: 'Bank A/C', width: 18 },
      { header: 'IFSC', width: 13 },
    ],
  });
  // Month status goes in the title block (the summary headers must stay intact).
  wb.worksheets[0]!.getCell(1, 1).value = monthLabel(month) + (locked ? " (Locked)" : " (Not locked yet)");
  return wb;
};


export interface OtRegisterFigures {
  empCode: string;
  otHours: number;
  perHourRate: number;
  otAmount: number;
  weeklyOffDays: number;
  weeklyOffAmount: number;
  holidayDays: number;
  holidayAmount: number;
}

/** OT register: same layout, overtime hours for each day, then the OT figures from the OT screen (no salary). */
export const buildOtRegister = async (sheets: TimesheetEmployee[], dates: string[], location: string, figures: OtRegisterFigures[]): Promise<Workbook> => {
  const byCode = new Map(figures.map((f) => [f.empCode, f]));
  const rows: RegisterRow[] = [];
  for (const s of sheets) {
    const f = byCode.get(s.employeeCode);
    if (!f) continue; // only people with OT, weekly-off or holiday work are listed
    const values = dates.map((date) => {
      const d = s.days[date];
      return !d || !d.status ? null : round2((d.overtimeMinutes || 0) / 60);
    });
    rows.push({
      empCode: s.employeeCode,
      name: s.employeeName,
      values,
      workedDays: values.filter((v) => (v ?? 0) > 0).length || (f.weeklyOffDays + f.holidayDays > 0 ? LOW_DAYS : 0),
      summary: [f.otHours, f.perHourRate, f.otAmount, f.weeklyOffDays, f.weeklyOffAmount, f.holidayDays, f.holidayAmount, round2(f.otAmount + f.weeklyOffAmount + f.holidayAmount)],
    });
  }
  return buildRegisterWorkbook({
    sheetName: 'Overtime',
    month: monthOf(dates),
    location,
    dates,
    offDates: offDatesOf(sheets, dates),
    rows: sortRows(rows),
    dayFormat: 'General',
    summaryColumns: [
      { header: 'Total OT Hours', width: 9, fmt: 'General' },
      { header: 'Per Hour Rate (₹)', width: 11, fmt: '#,##0.00' },
      { header: 'OT Amount (₹)', width: 12, fmt: '#,##0.00' },
      { header: 'Weekly-off Days Worked', width: 12, fmt: 'General' },
      { header: 'Weekly-off Amount (₹)', width: 13, fmt: '#,##0.00' },
      { header: 'Holiday Days Worked', width: 11, fmt: 'General' },
      { header: 'Holiday Amount (₹)', width: 13, fmt: '#,##0.00' },
      { header: 'Total OT Payable (₹)', width: 14, red: true, fmt: '#,##0.00' },
    ],
  });
};

export const registerFilename = (kind: string, dates: string[], location: string): string => {
  const place = location.replace(/[^A-Za-z0-9]+/g, '_').replace(/^_|_$/g, '') || 'All';
  const range = dates.length ? (dates[0]!.slice(0, 7) === dates[dates.length - 1]!.slice(0, 7) ? dates[0]!.slice(0, 7) : `${dates[0]}_to_${dates[dates.length - 1]}`) : 'month';
  return `ColorMyles_${kind}_Register_${place}_${range}.xlsx`;
};
