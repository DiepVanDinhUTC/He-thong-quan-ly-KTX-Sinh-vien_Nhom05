const test = require('node:test');
const assert = require('node:assert/strict');
const { createStudentHousingRequestController } = require('../src/controllers/studentSelfServiceController');

const run = async (paidAt, requestedAt, previousRefund = 0, options = {}) => {
    const state = { contract: { maHopDong: 'HD1', maPhong: 'P1', trangThai: 'ACTIVE', checkedInAt: options.checkedInAt || null, phong: { maToaNha: 'A' } }, requests: [], refunds: [], releases: 0, servicesCancelled: 0 };
    const calls = {};
    const db = {
        sinhVien: { findFirst: async () => { calls.clockCapturedBeforeLookup = calls.now === 1; return { maSV: 'SV1' }; } },
        hopDong: {
            findFirst: async () => options.noActiveContract ? null : state.contract,
            updateMany: async ({ where }) => {
                if (options.lostCancellation || state.contract.trangThai !== where.trangThai) return { count: 0 };
                state.contract.trangThai = 'CANCELLED'; return { count: 1 };
            }
        },
        studentHousingRequest: { findFirst: async () => options.pendingRequest ? { id: 'PENDING1' } : null, create: async ({ data }) => { state.requests.push(data); return data; } },
        hoaDon: { aggregate: async (args) => { calls.receipts = args; return { _sum: { soTien: options.receipts === undefined ? 1000000 : options.receipts }, _min: { ngayThanhToan: paidAt } }; } },
        financialTransaction: {
            aggregate: async (args) => { calls.refunds = args; return { _sum: { amount: previousRefund } }; },
            create: async ({ data }) => {
                if (options.failRefund) throw new Error('Refund storage unavailable');
                state.refunds.push(data);
            }
        },
        phong: { findUnique: async () => ({ soSinhVienHienTai: 1, soSinhVienToiDa: 4 }), updateMany: async () => { state.releases++; } },
        studentServiceRegistration: { updateMany: async ({ data }) => { state.servicesCancelled++; calls.services = data; } },
        $transaction: async (fn, settings) => {
            calls.transaction = settings;
            if (options.transactionError) throw Object.assign(new Error('Conflict'), { code: options.transactionError });
            const snapshot = structuredClone(state);
            try { return await fn(db); }
            catch (error) { Object.assign(state, snapshot); throw error; }
        }
    };
    const res = { statusCode: 200, status(code) { this.statusCode = code; return this; }, json(body) { this.body = body; return this; } };
    const handler = createStudentHousingRequestController({ db, now: () => { calls.now = (calls.now || 0) + 1; return requestedAt; } });
    const req = { user: { id: 'user' }, body: { requestType: 'RETURN', ...options.body } };
    await handler(req, res);
    return { state, res, calls, handler, req };
};

test('exactly seven days cancels once and reserves remaining refund for finance', async () => {
    const requestedAt = new Date('2026-01-08T00:00:00Z');
    const { state, res, calls, handler, req } = await run(new Date('2026-01-01T00:00:00Z'), requestedAt, 200000);
    assert.equal(res.statusCode, 201);
    assert.equal(state.contract.trangThai, 'CANCELLED');
    assert.equal(state.releases, 1);
    assert.equal(state.requests[0].status, 'APPROVED');
    assert.equal(state.refunds[0].amount, 800000);
    assert.equal(state.refunds[0].status, 'REQUESTED');
    assert.equal(state.refunds[0].method, 'BANK_TRANSFER');
    assert.equal(state.refunds[0].paymentReference, 'CANCEL-HD1');
    assert.equal(state.refunds[0].invoiceId, 'HD1');
    assert.equal(state.refunds[0].maSinhVien, 'SV1');
    assert.equal(state.refunds[0].maToaNha, 'A');
    assert.equal(state.refunds[0].executedAt, undefined);
    assert.equal(state.requests[0].createdAt, requestedAt);
    assert.equal(state.requests[0].decidedAt, requestedAt);
    assert.equal(state.servicesCancelled, 1);
    assert.equal(calls.services.cancelledAt, requestedAt);
    assert.equal(calls.clockCapturedBeforeLookup, true);
    assert.deepEqual(calls.transaction, { isolationLevel: 'Serializable' });
    assert.deepEqual(calls.receipts.where, { maHopDong: 'HD1' });
    assert.deepEqual(calls.receipts._min, { ngayThanhToan: true });
    assert.deepEqual(calls.refunds.where, { invoiceType: 'CONTRACT', invoiceId: 'HD1', transactionType: 'REFUND' });
    await handler(req, res);
    assert.equal(res.statusCode, 409);
    assert.equal(state.refunds.length, 1);
    assert.equal(state.releases, 1);
});

