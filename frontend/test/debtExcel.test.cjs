const test = require('node:test');
const assert = require('node:assert/strict');
const XLSX = require('xlsx');

test('export includes all filtered invoices and preserves identifiers and numeric amounts after XLSX roundtrip', async () => {
  const { buildDebtWorkbook } = await import('../src/utils/debtExcel.js');
  const invoices = Array.from({ length: 26 }, (_, index) => ({
    id: `HD-${index}`, maSinhVien: '001234', sinhVien: { hoTen: 'Nguyễn Văn An' },
    status: 'UNPAID', totalAmount: 125000, overdueDays: 3,
    periodStart: '2026-11-01T00:00:00.000Z', dueAt: '2026-11-30T17:00:00.000Z',
    hopDong: { phong: { soPhong: '0101', toaNha: { tenToaNha: 'Tòa A' } } }
  }));
  const workbook = buildDebtWorkbook(XLSX, invoices, { query: '001234', overdue: true });
  const saved = XLSX.read(XLSX.write(workbook, { type: 'buffer', bookType: 'xlsx' }), { type: 'buffer' });
  const sheet = saved.Sheets[saved.SheetNames[0]];
  assert.equal(sheet.B6.v, '001234');
  assert.equal(sheet.E6.v, '0101');
  assert.equal(sheet.C6.v, 'Nguyễn Văn An');
  assert.equal(sheet.K6.t, 'n');
  assert.equal(sheet.G31.v, 'HD-25');
  assert.equal(sheet.K32.f, 'SUM(K6:K31)');
  assert.equal(sheet.K32.v, 3250000);
  assert.equal(sheet['!autofilter'].ref, 'A5:K31');
  assert.match(sheet.A3.v, /Chỉ khoản quá hạn.*001234/);
  assert.equal(sheet.I6.v, new Date(invoices[0].dueAt).toLocaleString('vi-VN', { timeZone: 'Asia/Ho_Chi_Minh' }));
});

test('export supports contract and GDQP rooms and safely keeps text as text', async () => {
  const { buildDebtWorkbook } = await import('../src/utils/debtExcel.js');
  const workbook = buildDebtWorkbook(XLSX, [
    { id: 'contract', invoiceType: 'CONTRACT', maSinhVien: '0001', sinhVien: { hoTen: '=1+1' }, totalAmount: 100 },
    { id: 'military', maSinhVien: '0002', totalAmount: 200, militaryUtilityPeriod: { phong: { soPhong: '0202', maToaNha: 'A2' } } }
  ]);
  const sheet = workbook.Sheets[workbook.SheetNames[0]];
  assert.equal(sheet.C6.t, 's'); assert.equal(sheet.C6.f, undefined);
  assert.equal(sheet.F6.v, 'Hợp đồng nội trú');
  assert.equal(sheet.F7.v, 'Điện nước GDQP');
  assert.equal(sheet.D7.v, 'A2'); assert.equal(sheet.E7.v, '0202');
  assert.equal(sheet.K8.v, 300);
});

test('filename uses Vietnam date across the UTC day boundary', async () => {
  const { debtExportFilename } = await import('../src/utils/debtExcel.js');
  assert.equal(debtExportFilename(new Date('2026-12-14T18:00:00Z')), 'Cong-no-sinh-vien-2026-12-15.xlsx');
});
