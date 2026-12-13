const { roomMemberRelations } = require('./roomOccupancy');

const studentProfileInclude = {
    hopDongs: {
        where: { trangThai: { in: ['PENDING_PAYMENT', 'ACTIVE'] } },
        include: { phong: { include: roomMemberRelations } },
        orderBy: { ngayTao: 'desc' }
    },
    dangKyKTXs: { orderBy: { ngayDangKy: 'desc' }, take: 1 },
    militaryRoomAssignments: {
        orderBy: { assignedAt: 'desc' }, take: 5,
        include: { phong: { include: roomMemberRelations } }
    }
};

const profileAccountInclude = { sinhVien: { include: studentProfileInclude }, nhanVien: true };

module.exports = { studentProfileInclude, profileAccountInclude };
