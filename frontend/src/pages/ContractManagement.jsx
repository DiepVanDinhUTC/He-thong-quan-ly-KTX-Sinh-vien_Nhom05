/* eslint-disable react/prop-types */
import React, { useEffect, useState } from 'react';
import { useSelector } from 'react-redux';
import { Search, Pencil, X } from 'lucide-react';
import Sidebar from '../components/Sidebar';
import ListPagination, { useListPagination } from '../components/ListPagination';
import { useBoardWorkspace } from '../components/BoardLayout';
import { housingApi } from '../services/housingApi';
import { roomTypeLabel } from '../utils/roomTypes';

const toDateInput = (value) => value ? new Date(value).toISOString().slice(0, 10) : '';
const statusLabel = { PENDING_PAYMENT: 'Chờ thanh toán', ACTIVE: 'Có hiệu lực', PAID: 'Đã thanh toán', CANCELLED: 'Đã hủy', RETURNED: 'Đã trả phòng' };

const ContractManagement = ({ embedded = false }) => {
  const isBoardWorkspace = useBoardWorkspace();
  const showShell = !embedded && !isBoardWorkspace;
  const ContentTag = showShell ? 'main' : 'div';
  const role = useSelector((state) => state.auth.user?.role);
  const canEditContracts = ['ARCHIVIST', 'BUILDING_MANAGER', 'ADMIN'].includes(role);
  const [contracts, setContracts] = useState([]);
  const [rooms, setRooms] = useState([]);
  const [editingContract, setEditingContract] = useState(null);
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('ALL');
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  const loadData = async () => {
    setLoading(true);
    try {
      const [contractResponse, roomResponse] = await Promise.all([
        housingApi.contracts(), housingApi.rooms()
      ]);
      setContracts(contractResponse.data || []);
      setRooms(roomResponse.data || []);
    } catch (requestError) {
      setError(requestError.response?.data?.message || 'Không thể tải dữ liệu hợp đồng từ máy chủ.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => { loadData(); }, []);

  const checkIn = async (contract) => {
    if (!window.confirm(`Xác nhận ${contract.sinhVien?.hoTen || contract.maSinhVien} đã nhận chìa khóa tại tòa?`)) return;
    setSaving(true); setError('');
    try {
      const response = await housingApi.checkIn(contract.maHopDong);
      setNotice(response.message);
      await loadData();
    } catch (requestError) { setError(requestError.response?.data?.message || 'Không thể ghi nhận check-in.'); }
    finally { setSaving(false); }
  };

  const openEdit = (contract) => setEditingContract({
    maHopDong: contract.maHopDong,
    maPhong: contract.maPhong,
    ngayBatDau: toDateInput(contract.ngayBatDau),
    ngayKetThuc: toDateInput(contract.ngayKetThuc),
    tongTien: String(contract.tongTien)
  });

  const saveContract = async (event) => {
    event.preventDefault();
    setSaving(true);
    setError('');
    try {
      await housingApi.updateContract(editingContract.maHopDong, { ...editingContract, tongTien: Number(editingContract.tongTien) });
      setNotice(`Đã cập nhật hợp đồng ${editingContract.maHopDong}.`);
      setEditingContract(null);
      await loadData();
    } catch (requestError) {
      setError(requestError.response?.data?.message || 'Không thể cập nhật hợp đồng.');
    } finally {
      setSaving(false);
    }
  };

  const query = search.trim().toLocaleLowerCase('vi');
  const filteredContracts = contracts.filter((contract) => (statusFilter === 'ALL' || contract.trangThai === statusFilter) && `${contract.maHopDong} ${contract.sinhVien?.hoTen || ''} ${contract.maSinhVien} ${contract.phong?.soPhong || ''}`.toLocaleLowerCase('vi').includes(query));
  const pagination = useListPagination(filteredContracts, JSON.stringify([search, statusFilter]));

  return (
    <div className={showShell ? 'flex h-screen min-h-0 overflow-hidden bg-gray-50 text-gray-800' : 'w-full text-gray-800'}>
      {showShell && <Sidebar />}

      <div className={showShell ? 'flex min-h-0 min-w-0 flex-1 flex-col overflow-hidden' : 'w-full'}>
        {showShell && <header className="flex h-16 shrink-0 items-center justify-between border-b bg-white px-8 shadow-sm"><h2 className="text-xl font-semibold">Hợp đồng lưu trú</h2><button onClick={loadData} className="rounded-lg border px-3 py-2 text-sm hover:bg-gray-50">Làm mới</button></header>}
        <ContentTag className={showShell ? 'min-h-0 flex-1 overflow-y-auto p-4 sm:p-8' : ''}>
          {error && <p role="alert" className="mb-4 rounded-lg bg-red-50 p-3 text-sm text-red-700">{error}</p>}
          {notice && <p role="status" className="mb-4 rounded-lg bg-green-50 p-3 text-sm text-green-700">{notice}</p>}
          <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
            <h3 className="text-base font-semibold text-gray-900">Hợp đồng ({contracts.length})</h3>
            <label className="flex items-center gap-2 rounded-lg border bg-white px-3 py-2"><Search className="h-4 w-4 text-gray-400" /><input aria-label="Tìm kiếm" value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Tìm hợp đồng, sinh viên, phòng..." className="w-64 text-sm outline-none" /></label>
            <select aria-label="Lọc trạng thái hợp đồng" value={statusFilter} onChange={(event) => setStatusFilter(event.target.value)} className="rounded-lg border bg-white px-3 py-2 text-sm"><option value="ALL">Tất cả trạng thái</option>{['PENDING_PAYMENT', 'ACTIVE', 'PAID', 'CANCELLED', 'RETURNED'].map((status) => <option key={status} value={status}>{statusLabel[status]}</option>)}</select>
          </div>

          <section className="overflow-hidden rounded-xl border bg-white shadow-sm">
            {loading ? <p className="p-8 text-center text-sm text-gray-500">Đang tải dữ liệu...</p> : (
              <div className="overflow-x-auto"><table className="w-full min-w-[850px] text-left text-sm">
                <thead className="bg-gray-50 text-xs uppercase text-gray-500"><tr><th className="px-5 py-4">Mã hợp đồng</th><th className="px-5 py-4">Sinh viên</th><th className="px-5 py-4">Phòng</th><th className="px-5 py-4">Thời hạn</th><th className="px-5 py-4">Tổng tiền</th><th className="px-5 py-4">Trạng thái</th><th className="px-5 py-4"></th></tr></thead>
                <tbody className="divide-y">
                  {pagination.items.map((contract) => <tr key={contract.maHopDong}>
                    <td className="px-5 py-4 font-semibold text-blue-700">{contract.maHopDong}</td><td className="px-5 py-4"><p className="font-semibold">{contract.sinhVien?.hoTen || '—'}</p><p className="text-xs text-gray-500">{contract.maSinhVien}</p></td><td className="px-5 py-4">{contract.phong?.soPhong || contract.maPhong} · {roomTypeLabel(contract.phong?.loaiPhong)}</td><td className="px-5 py-4">{new Date(contract.ngayBatDau).toLocaleDateString('vi-VN')} – {new Date(contract.ngayKetThuc).toLocaleDateString('vi-VN')}</td><td className="px-5 py-4">{Number(contract.tongTien).toLocaleString('vi-VN')} đ</td><td className="px-5 py-4"><span className={`inline-flex items-center whitespace-nowrap rounded-full px-3 py-1 text-xs font-semibold ${contract.trangThai === 'PENDING_PAYMENT' ? 'bg-amber-100 text-amber-800' : contract.trangThai === 'ACTIVE' ? 'bg-green-100 text-green-800' : 'bg-gray-100 text-gray-600'}`}>{statusLabel[contract.trangThai] || contract.trangThai}</span></td><td className="px-5 py-4 text-right">{contract.checkedInAt && <p className="text-xs text-green-700">Đã nhận chìa khóa: {new Date(contract.checkedInAt).toLocaleString('vi-VN')}</p>}{['BUILDING_MANAGER', 'ADMIN'].includes(role) && contract.trangThai === 'ACTIVE' && !contract.checkedInAt && <button disabled={saving} onClick={() => checkIn(contract)} className="rounded-lg bg-blue-700 px-3 py-2 text-xs font-semibold text-white disabled:opacity-50">Xác nhận check-in & nhận chìa khóa</button>}{canEditContracts && contract.trangThai === 'PENDING_PAYMENT' && <button title="Chỉnh sửa hợp đồng nháp" onClick={() => openEdit(contract)} className="rounded-lg p-2 text-blue-700 hover:bg-blue-50"><Pencil className="h-4 w-4" /></button>}</td>
                  </tr>)}
                  {filteredContracts.length === 0 && <tr><td colSpan="7" className="px-5 py-12 text-center text-gray-500">Chưa có hợp đồng phù hợp.</td></tr>}
                </tbody>
              </table></div>
            )}
            {!loading && <ListPagination pagination={pagination} label="hợp đồng" />}
          </section>
        </ContentTag>
      </div>

      {editingContract && <div className="fixed inset-0 z-20 flex items-center justify-center bg-black/40 p-4"><form onSubmit={saveContract} className="w-full max-w-lg space-y-4 rounded-2xl bg-white p-6 shadow-xl">
        <div className="flex items-center justify-between"><div><h3 className="text-lg font-bold">Chỉnh sửa hợp đồng nháp</h3><p className="text-sm text-gray-500">{editingContract.maHopDong}</p></div><button type="button" onClick={() => setEditingContract(null)} className="rounded p-1 text-gray-500 hover:bg-gray-100" aria-label="Đóng"><X className="h-5 w-5" /></button></div>
        <label className="block text-sm font-medium">Phòng<select value={editingContract.maPhong} onChange={(event) => setEditingContract({ ...editingContract, maPhong: event.target.value })} className="mt-1 w-full rounded-lg border p-2.5">{rooms.map((room) => <option key={room.maPhong} value={room.maPhong}>{room.soPhong} · {room.soSinhVienHienTai}/{room.soSinhVienToiDa}</option>)}</select></label>
        <div className="grid grid-cols-2 gap-3"><label className="text-sm font-medium">Ngày bắt đầu<input required type="date" value={editingContract.ngayBatDau} onChange={(event) => setEditingContract({ ...editingContract, ngayBatDau: event.target.value })} className="mt-1 w-full rounded-lg border p-2.5" /></label><label className="text-sm font-medium">Ngày kết thúc<input required type="date" value={editingContract.ngayKetThuc} onChange={(event) => setEditingContract({ ...editingContract, ngayKetThuc: event.target.value })} className="mt-1 w-full rounded-lg border p-2.5" /></label></div>
        <label className="block text-sm font-medium">Tổng tiền<input required type="number" min="1" value={editingContract.tongTien} onChange={(event) => setEditingContract({ ...editingContract, tongTien: event.target.value })} className="mt-1 w-full rounded-lg border p-2.5" /></label>
        <div className="flex justify-end gap-2 pt-2"><button type="button" onClick={() => setEditingContract(null)} className="rounded-lg border px-4 py-2 text-sm">Hủy</button><button disabled={saving} className="rounded-lg bg-blue-700 px-4 py-2 text-sm font-semibold text-white disabled:opacity-50">{saving ? 'Đang lưu...' : 'Lưu thay đổi'}</button></div>
      </form></div>}
    </div>
  );
};

export default ContractManagement;
