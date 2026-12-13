const test = require('node:test');
const assert = require('node:assert/strict');
const { cashMovement, readCashBook } = require('../src/services/cashBook');
const { createFinanceOperations } = require('../src/controllers/financeOperationsController');
const ROLES = require('../src/config/roles');
const { createReviewFinancialTransaction } = require('../src/controllers/paymentController');

const response = () => ({ statusCode: 200, status(value) { this.statusCode = value; return this; }, json(body) { this.body = body; return this; } });

test('accountant and treasurer permissions enforce distinct operations', async () => {
    const { financialPermissions } = await import('../../frontend/src/utils/accessControl.js');
    for (const [key, permission] of [['generate', 'generate'], ['request', 'request'], ['review', 'review'], ['collect', 'collect'], ['execute', 'execute'], ['cashClose', 'cash-close']]) {
        for (const role of ROLES.KNOWN_ROLES) assert.equal(financialPermissions[key].includes(role), ROLES.hasPermission(role, `billing:${permission}`));
    }
    assert.equal(ROLES.hasPermission('ACCOUNTANT', 'billing:collect'), false);
    assert.equal(ROLES.hasPermission('TREASURER', 'billing:generate'), false);
});

test('cash includes executed pending payments and excludes requests and bank transfers', () => {
    const row = { method: 'CASH', transactionType: 'REFUND', amount: 100, status: 'NEEDS_REVIEW' };
    assert.equal(cashMovement(row), null);
    assert.equal(cashMovement({ ...row, status: 'REQUESTED' }), null);
    assert.equal(cashMovement({ ...row, executedAt: new Date() }).signedAmount, -100);
    assert.equal(cashMovement({ ...row, method: 'BANK_TRANSFER', status: 'CONFIRMED' }), null);
});

test('cash book carries actual closing balance and avoids counting legacy or closed receipts twice', async () => {
    const book = await readCashBook({
        cashClosing: { findFirst: async () => ({ id: 'close1', actualAmount: 500n, closedAt: new Date('2026-12-01') }) },
        financialTransaction: { findMany: async () => [
            { id: 'old', invoiceId: 'contract1', invoiceType: 'CONTRACT', transactionType: 'COLLECTION', method: 'CASH', amount: 200, status: 'CONFIRMED', cashClosingId: 'close1' },
            { id: 'late', transactionType: 'COLLECTION', method: 'CASH', amount: 300, status: 'CONFIRMED', createdAt: new Date('2026-11-30') },
            { id: 'paid', transactionType: 'REFUND', method: 'CASH', amount: 100, status: 'NEEDS_REVIEW', executedAt: new Date() }
        ] },
        hoaDon: { findMany: async () => [{ maHoaDon: 'legacy1', maHopDong: 'contract1', soTien: 200 }] }
    });
    assert.equal(book.openingAmount, 500);
    assert.equal(book.collected, 300);
    assert.equal(book.paidOut, 100);
    assert.equal(book.expectedAmount, 700);
});

test('execution rejects self payment and duplicate execution before writing', async () => {
    let writes = 0;
    let row = { id: 'r1', createdById: 'maker', status: 'REQUESTED', transactionType: 'REFUND' };
    const db = { financialTransaction: { findUnique: async () => row, update: async () => { writes++; } } };
    db.$transaction = (run) => run(db);
    const operations = createFinanceOperations(db);
    const req = { params: { id: 'r1' }, user: { id: 'maker' }, body: { method: 'CASH', reference: 'PC001' } };
    let res = response(); await operations.execute(req, res); assert.equal(res.statusCode, 403);
    row = { ...row, executedAt: new Date() };
    res = response(); await operations.execute({ ...req, user: { id: 'cashier' } }, res); assert.equal(res.statusCode, 409);
    row = { ...row, executedAt: null, status: 'NEEDS_REVIEW' };
    res = response(); await operations.execute({ ...req, user: { id: 'cashier' } }, res); assert.equal(res.statusCode, 409);
    assert.equal(writes, 0);
});

