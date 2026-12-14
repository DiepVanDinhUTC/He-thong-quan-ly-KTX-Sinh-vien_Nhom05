/* eslint-disable react/prop-types */
import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { CheckCircle2, Clock3, FileSpreadsheet, RefreshCw, Search, ShieldAlert, XCircle } from 'lucide-react';
import { studentApi } from '../services/studentApi';
import ListPagination, { useListPagination } from '../components/ListPagination';

const STATUSES = {
  NOT_REGISTERED: 'Chưa đăng ký',
  PROCESSING: 'Đang chờ xử lý',
  REGISTERED: 'Đã đăng ký thành công',
  NEEDS_DOCUMENTS: 'Cần bổ sung hồ sơ',
};

const statusFilters = Object.values(STATUSES);
const dateLabel = (value) => value ? new Date(value).toLocaleDateString('vi-VN') : '—';
const moneyLabel = (value) => `${Number(value || 0).toLocaleString('vi-VN')} đ`;
const buttonClass = 'inline-flex items-center justify-center gap-2 rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-50';
const primaryButtonClass = 'inline-flex items-center justify-center gap-2 rounded-lg bg-blue-700 px-3 py-2 text-sm font-semibold text-white hover:bg-blue-800 disabled:cursor-not-allowed disabled:opacity-50';
const rowButtonClass = 'inline-flex min-h-9 shrink-0 items-center justify-center gap-2 whitespace-nowrap rounded-lg border px-3 py-2 text-xs font-semibold shadow-sm transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 focus-visible:ring-offset-2 disabled:cursor-not-allowed disabled:opacity-50';

const statusStyle = {
  [STATUSES.NOT_REGISTERED]: 'bg-slate-100 text-slate-700',
  [STATUSES.PROCESSING]: 'bg-amber-100 text-amber-800',
  [STATUSES.REGISTERED]: 'bg-emerald-100 text-emerald-800',
  [STATUSES.NEEDS_DOCUMENTS]: 'bg-rose-100 text-rose-800',
};

