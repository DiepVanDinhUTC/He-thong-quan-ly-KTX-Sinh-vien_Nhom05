import React, { useEffect, useState } from 'react';
import { paymentApi } from '../services/paymentApi';
import ListPagination, { useListPagination } from '../components/ListPagination';
import { Download } from 'lucide-react';
import { buildDebtWorkbook, debtExportFilename } from '../utils/debtExcel';

const money = (value) => `${Number(value || 0).toLocaleString('vi-VN')} ₫`;
const field = 'block w-full rounded-lg border border-slate-300 px-3 py-2 mt-1';
export const debtRows = (invoices, now = Date.now()) => invoices.filter((row) => row.status === 'UNPAID' && row.totalAmount > 0).map((row) => ({ ...row, overdueDays: row.dueAt ? Math.max(0, Math.ceil((now - new Date(row.dueAt).getTime()) / 86400000)) : 0 }));

export function FinanceDebts() {
  const [rows, setRows] = useState([]);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(true);
  const [query, setQuery] = useState('');
  const [overdue, setOverdue] = useState(false);
  const [exporting, setExporting] = useState(false);
  useEffect(() => {
    let active = true;
    Promise.all([paymentApi.monthlyInvoices(), paymentApi.contractInvoices()]).then(([monthly, contracts]) => {
      if (active) setRows(debtRows([...(monthly.monthlyInvoices || []), ...(contracts.contractInvoices || [])]));
    }).catch(() => { if (active) setError('Không thể tải công nợ. Hãy mở lại mục này để thử lại.'); }).finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, []);
  const filtered = rows.filter((row) => (!overdue || row.overdueDays > 0) && [row.maSinhVien, row.sinhVien?.hoTen, row.id, row.hopDong?.phong?.maToaNha, row.hopDong?.phong?.soPhong, row.militaryUtilityPeriod?.phong?.maToaNha, row.militaryUtilityPeriod?.phong?.soPhong].some((value) => String(value || '').toLocaleLowerCase('vi').includes(query.toLocaleLowerCase('vi'))));
  const pagination = useListPagination(filtered, `${query}:${overdue}`);
  const exportExcel = async () => {
    setExporting(true);
    setError('');
    try {
      const XLSX = await import('xlsx');
      const now = new Date();
      const workbook = buildDebtWorkbook(XLSX, filtered, { query, overdue, now });
      XLSX.writeFile(workbook, debtExportFilename(now));
    } catch {
      setError('Không thể xuất file Excel công nợ. Vui lòng thử lại.');
    } finally {
      setExporting(false);
    }
  };
  return <section className="space-y-4 rounded-2xl border bg-white p-5">
    <div className="flex flex-wrap items-center justify-between gap-3">
      <h3 className="text-lg font-bold">Công nợ tất cả các kỳ</h3>
      <button type="button" onClick={exportExcel} disabled={loading || exporting || !filtered.length} className="inline-flex items-center gap-2 rounded-lg bg-emerald-700 px-4 py-2 text-sm font-semibold text-white hover:bg-emerald-800 disabled:cursor-not-allowed disabled:opacity-50"><Download className="h-4 w-4" />{exporting ? 'Đang xuất…' : 'Xuất Excel công nợ'}</button>
    </div>
    <p className="text-xs text-slate-500">File Excel gồm toàn bộ khoản nợ khớp bộ lọc, trên tất cả các trang.</p>
    <p className="text-sm text-slate-600">{filtered.length} khoản · {new Set(filtered.map((row) => row.maSinhVien)).size} sinh viên · Tổng còn nợ: <strong>{money(filtered.reduce((sum, row) => sum + Number(row.totalAmount), 0))}</strong></p>
    <div className="flex flex-wrap items-center gap-4"><input aria-label="Tìm công nợ" placeholder="Mã SV, họ tên, hóa đơn, tòa, phòng…" className={`${field} max-w-md`} value={query} onChange={(event) => setQuery(event.target.value)} /><label className="text-sm"><input type="checkbox" checked={overdue} onChange={(event) => setOverdue(event.target.checked)} /> Chỉ khoản quá hạn</label></div>
    {error && <p role="alert" className="text-rose-700">{error}</p>}
    {loading ? <p role="status">Đang tải công nợ…</p> : <><div className="overflow-x-auto"><table className="w-full text-left text-sm"><thead><tr className="border-b"><th className="p-3">Sinh viên</th><th className="p-3">Hóa đơn / phòng</th><th className="p-3">Hạn thanh toán</th><th className="p-3">Tuổi nợ</th><th className="p-3 text-right">Còn phải thu</th></tr></thead><tbody>{pagination.items.map((row) => <tr key={`${row.invoiceType || 'MONTHLY'}:${row.id}`} className="border-b"><td className="p-3">{row.sinhVien?.hoTen}<p className="text-xs text-slate-500">{row.maSinhVien}</p></td><td className="p-3">{row.id}<p className="text-xs text-slate-500">{row.hopDong?.phong?.maToaNha || row.militaryUtilityPeriod?.phong?.maToaNha} · {row.hopDong?.phong?.soPhong || row.militaryUtilityPeriod?.phong?.soPhong}</p></td><td className="p-3">{row.dueAt ? new Date(row.dueAt).toLocaleString('vi-VN') : 'Chưa có hạn'}</td><td className={`p-3 ${row.overdueDays ? 'font-semibold text-rose-700' : ''}`}>{row.overdueDays ? `${row.overdueDays} ngày quá hạn` : 'Chưa quá hạn'}</td><td className="p-3 text-right font-semibold">{money(row.totalAmount)}</td></tr>)}</tbody></table></div>{!filtered.length && <p>Không có khoản nợ phù hợp.</p>}<ListPagination pagination={pagination} label="khoản nợ" /></>}
  </section>;
}

export function FinanceCashBook({ canClose }) {
  const [book, setBook] = useState(null);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [busy, setBusy] = useState(false);
  const [opening, setOpening] = useState('0');
  const [actual, setActual] = useState('');
  const [note, setNote] = useState('');
  const load = async () => {
    setError('');
    try { setBook(await paymentApi.cashBook()); } catch (err) { setError(err.response?.data?.message || 'Không thể tải sổ quỹ.'); }
  };
  useEffect(() => { load(); }, []);
  const submit = async (event) => {
    event.preventDefault(); setBusy(true); setError(''); setNotice('');
    try {
      const result = await paymentApi.closeCash({ previousId: book.previous?.id || null, openingAmount: Number(opening), actualAmount: Number(actual), note });
      setNotice(result.message); setNote(''); setActual(''); await load();
    } catch (err) { setError(err.response?.data?.message || 'Không thể chốt quỹ.'); } finally { setBusy(false); }
  };
  const expected = book ? (book.previous ? book.openingAmount : Number(opening || 0)) + book.collected - book.paidOut : 0;
  return <section className="space-y-4 rounded-2xl border bg-white p-5">
    <div className="flex items-center justify-between"><h3 className="text-lg font-bold">Sổ tiền mặt và kiểm kê quỹ</h3><button type="button" disabled={busy} onClick={load} className="rounded-lg border px-3 py-2">Làm mới</button></div>
    <p className="text-sm text-slate-600">Từ lần chốt gần nhất đến hiện tại. Khoản đã chi thực tế được tính vào quỹ dù đang chờ kế toán xác minh. Chuyển khoản và VNPAY được theo dõi trong Quản lý thu chi.</p>
    {error && <p role="alert" className="text-rose-700">{error}</p>}{notice && <p role="status" className="text-emerald-700">{notice}</p>}
    {book && <>
      <div className="grid gap-3 sm:grid-cols-4">{[['Tồn đầu', book.previous ? book.openingAmount : opening], ['Thực thu tiền mặt', book.collected], ['Thực chi tiền mặt', book.paidOut], ['Tồn theo sổ', expected]].map(([label, value]) => <div key={label} className="rounded-xl bg-slate-50 p-4"><p className="text-xs text-slate-600">{label}</p><strong>{money(value)}</strong></div>)}</div>
      {canClose && <form onSubmit={submit} className="grid items-end gap-4 rounded-xl border p-4 sm:grid-cols-2">
        {!book.previous && <label className="text-sm">Tồn đầu trước các giao dịch trong hệ thống (₫)<input className={field} type="number" min="0" max="9000000000000" step="1" required value={opening} onChange={(event) => setOpening(event.target.value)} /></label>}
        <label className="text-sm">Tiền thực tế kiểm đếm (₫)<input className={field} type="number" min="0" max="9000000000000" step="1" required value={actual} onChange={(event) => setActual(event.target.value)} /></label>
        <label className="text-sm">Nội dung kiểm kê / người nhận bàn giao<textarea className={field} required minLength="5" maxLength="1000" value={note} onChange={(event) => setNote(event.target.value)} /></label>
        <p className="text-sm">Chênh lệch dự kiến: <strong>{actual === '' ? 'Chưa kiểm đếm' : money(Number(actual) - expected)}</strong></p><button disabled={busy} className="rounded-lg bg-blue-700 px-4 py-3 font-semibold text-white disabled:opacity-50">{busy ? 'Đang lưu…' : 'Lưu biên bản chốt quỹ'}</button>
      </form>}
      <h4 className="font-semibold">Lịch sử 30 lần chốt gần nhất</h4><div className="overflow-x-auto"><table className="w-full text-left text-sm"><thead><tr><th className="p-2">Thời điểm / người chốt</th><th className="p-2">Tồn sổ</th><th className="p-2">Thực tế</th><th className="p-2">Chênh lệch</th><th className="p-2">Nội dung</th></tr></thead><tbody>{book.history.map((row) => <tr key={row.id} className="border-t"><td className="p-2">{new Date(row.closedAt).toLocaleString('vi-VN')}<p className="text-xs text-slate-500">{row.createdById}</p></td><td className="p-2">{money(row.expectedAmount)}</td><td className="p-2">{money(row.actualAmount)}</td><td className={`p-2 ${row.difference ? 'text-rose-700' : ''}`}>{money(row.difference)}</td><td className="p-2 whitespace-pre-wrap">{row.note}</td></tr>)}</tbody></table>{!book.history.length && <p>Chưa có biên bản chốt quỹ.</p>}</div>
      <details><summary className="cursor-pointer font-semibold text-blue-700">Giao dịch tiền mặt từ lần chốt gần nhất ({book.movements.length})</summary><ul className="space-y-2 py-3 text-sm">{book.movements.map((row) => <li key={row.id}>{new Date(row.occurredAt).toLocaleString('vi-VN')} · {row.invoiceId || row.id} · {money(row.signedAmount)}</li>)}</ul></details>
    </>}
  </section>;
}

export function printFinanceReceipt(row) {
  const popup = window.open('', '_blank', 'width=800,height=700');
  if (!popup) return;
  popup.document.title = `Chứng từ ${row.id}`;
  const title = popup.document.createElement('h1');
  title.textContent = row.transactionType === 'COLLECTION' ? 'BIÊN LAI THU TIỀN KTX' : 'PHIẾU CHI / HOÀN TIỀN KTX';
  popup.document.body.append(title);
  for (const [label, value] of [['Mã giao dịch', row.id], ['Hóa đơn / hợp đồng', row.invoiceId || row.ticket?.id], ['Sinh viên', row.sinhVien?.hoTen || row.maSinhVien], ['Số tiền', money(row.amount)], ['Phương thức', row.method], ['Thời điểm', new Date(row.executedAt || row.createdAt).toLocaleString('vi-VN')], ['Mã chứng từ / tham chiếu', row.executionReference || row.bankReference], ['Trạng thái', row.status === 'CONFIRMED' ? 'Đã xác minh' : 'Đã thực hiện, chờ đối chiếu'], ['Nội dung', row.description]]) {
    const paragraph = popup.document.createElement('p'); paragraph.textContent = `${label}: ${value || '—'}`; popup.document.body.append(paragraph);
  }
  popup.focus(); popup.print();
}
