const migrationMessage = 'Cơ sở dữ liệu chưa được cập nhật quy trình kỷ luật. Có thể xem biên bản cũ; cần áp dụng migration xử lý vi phạm trước khi ghi nhận hoặc ra quyết định mới.';
const isMissingViolationSchema = (error) => error?.code === 'P2022' && (
    error.meta?.modelName === 'SecurityViolation'
    || /SECURITY_VIOLATION|SecurityViolation|\b(status|occurrence|sanction|decisionText|reviewedById|reviewedAt|banFrom|banUntil|requiresManualReview)\b/.test(error.meta?.column || '')
);
// Explicitly select the columns that existed before the decision workflow.
// Prisma's default scalar selection includes new columns even without a status filter.
const legacyViolationSelect = {
    id: true, maToaNha: true, maSinhVien: true, maPhong: true, category: true,
    severity: true, description: true, actionTaken: true, occurredAt: true,
    recordedById: true, createdAt: true
};
const presentLegacyViolation = (record) => ({ ...record, status: 'LEGACY_REVIEW', occurrence: null,
    sanction: null, decisionText: null, reviewedById: null, reviewedAt: null, banFrom: null, banUntil: null,
    migrationRequired: true, recommendation: { manual: true, text: 'Biên bản cũ cần đối chiếu sau khi cập nhật cơ sở dữ liệu.' } });
module.exports = { migrationMessage, isMissingViolationSchema, legacyViolationSelect, presentLegacyViolation };
