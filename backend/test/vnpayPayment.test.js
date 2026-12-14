const test = require('node:test');
const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const db = {};
require('../src/config/prisma');
require.cache[require.resolve('../src/config/prisma')].exports = db;
const { buildPaymentUrl, verifyCallback } = require('../src/utils/vnpay');
const payments = require('../src/controllers/paymentController');

const response = () => ({
    statusCode: 200, headers: {},
    set(key, value) { this.headers[key] = value; return this; },
    status(code) { this.statusCode = code; return this; },
    json(body) { this.body = body; return this; },
    redirect(code, url) { this.statusCode = code; this.url = url; return this; }
});
const signed = (overrides = {}) => {
    const params = { vnp_TmnCode: 'TEST', vnp_TxnRef: 'KTX1', vnp_Amount: '10000000', vnp_ResponseCode: '00', vnp_TransactionStatus: '00', vnp_PayDate: '20261214120000', ...overrides };
    const canonical = Object.fromEntries(Object.entries(params).sort(([a], [b]) => a < b ? -1 : 1));
    params.vnp_SecureHash = crypto.createHmac('sha512', 'test-secret').update(new URLSearchParams(canonical).toString()).digest('hex');
    return params;
};
test.beforeEach(() => {
    process.env.VNPAY_TMN_CODE = 'TEST';
    process.env.VNPAY_HASH_SECRET = 'test-secret';
    process.env.VNPAY_URL = 'https://sandbox.vnpayment.vn/paymentv2/vpcpay.html';
    process.env.NODE_ENV = 'test';
    process.env.FRONTEND_URL = 'http://localhost:5173';
    delete process.env.VNPAY_BANK_CODE;
    delete process.env.VNPAY_RETURN_URL;
});

test('checkout signs amount, return URL and Vietnam dates, with bank selection optional', () => {
    const url = new URL(buildPaymentUrl({ txnRef: 'KTX1', amount: 100000, orderInfo: 'KTX HD 1', ipAddr: '::ffff:127.0.0.1', returnUrl: 'http://localhost:5000/api/v1/webhooks/vnpay-return' }));
    assert.equal(url.searchParams.get('vnp_Amount'), '10000000');
    assert.equal(url.searchParams.get('vnp_IpAddr'), '127.0.0.1');
    assert.equal(url.searchParams.has('vnp_BankCode'), false);
    assert.match(url.searchParams.get('vnp_CreateDate'), /^\d{14}$/);
    assert.equal(verifyCallback(Object.fromEntries(url.searchParams)), true);
    process.env.VNPAY_BANK_CODE = 'NCB';
    assert.equal(new URL(buildPaymentUrl({ txnRef: 'KTX2', amount: 5000, returnUrl: 'http://localhost/' })).searchParams.get('vnp_BankCode'), 'NCB');
    for (const amount of [4999, 1.5, NaN, Infinity]) assert.throws(() => buildPaymentUrl({ txnRef: 'KTX2', amount, returnUrl: 'http://localhost/' }), /amount/);
    assert.throws(() => buildPaymentUrl({ txnRef: 'KTX2', amount: 5000, returnUrl: 'http://localhost/', expiresAt: new Date(0) }), /expired/);
});

test('malformed, duplicated and tampered callback fields fail signature checks without throwing', () => {
    const valid = signed();
    assert.equal(verifyCallback(valid), true);
    for (const query of [null, { ...valid, vnp_Amount: '1' }, { ...valid, vnp_TxnRef: ['KTX1', 'OTHER'] }, { ...valid, vnp_SecureHash: 'é'.repeat(128) }, { ...valid, vnp_SecureHash: {} }]) {
        assert.equal(verifyCallback(query), false);
    }
});

const setupMonthly = (invoiceOverrides = {}) => {
    const payment = { id: 'P1', txnRef: 'KTX1', invoiceType: 'MONTHLY', invoiceId: 'I1', maSinhVien: 'SV1', amount: 100000, status: 'PENDING' };
    const ledger = [];
    const invoice = { id: 'I1', maSinhVien: 'SV1', totalAmount: 100000, status: 'UNPAID', ...invoiceOverrides };
    db.vnpayPayment = {
        findUnique: async () => payment,
        updateMany: async ({ data }) => { if (['PAID', 'NEEDS_REVIEW'].includes(payment.status)) return { count: 0 }; Object.assign(payment, data); return { count: 1 }; },
        update: async ({ data }) => Object.assign(payment, data)
    };
    db.monthlyInvoice = { findFirst: async () => invoice, update: async ({ data }) => Object.assign(invoice, data) };
    db.financialTransaction = { count: async () => 0, create: async ({ data }) => ledger.push(data) };
    db.$transaction = async (fn) => fn(db);
    return { payment, invoice, ledger };
};

