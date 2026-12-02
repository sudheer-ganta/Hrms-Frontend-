import { test } from 'node:test';
import assert from 'node:assert/strict';
import ExcelJS from 'exceljs';
import type { AttendanceDay, TimesheetEmployee } from '../src/types';
import { buildOtRegister } from '../src/lib/monthlyRegisterExport';

const day = (businessDate: string, over: Partial<AttendanceDay> = {}): AttendanceDay => ({
  employeeCode: '1223', employeeName: 'Thiriveedi Reddamma', businessDate, siteId: 's1', siteName: 'Budigere',
  status: 'PRESENT', statusLabel: 'Present', firstIn: '09:01', lastOut: '18:31', workMinutes: 540, overtimeMinutes: 60,
  isLate: false, lateMinutes: 0, earlyCheckoutMinutes: 0, isWeeklyOff: false, isHoliday: false, isPaidHoliday: false,
  holidayName: null, offDayWorkFraction: 0, offDayWorkAsNormalDay: false, policyVersion: 1, vendorStatus: null,
  origins: ['DEVICE'], sourceIds: [], manualOverride: false, adjustmentId: null, requestId: null, inProgress: false, ...over,
} as AttendanceDay);

const build = async () => {
  const dates = ['2026-11-14', '2026-11-15', '2026-11-16'];
  const sheets: TimesheetEmployee[] = [{
    employeeCode: '1223', employeeName: 'Thiriveedi Reddamma', siteId: 's1', siteName: 'Budigere',
    days: {
      '2026-11-14': day('2026-11-14'),
      '2026-11-15': day('2026-11-15', { status: 'WEEKLY_OFF', isWeeklyOff: true, firstIn: '09:05', lastOut: '17:30', workMinutes: 475, overtimeMinutes: 0, offDayWorkFraction: 1 }),
      '2026-11-16': day('2026-11-16', { firstIn: '09:00', lastOut: '17:35', overtimeMinutes: 0 }),
    },
    totals: { presentDays: 2, halfDays: 0, leaveDays: 0, absentDays: 0, offDays: 1, missedPunchDays: 0, workMinutes: 0, breakMinutes: 0, overtimeMinutes: 60, lateDays: 0 },
  }];
  return buildOtRegister(sheets, dates, 'All locations', [
    { empCode: '1223', otHours: 1, perHourRate: 63.72, otAmount: 127.44, weeklyOffDays: 1, weeklyOffAmount: 1019.54, holidayDays: 0, holidayAmount: 0 },
  ]);
};

test('OT report opens on a clean daily list with check-in, check-out, hours at work and OT hours', async () => {
  const wb = await build();
  // Round-trip through the file so the sheet order is what Excel will show.
  const loaded = new ExcelJS.Workbook();
  await loaded.xlsx.load(await wb.xlsx.writeBuffer());
  assert.deepEqual(loaded.worksheets.map((w) => w.name), ['OT Daily', 'Month Grid']);

  const ws = loaded.getWorksheet('OT Daily')!;
  const header = ['Emp Code', 'Employee Name', 'Date', 'Day', 'What was worked', 'Check-in', 'Check-out', 'Hours at Work', 'OT Hours', 'Weekly-off / Holiday Days', 'Payable (₹)'];
  assert.deepEqual(header.map((_, i) => ws.getCell(4, i + 1).value), header);

  // 14 Nov: a normal OT day
  assert.equal(ws.getCell(5, 3).value, '14-11-2026');
  assert.equal(ws.getCell(5, 4).value, 'Saturday');
  assert.equal(ws.getCell(5, 5).value, 'Overtime');
  assert.equal(ws.getCell(5, 6).value, '09:01');
  assert.equal(ws.getCell(5, 7).value, '18:31');
  assert.equal(ws.getCell(5, 8).value, '9:00');
  assert.equal(ws.getCell(5, 9).value, 1);
  // 15 Nov: Sunday worked, paid as a weekly off, no OT hours
  assert.match(String(ws.getCell(6, 5).value), /Weekly off worked/);
  assert.equal(ws.getCell(6, 6).value, '09:05');
  assert.equal(ws.getCell(6, 7).value, '17:30');
  assert.equal(ws.getCell(6, 8).value, '7:55');
  assert.equal(ws.getCell(6, 10).value, 1);
  // 16 Nov has no OT: not listed. Next line is the person's total with the money.
  assert.match(String(ws.getCell(7, 2).value), /^Total: Thiriveedi Reddamma/);
  assert.equal(ws.getCell(7, 9).value, 1);
  assert.equal(ws.getCell(7, 10).value, 1);
  assert.equal(ws.getCell(7, 11).value, 1146.98);
});

test('Month Grid keeps the register layout: OT hours per date, WO on a worked weekly off, and WO x1 in the total', async () => {
  const wb = await build();
  const grid = wb.getWorksheet('Month Grid')!;
  assert.equal(grid.getCell(3, 3).value, 1); // 14 Nov
  assert.equal(grid.getCell(3, 4).value, 'WO'); // 15 Nov
  assert.equal(grid.getCell(3, 5).value, 0); // 16 Nov
  assert.equal(grid.getCell(4, 2).value, 'Total');
  assert.equal(grid.getCell(4, 4).value, 'WO ×1');
});
