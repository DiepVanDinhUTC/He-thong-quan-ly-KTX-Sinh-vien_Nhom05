const { ROOM_TYPES } = require('../config/roomTypes');

const LEGACY_MONTHLY_FEES = { QUAT: 120000, DIEU_HOA: 200000 };
const pricingError = (message) => Object.assign(new Error(message), { status: 409 });

const getRoomMonthlyFee = (room) => {
    const monthlyFee = room.phiNoiTruThang
        ?? ROOM_TYPES[room.loaiPhong]?.monthlyFeeByCapacity[room.soSinhVienToiDa]
        ?? LEGACY_MONTHLY_FEES[room.loaiPhong];
    if (!Number.isFinite(monthlyFee) || monthlyFee < 0) {
        throw pricingError('Phòng chưa có phí nội trú hợp lệ. Vui lòng cập nhật giá phòng.');
    }
    return monthlyFee;
};

const calculateContractRent = (contract, room) => {
    const monthlyFee = getRoomMonthlyFee(room);
    const start = new Date(contract.ngayBatDau);
    const end = new Date(contract.ngayKetThuc);
    if (!Number.isFinite(start.getTime()) || !Number.isFinite(end.getTime()) || end <= start) {
        throw pricingError('Thời hạn hợp đồng không hợp lệ để tính lại tiền phòng.');
    }

    // Count calendar months so a ten-month contract stays ten months, even across 31-day months.
    let months = (end.getUTCFullYear() - start.getUTCFullYear()) * 12
        + end.getUTCMonth() - start.getUTCMonth();
    const anniversary = new Date(start);
    anniversary.setUTCMonth(start.getUTCMonth() + months);
    if (end > anniversary) months += 1;

    return Math.round(monthlyFee * Math.max(1, months));
};

// February and August close each six-month collection period. Both the move
// month and closing month are payable (January -> January + February).
const calculateRoomTransferRent = (contract, room, transferredAt = new Date()) => {
    const instant = new Date(transferredAt);
    const start = new Date(contract.ngayBatDau);
    const end = new Date(contract.ngayKetThuc);
    if (![instant, start, end].every((date) => Number.isFinite(date.getTime()))
        || instant < start || instant >= end) {
        throw pricingError('Thời điểm chuyển phòng phải nằm trong thời hạn hợp đồng.');
    }
    const local = new Date(instant.getTime() + 7 * 60 * 60 * 1000);
    const year = local.getUTCFullYear();
    const month = local.getUTCMonth();
    const closingMonth = month <= 1 ? 1 : month <= 7 ? 7 : 13;
    // Never bill months after the contract ends; its end instant is exclusive.
    const lastLocal = new Date(end.getTime() - 1 + 7 * 60 * 60 * 1000);
    const lastMonth = (lastLocal.getUTCFullYear() - year) * 12 + lastLocal.getUTCMonth();
    const months = Math.min(closingMonth, lastMonth) - month + 1;
    const monthlyFee = getRoomMonthlyFee(room);
    const amount = Math.round(monthlyFee * months);
    if (!Number.isSafeInteger(amount) || amount > 2147483647) throw pricingError('Tiền chuyển phòng vượt giới hạn hợp lệ.');
    return {
        months, monthlyFee, amount,
        periodStart: new Date(Date.UTC(year, month, 1)),
        throughMonth: new Date(Date.UTC(year, Math.min(closingMonth, lastMonth), 1)),
        transferredAt: instant
    };
};

module.exports = { calculateContractRent, calculateRoomTransferRent };
