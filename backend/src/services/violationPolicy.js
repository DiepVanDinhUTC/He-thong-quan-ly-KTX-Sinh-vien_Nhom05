const { isMissingViolationSchema } = require('./violationSchema');

// QD 2506/QD-DHGTVT, appendix pp. 13-14. Sanctions depend on the rule and occurrence.
const RULES = [
    ['PROHIBITED_ITEMS', 'Ma túy, vũ khí, chất cháy nổ, tài liệu cấm và hoạt động bị cấm', 'TERMINATION', null, 'Chấm dứt hợp đồng, buộc ra khỏi KTX', null, 'Chuyển cơ quan, đơn vị chức năng xử lý.'],
    ['THEFT', 'Trộm cắp hoặc chứa chấp tài sản trộm cắp', 'TERMINATION', null, 'Chấm dứt hợp đồng, buộc ra khỏi KTX', null, 'Chuyển cơ quan, đơn vị chức năng xử lý.'],
    ['ALCOHOL_GAMBLING_FIGHT', 'Đồ uống có cồn, đánh bạc, gây gổ, đánh nhau, mất trật tự trị an', 'WARNING', 'TERMINATION', 'Cảnh cáo, tịch thu tang vật có liên quan', 'Chấm dứt hợp đồng, buộc ra khỏi KTX', 'Chuyển cơ quan, đơn vị chức năng xử lý.'],
    ['TRANSFER_PLACE', 'Chuyển đổi chỗ ở cho người khác', 'TERMINATION', null, 'Chấm dứt hợp đồng, buộc ra khỏi KTX', null, 'Chuyển cơ quan, đơn vị chức năng xử lý.'],
    ['GUEST_POLICY', 'Tiếp khách quá giờ hoặc tự ý đưa người lạ vào phòng', 'WARNING', 'NO_NEXT_TERM', 'Cảnh cáo', 'Không được ở KTX kỳ kế tiếp', ''],
    ['ROOM_ALTERATION', 'Tự ý cải tạo phòng, thay đổi hoặc di chuyển trang thiết bị', 'WARNING', 'NO_NEXT_TERM', 'Cảnh cáo, khắc phục hậu quả', 'Không được ở KTX kỳ kế tiếp', ''],
    ['STAFF_DISRESPECT', 'Vô lễ, thách đố, đe dọa cán bộ, viên chức, người lao động, giáo viên', null, null, 'Tùy mức độ: cảnh cáo hoặc buộc ra khỏi KTX', null, 'Trưởng Ban quản lý KTX xem xét mức độ và quyết định.'],
    ['LIVING_HYGIENE', 'Nấu ăn; phơi đồ, để đồ, đỗ xe sai nơi; mất mỹ quan, vệ sinh', 'REPRIMAND', 'NO_NEXT_TERM', 'Khiển trách, tịch thu tang vật, khắc phục hậu quả', 'Cảnh cáo, tịch thu tang vật, khắc phục hậu quả, không được ở KTX kỳ kế tiếp', ''],
    ['DAMAGE', 'Làm hư hỏng tài sản của KTX', 'REPRIMAND', 'WARNING', 'Khiển trách, khắc phục hậu quả', 'Cảnh cáo, khắc phục hậu quả', 'Bồi thường theo Điều 17: nguyên giá tài sản (nguyên kết cấu) và chi phí nhân công sửa chữa.'],
    ['PETS', 'Nuôi động vật trong phòng ở, khu vực KTX', 'REPRIMAND', 'TERMINATION', 'Khiển trách, khắc phục hậu quả, mang động vật ra ngoài KTX', 'Chấm dứt hợp đồng, buộc ra khỏi KTX', ''],
    ['LATE_FEES', 'Đóng các loại phí không đúng hạn', 'REPRIMAND', 'NO_NEXT_TERM', 'Khiển trách, yêu cầu đóng trong ngày', 'Cảnh cáo, không được ở KTX kỳ kế tiếp', '']
].map(([code, label, first, second, firstText, secondText, note], i) => ({ code, row: i + 1, label, first, second, firstText, secondText, note }));
const SANCTIONS = { REPRIMAND: 'Khiển trách', WARNING: 'Cảnh cáo', NO_NEXT_TERM: 'Không được ở KTX kỳ kế tiếp', TERMINATION: 'Chấm dứt hợp đồng, buộc ra khỏi KTX' };
const recommendation = (category, occurrence) => {
    const rule = RULES.find((item) => item.code === category);
    if (!rule) return { manual: true, text: 'Biên bản cũ/chưa phân loại: cần đối chiếu lại quy chế.' };
    const manual = category === 'STAFF_DISRESPECT' || occurrence > 2 || (occurrence === 2 && !rule.second);
    return { rule, occurrence, manual, sanction: manual ? null : occurrence === 1 ? rule.first : rule.second,
        text: manual ? 'Cần Trưởng Ban xem xét riêng; bảng không ấn định hình thức cho trường hợp này.' : occurrence === 1 ? rule.firstText : rule.secondText };
};
const restrictionWhere = (maSinhVien, now = new Date()) => ({ maSinhVien, status: 'CONFIRMED', sanction: { in: ['NO_NEXT_TERM', 'TERMINATION'] }, banFrom: { lte: now }, banUntil: { gt: now } });
const assertRenewalEligible = async (tx, maSinhVien, start = new Date(), end) => {
    const until = end || new Date(new Date(start).setMonth(new Date(start).getMonth() + 6));
    let decision;
    try {
        decision = await tx.securityViolation.findFirst({ where: { maSinhVien, status: 'CONFIRMED', sanction: { in: ['NO_NEXT_TERM', 'TERMINATION'] }, banFrom: { lt: until }, banUntil: { gt: start } } });
    } catch (error) {
        if (isMissingViolationSchema(error)) {
            throw Object.assign(new Error('Hệ thống chưa sẵn sàng kiểm tra điều kiện lưu trú. Vui lòng liên hệ bộ phận quản lý KTX.'), { status: 503, cause: error });
        }
        throw error;
    }
    if (decision) throw Object.assign(new Error('Sinh viên đang trong kỳ không được ở KTX theo quyết định xử lý vi phạm đã duyệt.'), { status: 409 });
};
module.exports = { RULES, SANCTIONS, recommendation, restrictionWhere, assertRenewalEligible };
