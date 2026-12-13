const test = require('node:test');
const assert = require('node:assert/strict');
const { createGetContractInvoices } = require('../src/controllers/paymentController');
const response = () => ({ statusCode: 200, status(value) { this.statusCode = value; return this; }, json(body) { this.body = body; return this; } });

test('contract invoices include pending drafts from earlier periods and receipts in the selected period, within building scope', async () => {
    let query;
    const pending = { maHopDong: 'HD1', maSinhVien: 'SV1', tongTien: 1000000, trangThai: 'PENDING_PAYMENT', ngayTao: new Date('2026-11-30'), paymentDueAt: new Date('2026-12-16'), hoaDons: [] };
    const paid = { ...pending, maHopDong: 'HD2', trangThai: 'ACTIVE', hoaDons: [{ soTien: 1000000 }] };
    const handler = createGetContractInvoices({ db: { hopDong: { findMany: async (args) => { query = args; return [pending, paid]; } } }, now: () => new Date('2026-12-14') });
    const res = response();
    await handler({ query: { period: '2026-12' }, buildingScope: ['A'] }, res);
    assert.equal(res.statusCode, 200);
    assert.deepEqual(query.where.phong, { is: { maToaNha: { in: ['A'] } } });
    assert.deepEqual(query.where.OR[0], { trangThai: 'PENDING_PAYMENT', hoaDons: { none: {} } });
    assert.deepEqual(query.where.OR[1], { hoaDons: { some: { ngayThanhToan: { gte: new Date('2026-12-01'), lt: new Date('2027-01-01') } } } });
    assert.deepEqual(res.body.contractInvoices.map(({ id, invoiceType, status, totalAmount, collectedAmount, isOverdue }) => ({ id, invoiceType, status, totalAmount, collectedAmount, isOverdue })), [
        { id: 'HD1', invoiceType: 'CONTRACT', status: 'UNPAID', totalAmount: 1000000, collectedAmount: 0, isOverdue: false },
        { id: 'HD2', invoiceType: 'CONTRACT', status: 'PAID', totalAmount: 1000000, collectedAmount: 1000000, isOverdue: false }
    ]);
});

test('invalid period is rejected before querying contracts', async () => {
    const handler = createGetContractInvoices({ db: {} });
    const res = response();
    await handler({ query: { period: '2026-13' } }, res);
    assert.equal(res.statusCode, 400);
});

test('empty building scope cannot expose contracts', async () => {
    const handler = createGetContractInvoices({ db: { hopDong: { findMany: async ({ where }) => {
        assert.deepEqual(where.phong.is.maToaNha.in, []);
        return [];
    } } } });
    const res = response();
    await handler({ query: {}, buildingScope: [] }, res);
    assert.deepEqual(res.body.contractInvoices, []);
});

test('overdue drafts are presented as unpaid with their deadline', async () => {
    const dueAt = new Date('2026-12-13');
    const handler = createGetContractInvoices({ db: { hopDong: { findMany: async ({ where }) => {
        assert.equal(where.phong, undefined);
        return [{ maHopDong: 'HD1', tongTien: 100000, paymentDueAt: dueAt, hoaDons: [] }];
    } } }, now: () => new Date('2026-12-14') });
    const res = response();
    await handler({ query: {}, buildingScope: null }, res);
    assert.equal(res.body.contractInvoices[0].status, 'UNPAID');
    assert.equal(res.body.contractInvoices[0].isOverdue, true);
    assert.equal(res.body.contractInvoices[0].dueAt.getTime(), dueAt.getTime());
});
