import type { EmployeePayrollSummary } from '../types';
import { buildPaidDaysBreakup, buildSlipView, dotDate, payslipCompany } from './payslipLayout';
import { monthLabel } from './businessDate';

/**
 * The payslip as a real A4 PDF: drawn as text and lines (sharp at any zoom, text can be selected and searched, a few
 * KB), not a picture of the screen. Every figure comes from the same backend payroll summary the on-screen slip uses.
 * jsPDF loads only when someone clicks Download.
 */
type RGB = [number, number, number];
const NAVY: RGB = [1, 22, 56];
const ACCENT: RGB = [17, 132, 176];
const INK: RGB = [15, 23, 42];
const MUTED: RGB = [100, 116, 139];
const LINE: RGB = [203, 213, 225];
const SOFT: RGB = [244, 247, 250];
const TOTAL: RGB = [255, 247, 205];

const PAGE_W = 210;
const PAGE_H = 297;
const M = 14; // page margin
const W = PAGE_W - M * 2;
const BOTTOM = PAGE_H - 16;

/** The standard PDF fonts have no rupee sign. */
const pdfText = (s: string) => s.replace(/₹/g, 'Rs. ');
const money = (n: number) => n.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const moneyOrDash = (n: number | undefined) => (n ? money(n) : '-');

interface Col { w: number; align?: 'left' | 'right' | 'center' }

async function loadImage(url: string): Promise<{ data: string; format: 'JPEG' | 'PNG' } | null> {
  try {
    const res = await fetch(url);
    if (!res.ok) return null;
    const blob = await res.blob();
    const data: string = await new Promise((resolve, reject) => {
      const r = new FileReader();
      r.onload = () => resolve(String(r.result));
      r.onerror = () => reject(r.error);
      r.readAsDataURL(blob);
    });
    return { data, format: blob.type.includes('png') ? 'PNG' : 'JPEG' };
  } catch {
    return null;
  }
}

