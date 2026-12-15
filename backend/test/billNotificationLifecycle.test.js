const { test } = require('node:test');
const assert = require('node:assert/strict');
const { load, spy, invoke, rejects } = require('./helpers/controllerHarness.cjs');
function setup() {
    const db = { hopDong: { findMany: spy(async () => []) }, monthlyInvoice: { findMany: spy(async () => []) } };
    for (const model of ['studentBillNotification', 'militaryNotification']) db[model] = {
        findMany: spy(async () => []), count: spy(async () => 0), findFirst: spy(async () => ({ id: 'N1' })),
        updateMany: spy(async () => ({ count: 1 })), createMany: spy(async ({ data }) => ({ count: data.length }))
    };
    db.$transaction = spy(async ops => Promise.all(ops));
    const sync = spy(async () => ({}));
    const c = load('src/controllers/studentBillNotificationController.js', { '../config/prisma': db, '../services/studentBillNotifications': { syncStudentBillNotifications: sync } });
    const service = load('src/services/studentBillNotifications.js', { '../config/prisma': db });
    return { db, c, sync, service };
}
test('bill notification sync creates scoped deduplicated reminders and overdue notices', async () => {
    const { db, service } = setup();
    const now = new Date('2026-12-14T12:00:00Z');
    db.hopDong.findMany = spy(async () => [
        { maHopDong: 'HD1', tongTien: 100000, paymentDueAt: new Date('2026-12-01') },
        { maHopDong: 'HD2', tongTien: 200000, paymentDueAt: new Date('2026-12-20') },
        { maHopDong: 'HD3', ngayTao: 'invalid' }
    ]);
    db.monthlyInvoice.findMany = spy(async () => [
        { id: 'M1', periodStart: new Date('2026-11-01'), totalAmount: 50000 },
        { id: 'M2', periodStart: new Date('2026-11-01'), totalAmount: 10000, militaryUtilityPeriodId: 'GD1', createdAt: new Date('2026-11-01') },
        { id: 'M3', periodStart: 'invalid' }
    ]);
    const sync = service.createStudentBillNotificationSync({ db, now: () => now });
    assert.deepEqual(await sync(null), { remindersCreated: 0, overdueCreated: 0, resolved: 0 });
    const result = await sync('SV1');
    assert.ok(result.remindersCreated >= 4);
    assert.ok(result.overdueCreated >= 3);
    assert.equal(result.resolved, 2);
    const [reminders, overdue] = db.studentBillNotification.createMany.calls.map(([args]) => args);
    assert.equal(reminders.skipDuplicates, true);
    assert.equal(overdue.skipDuplicates, true);
    assert.equal(reminders.data[0].dedupeKey, 'CONTRACT:HD1:REMINDER');
    assert.equal(overdue.data[0].dedupeKey, 'CONTRACT:HD1:OVERDUE');
    assert.ok(reminders.data.every(x => x.maSinhVien === 'SV1'));
    assert.match(reminders.data.find(x => x.invoiceId === 'M2').message, /GDQP/);
    assert.deepEqual(db.studentBillNotification.updateMany.calls[0][0].where.invoiceId.notIn, ['HD1', 'HD2', 'HD3']);
});
test('sync resolves old notifications without creating notices when nothing is unpaid', async () => {
    const { db, service } = setup();
    assert.deepEqual(await service.createStudentBillNotificationSync({ db })('SV1'), { remindersCreated: 0, overdueCreated: 0, resolved: 2 });
    assert.equal(db.studentBillNotification.createMany.calls.length, 0);
    assert.equal('invoiceId' in db.studentBillNotification.updateMany.calls[0][0].where, false);
});
test('notification inbox combines sources, orders by date and counts unread separately', async () => {
    const { c, db, sync } = setup();
    db.studentBillNotification.findMany = spy(async () => [{ id: 'B1', createdAt: '2026-01-01' }]);
    db.militaryNotification.findMany = spy(async () => [{ id: 'M1', createdAt: '2026-01-02' }]);
    db.studentBillNotification.count = spy(async () => 2); db.militaryNotification.count = spy(async () => 3);
    const result = await invoke(c.getMine);
    assert.equal(result.unreadCount, 5);
    assert.deepEqual(result.notifications.map(x => x.id), ['military:M1', 'B1']);
    assert.equal(sync.calls[0][0], 'SV1');
    assert.deepEqual(db.studentBillNotification.findMany.calls[0][0].where, { maSinhVien: 'SV1', resolvedAt: null });
});
test('read operations scope to caller and avoid rewriting already read notifications', async () => {
    const { c, db } = setup();
    await invoke(c.markRead, {}, 400);
    for (const [id, model] of [['N1', 'studentBillNotification'], ['military:N1', 'militaryNotification']]) {
        await invoke(c.markRead, { params: { id } });
        assert.equal(db[model].updateMany.calls[0][0].where.maSinhVien, 'SV1');
        db[model].findFirst = spy(async () => null);
        await invoke(c.markRead, { params: { id } }, 404);
    }
    db.studentBillNotification.findFirst = spy(async () => ({ id: 'N1', readAt: new Date() }));
    await invoke(c.markRead, { params: { id: 'N1' } });
    assert.equal(db.studentBillNotification.updateMany.calls.length, 1);
    assert.equal((await invoke(c.markAllRead)).updated, 2);
    assert.equal(db.$transaction.calls.length, 1);
});
test('notifications reject unlinked users and handle dependency failures', async (t) => {
    t.mock.method(console, 'error', () => {});
    const { c, db, sync } = setup();
    for (const name of ['getMine', 'markRead', 'markAllRead']) await invoke(c[name], { user: {} }, 403);
    db.studentBillNotification.findFirst = rejects();
    await invoke(c.markRead, { params: { id: 'N1' } }, 500);
    db.$transaction = rejects(); await invoke(c.markAllRead, {}, 500);
    db.studentBillNotification.findMany = rejects(); await invoke(c.getMine, {}, 500);
    assert.equal(sync.calls.length, 1);
});
