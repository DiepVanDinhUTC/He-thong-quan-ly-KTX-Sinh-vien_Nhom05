const { recommendation, SANCTIONS } = require('./violationPolicy');
const fail = (status, message) => Object.assign(new Error(message), { status });

const decideViolation = async (tx, id, reviewerId, body) => {
    const record = await tx.securityViolation.findUnique({ where: { id } });
    if (!record) throw fail(404, 'Không tìm thấy biên bản.');
    if (!['PENDING', 'LEGACY_REVIEW'].includes(record.status)) throw fail(409, 'Biên bản đã có quyết định, không thể xử lý lại.');
    const decisionText = typeof body.decisionText === 'string' ? body.decisionText.trim() : '';
    if (decisionText.length < 5 || decisionText.length > 1500 || !['CONFIRMED', 'REJECTED'].includes(body.status)) throw fail(400, 'Chọn kết quả và nhập căn cứ quyết định (5–1500 ký tự).');
    const now = new Date();
    const data = { status: body.status, decisionText, reviewedAt: now, reviewedById: reviewerId };
    if (body.status === 'CONFIRMED') {
        if (record.status === 'LEGACY_REVIEW') throw fail(409, 'Biên bản cũ cần được đối chiếu, bác bỏ và lập lại theo đúng nhóm trong quy chế.');
        // A later event cannot be finalized ahead of an unresolved earlier event in the same rule.
        const earlier = await tx.securityViolation.findFirst({ where: { maSinhVien: record.maSinhVien, category: record.category, status: 'PENDING', id: { not: id }, OR: [
            { occurredAt: { lt: record.occurredAt } },
            { occurredAt: record.occurredAt, createdAt: { lt: record.createdAt } },
            { occurredAt: record.occurredAt, createdAt: record.createdAt, id: { lt: id } }
        ] } });
        if (earlier) throw fail(409, 'Hãy xử lý biên bản xảy ra trước của cùng nhóm hành vi trước.');
        const count = await tx.securityViolation.count({ where: { maSinhVien: record.maSinhVien, category: record.category, status: 'CONFIRMED' } });
        const advice = recommendation(record.category, count + 1);
        if (!advice.rule) throw fail(400, 'Nhóm hành vi không có trong phụ lục.');
        if (record.requiresManualReview) advice.manual = true;
        const sanction = advice.manual ? body.sanction : advice.sanction;
        if (!SANCTIONS[sanction] || (!advice.manual && body.sanction && body.sanction !== sanction)
            || (record.category === 'STAFF_DISRESPECT' && !['WARNING', 'TERMINATION'].includes(sanction))) throw fail(400, 'Hình thức xử lý không phù hợp với quy chế.');
        Object.assign(data, { occurrence: count + 1, sanction,
            // Persist the complete required measures, not only the main sanction code.
            decisionText: `${advice.manual ? SANCTIONS[sanction] : advice.text}${advice.rule.note ? `\n${advice.rule.note}` : ''}\nCăn cứ và triển khai: ${decisionText}` });
        if (sanction === 'NO_NEXT_TERM') {
            const from = new Date(body.banFrom), until = new Date(body.banUntil);
            if (!body.banFrom || !body.banUntil || !Number.isFinite(from.getTime()) || !Number.isFinite(until.getTime()) || from >= until || until <= now) throw fail(400, 'Cần nhập khoảng thời gian kỳ kế tiếp hợp lệ (ngày kết thúc không bao gồm).');
            Object.assign(data, { banFrom: from, banUntil: until });
        }
        if (sanction === 'TERMINATION') {
            const contracts = await tx.hopDong.findMany({ where: { maSinhVien: record.maSinhVien, trangThai: { in: ['ACTIVE', 'PENDING_PAYMENT'] } } });
            const assignments = await tx.militaryRoomAssignment.findMany({ where: { maSinhVien: record.maSinhVien, status: 'ACTIVE' } });
            const ends = [...contracts.map((c) => new Date(c.ngayKetThuc)), ...assignments.map((a) => new Date(a.endsAt))];
            // Termination applies to the current stay, not a lifetime exclusion.
            Object.assign(data, { banFrom: now, banUntil: new Date(Math.max(now.getTime() + 1, ...ends.map(Number))) });
            const roomIds = new Set();
            for (const contract of contracts) {
                await tx.hopDong.update({ where: { maHopDong: contract.maHopDong }, data: { trangThai: 'CANCELLED' } });
                await tx.studentServiceRegistration.updateMany({ where: { maHopDong: contract.maHopDong, status: 'PENDING' }, data: { status: 'CANCELLED', cancelledAt: now } });
                roomIds.add(contract.maPhong);
            }
            for (const assignment of assignments) {
                await tx.militaryRoomAssignment.update({ where: { id: assignment.id }, data: { status: 'ENDED', endedAt: now } });
                roomIds.add(assignment.maPhong);
            }
            // Recount from placements; a military stay and a reserved contract can share a room.
            const { occupancyRelations, getRoomOccupancy } = require('./roomOccupancy');
            for (const maPhong of roomIds) {
                const room = await tx.phong.findUnique({ where: { maPhong }, include: occupancyRelations });
                if (room) await tx.phong.update({ where: { maPhong }, data: { soSinhVienHienTai: getRoomOccupancy(room, now).soSinhVienHienTai } });
            }
        }
    }
    const changed = await tx.securityViolation.updateMany({ where: { id, status: record.status }, data });
    if (changed.count !== 1) throw fail(409, 'Biên bản vừa được xử lý bởi người khác. Vui lòng tải lại.');
    return tx.securityViolation.findUnique({ where: { id } });
};
module.exports = { decideViolation };
