import React, { useCallback, useEffect, useState } from 'react';
import { useSelector } from 'react-redux';
import { securityMedicalApi } from '../services/securityMedicalApi';
import ViolationDetails, { violationStatuses } from './ViolationDetails';

const input = 'mt-1 w-full rounded-lg border border-slate-300 bg-white p-2 text-sm';
const button = 'rounded-lg bg-blue-700 px-4 py-2 text-sm font-semibold text-white disabled:opacity-50';
const emptyDecision = () => ({ status: 'CONFIRMED', sanction: '', decisionText: '', banFrom: '', banUntil: '' });
export default function DisciplineManagement() {
  const role = useSelector((state) => state.auth.user?.role);
  const canDecide = ['BOARD_CHAIR', 'ADMIN'].includes(role);
  const [records, setRecords] = useState([]);
  const [summary, setSummary] = useState([]);
  const [sanctions, setSanctions] = useState({});
  const [status, setStatus] = useState('PENDING');
  const [search, setSearch] = useState('');
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [selected, setSelected] = useState(null);
  const [decision, setDecision] = useState(emptyDecision);
  const load = useCallback(async () => {
    setLoading(true); setError('');
    try {
      const [list, totals, policy] = await Promise.all([securityMedicalApi.violations(status), securityMedicalApi.violationSummary(), securityMedicalApi.violationRules()]);
      setRecords(list); setSummary(totals.data); setSanctions(policy.sanctions);
    } catch (e) { setError(e.response?.data?.message || 'Không thể tải hồ sơ vi phạm.'); }
    finally { setLoading(false); }
  }, [status]);
  useEffect(() => { setSelected(null); load(); }, [load]);
  const submit = async (event) => {
    event.preventDefault(); setBusy(true); setError(''); setNotice('');
    try {
      const sanction = selected.recommendation?.manual ? decision.sanction : selected.recommendation?.sanction;
      const response = await securityMedicalApi.decideViolation(selected.id, { ...decision, sanction,
        banFrom: decision.banFrom ? new Date(`${decision.banFrom}T00:00:00+07:00`).toISOString() : undefined,
        banUntil: decision.banUntil ? new Date(`${decision.banUntil}T00:00:00+07:00`).toISOString() : undefined });
      setSelected(null); setNotice(response.message); await load();
    } catch (e) { setError(e.response?.data?.message || 'Không thể lưu quyết định.'); }
    finally { setBusy(false); }
  };
  const normalize = (text) => String(text || '').toLocaleLowerCase('vi').normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/đ/g, 'd');
  const matches = (record) => normalize(`${record.maSinhVien} ${record.hoTen || record.sinhVien?.hoTen || ''}`).includes(normalize(search.trim()));
  const sanction = selected?.recommendation?.manual ? decision.sanction : selected?.recommendation?.sanction;
  return <div className="space-y-5">
    <div className="flex flex-wrap items-center justify-between gap-3"><div><h2 className="text-xl font-bold">Thông tin & xử lý kỷ luật</h2><p className="mt-1 text-sm text-slate-600">QĐ 2506: lập biên bản → báo cáo lãnh đạo → xác minh và ra quyết định. Tái phạm được tính riêng theo từng nhóm hành vi đã xác nhận.</p></div><button onClick={load} disabled={busy || loading} className={button}>Làm mới</button></div>
    {error && <p role="alert" className="rounded-lg bg-red-50 p-3 text-red-800">{error}</p>}
    {notice && <p role="status" className="rounded-lg bg-green-50 p-3 text-green-800">{notice}</p>}
    <label className="block text-sm font-semibold">Tìm tên / mã sinh viên<input className={input} value={search} onChange={(e) => setSearch(e.target.value)} /></label>
    <section className="rounded-xl border bg-white p-5"><h3 className="font-bold">Tổng hợp toàn bộ hồ sơ</h3><p className="text-xs text-slate-500">Không giới hạn theo 200 biên bản đang hiển thị. Điều kiện đăng ký được kiểm tra theo thời gian hợp đồng và thời gian hạn chế.</p><div className="mt-3 divide-y">{summary.filter(matches).map((item) => <div key={item.maSinhVien} className="py-3 text-sm"><strong>{item.hoTen} · {item.maSinhVien}</strong><p>{item.count} vi phạm đã xác nhận · {item.pending} biên bản chờ xem xét</p><p className={item.blocked ? 'text-red-700' : 'text-slate-500'}>{item.blocked ? 'Đang có quyết định hạn chế lưu trú' : 'Không có hạn chế lưu trú đang hiệu lực'}</p></div>)}</div></section>
    <section className="rounded-xl border bg-white p-5">
      <label className="block text-sm font-semibold">Trạng thái biên bản<select disabled={busy} className={input} value={status} onChange={(e) => setStatus(e.target.value)}><option value="">Gần đây (tất cả trạng thái)</option>{Object.entries(violationStatuses).map(([code, label]) => <option key={code} value={code}>{label}</option>)}</select></label>
      <p className="mt-2 text-xs text-slate-500">Tối đa 200 biên bản mỗi lượt. Biên bản chờ xem xét được sắp từ sự việc cũ nhất để xử lý lần lượt.</p>
      {loading ? <p className="p-4">Đang tải…</p> : <div className="divide-y">{records.filter(matches).map((record) => <article key={record.id} className="py-4"><p className="font-semibold">{record.sinhVien?.hoTen} · {record.maSinhVien}</p><p className="text-xs text-slate-500">{record.toaNha?.tenToaNha} · Phòng {record.phong?.soPhong} · {new Date(record.occurredAt).toLocaleString('vi-VN')} · Người lập: {record.recordedBy?.nhanVien?.hoTen || record.recordedBy?.username}</p><p className="mt-2 whitespace-pre-wrap text-sm">{record.description}</p>{record.actionTaken && <p className="text-sm">Biện pháp ban đầu: {record.actionTaken}</p>}<ViolationDetails record={record} />
        {record.migrationRequired && <p className="mt-2 text-sm text-amber-800">Cần cập nhật cơ sở dữ liệu trước khi ra quyết định cho biên bản này.</p>}
        {canDecide && !record.migrationRequired && ['PENDING', 'LEGACY_REVIEW'].includes(record.status) && <button disabled={busy} className={`${button} mt-3`} onClick={() => { setSelected(record); setDecision({ ...emptyDecision(), status: record.status === 'LEGACY_REVIEW' ? 'REJECTED' : 'CONFIRMED' }); }}>Xem xét biên bản</button>}
      </article>)}{!records.filter(matches).length && <p className="p-4 text-sm text-slate-500">Không có biên bản phù hợp.</p>}</div>}
    </section>
    {selected && <form onSubmit={submit} className="space-y-4 rounded-xl border border-blue-300 bg-blue-50 p-5"><h3 className="font-bold">Quyết định cho {selected.sinhVien?.hoTen} · {selected.maSinhVien}</h3><p className="whitespace-pre-wrap text-sm">{selected.description}</p><p className="text-sm">{selected.recommendation?.text}</p>
      {selected.status === 'LEGACY_REVIEW' && <p className="text-sm text-amber-900">Biên bản cũ chưa có phân loại và quyết định theo quy chế. Sau khi đối chiếu, bác bỏ hồ sơ cũ kèm lý do và yêu cầu lập lại biên bản đúng nhóm; hồ sơ gốc vẫn được giữ.</p>}
      <label className="block text-sm font-semibold">Kết quả<select disabled={busy} className={input} value={decision.status} onChange={(e) => setDecision({ ...decision, status: e.target.value })}>{selected.status !== 'LEGACY_REVIEW' && <option value="CONFIRMED">Xác nhận vi phạm</option>}<option value="REJECTED">Bác bỏ biên bản</option></select></label>
      {decision.status === 'CONFIRMED' && <>
        {selected.recommendation?.manual ? <label className="block text-sm font-semibold">Hình thức do Trưởng Ban quyết định<select required className={input} value={decision.sanction} onChange={(e) => setDecision({ ...decision, sanction: e.target.value })}><option value="">Chọn hình thức</option>{Object.entries(sanctions).filter(([code]) => selected.category !== 'STAFF_DISRESPECT' || ['WARNING', 'TERMINATION'].includes(code)).map(([code, label]) => <option key={code} value={code}>{label}</option>)}</select></label> : <p className="text-sm font-semibold">Hình thức: {sanctions[sanction]} · lần {selected.recommendation?.occurrence}</p>}
        {sanction === 'NO_NEXT_TERM' && <div className="grid gap-3 sm:grid-cols-2"><label className="text-sm">Kỳ kế tiếp bắt đầu (giờ Việt Nam)<input required type="date" className={input} value={decision.banFrom} onChange={(e) => setDecision({ ...decision, banFrom: e.target.value })} /></label><label className="text-sm">Kết thúc hạn chế (không bao gồm ngày này)<input required type="date" className={input} value={decision.banUntil} onChange={(e) => setDecision({ ...decision, banUntil: e.target.value })} /></label></div>}
        {sanction === 'TERMINATION' && <p role="alert" className="rounded-lg bg-red-50 p-3 text-sm text-red-800">Lưu quyết định sẽ chấm dứt các hợp đồng đang hiệu lực/chờ thanh toán, kết thúc phân phòng GDQP và giải phóng chỗ ở. Cần phối hợp bàn giao, thu hồi chìa khóa và chuyển đơn vị chức năng theo ghi chú quy chế.</p>}
      </>}
      <label className="block text-sm font-semibold">Căn cứ xác minh và nội dung quyết định<textarea required minLength={5} maxLength={1500} rows={4} className={input} value={decision.decisionText} onChange={(e) => setDecision({ ...decision, decisionText: e.target.value })} placeholder="Kết quả xác minh, ý kiến sinh viên; ghi đủ biện pháp kèm theo: tịch thu tang vật, khắc phục hậu quả, chuyển đơn vị chức năng…" /></label>
      <div className="flex gap-3"><button disabled={busy || loading} className={button}>{busy ? 'Đang lưu…' : 'Lưu quyết định'}</button><button type="button" disabled={busy} onClick={() => setSelected(null)} className="rounded-lg border px-4 py-2 text-sm">Hủy</button></div>
    </form>}
  </div>;
}