test('signed sandbox return settles once and duplicate IPN cannot create another ledger entry', async () => {
    const { payment, invoice, ledger } = setupMonthly();
    const res = response();
    await payments.handleVnpayReturn({ query: signed() }, res);
    assert.equal(res.statusCode, 303);
    assert.equal(res.url, 'http://localhost:5173/bill-payment?vnp_TxnRef=KTX1');
    assert.equal(payment.status, 'PAID');
    assert.equal(invoice.status, 'PAID');
    assert.equal(ledger.length, 1);
    const repeated = response();
    await payments.handleVnpayIpn({ query: signed() }, repeated);
    assert.equal(repeated.body.RspCode, '02');
    assert.equal(ledger.length, 1);
});

test('invalid signature, merchant and amount cannot settle an invoice', async () => {
    const { payment, ledger } = setupMonthly();
    for (const query of [{ ...signed(), vnp_Amount: '1' }, signed({ vnp_TmnCode: 'OTHER' }), signed({ vnp_Amount: '1' })]) {
        const res = response();
        await payments.handleVnpayReturn({ query }, res);
        assert.equal(res.statusCode, 400);
    }
    assert.equal(payment.status, 'PENDING');
    assert.equal(ledger.length, 0);
});

test('failed sandbox return records failure, and a subsequent genuine successful IPN can settle', async () => {
    const { payment, ledger } = setupMonthly();
    await payments.handleVnpayReturn({ query: signed({ vnp_ResponseCode: '24', vnp_TransactionStatus: '02' }) }, response());
    assert.equal(payment.status, 'FAILED');
    assert.equal(ledger.length, 0);
    await payments.handleVnpayIpn({ query: signed() }, response());
    assert.equal(payment.status, 'PAID');
    assert.equal(ledger.length, 1);
});

test('production and live gateway browser returns do not settle; signed IPN still does', async () => {
    for (const live of [false, true]) {
        const { payment, ledger } = setupMonthly();
        process.env.NODE_ENV = live ? 'test' : 'production';
        if (live) process.env.VNPAY_URL = 'https://pay.vnpay.vn/vpcpay.html';
        const res = response();
        await payments.handleVnpayReturn({ query: signed() }, res);
        assert.equal(res.statusCode, 303);
        assert.equal(payment.status, 'PENDING');
        assert.equal(ledger.length, 0);
        await payments.handleVnpayIpn({ query: signed() }, response());
        assert.equal(payment.status, 'PAID');
    }
});

test('second successful payment or changed monthly amount is retained for review', async () => {
    for (const overrides of [{ status: 'PAID' }, { totalAmount: 150000 }]) {
        const { payment, invoice, ledger } = setupMonthly(overrides);
        const res = response();
        await payments.handleVnpayIpn({ query: signed() }, res);
        assert.equal(res.body.RspCode, '00');
        assert.equal(payment.status, 'NEEDS_REVIEW');
        assert.equal(invoice.status, overrides.status || 'UNPAID');
        assert.equal(ledger[0].status, 'NEEDS_REVIEW');
    }
});

test('checkout retries get distinct references and preserve existing outstanding attempts', async () => {
    const created = [];
    db.monthlyInvoice = { findFirst: async () => ({ id: 'I1', maSinhVien: 'SV1', totalAmount: 100000, status: 'UNPAID' }) };
    db.vnpayPayment = { create: async ({ data }) => { created.push(data); return data; } };
    const req = { body: { invoiceType: 'MONTHLY', invoiceId: 'I1' }, user: { role: 'STUDENT', maSV: 'SV1' }, ip: '127.0.0.1' };
    for (let i = 0; i < 2; i += 1) {
        const res = response();
        await payments.createVnpayPayment(req, res);
        assert.equal(res.body.success, true);
        assert.match(new URL(res.body.data.paymentUrl).searchParams.get('vnp_ReturnUrl'), /\/api\/v1\/webhooks\/vnpay-return$/);
    }
    assert.notEqual(created[0].txnRef, created[1].txnRef);
});
