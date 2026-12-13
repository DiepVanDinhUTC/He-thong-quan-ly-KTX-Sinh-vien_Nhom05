const test = require('node:test');
const assert = require('node:assert/strict');

const db = { user: {}, studentHousingRequest: {}, studentServiceRegistration: {}, hopDong: {}, monthlyInvoice: {}, vnpayPayment: {}, financialTransaction: {} };
require('../src/config/prisma');
require.cache[require.resolve('../src/config/prisma')].exports = db;
const { createProtect } = require('../src/middleware/authMiddleware');
const auth = require('../src/controllers/authController');
const self = require('../src/controllers/studentSelfServiceController');
const payments = require('../src/controllers/paymentController');

const response = () => ({ code: 200, status(code) { this.code = code; return this; }, json(body) { this.body = body; return this; } });
const account = (id, role = 'STUDENT') => ({ id, username: id, role, isActive: true, password: 'private', sinhVien: role === 'STUDENT' ? { maSV: `SV-${id}`, hoTen: id, hopDongs: [], dangKyKTXs: [], militaryRoomAssignments: [] } : null });
const guard = () => createProtect({ db, includeProfile: true, jwtClient: { verify: () => ({ id: 'signed-in' }) }, getSecret: () => 'test' });
const request = (target = '') => ({ get: (key) => key === 'authorization' ? 'Bearer test' : key === 'x-admin-test-account' ? target : '' });

test('profile uses one fresh account read and still rejects a lockout on the next request', async () => {
    let reads = 0;
    db.user.findUnique = async () => ({ ...account('signed-in'), isActive: ++reads === 1 });
    const req = request();
    const res = response();
    await guard()(req, res, () => auth.me(req, res));
    assert.equal(reads, 1);
    assert.equal(res.body.user.maSV, 'SV-signed-in');
    assert.equal(res.body.user.password, undefined);
    const locked = response();
    await guard()(request(), locked, () => assert.fail('Locked account passed authentication'));
    assert.equal(reads, 2);
    assert.equal(locked.code, 401);
});

test('profile reuse serializes the impersonated student, without returning the admin profile', async () => {
    let reads = 0;
    db.user.findUnique = async ({ where }) => { reads++; return account(where.username || where.id, where.username ? 'STUDENT' : 'ADMIN'); };
    const req = request('student-target');
    const res = response();
    await guard()(req, res, () => auth.me(req, res));
    assert.equal(reads, 2);
    assert.equal(req.authUser.role, 'ADMIN');
    assert.equal(res.body.user.username, 'student-target');
    assert.equal(res.body.user.role, 'STUDENT');
    assert.equal(res.body.user.password, undefined);
});

test('student lists use the authenticated student ID and avoid an unused contract lookup', async () => {
    const req = { user: { id: 'signed-in', maSV: 'SV-current', role: 'STUDENT' }, query: { maSV: 'SV-other' } };
    const seen = [];
    db.studentHousingRequest.findMany = async ({ where }) => { seen.push(where); return [{ id: 'request' }]; };
    db.studentServiceRegistration.findMany = async ({ where }) => { seen.push(where); return [{ id: 'service' }]; };
    db.hopDong.findFirst = async () => assert.fail('Unnecessary contract lookup');
    for (const handler of [self.myHousingRequests, self.myServiceRegistrations]) {
        const res = response();
        await handler(req, res);
        assert.equal(res.code, 200);
        assert.equal(res.body.success, true);
    }
    assert.deepEqual(seen, [{ maSinhVien: 'SV-current' }, { maSinhVien: 'SV-current' }]);
});

test('payment queries start together and preserve scoped refund and receipt totals', async () => {
    const started = new Set();
    const releases = [];
    const read = (name, data) => async ({ where }) => {
        assert.equal(where.maSinhVien, 'SV-current');
        started.add(name);
        const pending = new Promise((resolve) => releases.push(() => resolve(data)));
        if (started.size === 3) releases.forEach((release) => release());
        return pending;
    };
    db.hopDong.findMany = read('contracts', [{ maHopDong: 'HD1', maSinhVien: 'SV-current', maPhong: 'P1', trangThai: 'ACTIVE', phong: { soPhong: '101' }, hoaDons: [{ maHoaDon: 'R1', soTien: 500, ngayThanhToan: new Date() }] }]);
    db.monthlyInvoice.findMany = read('invoices', [{ id: 'I1', totalAmount: 200, status: 'PAID', items: [] }]);
    db.vnpayPayment.findMany = read('vnpay', [{ id: 'V1', maSinhVien: 'SV-current' }]);
    db.financialTransaction.groupBy = async ({ where }) => {
        assert.deepEqual(where.invoiceId, { in: ['I1'] });
        return [{ invoiceId: 'I1', status: 'CONFIRMED', _sum: { amount: 50 } }, { invoiceId: 'I1', status: 'NEEDS_REVIEW', _sum: { amount: 20 } }];
    };
    const res = response();
    await payments.getMyPayments({ user: { role: 'STUDENT', maSV: 'SV-current' } }, res);
    assert.equal(started.size, 3);
    assert.equal(res.code, 200);
    assert.equal(res.body.payments[0].soTien, 500);
    assert.equal(res.body.payments[0].soPhong, '101');
    assert.equal(res.body.monthlyInvoices[0].refundedAmount, 50);
    assert.equal(res.body.monthlyInvoices[0].pendingRefundAmount, 20);
});
