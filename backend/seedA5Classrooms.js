const { randomUUID } = require('crypto');

// Sample inventory only. Replace these quantities after an on-site inventory.
const SAMPLE_NOTE = 'Dữ liệu mẫu A5 NCT, cần kiểm kê và cập nhật số lượng thực tế.';
function buildA5ClassroomRows() {
    return [1, 2, 3].flatMap((tang) => [1, 2, 3].map((index) => {
        const soPhong = String(tang * 100 + index);
        return {
            maPhong: `NCT-A5-${soPhong}`, soPhong, maToaNha: 'A5', tang,
            loaiPhong: 'GIANG_DUONG', soSinhVienToiDa: 0, phiNoiTruThang: null
        };
    }));
}

async function seedA5ClassroomsInTransaction(tx) {
    const building = await tx.toaNha.findUnique({ where: { maToaNha: 'A5' } });
    if (!building || building.maKhu !== 'KHU_NCT' || building.soTang < 3) {
        throw new Error('Tòa A5 phải thuộc KHU_NCT và có ít nhất 3 tầng. Chạy seed:locations trước.');
    }
    let createdRooms = 0;
    let createdFacilities = 0;
    for (const room of buildA5ClassroomRows()) {
        const existing = await tx.phong.findUnique({ where: { maPhong: room.maPhong } });
        if (existing && (existing.maToaNha !== 'A5' || existing.loaiPhong !== 'GIANG_DUONG'
            || existing.soSinhVienToiDa !== 0 || existing.soSinhVienHienTai > 0)) {
            throw new Error(`${room.maPhong} đã có dữ liệu khác; cần kiểm tra trước khi bổ sung.`);
        }
        if (!existing) {
            await tx.phong.create({ data: room });
            createdRooms++;
        }
        for (const [tenThietBi, soLuong] of [
            ['Bàn học', 20], ['Ghế ngồi', 40], ['Máy chiếu', 1], ['Màn chiếu', 1],
            ['Bảng viết', 1], ['Bàn giáo viên', 1], ['Ghế giáo viên', 1], ['Quạt trần', 4], ['Đèn chiếu sáng', 8]
        ]) {
            const current = await tx.thietBiPhong.findFirst({ where: { maPhong: room.maPhong, tenThietBi } });
            if (current) continue;
            await tx.thietBiPhong.create({ data: {
                maThietBi: randomUUID(), maPhong: room.maPhong, tenThietBi, soLuong,
                trangThai: 'TOT'
            } });
            createdFacilities++;
        }
    }
    return { createdRooms, createdFacilities };
}

async function seedA5Classrooms(prisma) {
    return prisma.$transaction(seedA5ClassroomsInTransaction, {
        isolationLevel: 'Serializable', maxWait: 10000, timeout: 120000
    });
}

if (require.main === module) {
    require('dotenv').config({ quiet: true });
    const { PrismaClient } = require('@prisma/client');
    const prisma = new PrismaClient();
    seedA5Classrooms(prisma)
        .then((summary) => console.log(JSON.stringify(summary)))
        .catch((error) => { console.error('A5_CLASSROOM_SEED_FAILED', error.message); process.exitCode = 1; })
        .finally(() => prisma.$disconnect());
}

module.exports = { buildA5ClassroomRows, seedA5Classrooms, seedA5ClassroomsInTransaction };
