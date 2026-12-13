const { randomUUID } = require('crypto');
const { calculateRoomTransferRent } = require('./contractPricing');

// A separate payable invoice keeps receipts and the paid contract intact,
// including when another bill for this month has already been collected.
const billRoomTransfer = async (tx, contract, destination, staffId, transferredAt) => {
    const pricing = calculateRoomTransferRent(contract, destination, transferredAt);
    const from = pricing.periodStart.toISOString().slice(0, 7);
    const through = pricing.throughMonth.toISOString().slice(0, 7);
    const invoice = await tx.monthlyInvoice.create({
        data: {
            maSinhVien: contract.maSinhVien,
            maHopDong: contract.maHopDong,
            billingKey: randomUUID(),
            periodStart: pricing.periodStart,
            totalAmount: pricing.amount,
            status: 'UNPAID',
            items: { create: {
                type: 'ROOM_TRANSFER',
                amount: pricing.amount,
                assessedById: staffId,
                description: `Chuyển ${contract.maPhong} → ${destination.maPhong} ngày ${new Date(pricing.transferredAt.getTime() + 7 * 60 * 60 * 1000).toISOString().slice(0, 10)}; loại ${destination.loaiPhong}, ${destination.soSinhVienToiDa} chỗ; phí nội trú theo loại phòng/CSVC ${pricing.monthlyFee} đ/tháng × ${pricing.months} tháng (${from} đến ${through}); không khấu trừ tiền phòng cũ.`
            } }
        }
    });
    return { ...pricing, invoiceId: invoice.id };
};

module.exports = { billRoomTransfer };
