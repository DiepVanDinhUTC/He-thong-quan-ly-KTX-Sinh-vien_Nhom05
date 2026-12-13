const vietnamDate = (value) => {
  if (!value) return '';
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? '' : date.toLocaleString('vi-VN', { timeZone: 'Asia/Ho_Chi_Minh' });
};

export const debtExportFilename = (now = new Date()) => {
  const date = new Date(now.getTime() + 7 * 60 * 60 * 1000).toISOString().slice(0, 10);
  return `Cong-no-sinh-vien-${date}.xlsx`;
};

// Export all filtered rows, independently of the current table page.
export const buildDebtWorkbook = (XLSX, invoices, { query = '', overdue = false, now = new Date() } = {}) => {
  const headers = ['STT', 'Mã sinh viên', 'Họ và tên', 'Tòa nhà', 'Phòng', 'Loại hóa đơn', 'Mã hóa đơn', 'Kỳ hóa đơn', 'Hạn thanh toán', 'Số ngày quá hạn', 'Còn phải thu (VNĐ)'];
  const details = invoices.map((invoice, index) => {
    const room = invoice.hopDong?.phong || invoice.militaryUtilityPeriod?.phong;
    return [
      index + 1, String(invoice.maSinhVien || ''), invoice.sinhVien?.hoTen || '',
      room?.toaNha?.tenToaNha || room?.tenToaNha || room?.maToaNha || '', String(room?.soPhong || invoice.hopDong?.maPhong || ''),
      invoice.invoiceType === 'CONTRACT' ? 'Hợp đồng nội trú' : invoice.militaryUtilityPeriod ? 'Điện nước GDQP' : 'Hóa đơn tháng',
      String(invoice.id || ''), invoice.invoiceType === 'CONTRACT' ? '' : String(invoice.periodStart || '').slice(0, 7),
      vietnamDate(invoice.dueAt), Number(invoice.overdueDays || 0), Number(invoice.totalAmount || 0)
    ];
  });
  const total = invoices.reduce((sum, invoice) => sum + Number(invoice.totalAmount || 0), 0);
  const sheet = XLSX.utils.aoa_to_sheet([
    ['CÔNG NỢ SINH VIÊN'],
    [`Thời điểm xuất: ${vietnamDate(now)}`],
    [`Bộ lọc: ${overdue ? 'Chỉ khoản quá hạn' : 'Tất cả khoản còn nợ'} · Từ khóa: ${query || '(không có)'}`],
    [`${invoices.length} khoản nợ · ${new Set(invoices.map((invoice) => invoice.maSinhVien)).size} sinh viên`],
    headers, ...details,
    ['', 'TỔNG CỘNG', '', '', '', '', '', '', '', '', total]
  ]);
  const totalRow = 6 + invoices.length;
  if (invoices.length) sheet[`K${totalRow}`] = { t: 'n', f: `SUM(K6:K${totalRow - 1})`, v: total, z: '#,##0" ₫"' };
  for (let row = 6; row <= totalRow; row += 1) {
    if (sheet[`K${row}`]) sheet[`K${row}`].z = '#,##0" ₫"';
  }
  sheet['!cols'] = [6, 18, 28, 26, 14, 24, 40, 16, 24, 20, 24].map((wch) => ({ wch }));
  sheet['!autofilter'] = { ref: `A5:K${Math.max(5, totalRow - 1)}` };
  sheet['!merges'] = [0, 1, 2, 3].map((r) => ({ s: { r, c: 0 }, e: { r, c: 10 } }));
  const workbook = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(workbook, sheet, 'Cong no sinh vien');
  return workbook;
};