test('execution records actual payment separately from accounting verification', async () => {
    const db = { financialTransaction: {
        findUnique: async () => ({ id: 'r1', createdById: 'accountant', status: 'REQUESTED', transactionType: 'REPAIR_EXPENSE' }),
        update: async ({ data }) => data
    } };
    db.$transaction = (run) => run(db);
    const res = response();
    await createFinanceOperations(db).execute({ params: { id: 'r1' }, user: { id: 'cashier' }, body: { method: 'CASH', reference: 'PC001' } }, res);
    assert.equal(res.body.transaction.status, 'NEEDS_REVIEW');
    assert.equal(res.body.transaction.executedById, 'cashier');
    assert.ok(res.body.transaction.executedAt instanceof Date);
});

test('cash closing detects stale balances and does not write a stale snapshot', async () => {
    let writes = 0;
    const db = {
        cashClosing: { findFirst: async () => ({ id: 'new', actualAmount: 100n, closedAt: new Date() }), create: async () => { writes++; } },
        financialTransaction: { findMany: async () => [] }, hoaDon: { findMany: async () => [] }
    };
    db.$transaction = (run) => run(db);
    const res = response();
    await createFinanceOperations(db).closeCash({ user: { id: 'cashier' }, body: { actualAmount: 100, openingAmount: 0, previousId: 'old', note: 'Kiem ke quy' } }, res);
    assert.equal(res.statusCode, 409); assert.equal(writes, 0);
});

test('closing persists variance and claims cash movements to prevent recounting', async () => {
    let claimed;
    const db = {
        cashClosing: { findFirst: async () => null, create: async ({ data }) => ({ id: 'c1', ...data }) },
        financialTransaction: { findMany: async () => [{ id: 'r1', method: 'CASH', transactionType: 'COLLECTION', status: 'CONFIRMED', amount: 200, createdAt: new Date() }], updateMany: async (args) => { claimed = args; } },
        hoaDon: { findMany: async () => [] }
    };
    db.$transaction = (run) => run(db);
    const res = response();
    await createFinanceOperations(db).closeCash({ user: { id: 'cashier' }, body: { actualAmount: 690, openingAmount: 500, previousId: null, note: 'Kiem ke quy' } }, res);
    assert.equal(res.statusCode, 201);
    assert.equal(res.body.closing.expectedAmount, 700);
    assert.equal(res.body.closing.difference, -10);
    assert.deepEqual(claimed.where.id.in, ['r1']);
    assert.equal(claimed.data.cashClosingId, 'c1');
});

test('review blocks unexecuted refunds and self verification, then completes a fully paid refund atomically', async () => {
    let row = { id: 'r1', status: 'NEEDS_REVIEW', transactionType: 'REFUND', invoiceType: 'MONTHLY', invoiceId: 'i1', createdById: null };
    let invoiceStatus;
    const db = {
        financialTransaction: { findUnique: async () => row, update: async ({ data }) => data, aggregate: async () => ({ _sum: { amount: 100 } }) },
        monthlyInvoice: { findUnique: async () => ({ status: 'PAID', totalAmount: 100 }), update: async ({ data }) => { invoiceStatus = data.status; } }
    };
    db.$transaction = (run) => run(db);
    const review = createReviewFinancialTransaction(db);
    const req = { params: { id: 'r1' }, user: { id: 'accountant' }, body: { note: 'Da doi chieu' } };
    let res = response(); await review(req, res); assert.equal(res.statusCode, 409);
    row = { ...row, createdById: 'maker', executedAt: new Date(), executedById: 'cashier' };
    res = response(); await review({ ...req, user: { id: 'cashier' } }, res); assert.equal(res.statusCode, 403);
    res = response(); await review({ ...req, user: { id: 'maker' } }, res);
    assert.equal(res.statusCode, 200); assert.equal(res.body.transaction.status, 'CONFIRMED'); assert.equal(invoiceStatus, 'REFUNDED');
});
