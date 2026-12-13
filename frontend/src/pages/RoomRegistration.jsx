import { useStudentLanguage } from '../i18n/StudentLanguage';
import React, { useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useDispatch, useSelector } from 'react-redux';
import { ArrowLeft, Building, CheckCircle2 } from 'lucide-react';
import { authApi } from '../services/authApi';
import { housingApi } from '../services/housingApi';
import { roomTypes, roomTypeLabel } from '../utils/roomTypes';
import { userUpdated } from '../store/authSlice';
import DormitoryRules from '../components/DormitoryRules';

const RoomRegistration = () => {
  const { t, locale } = useStudentLanguage();
  const formatDate = (value) => {
    if (!value) return t("Chưa cập nhật");
    const date = new Date(value);
    return Number.isNaN(date.getTime()) ? t("Chưa cập nhật") : date.toLocaleDateString(locale);
  };

  const navigate = useNavigate();
  const dispatch = useDispatch();
  const authenticatedUser = useSelector((state) => state.auth.user);
  const [student, setStudent] = useState(authenticatedUser);
  const [applications, setApplications] = useState([]);
  const [selectedType, setSelectedType] = useState('');
  const [rooms, setRooms] = useState([]);
  const [selectedRoom, setSelectedRoom] = useState('');
  const [loadingRooms, setLoadingRooms] = useState(false);
  const [loading, setLoading] = useState(true);
  const [dataReady, setDataReady] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [showTerms, setShowTerms] = useState(false);
  const [termsAccepted, setTermsAccepted] = useState(false);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');
  const roomRequestId = useRef(0);

  const loadData = async () => {
    setLoading(true);
    setDataReady(false);
    setError('');
    try {
      const [profileResponse, applicationResponse] = await Promise.all([authApi.me(), housingApi.myApplications()]);
      setStudent(profileResponse.user);
      dispatch(userUpdated(profileResponse.user));
      setApplications(applicationResponse.data || []);
      setDataReady(true);
    } catch (requestError) {
      setError(requestError.response?.data?.message || 'Không thể tải hồ sơ hoặc đơn đăng ký.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => { loadData(); }, []);

  const chooseRoomType = async (type) => {
    const requestId = ++roomRequestId.current;
    setSelectedType(type);
    setSelectedRoom('');
    setRooms([]);
    setError('');
    setLoadingRooms(true);
    try {
      const response = await housingApi.availableRooms(type);
      if (requestId === roomRequestId.current) setRooms(response.data || []);
    } catch (requestError) {
      if (requestId === roomRequestId.current) setError(requestError.response?.data?.message || 'Không thể tải danh sách phòng.');
    } finally {
      if (requestId === roomRequestId.current) setLoadingRooms(false);
    }
  };

  const submitRegistration = (event) => {
    event.preventDefault();
    if (!selectedType || !selectedRoom) return;
    setTermsAccepted(false);
    setShowTerms(true);
  };

  const confirmRegistration = async () => {
    if (submitting || !termsAccepted || !selectedType || !selectedRoom) return;
    setSubmitting(true);
    setError('');
    setSuccess('');
    try {
      const response = await housingApi.apply(selectedType, selectedRoom);
      setSuccess(response.message || `Đã gửi đơn ${response.data.maDangKy} với phòng mong muốn ${selectedRoom}.`);
      setSelectedType('');
      setSelectedRoom('');
      setShowTerms(false);
      await loadData();
      navigate('/bill-payment', {
        replace: true,
        state: {
          registrationMessage: response.message || 'Đăng ký thành công. Hợp đồng nháp đã được tạo; vui lòng thanh toán để hoàn tất thủ tục nội trú.',
        },
      });
    } catch (requestError) {
      setError(requestError.response?.data?.message || 'Không thể gửi đơn đăng ký.');
    } finally {
      setSubmitting(false);
    }
  };

  const statusLabel = { PENDING: t("Chờ xác nhận"), APPROVED: t("Đã xác nhận"), REJECTED: t("Đã từ chối") };

  return (
    <div className="bg-gray-50 text-gray-800">
      <header className="sticky top-0 z-10 border-b bg-white px-4 py-3 sm:px-6">
        <div className="mx-auto flex max-w-4xl items-center gap-3">
          <button onClick={() => navigate('/student-portal')} className="rounded-full p-2 text-gray-500 hover:bg-gray-100" aria-label={t("Quay lại")}><ArrowLeft className="h-5 w-5" /></button>
          <Building className="h-6 w-6 text-blue-800" />
          <h1 className="text-lg font-bold">{t("Đăng ký nội trú KTX")}</h1>
        </div>
      </header>

      <main className="mx-auto max-w-4xl space-y-6 px-4 py-8 sm:px-6">
        <section className="rounded-2xl border border-gray-100 bg-white p-6 shadow-sm">
          <h2 className="text-xl font-bold">{t("Gửi nguyện vọng loại phòng")}</h2>
          <p className="mt-1 text-sm text-gray-500">{t("Thông tin sinh viên được lấy từ hồ sơ đã đăng nhập. Mọi sinh viên đăng ký thành công đều được tạo hợp đồng nháp chờ thanh toán khi phòng đã chọn còn chỗ. Hệ thống tự động chuyển đến trang thanh toán để hoàn tất đăng ký.")}</p>
          <div className="mt-5 grid grid-cols-1 gap-3 rounded-xl bg-blue-50 p-4 text-sm sm:grid-cols-2">
            <p><span className="text-gray-500">{t("Sinh viên:")}</span> <strong>{student?.hoTen || student?.username || t("Đang tải...")}</strong></p>
            <p><span className="text-gray-500">{t("Mã sinh viên:")}</span> <strong>{student?.maSV || '—'}</strong></p>
            <p><span className="text-gray-500">{t("Lớp:")}</span> <strong>{student?.lop || '—'}</strong></p>
            <p><span className="text-gray-500">Khoa:</span> <strong>{student?.khoa || '—'}</strong></p>
            {student?.isPriority && <p className="font-semibold text-amber-800 sm:col-span-2">{t("Diện ưu tiên:") + ' '}{student.dienUuTien}</p>}
          </div>
          <p className="mt-4 text-sm font-semibold text-blue-800">{t("Phí nội trú thu theo học kỳ: 6 tháng/lần, tính theo giá tháng của phòng được xếp.")}</p>
          <p className="mt-2 text-sm text-amber-800">{t("Sinh viên diện ưu tiên có hạn thanh toán 30 phút; sinh viên khác có hạn 3 ngày làm việc, tính từ lúc tạo hợp đồng nháp. Quá hạn thanh toán, hợp đồng nháp sẽ bị hủy.")}</p>

          <form onSubmit={submitRegistration}>
            <fieldset className="mt-6" disabled={loading || !dataReady || submitting || applications.some((item) => item.trangThai === 'PENDING') || Boolean(student?.maPhong)}>
              <legend className="mb-3 font-semibold">{t("Chọn nguyện vọng")}</legend>
              <div className="grid gap-4 sm:grid-cols-2">
                {roomTypes.filter((type) => type.capacities.length).map(({ value, label, detail, feeRange }) => (
                  <button type="button" key={value} aria-pressed={selectedType === value} onClick={() => chooseRoomType(value)} className={`rounded-2xl border-2 p-5 text-left transition focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 focus-visible:ring-offset-2 ${selectedType === value ? 'border-blue-600 bg-blue-50' : 'border-gray-200 hover:border-blue-300'}`}>
                    <div className="flex items-start gap-3"><Building className="mt-1 h-6 w-6 text-blue-700" /><div><p className="font-bold">{t(label)}</p><p className="mt-1 text-sm text-gray-500">{t(detail)}</p><p className="mt-2 text-xs font-semibold text-blue-800">{feeRange}{' ' + t("đ/người/tháng")}</p></div>{selectedType === value && <CheckCircle2 className="ml-auto h-5 w-5 text-blue-600" />}</div>
                  </button>
                ))}
              </div>
              {selectedType && <div className="mt-6">
                <div className="mb-3 flex flex-wrap items-end justify-between gap-2"><div><h3 className="font-semibold">{t("Chọn phòng mong muốn")}</h3><p className="text-sm text-gray-500">{t("Các phòng bên dưới được tải trực tiếp từ danh sách phòng hiện có.")}</p></div>{loadingRooms && <span className="text-sm text-blue-700">{t("Đang tải phòng...")}</span>}</div>
                {loadingRooms ? <div className="rounded-xl bg-blue-50 p-4 text-sm text-blue-800">{t("Đang tìm phòng còn chỗ…")}</div> : rooms.length === 0 ? <p className="rounded-xl bg-amber-50 p-4 text-sm text-amber-800">{t("Hiện không có phòng") + ' '}{t(roomTypeLabel(selectedType))}{' ' + t("còn chỗ.")}</p> : <div className="grid gap-3 sm:grid-cols-2">
                  {rooms.map((room) => { const capacity = Number(room.soSinhVienToiDa) || 0; const occupied = Number(room.soSinhVienHienTai) || 0; const fillPercent = capacity > 0 ? Math.min(100, Math.max(0, (occupied / capacity) * 100)) : 0; return <button type="button" key={room.maPhong} aria-pressed={selectedRoom === room.maPhong} onClick={() => setSelectedRoom(room.maPhong)} className={`rounded-xl border-2 p-4 text-left transition focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 focus-visible:ring-offset-2 ${selectedRoom === room.maPhong ? 'border-blue-600 bg-blue-50 ring-2 ring-blue-100' : 'border-gray-200 hover:border-blue-300'}`}>
                    <div className="flex items-start justify-between gap-2"><div><p className="text-xs font-semibold uppercase tracking-wide text-blue-700">{t(roomTypeLabel(room.loaiPhong))}</p><p className="mt-1 text-xl font-bold text-gray-900">{room.soPhong || room.maPhong}</p><p className="mt-1 text-xs text-gray-500">{room.toaNha?.tenToaNha || ''}{' ' + t("· Tầng") + ' '}{room.tang}{' ' + t("· Mã phòng:") + ' '}{room.maPhong}</p></div><span className={`rounded-full px-2.5 py-1 text-xs font-semibold ${selectedRoom === room.maPhong ? 'bg-blue-700 text-white' : 'bg-green-100 text-green-800'}`}>{selectedRoom === room.maPhong ? t("Đã chọn") : t("Còn chỗ")}</span></div>
                    {room.phiNoiTruThang != null && <p className="mt-3 text-sm font-semibold text-slate-800">{Number(room.phiNoiTruThang).toLocaleString(locale)}{' ' + t("đ/người/tháng")}</p>}
                    {room.thietBis?.length > 0 && <p className="mt-1 text-xs leading-5 text-gray-500">{room.thietBis.map((item) => item.tenThietBi).join(' · ')}</p>}
                    <div className="mt-4"><div className="mb-1 flex justify-between text-xs text-gray-500"><span>{t("Sức chứa")}</span><span>{occupied}/{capacity || '—'}{' ' + t("sinh viên")}</span></div><div className="h-2 overflow-hidden rounded-full bg-gray-100"><div className="h-full rounded-full bg-blue-500" style={{ width: `${fillPercent}%` }} /></div><p className="mt-2 text-xs font-medium text-green-700">{t("Còn") + ' '}{Number(room.choConTrong) || 0}{' ' + t("chỗ")}</p></div>
                  </button>; })}
                </div>}
              </div>}
            </fieldset>
            {student?.maPhong && <p className="mt-4 rounded-lg bg-amber-50 p-3 text-sm text-amber-800">{t("Hồ sơ đang có phòng") + ' '}{student.soPhong || student.maPhong}{t("; bạn không thể gửi nguyện vọng mới.")}</p>}
            {applications.some((item) => item.trangThai === 'PENDING') && <p className="mt-4 rounded-lg bg-amber-50 p-3 text-sm text-amber-800">{t("Bạn đang có đơn chờ xác nhận.")}</p>}
            {error && <div role="alert" className="mt-4 rounded-lg bg-red-50 p-3 text-sm text-red-700"><p>{t(error)}</p>{!dataReady && <button type="button" onClick={loadData} className="mt-2 font-semibold underline underline-offset-2">{t("Tải lại hồ sơ")}</button>}</div>}
            {success && <p role="status" className="mt-4 rounded-lg bg-green-50 p-3 text-sm text-green-700">{t(success)}</p>}
            {student?.currentContract?.trangThai === 'PENDING_PAYMENT' && <div className="mt-4 rounded-lg bg-blue-50 p-4 text-sm text-blue-900"><p>{t("Hợp đồng nháp đã được tạo cho phòng") + ' '}{student.soPhong || student.maPhong}{t(". Vui lòng kiểm tra và thanh toán phí lưu trú.")}{student.currentContract.paymentDueAt && t(" Hạn thanh toán: {0} (giờ Việt Nam).", { 0: new Date(student.currentContract.paymentDueAt).toLocaleString('vi-VN', { timeZone: 'Asia/Ho_Chi_Minh' }) })}</p><button type="button" onClick={() => navigate('/bill-payment')} className="mt-2 font-semibold underline underline-offset-2">{t("Xem hợp đồng và thanh toán")}</button></div>}
            <button type="submit" disabled={!dataReady || !selectedType || !selectedRoom || loadingRooms || loading || submitting || applications.some((item) => item.trangThai === 'PENDING') || Boolean(student?.maPhong)} className="mt-6 w-full rounded-xl bg-blue-700 px-5 py-3 font-semibold text-white hover:bg-blue-800 disabled:cursor-not-allowed disabled:opacity-50 sm:w-auto">{t("Xem điều khoản & xác nhận đăng ký")}</button>
          </form>
        </section>

        <section className="rounded-2xl border border-gray-100 bg-white p-6 shadow-sm">
          <h2 className="text-lg font-bold">{t("Đơn đăng ký của tôi")}</h2>
          {loading ? <p className="mt-4 text-sm text-gray-500">{t("Đang tải...")}</p> : applications.length === 0 ? <p className="mt-4 text-sm text-gray-500">{t("Bạn chưa gửi đơn đăng ký nào.")}</p> : (
            <div className="mt-4 divide-y">
              {applications.map((application) => <div key={application.maDangKy} className="flex flex-wrap items-center justify-between gap-2 py-3 text-sm">
                <div><p className="font-semibold">{t(roomTypeLabel(application.loaiPhongYeuCau))}{' ' + t("· Nguyện vọng") + ' '}{application.phongYeuCau?.soPhong || application.maPhongYeuCau || '—'}</p><p className="text-xs text-gray-500">{t("Mã đơn") + ' '}{application.maDangKy} · {formatDate(application.ngayDangKy)}</p></div>
                <span className={`rounded-full px-3 py-1 text-xs font-semibold ${application.trangThai === 'PENDING' ? 'bg-amber-100 text-amber-800' : application.trangThai === 'APPROVED' ? 'bg-green-100 text-green-800' : 'bg-gray-100 text-gray-600'}`}>{statusLabel[application.trangThai] || application.trangThai}</span>
              </div>)}
            </div>
          )}
        </section>
      </main>

      {showTerms && <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/50 p-4" role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget && !submitting) setShowTerms(false); }}>
        <section role="dialog" aria-modal="true" aria-labelledby="registration-terms-title" className="w-full max-w-2xl overflow-hidden rounded-2xl bg-white shadow-2xl">
          <div className="border-b px-6 py-5">
            <h2 id="registration-terms-title" className="text-xl font-bold text-slate-900">{t("Điều khoản và quy định nội trú")}</h2>
            <p className="mt-1 text-sm text-slate-500">{t("Vui lòng đọc điều khoản và nội quy ký túc xá, sau đó xác nhận trước khi gửi đơn đăng ký.")}</p>
          </div>
          <div className="max-h-[55vh] space-y-4 overflow-y-auto px-6 py-5 text-sm leading-6 text-slate-700">
            <p><strong>{t("1. Thông tin đăng ký:")}</strong>{' ' + t("Sinh viên cam kết thông tin hồ sơ và phòng đăng ký là chính xác. Khi đăng ký thành công, hệ thống tự động tạo hợp đồng nháp chờ thanh toán cho mọi sinh viên và chuyển đến trang thanh toán.")}</p>
            <p><strong>{t("2. Sử dụng phòng:")}</strong>{' ' + t("Sinh viên ở đúng phòng được bố trí, không tự ý chuyển nhượng, cho thuê, cho mượn chỗ ở hoặc đưa người khác vào ở dài ngày khi chưa được phép.")}</p>
            <p><strong>{t("3. An ninh và trật tự:")}</strong>{' ' + t("Chấp hành giờ giấc, nội quy sinh hoạt, hướng dẫn của Phòng Chăm sóc người học; không gây mất trật tự, sử dụng chất cấm, tàng trữ vật nguy hiểm hoặc thực hiện hành vi vi phạm pháp luật.")}</p>
            <p><strong>{t("4. Phòng cháy và an toàn:")}</strong>{' ' + t("Không tự ý câu mắc điện, đun nấu hoặc sử dụng thiết bị có nguy cơ cháy nổ trái quy định. Giữ thông thoáng lối thoát hiểm và báo ngay sự cố cho cán bộ quản lý.")}</p>
            <p><strong>{t("5. Bảo quản tài sản:")}</strong>{' ' + t("Giữ gìn phòng ở, trang thiết bị và cơ sở vật chất chung; thông báo hư hỏng kịp thời. Sinh viên có trách nhiệm bồi thường thiệt hại do mình gây ra theo quy định của KTX.")}</p>
            <p><strong>{t("6. Phí và thời hạn lưu trú:")}</strong>{' ' + t("Thực hiện các khoản phí đúng thông báo, hoàn tất thủ tục hợp đồng và tuân thủ thời hạn lưu trú được xác nhận.")}</p>
            <p><strong>{t("7. Xử lý vi phạm:")}</strong>{' ' + t("Vi phạm nội quy có thể bị nhắc nhở, xử lý kỷ luật hoặc chấm dứt lưu trú theo mức độ và quy định hiện hành của nhà trường, KTX.")}</p>
            <div className="border-t border-slate-200 pt-5"><h3 className="mb-4 text-lg font-bold text-slate-900">{t("Nội quy ký túc xá")}</h3><DormitoryRules /></div>
          </div>
          <div className="border-t bg-slate-50 px-6 py-4">
            <label className="flex cursor-pointer items-start gap-3 text-sm text-slate-800">
              <input type="checkbox" checked={termsAccepted} onChange={(event) => setTermsAccepted(event.target.checked)} disabled={submitting} className="mt-1 h-4 w-4 rounded border-slate-300 text-blue-700 focus:ring-blue-600" />
              <span>{t("Tôi xác nhận đã đọc, hiểu và đồng ý thực hiện nội quy ký túc xá và các điều khoản đăng ký nội trú.")}</span>
            </label>
            <div className="mt-4 flex justify-end gap-3">
              <button type="button" disabled={submitting} onClick={() => setShowTerms(false)} className="rounded-lg border border-slate-300 px-4 py-2 text-sm font-semibold text-slate-700 hover:bg-white disabled:opacity-50">{t("Quay lại")}</button>
              <button type="button" disabled={!termsAccepted || submitting} onClick={confirmRegistration} className="rounded-lg bg-blue-700 px-4 py-2 text-sm font-semibold text-white hover:bg-blue-800 disabled:cursor-not-allowed disabled:opacity-50">{submitting ? t("Đang gửi đơn...") : t("Xác nhận và gửi đơn")}</button>
            </div>
          </div>
        </section>
      </div>}
    </div>
  );
};

export default RoomRegistration;
