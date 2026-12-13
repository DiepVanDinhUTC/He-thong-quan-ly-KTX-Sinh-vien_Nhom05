import React from 'react';

export const violationStatuses = { PENDING: 'Chờ lãnh đạo xem xét', LEGACY_REVIEW: 'Biên bản cũ cần đối chiếu', CONFIRMED: 'Đã xác nhận vi phạm', REJECTED: 'Đã bác bỏ' };

// eslint-disable-next-line react/prop-types
export default function ViolationDetails({ record }) {
  /* eslint-disable react/prop-types */
  return <div className="mt-2 space-y-1 text-sm">
    <p className="font-semibold text-blue-800">{violationStatuses[record.status] || 'Chưa phân loại'}{record.occurrence ? ` · Lần ${record.occurrence} của nhóm hành vi` : ''}</p>
    {record.recommendation?.rule && <p>Nhóm {record.recommendation.rule.row}: {record.recommendation.rule.label}</p>}
    {record.status === 'PENDING' && record.recommendation && <p className="text-amber-800">Đề xuất: {record.recommendation.text}</p>}
    {record.recommendation?.rule?.note && <p className="text-slate-600">{record.recommendation.rule.note}</p>}
    {record.decisionText && <p className="whitespace-pre-wrap">Quyết định: {record.decisionText}</p>}
    {record.reviewedAt && <p className="text-xs text-slate-500">Người duyệt: {record.reviewedById} · {new Date(record.reviewedAt).toLocaleString('vi-VN')}</p>}
    {record.banFrom && <p className="text-red-700">Khoảng thời gian hạn chế: {new Date(record.banFrom).toLocaleDateString('vi-VN')} đến trước {new Date(record.banUntil).toLocaleDateString('vi-VN')}</p>}
  </div>;
}
