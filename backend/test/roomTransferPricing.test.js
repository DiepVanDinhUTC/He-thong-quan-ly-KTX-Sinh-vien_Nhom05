const test = require('node:test');
const assert = require('node:assert/strict');
const { calculateRoomTransferRent } = require('../src/services/contractPricing');
const { billRoomTransfer } = require('../src/services/roomTransferBilling');

const contract = { maHopDong: 'HD1', maSinhVien: 'SV1', maPhong: 'A101', ngayBatDau: '2025-01-01', ngayKetThuc: '2028-01-01T00:00:00+07:00' };
const room = { maPhong: 'B201', phiNoiTruThang: 625000, loaiPhong: 'THIET_BI_TANG_CUONG', soSinhVienToiDa: 6 };

test('all months close at February or August, counting both move and closing months', () => {
    for (const [month, expected] of [2, 1, 6, 5, 4, 3, 2, 1, 6, 5, 4, 3].entries()) {
        for (const day of [1, 15, 28]) {
            const pricing = calculateRoomTransferRent(contract, room, new Date(`2026-${String(month + 1).padStart(2, '0')}-${String(day).padStart(2, '0')}T12:00:00+07:00`));
            assert.equal(pricing.months, expected, `month ${month + 1}, day ${day}`);
            assert.equal(pricing.amount, 625000 * expected);
        }
    }
});

test('January 2026 costs two months and September crosses into February 2027', () => {
    assert.equal(calculateRoomTransferRent(contract, room, '2026-01-31T23:59:59+07:00').amount, 1250000);
    const september = calculateRoomTransferRent(contract, room, '2026-09-01T00:00:00+07:00');
    assert.equal(september.throughMonth.toISOString(), '2027-02-01T00:00:00.000Z');
    assert.equal(september.amount, 3750000);
});

test('Vietnam month boundary and leap day use local calendar months', () => {
    assert.equal(calculateRoomTransferRent(contract, room, '2026-02-28T16:59:59Z').months, 1);
    assert.equal(calculateRoomTransferRent(contract, room, '2026-02-28T17:00:00Z').months, 6);
    assert.equal(calculateRoomTransferRent({ ...contract, ngayKetThuc: '2029-01-01' }, room, '2028-02-29T12:00:00+07:00').months, 1);
});

test('destination type/capacity tariff applies when no room-specific price is configured', () => {
    assert.equal(calculateRoomTransferRent(contract, { loaiPhong: 'THIET_BI_TANG_CUONG', soSinhVienToiDa: 6 }, '2026-01-15').amount, 1250000);
    assert.equal(calculateRoomTransferRent(contract, { loaiPhong: 'CO_BAN', soSinhVienToiDa: 8 }, '2026-01-15').amount, 300000);
    assert.equal(calculateRoomTransferRent(contract, { ...room, phiNoiTruThang: 0 }, '2026-01-15').amount, 0);
});

test('billing stops at the exclusive contract end and rejects dates outside the stay', () => {
    const shorter = { ...contract, ngayKetThuc: '2026-02-01T00:00:00+07:00' };
    assert.equal(calculateRoomTransferRent(shorter, room, '2026-01-15').months, 1);
    for (const date of ['invalid', '2024-12-31', '2026-02-01', '2026-03-01']) {
        assert.throws(() => calculateRoomTransferRent(shorter, room, date), { status: 409 });
    }
    assert.throws(() => calculateRoomTransferRent(contract, { ...room, phiNoiTruThang: -1 }, '2026-01-15'), { status: 409 });
});

test('each move creates an independent unpaid bill, without modifying paid bills or receipts', async () => {
    const invoices = [{ id: 'old', status: 'PAID', totalAmount: 100000 }];
    const tx = { monthlyInvoice: { create: async ({ data }) => { const invoice = { id: String(invoices.length), ...data }; invoices.push(invoice); return invoice; } } };
    for (let i = 0; i < 2; i += 1) await billRoomTransfer(tx, contract, room, 'staff1', '2026-01-15');
    assert.deepEqual(invoices[0], { id: 'old', status: 'PAID', totalAmount: 100000 });
    assert.notEqual(invoices[1].billingKey, invoices[2].billingKey);
    for (const invoice of invoices.slice(1)) {
        assert.equal(invoice.totalAmount, 1250000);
        assert.equal(invoice.status, 'UNPAID');
        assert.equal(invoice.maHopDong, contract.maHopDong);
        assert.equal(invoice.items.create.assessedById, 'staff1');
        assert.match(invoice.items.create.description, /625000.*2/);
    }
});
