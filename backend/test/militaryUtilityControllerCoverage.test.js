const { test } = require('node:test');
const assert = require('node:assert/strict');
const { load, spy, invoke, rejects, database } = require('./helpers/controllerHarness.cjs');
function setup() {
    const db = database(['militaryRoomAssignment', 'militaryUtilityPeriod']);
    const assignment = { id: 'A1', maPhong: 'P1', maSinhVien: 'SV1', status: 'ACTIVE', startsAt: new Date('2020-01-01T00:00Z'), endsAt: new Date('2020-01-11T00:00Z'), phong: { maToaNha: 'A1' } };
    db.militaryRoomAssignment.findMany = spy(async () => [assignment]);
    return { db, assignment, c: load('src/controllers/militaryUtilityController.js', { '../config/prisma': db }) };
}
const values = { electricityStart: 10, electricityEnd: 30, waterStart: 2, waterEnd: 5 };
test('military meter book filters month and building and associates readings by exact stay period', async (t) => {
    t.mock.method(console, 'error', () => {});
    const { c, db } = setup();
    for (const period of ['', '2020-13', '1999-01', '2101-01']) await invoke(c.list, { query: { period } }, 400);
    const result = await invoke(c.list, { query: { period: '2020-01' } });
    assert.equal(result.data[0].residentCount, 1); assert.equal(result.data[0].reading, null);
    const { startsAt, endsAt } = result.data[0];
    db.militaryUtilityPeriod.findMany = spy(async () => [{ id: 'R1', maPhong: 'P1', startsAt, endsAt }]);
    assert.equal((await invoke(c.list, { query: { period: '2020-01' }, buildingScope: null })).data[0].reading.id, 'R1');
    assert.deepEqual((await invoke(c.list, { query: { period: '2020-02' } })).data, []);
    assert.deepEqual((await invoke(c.list, { query: { period: '2020-01' }, buildingScope: ['OTHER'] })).data, []);
    db.militaryRoomAssignment.findMany = rejects(); await invoke(c.list, { query: { period: '2020-01' } }, 500);
});
test('military meter writes reject ambiguous/future stays and billed periods and persist recorder identity', async (t) => {
    t.mock.method(console, 'error', () => {});
    const { c, db, assignment } = setup();
    const req = { params: { assignmentId: 'A1' }, body: values };
    await invoke(c.record, {}, 400);
    await invoke(c.record, { ...req, body: { ...values, waterEnd: 1 } }, 400);
    await invoke(c.record, { ...req, buildingScope: ['OTHER'] }, 404);
    await invoke(c.record, { ...req, params: { assignmentId: 'unknown' } }, 404);
    const result = await invoke(c.record, req);
    assert.equal(result.data.electricityEnd, 30); assert.equal(result.data.recordedById, 'U1');
    db.militaryUtilityPeriod.findUnique = spy(async () => ({ id: 'R1', invoices: [] }));
    await invoke(c.record, req);
    assert.deepEqual(db.militaryUtilityPeriod.update.calls[0][0].where, { id: 'R1' });
    db.militaryUtilityPeriod.findUnique = spy(async () => ({ invoices: [{ status: 'UNPAID' }] }));
    await invoke(c.record, req, 409);
    assignment.status = 'ENDED'; assignment.endedAt = new Date('2020-01-05'); await invoke(c.record, req, 409);
    assignment.status = 'ACTIVE'; delete assignment.endedAt;
    assignment.startsAt = new Date('2090-01-01'); assignment.endsAt = new Date('2090-01-11'); await invoke(c.record, req, 400);
    db.$transaction = rejects(); await invoke(c.record, req, 500);
});