test('payment instant without check-in and times before the deadline refund the full collected fee', async () => {
    for (const requestedAt of ['2026-01-01T00:00:00Z', '2026-01-07T23:59:59.999Z']) {
        const { state } = await run(new Date('2026-01-01T00:00:00Z'), new Date(requestedAt));
        assert.equal(state.contract.trangThai, 'CANCELLED');
        assert.equal(state.refunds[0].amount, 1000000);
    }
});

test('no collected fee or already fully reserved refund creates no additional refund', async () => {
    for (const [receipts, previousRefund] of [[null, 0], [1000000, 1000000], [1000000, 1200000]]) {
        const { state, res } = await run(new Date('2026-01-01'), new Date('2026-01-02'), previousRefund, { receipts });
        assert.equal(res.statusCode, 201);
        assert.equal(state.contract.trangThai, 'CANCELLED');
        assert.equal(state.refunds.length, 0);
    }
});

test('transfers within seven days stay pending without a refund', async () => {
    const { state, res } = await run(new Date('2026-01-01'), new Date('2026-01-02'), 0, { body: { requestType: 'TRANSFER', maPhongMoi: 'P2' } });
    assert.equal(res.statusCode, 201);
    assert.equal(state.contract.trangThai, 'ACTIVE');
    assert.equal(state.requests[0].status, undefined);
    assert.equal(state.refunds.length, 0);
    assert.equal(state.releases, 0);
});

test('existing requests and concurrent cancellation cannot release a place or refund again', async () => {
    for (const options of [{ pendingRequest: true }, { noActiveContract: true }, { lostCancellation: true }, { transactionError: 'P2034' }, { transactionError: 'P2002' }]) {
        const { state, res } = await run(new Date('2026-01-01'), new Date('2026-01-02'), 0, options);
        assert.equal(res.statusCode, 409);
        assert.equal(state.requests.length, 0);
        assert.equal(state.refunds.length, 0);
        assert.equal(state.releases, 0);
    }
});

test('refund storage failure rolls back cancellation, room release and service cancellation', async () => {
    const { state, res } = await run(new Date('2026-01-01'), new Date('2026-01-02'), 0, { failRefund: true });
    assert.equal(res.statusCode, 500);
    assert.equal(state.contract.trangThai, 'ACTIVE');
    assert.equal(state.requests.length, 0);
    assert.equal(state.refunds.length, 0);
    assert.equal(state.releases, 0);
    assert.equal(state.servicesCancelled, 0);
});

test('late, missing, or future payment leaves a request for staff review', async () => {
    for (const checkin of [new Date('2026-01-01T00:00:00Z'), null, new Date('2026-01-09T00:00:00Z')]) {
        const { state, res } = await run(checkin, new Date('2026-01-08T00:00:00.001Z'), 0, { checkedInAt: new Date('2026-01-08T00:00:00Z') });
        assert.equal(res.statusCode, 201);
        assert.equal(state.contract.trangThai, 'ACTIVE');
        assert.equal(state.refunds.length, 0);
        assert.equal(state.releases, 0);
        assert.equal(state.requests[0].status, undefined);
    }
});

test('only payment date controls eligibility regardless of check-in or client-supplied dates', async () => {
    const { state, res } = await run(new Date('2026-01-07'), new Date('2026-01-08'), 0, {
        checkedInAt: new Date('2025-12-01'),
        body: { paidAt: '2025-01-01', createdAt: '2027-01-01', checkedInAt: '2027-01-01' }
    });
    assert.equal(res.statusCode, 201);
    assert.equal(state.contract.trangThai, 'CANCELLED');
    assert.equal(state.refunds[0].amount, 1000000);
});
