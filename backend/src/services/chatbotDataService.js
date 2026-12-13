
const prisma = require('../config/prisma');
const { currentMilitaryStayWhere } = require('./militaryStay');

// Các trạng thái hợp đồng được xem là còn hiệu lực
const ACTIVE_CONTRACT_STATUSES = [
    'ACTIVE',
    'PENDING_PAYMENT'
];

// Lấy thông tin phòng ở hiện tại của sinh viên
async function getStudentRoom(maSV) {
    if (!maSV) {
        throw new Error('Không xác định được mã sinh viên.');
    }

    const now = new Date();

    // Ưu tiên kiểm tra phòng GDQP nếu sinh viên đang có đợt ở hiện tại
    const militaryStay = await prisma.militaryRoomAssignment.findFirst({
        where: {
            maSinhVien: maSV,
            ...currentMilitaryStayWhere(now)
        },
        orderBy: {
            startsAt: 'desc'
        },
        include: {
            phong: {
                select: {
                    maPhong: true,
                    soPhong: true,
                    toaNha: {
                        select: {
                            tenToaNha: true
                        }
                    }
                }
            }
        }
    });

    if (militaryStay?.phong) {
        return {
            found: true,
            room: {
                maPhong: militaryStay.phong.maPhong,
                soPhong: militaryStay.phong.soPhong,
                toaNha: militaryStay.phong.toaNha?.tenToaNha || null,
                loaiNoiTru: 'Phòng GDQP'
            }
        };
    }

    // Nếu không có phòng GDQP hiện tại, kiểm tra hợp đồng KTX
    const contract = await prisma.hopDong.findFirst({
        where: {
            maSinhVien: maSV,
            trangThai: {
                in: ACTIVE_CONTRACT_STATUSES
            }
        },
        orderBy: {
            ngayTao: 'desc'
        },
        include: {
            phong: {
                select: {
                    maPhong: true,
                    soPhong: true,
                    loaiPhong: true,
                    tang: true,
                    toaNha: {
                        select: {
                            tenToaNha: true
                        }
                    }
                }
            }
        }
    });

    if (!contract?.phong) {
        return {
            found: false,
            message: 'Hiện chưa tìm thấy thông tin phòng ở đang có hiệu lực.'
        };
    }

    return {
        found: true,
        room: {
            maPhong: contract.phong.maPhong,
            soPhong: contract.phong.soPhong,
            loaiPhong: contract.phong.loaiPhong,
            tang: contract.phong.tang,
            toaNha: contract.phong.toaNha?.tenToaNha || null,
            ngayBatDau: contract.ngayBatDau,
            ngayKetThuc: contract.ngayKetThuc
        }
    };
}

// Tra cứu tình trạng đăng ký tạm trú
async function getTemporaryResidenceStatus(maSV) {
    if (!maSV) {
        throw new Error('Không xác định được mã sinh viên.');
    }

    const contract = await prisma.hopDong.findFirst({
        where: {
            maSinhVien: maSV,
            trangThai: {
                in: ACTIVE_CONTRACT_STATUSES
            }
        },
        orderBy: {
            ngayTao: 'desc'
        },
        select: {
            maHopDong: true,
            dangKyTamTru: {
                select: {
                    maDangKyTamTru: true,
                    trangThai: true,
                    ngayTao: true,
                    ngayCapNhat: true
                }
            }
        }
    });

    if (!contract) {
        return {
            found: false,
            message: 'Chưa tìm thấy hợp đồng nội trú đang có hiệu lực.'
        };
    }

    if (!contract.dangKyTamTru) {
        return {
            found: true,
            registered: false,
            status: 'Chưa có hồ sơ đăng ký tạm trú',
            message: 'Hệ thống chưa ghi nhận hồ sơ đăng ký tạm trú gắn với hợp đồng hiện tại.'
        };
    }

    return {
        found: true,
        registered: true,
        status: contract.dangKyTamTru.trangThai,
        createdAt: contract.dangKyTamTru.ngayTao,
        updatedAt: contract.dangKyTamTru.ngayCapNhat
    };
}

// Tra cứu các phiếu báo hỏng của sinh viên
async function getStudentTickets(maSV) {
    if (!maSV) {
        throw new Error('Không xác định được mã sinh viên.');
    }

    const tickets = await prisma.maintenanceTicket.findMany({
        where: {
            maSinhVien: maSV
        },
        select: {
            id: true,
            title: true,
            category: true,
            description: true,
            status: true,
            priority: true,
            createdAt: true,
            appointmentAt: true,
            progressNote: true,
            completedAt: true,
            resolvedAt: true,
            rating: true
        },
        orderBy: {
            createdAt: 'desc'
        },
        take: 10
    });

    return {
        found: tickets.length > 0,
        total: tickets.length,
        tickets
    };
}

module.exports = {
    getStudentRoom,
    getTemporaryResidenceStatus,
    getStudentTickets
};