const TemporaryResidenceManagement = () => {
  const [status, setStatus] = useState(STATUSES.NOT_REGISTERED);
  const [students, setStudents] = useState([]);
  const [search, setSearch] = useState('');
  const [loading, setLoading] = useState(true);
  const [savingIds, setSavingIds] = useState([]);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  const loadStudents = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const response = await studentApi.temporaryResidence(status);
      setStudents(Array.isArray(response.data) ? response.data : []);
    } catch (requestError) {
      setError(requestError.response?.data?.message || 'Không thể tải danh sách đăng ký tạm trú.');
    } finally {
      setLoading(false);
    }
  }, [status]);

  useEffect(() => { loadStudents(); }, [loadStudents]);

  const filteredStudents = useMemo(() => {
    const query = search.trim().toLocaleLowerCase('vi');
    return students.filter((student) => student.trangThaiTamTru === status && (!query || [
      student.maSV,
      student.hoTen,
      student.cccd,
      student.phone,
      student.lop,
      student.khoa,
      student.hopDong?.phong?.soPhong,
    ].filter(Boolean).join(' ').toLocaleLowerCase('vi').includes(query)));
  }, [students, search, status]);

  const pagination = useListPagination(filteredStudents, JSON.stringify([search, status]));

  const updateStatus = async (student, nextStatus) => {
    setSavingIds((current) => [...current, student.maSV]);
    setError('');
    setNotice('');
    try {
      const response = await studentApi.updateTemporaryResidenceStatus(student.maSV, nextStatus);
      setNotice(response.message || 'Đã cập nhật trạng thái đăng ký tạm trú.');
      setStudents((current) => current.map((item) => item.maSV === student.maSV
        ? { ...item, trangThaiTamTru: response.data?.trangThaiTamTru || nextStatus }
        : item));
    } catch (requestError) {
      setError(requestError.response?.data?.message || 'Không thể cập nhật trạng thái đăng ký tạm trú.');
    } finally {
      setSavingIds((current) => current.filter((id) => id !== student.maSV));
    }
  };

  const exportExcel = async () => {
    try {
      const XLSX = await import('xlsx');
      const rows = filteredStudents.map((student) => ({
        'Mã sinh viên': student.maSV,
        'Họ và tên': student.hoTen,
        'Ngày sinh': dateLabel(student.ngaySinh),
        'Giới tính': student.gioiTinh ? 'Nam' : 'Nữ',
        'Số CCCD': student.cccd,
        Lớp: student.lop,
        Khoa: student.khoa,
        'Số điện thoại': student.phone,
        Email: student.email,
        'Số phòng': student.hopDong?.phong?.soPhong || '',
        'Tòa nhà': student.hopDong?.phong?.toaNha?.tenToaNha || '',
        'Ngày bắt đầu nội trú': dateLabel(student.hopDong?.ngayBatDau),
        'Ngày kết thúc nội trú': dateLabel(student.hopDong?.ngayKetThuc),
        'Phí nội trú đã đóng': Number(student.hopDong?.tongTien || 0),
        'Ngày thanh toán': dateLabel(student.hopDong?.ngayThanhToan),
        'Trạng thái tạm trú': student.trangThaiTamTru,
      }));
      const worksheet = XLSX.utils.json_to_sheet(rows);
      worksheet['!cols'] = [
        { wch: 16 }, { wch: 28 }, { wch: 14 }, { wch: 12 }, { wch: 18 }, { wch: 18 },
        { wch: 24 }, { wch: 16 }, { wch: 30 }, { wch: 14 }, { wch: 24 }, { wch: 20 },
        { wch: 20 }, { wch: 22 }, { wch: 16 }, { wch: 26 },
      ];
      const workbook = XLSX.utils.book_new();
      XLSX.utils.book_append_sheet(workbook, worksheet, 'Dang ky tam tru');
      const fileDate = new Date().toISOString().slice(0, 10);
      XLSX.writeFile(workbook, `Danh-sach-tam-tru-${fileDate}.xlsx`);
    } catch {
      setError('Không thể xuất file Excel. Vui lòng thử lại.');
    }
  };

  const actionsFor = (student) => {
    const currentStatus = student.trangThaiTamTru;
    if (currentStatus === STATUSES.NOT_REGISTERED) {
      return <button type="button" disabled={savingIds.includes(student.maSV)} onClick={() => updateStatus(student, STATUSES.PROCESSING)} className={`${rowButtonClass} border-blue-200 bg-blue-50 text-blue-700 hover:border-blue-300 hover:bg-blue-100`}>
        <Clock3 className="h-4 w-4 shrink-0" />Chuyển chờ xử lý
      </button>;
    }
    if (currentStatus === STATUSES.PROCESSING) {
      return <div className="flex flex-wrap justify-end gap-2">
        <button type="button" disabled={savingIds.includes(student.maSV)} onClick={() => updateStatus(student, STATUSES.REGISTERED)} className={`${rowButtonClass} border-emerald-200 bg-emerald-50 text-emerald-700 hover:border-emerald-300 hover:bg-emerald-100`}>Đăng ký thành công</button>
        <button type="button" disabled={savingIds.includes(student.maSV)} onClick={() => updateStatus(student, STATUSES.NEEDS_DOCUMENTS)} className={`${rowButtonClass} border-rose-200 bg-white text-rose-700 hover:border-rose-300 hover:bg-rose-50`}>Cần bổ sung hồ sơ</button>
      </div>;
    }
    if (currentStatus === STATUSES.NEEDS_DOCUMENTS) {
      return <button type="button" disabled={savingIds.includes(student.maSV)} onClick={() => updateStatus(student, STATUSES.PROCESSING)} className={`${rowButtonClass} border-blue-200 bg-blue-50 text-blue-700 hover:border-blue-300 hover:bg-blue-100`}>Đã bổ sung, gửi lại</button>;
    }
    return <span className="inline-flex items-center gap-1 text-xs font-medium text-emerald-700"><CheckCircle2 className="h-4 w-4" />Đã hoàn tất</span>;
  };

  return <div className="space-y-5">
    <div className="flex flex-wrap items-start justify-between gap-3">
      <div>
        <h2 className="text-xl font-bold text-slate-900">Đăng ký tạm trú</h2>
        <p className="mt-1 max-w-3xl text-sm text-slate-500">Danh sách chỉ gồm sinh viên có hợp đồng nội trú đã thanh toán đủ. Lọc hồ sơ chưa đăng ký để xuất danh sách phục vụ khai báo thủ công.</p>
      </div>
      <div className="flex flex-wrap gap-2">
        <button type="button" onClick={loadStudents} disabled={loading} className={buttonClass}><RefreshCw className={`h-4 w-4 ${loading ? 'animate-spin' : ''}`} />Làm mới</button>
        <button type="button" onClick={exportExcel} disabled={loading || !filteredStudents.length} className={primaryButtonClass}><FileSpreadsheet className="h-4 w-4" />Xuất Excel</button>
      </div>
    </div>

    {error && <div role="alert" className="flex items-start gap-2 rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700"><XCircle className="mt-0.5 h-4 w-4 shrink-0" />{error}</div>}
    {notice && <div role="status" className="flex items-start gap-2 rounded-lg border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-800"><CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" />{notice}</div>}

    <div className="flex flex-wrap gap-2" role="group" aria-label="Lọc trạng thái tạm trú">
      {statusFilters.map((filter) => <button key={filter} type="button" aria-pressed={status === filter} onClick={() => { setStatus(filter); setSearch(''); setNotice(''); }} className={`rounded-full border px-3 py-2 text-sm font-medium transition ${status === filter ? 'border-blue-700 bg-blue-700 text-white' : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50'}`}>{filter}</button>)}
    </div>

    <section className="overflow-hidden rounded-xl border border-slate-200 bg-white shadow-sm">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 p-4">
        <div><h3 className="font-semibold text-slate-900">{status}</h3><p className="mt-1 text-xs text-slate-500">{filteredStudents.length} sinh viên</p></div>
        <label className="relative w-full sm:w-80"><Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" /><input value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Tìm theo tên, mã SV, CCCD, phòng..." className="w-full rounded-lg border border-slate-300 py-2 pl-9 pr-3 text-sm outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-100" /></label>
      </div>
      <div className="overflow-x-auto">
        <table className="w-full min-w-[1120px] text-left text-sm">
          <thead className="bg-slate-50 text-xs uppercase text-slate-500"><tr>
            <th className="px-4 py-3">Sinh viên</th><th className="px-4 py-3">Ngày sinh · CCCD</th><th className="px-4 py-3">Liên hệ</th><th className="px-4 py-3">Phòng</th><th className="px-4 py-3">Thời hạn nội trú</th><th className="px-4 py-3">Đã thanh toán</th><th className="px-4 py-3">Trạng thái</th><th className="px-4 py-3 text-right">Thao tác</th>
          </tr></thead>
          <tbody className="divide-y divide-slate-100">
            {loading && <tr><td colSpan="8" className="px-4 py-12 text-center text-slate-500">Đang tải danh sách...</td></tr>}
            {!loading && pagination.items.map((student) => <tr key={student.maSV} className="align-top hover:bg-slate-50/70">
              <td className="px-4 py-4"><p className="font-semibold text-slate-900">{student.hoTen}</p><p className="mt-1 text-xs text-slate-500">{student.maSV} · {student.lop}</p><p className="text-xs text-slate-500">{student.khoa}</p></td>
              <td className="px-4 py-4"><p>{dateLabel(student.ngaySinh)}</p><p className="mt-1 text-xs text-slate-500">{student.cccd || '—'}</p></td>
              <td className="px-4 py-4"><p>{student.phone || '—'}</p><p className="mt-1 text-xs text-slate-500">{student.email || '—'}</p></td>
              <td className="px-4 py-4"><p>{student.hopDong?.phong?.soPhong || '—'}</p><p className="mt-1 text-xs text-slate-500">{student.hopDong?.phong?.toaNha?.tenToaNha || '—'}</p></td>
              <td className="px-4 py-4">{dateLabel(student.hopDong?.ngayBatDau)} – {dateLabel(student.hopDong?.ngayKetThuc)}</td>
              <td className="px-4 py-4"><p className="font-medium">{moneyLabel(student.hopDong?.tongTien)}</p><p className="mt-1 text-xs text-slate-500">{dateLabel(student.hopDong?.ngayThanhToan)}</p></td>
              <td className="px-4 py-4 align-middle"><span className={`inline-flex items-center whitespace-nowrap rounded-full px-2.5 py-1 text-xs font-semibold ${statusStyle[student.trangThaiTamTru] || 'bg-slate-100 text-slate-700'}`}>{student.trangThaiTamTru}</span></td>
              <td className="px-4 py-4 text-right align-middle">{savingIds.includes(student.maSV) ? <span role="status" className="inline-flex min-h-9 items-center gap-2 whitespace-nowrap text-xs text-slate-500"><RefreshCw className="h-4 w-4 shrink-0 animate-spin" />Đang lưu...</span> : actionsFor(student)}</td>
            </tr>)}
            {!loading && !error && filteredStudents.length === 0 && <tr><td colSpan="8" className="px-4 py-12 text-center text-slate-500"><ShieldAlert className="mx-auto mb-2 h-7 w-7 text-slate-300" />Không có sinh viên phù hợp.</td></tr>}
            {!loading && error && !students.length && <tr><td colSpan="8" className="px-4 py-12 text-center text-red-600">Danh sách chưa tải được.</td></tr>}
          </tbody>
        </table>
      </div>
      {!loading && <ListPagination pagination={pagination} label="sinh viên" />}
    </section>
  </div>;
};

export default TemporaryResidenceManagement;