/** Builds the payslip document (also used by tests). `logoOverride` skips fetching the logo. */
export async function buildPayslipPdf(summary: EmployeePayrollSummary, logoOverride?: { data: string; format: 'JPEG' | 'PNG' } | null) {
  const { jsPDF } = await import('jspdf');
  const doc = new jsPDF({ unit: 'mm', format: 'a4', orientation: 'portrait' });
  const company = payslipCompany(summary.company);
  const slip = buildSlipView(summary);
  const bk = buildPaidDaysBreakup(summary);
  const logo = logoOverride !== undefined ? logoOverride : await loadImage(company.logo);

  let y = M;
  const color = (c: RGB) => doc.setTextColor(c[0], c[1], c[2]);
  const fill = (c: RGB) => doc.setFillColor(c[0], c[1], c[2]);
  const stroke = (c: RGB) => doc.setDrawColor(c[0], c[1], c[2]);
  const font = (size: number, style: 'normal' | 'bold' = 'normal', c: RGB = INK) => { doc.setFont('helvetica', style); doc.setFontSize(size); color(c); };
  const newPage = () => { doc.addPage(); y = M; };
  const ensure = (h: number) => { if (y + h > BOTTOM) newPage(); };

  // ---- letterhead ----
  const logoSize = 17;
  if (logo) doc.addImage(logo.data, logo.format, M, y, logoSize, logoSize);
  const textX = logo ? M + logoSize + 5 : M;
  font(17, 'bold', NAVY);
  doc.text(company.name, textX, y + 7);
  if (company.address) {
    font(8, 'normal', MUTED);
    doc.text(doc.splitTextToSize(pdfText(company.address), 120), textX, y + 12);
  }
  // title block on the right
  font(8, 'bold', ACCENT);
  doc.text('PAYSLIP', PAGE_W - M, y + 5, { align: 'right' });
  font(12, 'bold', NAVY);
  doc.text(monthLabel(summary.month), PAGE_W - M, y + 11.5, { align: 'right' });
  y += logoSize + 3;
  stroke(NAVY); doc.setLineWidth(0.6); doc.line(M, y, PAGE_W - M, y);
  y += 6;

  // ---- employee details (3 columns of label / value) ----
  const info: [string, string][] = [
    ['Employee ID', summary.empCode], ['Name', summary.name], ['Designation', summary.designation || '-'],
    ['Date of joining', dotDate(summary.doj) || '-'], ['UAN number', summary.uanNumber || '-'], ['ESI IP number', summary.esiNumber || '0'],
    ['Total days in month', String(summary.monthDays)], ['Days paid (incl. Sundays & holidays)', String(summary.payableDays)], ['Days absent / unpaid', String(summary.lopDays)],
  ];
  const boxH = 3 * 10 + 3;
  fill(SOFT); stroke(LINE); doc.setLineWidth(0.2);
  doc.roundedRect(M, y, W, boxH, 1.5, 1.5, 'FD');
  const colW = W / 3;
  info.forEach(([label, value], i) => {
    const cx = M + (i % 3) * colW + 4;
    const cy = y + 5.5 + Math.floor(i / 3) * 10;
    font(7.5, 'normal', MUTED);
    doc.text(pdfText(label), cx, cy);
    font(9.5, 'bold', INK);
    doc.text(doc.splitTextToSize(pdfText(value), colW - 6)[0] ?? '', cx, cy + 4.6);
  });
  y += boxH + 5;

  // ---- generic table ----
  const lineH = 3.5;
  const drawTable = (
    x: number, cols: Col[], head: string[] | null, rows: (string | number)[][],
    opts: { boldRows?: Set<number>; fills?: Map<number, RGB>; title?: string } = {},
  ) => {
    const tw = cols.reduce((a, c) => a + c.w, 0);
    const wrapped = (r: (string | number)[]) => r.map((v, i) => doc.splitTextToSize(pdfText(String(v)), cols[i].w - 4) as string[]);
    const heightOf = (cells: string[][]) => Math.max(...cells.map((c) => c.length)) * lineH + 2.0;
    const drawRow = (cells: string[][], rh: number, o: { head?: boolean; bold?: boolean; bg?: RGB }) => {
      if (o.head) { fill(NAVY); doc.rect(x, y, tw, rh, 'F'); }
      else if (o.bg) { fill(o.bg); doc.rect(x, y, tw, rh, 'F'); }
      let cx = x;
      cells.forEach((lines, i) => {
        font(o.head ? 8 : 8.5, o.head || o.bold ? 'bold' : 'normal', o.head ? [255, 255, 255] : INK);
        const align = cols[i].align ?? 'left';
        const tx = align === 'right' ? cx + cols[i].w - 2 : align === 'center' ? cx + cols[i].w / 2 : cx + 2;
        lines.forEach((ln, li) => doc.text(ln, tx, y + 3.9 + li * lineH, { align }));
        cx += cols[i].w;
      });
      if (!o.head) { stroke(LINE); doc.setLineWidth(0.15); doc.line(x, y + rh, x + tw, y + rh); }
      y += rh;
    };
    if (opts.title) { ensure(14); font(9, 'bold', NAVY); doc.text(opts.title, x, y + 3); y += 5; }
    const headCells = head ? wrapped(head) : null;
    const headH = headCells ? heightOf(headCells) + 0.8 : 0;
    ensure(headH + 8);
    if (headCells) drawRow(headCells, headH, { head: true });
    rows.forEach((r, idx) => {
      const cells = wrapped(r);
      const rh = heightOf(cells);
      if (y + rh > BOTTOM) { newPage(); if (headCells) drawRow(headCells, headH, { head: true }); }
      drawRow(cells, rh, { bold: opts.boldRows?.has(idx), bg: opts.fills?.get(idx) });
    });
    // outer frame
    return tw;
  };

  // ---- days paid + extra pay ----
  const paidRows: (string | number)[][] = [
    ['Days worked', bk.workedDays], ['Sundays / weekly offs (paid)', bk.weeklyOffDays],
    ['Paid holidays', bk.holidayDays], ['Paid leave', bk.paidLeaveDays], ['Total days paid', bk.paidDays],
  ];
  const paidStart = y;
  drawTable(M, [{ w: 46 }, { w: 14, align: 'right' }], ['Paid days breakup', 'Days'], paidRows, { boldRows: new Set([4]), fills: new Map([[4, SOFT]]) });
  const afterPaid = y;
  if (bk.extraPay.rows.length) {
    y = paidStart;
    drawTable(M + 66, [{ w: 46 }, { w: 17, align: 'right' }, { w: 33, align: 'right' }, { w: 20, align: 'right' }], ['Extra pay', 'Worked', 'Rate', 'Amount'],
      [...bk.extraPay.rows.map((r) => [r.label, r.quantity, r.rate, money(r.amount)]), ['Total extra pay', '', '', money(bk.extraPay.total)]],
      { boldRows: new Set([bk.extraPay.rows.length]), fills: new Map([[bk.extraPay.rows.length, SOFT]]) });
    y = Math.max(y, afterPaid);
  }
  y += 5;

  // ---- earnings and deductions ----
  const earn = slip.earnings.filter((r) => r.label === 'Basic Pay' || r.amount !== 0 || (r.fixed ?? 0) !== 0);
  const ded = slip.deductions.filter((r) => r.label === 'PF' || r.label === 'PT' || r.amount !== 0);
  const n = Math.max(earn.length, ded.length);
  const rows: (string | number)[][] = [];
  for (let i = 0; i < n; i++) {
    const e = earn[i]; const d = ded[i];
    rows.push([e?.label ?? '', e ? moneyOrDash(e.fixed) : '', e ? moneyOrDash(e.amount) : '', d?.label ?? '', d ? moneyOrDash(d.amount) : '']);
  }
  rows.push(['Total earnings', money(slip.totalFixed), money(slip.totalEarnings), 'Total deductions', money(slip.totalDeductions)]);
  drawTable(M, [{ w: 58 }, { w: 24, align: 'right' }, { w: 26, align: 'right' }, { w: 48 }, { w: 26, align: 'right' }],
    ['Earnings', 'Fixed wages', 'Amount', 'Deductions', 'Amount'], rows,
    { boldRows: new Set([rows.length - 1]), fills: new Map([[rows.length - 1, TOTAL]]) });

  // ---- net pay ----
  ensure(24);
  y += 3;
  fill(NAVY); doc.roundedRect(M, y, W, 11, 1.5, 1.5, 'F');
  font(10, 'bold', [255, 255, 255]);
  doc.text('NET PAY', M + 5, y + 7.2);
  doc.text(pdfText(`Rs. ${money(slip.netPay)}`), PAGE_W - M - 5, y + 7.2, { align: 'right' });
  y += 15;
  font(8, 'normal', MUTED); doc.text('Amount in words', M, y);
  font(9, 'bold', INK); doc.text(doc.splitTextToSize(pdfText(summary.netPayableWords || ''), W), M, y + 4.4);
  y += 12;

  // ---- employer contributions (information only) ----
  if (summary.pfWages !== undefined && summary.employerPf > 0) {
    const emp: [string, number | undefined][] = [
      ['PF wages', summary.pfWages], ['Employee PF (deducted above)', summary.pfDeduction], ['Employer EPF', summary.employerEpf],
      ['Employer pension (EPS)', summary.employerEps], ['PF admin charge', summary.employerPfAdmin], ['EDLI', summary.employerEdli],
      ...(summary.employerEsic > 0 ? ([['Employer ESIC', summary.employerEsic]] as [string, number][]) : []),
    ];
    const items = emp.filter(([, v]) => v !== undefined) as [string, number][];
    const pairs: (string | number)[][] = [];
    for (let i = 0; i < items.length; i += 2) {
      const a = items[i]; const b = items[i + 1];
      pairs.push([a[0], money(a[1]), b ? b[0] : '', b ? money(b[1]) : '']);
    }
    drawTable(M, [{ w: 62 }, { w: 29, align: 'right' }, { w: 62 }, { w: 29, align: 'right' }],
      ['Component', 'Amount', 'Component', 'Amount'], pairs, { title: 'Employer contributions (not deducted from salary)' });
    y += 4;
  }

  // ---- footer on every page ----
  const pages = doc.getNumberOfPages();
  for (let p = 1; p <= pages; p++) {
    doc.setPage(p);
    stroke(LINE); doc.setLineWidth(0.2); doc.line(M, PAGE_H - 13, PAGE_W - M, PAGE_H - 13);
    font(7.5, 'normal', MUTED);
    doc.text(company.footer, M, PAGE_H - 9);
    if (summary.isProvisional) doc.text('Provisional: this month is still open, so these figures can change until payroll is closed.', M, PAGE_H - 5.5);
    doc.text(`Page ${p} of ${pages}`, PAGE_W - M, PAGE_H - 9, { align: 'right' });
  }
  return doc;
}

export async function downloadPayslipPdf(summary: EmployeePayrollSummary, fileName: string): Promise<void> {
  (await buildPayslipPdf(summary)).save(fileName);
}
