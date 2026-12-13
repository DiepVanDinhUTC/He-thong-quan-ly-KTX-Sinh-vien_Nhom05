import { useStudentLanguage } from '../i18n/StudentLanguage';
import React, { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { BedDouble, Building, CalendarDays, DoorOpen, Fan, Wind } from 'lucide-react';
import { authApi } from '../services/authApi';
import { useDispatch, useSelector } from 'react-redux';
import { userUpdated } from '../store/authSlice';
import HousingRequests from './HousingRequests';
import { roomTypeLabel } from '../utils/roomTypes';
import { currentResidence, isMilitaryLearner, residenceDate } from '../utils/studentResidence';
import { Link } from 'react-router-dom';

const MyRoom = () => {
  const { t, locale } = useStudentLanguage();
  const formatDate = (value) => {
    if (!value) return t("Chưa cập nhật");
    const date = new Date(value);
    return Number.isNaN(date.getTime()) ? t("Chưa cập nhật") : date.toLocaleDateString(locale);
  };

  const navigate = useNavigate();
  const dispatch = useDispatch();
  const cachedUser = useSelector((state) => state.auth.user);
  const [student, setStudent] = useState(cachedUser);
  const [loading, setLoading] = useState(!cachedUser);
  const [error, setError] = useState('');
  const [reloadCount, setReloadCount] = useState(0);

  useEffect(() => {
    let active = true;
    setLoading(true);
    setError('');
    authApi.me().then((response) => {
      if (!active) return;
      setStudent(response.user);
      dispatch(userUpdated(response.user));
    }).catch((requestError) => {
      if (active) setError(requestError.response?.data?.message || 'Không thể tải thông tin phòng.');
    }).finally(() => {
      if (active) setLoading(false);
    });
    return () => { active = false; };
  }, [dispatch, reloadCount]);

  const room = currentResidence(student);
  const isMilitaryStudent = student?.role === 'MILITARY_STUDENT';
  const militaryRoom = room?.source === 'MILITARY';
  const regularContract = student?.currentContract;
  const members = room?.thanhVien || [];
  const isPending = room?.trangThai === 'PENDING_PAYMENT';
  const RoomTypeIcon = room?.loaiPhong === 'DIEU_HOA' ? Wind : Fan;

  return (
    <div className="bg-gray-50 px-4 py-8 text-gray-800 sm:px-8">
      <div className="mx-auto max-w-4xl">
        <header className="mb-6 flex items-center gap-3">
          <span className="rounded-xl bg-blue-100 p-3 text-blue-800"><BedDouble className="h-6 w-6" /></span>
          <div><h1 className="text-2xl font-bold">{t("Phòng ở của tôi")}</h1><p className="mt-1 text-sm text-gray-500">{t("Phòng hiện tại và hợp đồng nội trú thường xuyên")}</p></div>
        </header>
        {loading ? <div className="rounded-2xl border bg-white p-8 text-center text-sm text-gray-500"><span className="mx-auto mb-3 block h-6 w-6 animate-spin rounded-full border-2 border-blue-200 border-t-blue-700" />{t("Đang tải thông tin phòng…")}</div> : error ? <section role="alert" className="rounded-2xl border border-rose-200 bg-white p-7 text-center shadow-sm"><p className="font-semibold text-rose-800">{t("Chưa tải được thông tin phòng")}</p><p className="mt-1 text-sm text-slate-600">{t(error)}</p><button type="button" onClick={() => setReloadCount((count) => count + 1)} className="mt-4 rounded-lg bg-blue-700 px-4 py-2.5 text-sm font-semibold text-white hover:bg-blue-800">{t("Thử lại")}</button></section> : room ? <section className="rounded-2xl border border-slate-200/80 bg-white p-6 shadow-sm sm:p-8">
          <div className="flex flex-wrap items-center justify-between gap-4 border-b pb-5">
            <div className="flex items-center gap-3"><span className="rounded-xl bg-blue-50 p-3 text-blue-700"><Building className="h-5 w-5" /></span><div><p className="text-sm text-gray-500">{militaryRoom ? t("Phòng GDQP tạm thời") : t("Phòng nội trú theo hợp đồng")}</p><p className="mt-1 text-xl font-bold">{room.soPhong || room.maPhong || t("Chưa cập nhật")}{room.tenToaNha ? ` · ${room.tenToaNha}` : ''}</p></div></div>
            <span className="flex items-center gap-2 rounded-full bg-gray-100 px-3 py-1.5 text-sm font-medium text-gray-700"><RoomTypeIcon className="h-4 w-4" />{t(roomTypeLabel(room.loaiPhong))}</span>
          </div>
          {militaryRoom && <p className="mt-4 rounded-xl bg-blue-50 p-4 text-sm leading-6 text-blue-900">{t("Phân phòng này kết thúc lúc") + ' '}{t(residenceDate(room.ngayKetThuc, locale))}{t(". Hợp đồng và giường nội trú gốc được giữ theo hiệu lực; đi học GDQP không phải chuyển hoặc trả phòng nội trú.")}</p>}
          <div className="mt-5 flex items-center gap-2 text-sm font-semibold text-gray-800"><CalendarDays className="h-4 w-4 text-blue-700" />{isPending ? t("Thời gian lưu trú dự kiến") : t("Thời gian hiệu lực trong phòng")}</div>
          {room.phiNoiTruThang != null && <p className="mt-3 text-sm font-semibold text-slate-700">{t("Phí nội trú:") + ' '}{Number(room.phiNoiTruThang).toLocaleString(locale)}{' ' + t("đ/người/tháng")}</p>}
          <div className="mt-3 grid gap-3 sm:grid-cols-2">
            <div className="rounded-xl bg-gray-50 p-4"><p className="text-xs text-gray-500">{t("Từ ngày")}</p><p className="mt-1 font-semibold">{formatDate(room.ngayBatDau)}</p></div>
            <div className="rounded-xl bg-gray-50 p-4"><p className="text-xs text-gray-500">{t("Đến ngày")}</p><p className="mt-1 font-semibold">{formatDate(room.ngayKetThuc)}</p></div>
          </div>
          <div className="mt-7 border-t pt-5">
            <div className="mb-3 flex items-center justify-between"><div><h2 className="font-bold">{t("Thành viên trong phòng")}</h2><p className="mt-1 text-xs text-gray-500">{t("Thông tin sinh viên đang có đăng ký lưu trú tại phòng này")}</p></div><span className="rounded-full bg-blue-50 px-2.5 py-1 text-xs font-semibold text-blue-800">{members.length}</span></div>
            {members.length ? <div className="overflow-hidden rounded-xl border">
              <div className="hidden grid-cols-[1fr_1fr_0.7fr] gap-3 bg-gray-50 px-4 py-3 text-xs font-semibold text-gray-500 sm:grid"><span>{t("Họ và tên")}</span><span>{t("Mã sinh viên")}</span><span>{t("Niên khóa")}</span></div>
              <div className="divide-y">{members.map((member) => <div key={member.maHopDong || member.maSV} className="grid gap-1 px-4 py-3 sm:grid-cols-[1fr_1fr_0.7fr] sm:items-center sm:gap-3">
                <div><span className="text-[11px] font-medium text-gray-400 sm:hidden">{t("Họ và tên ·") + ' '}</span><span className="text-sm font-semibold">{member.hoTen || t("Chưa cập nhật")}</span></div>
                <div><span className="text-[11px] font-medium text-gray-400 sm:hidden">{t("Mã sinh viên ·") + ' '}</span><span className="text-sm text-gray-700">{member.maSV || t("Chưa cập nhật")}</span></div>
                <div><span className="text-[11px] font-medium text-gray-400 sm:hidden">{t("Niên khóa ·") + ' '}</span><span className="text-sm text-gray-700">{member.nienKhoa || t("Chưa cập nhật")}</span></div>
              </div>)}</div>
            </div> : <p className="rounded-xl bg-gray-50 p-4 text-sm text-gray-500">{t("Chưa có dữ liệu thành viên trong phòng.")}</p>}
          </div>
        </section> : <section className="rounded-2xl border bg-white p-8 text-center shadow-sm">
          <DoorOpen className="mx-auto h-9 w-9 text-gray-400" />
          <h2 className="mt-3 font-semibold">{isMilitaryStudent ? t("Bạn chưa được xếp phòng lưu trú") : t("Bạn chưa có phòng lưu trú")}</h2>
          <p className="mt-1 text-sm text-gray-500">{isMilitaryStudent ? t("Thông tin phòng sẽ xuất hiện sau khi Phòng Chăm sóc người học bố trí.") : t("Đăng ký nội trú để gửi nguyện vọng phòng.")}</p>
          {!isMilitaryStudent && <button type="button" onClick={() => navigate('/room-registration')} className="mt-4 rounded-lg bg-blue-700 px-4 py-2.5 text-sm font-semibold text-white hover:bg-blue-800">{t("Đăng ký nội trú")}</button>}
        </section>}
        {!loading && !error && militaryRoom && regularContract && <section className="mt-5 rounded-2xl border border-blue-200 bg-white p-6"><h2 className="font-bold text-blue-950">{t("Giữ chỗ nội trú gốc: phòng") + ' '}{regularContract.soPhong || regularContract.maPhong}</h2><p className="mt-2 text-sm leading-7 text-slate-600">{t("Hợp đồng") + ' '}{regularContract.maHopDong}{' ' + t("· đến") + ' '}{formatDate(regularContract.ngayKetThuc)}{t(". Giường này vẫn được giữ cho bạn trong đợt GDQP. Sau đợt học, hệ thống hiển thị lại phòng gốc nếu hợp đồng còn hiệu lực.")}</p></section>}
        {isMilitaryLearner(student) && <Link to="/military-stay" className="mt-5 inline-block text-sm font-semibold text-blue-700">{t("Xem đợt học GDQP và quân tư trang")}</Link>}
        {!loading && !error && (!isMilitaryStudent || regularContract) && <HousingRequests embedded studentProfile={student} />}
      </div>
    </div>
  );
};

export default MyRoom;
