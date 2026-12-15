const { test } = require('node:test');
const assert = require('node:assert/strict');
const { createTicketController } = require('../src/controllers/ticketController');
const { spy, invoke, database, rejects } = require('./helpers/controllerHarness.cjs');
function setup() {
    const db = database(['maintenanceTicket', 'hopDong', 'monthlyInvoice', 'monthlyInvoiceItem']);
    const ticket = { id: 'T1', maSinhVien: 'SV1', status: 'WAITING_ACCEPTANCE', phong: { maToaNha: 'A1' }, photos: [] };
    db.maintenanceTicket.findUnique = spy(async () => ticket);
    db.hopDong.findFirst = spy(async () => ({ maHopDong: 'HD1' }));
    db.monthlyInvoice.upsert = spy(async () => ({ id: 'M1', status: 'UNPAID' }));
    const c = createTicketController({ db, now: () => new Date('2020-01-15') });
    return { db, ticket, c };
}
const req = { user: { id: 'STAFF', role: 'FACILITIES_MANAGER' }, params: { id: 'T1' }, body: { studentAtFault: true, amount: 100000, reason: 'Verified student damage' } };
test('damage compensation requires a final repair result, verified fault, a valid amount and an active contract', async () => {
    const { c, db, ticket } = setup();
    ticket.status = 'PENDING'; await invoke(c.assessCompensation, req, 409);
    ticket.status = 'WAITING_ACCEPTANCE'; ticket.compensationItem = { id: 'OLD' }; await invoke(c.assessCompensation, req, 409);
    ticket.compensationItem = null;
    await invoke(c.assessCompensation, { ...req, body: { ...req.body, studentAtFault: false } }, 400);
    for (const amount of [0, -1, 1.5, 1000000001]) await invoke(c.assessCompensation, { ...req, body: { ...req.body, amount } }, 400);
    await invoke(c.assessCompensation, { ...req, body: { ...req.body, reason: 'bad' } }, 400);
    db.hopDong.findFirst = spy(async () => null); await invoke(c.assessCompensation, req, 409);
    assert.equal(db.monthlyInvoiceItem.create.calls.length, 0);
});
test('damage compensation chooses an open month and increments invoice total atomically', async () => {
    const { c, db } = setup();
    let months = 0;
    db.monthlyInvoice.upsert = spy(async () => ({ id: 'M1', status: ++months === 1 ? 'PAID' : 'UNPAID' }));
    await invoke(c.assessCompensation, req);
    const calls = db.monthlyInvoice.upsert.calls;
    assert.equal(calls[0][0].create.periodStart.toISOString(), '2020-01-01T00:00:00.000Z');
    assert.equal(calls[1][0].create.periodStart.toISOString(), '2020-02-01T00:00:00.000Z');
    assert.equal(db.monthlyInvoiceItem.create.calls[0][0].data.type, 'DAMAGE_COMPENSATION');
    assert.equal(db.monthlyInvoiceItem.create.calls[0][0].data.ticketId, 'T1');
    assert.deepEqual(db.monthlyInvoice.update.calls[0][0].data, { totalAmount: { increment: 100000 } });
    assert.equal(db.$transaction.calls[0][1].isolationLevel, 'Serializable');
});
test('compensation rejects closed months and concurrent changes without writing duplicate items', async (t) => {
    t.mock.method(console, 'error', () => {});
    const { c, db, ticket } = setup();
    db.monthlyInvoice.upsert = spy(async () => ({ status: 'PAID' })); await invoke(c.assessCompensation, req, 409);
    assert.equal(db.monthlyInvoice.upsert.calls.length, 24);
    assert.equal(db.monthlyInvoiceItem.create.calls.length, 0);
    let reads = 0;
    db.maintenanceTicket.findUnique = spy(async () => ++reads === 1 ? ticket : null); await invoke(c.assessCompensation, req, 409);
    reads = 0;
    db.maintenanceTicket.findUnique = spy(async () => ++reads === 1 ? ticket : { ...ticket, compensationItem: { id: 'OTHER' } }); await invoke(c.assessCompensation, req, 409);
    db.maintenanceTicket.findUnique = spy(async () => ticket);
    db.monthlyInvoice.upsert = spy(async () => ({ id: 'M1', status: 'UNPAID' }));
    for (const [code, status] of [['P2002', 409], ['P2034', 409], ['ERROR', 500]]) {
        db.monthlyInvoiceItem.create = rejects({ code }); await invoke(c.assessCompensation, req, status);
    }
});
