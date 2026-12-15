const { test } = require('node:test');
const assert = require('node:assert/strict');
const { load, spy, invoke, rejects } = require('./helpers/controllerHarness.cjs');
const period = new Date('2020-02-01Z');
const previousPeriod = new Date('2020-01-01Z');
function setup(overrides = {}) {
    const db = { phong: { findUnique: spy(async () => ({ maPhong: 'P1', maToaNha: 'A1' })), findMany: spy(async () => []) },
        utilityMeterReading: { findUnique: spy(async () => null), findFirst: spy(async () => null),
            create: spy(async ({ data }) => data), update: spy(async ({ data }) => ({ previousReading: 10, ...data })),
            findMany: spy(async () => []), groupBy: spy(async () => []) } };
    for (const [model, methods] of Object.entries(overrides)) Object.assign(db[model], methods);
    return { db, c: load('src/controllers/utilityController.js', { '../config/prisma': db }) };
}
const req = (body = {}, extra = {}) => ({ params: { maPhong: 'P1' }, body: { period: '2020-02', utilityType: 'water', currentReading: 30, previousReading: 10, ...body }, ...extra });
test('meter book joins current and latest prior readings without leaking other buildings', async () => {
    const { c, db } = setup({ phong: { findMany: spy(async () => [{ maPhong: 'P1', maToaNha: 'A1' }, { maPhong: 'P2', maToaNha: 'A1', toaNha: { tenToaNha: 'Building' } }]) },
        utilityMeterReading: { groupBy: spy(async () => [{ maPhong: 'P1', utilityType: 'WATER', _max: { periodStart: previousPeriod } }, { _max: { periodStart: null } }]),
            findMany: spy(async ({ where }) => where.OR ? [{ maPhong: 'P1', utilityType: 'WATER', periodStart: previousPeriod, currentReading: 10 }] : [{ id: 'R1', maPhong: 'P1', utilityType: 'ELECTRICITY', periodStart: period, previousReading: 2, currentReading: 7 }]) } });
    const result = await invoke(c.listMeterReadings, { query: { period: '2020-02' } });
    assert.deepEqual(db.phong.findMany.calls[0][0].where.maToaNha, { in: ['A1'] });
    assert.equal(result.data[0].utilities.ELECTRICITY.usage, 5);
    assert.equal(result.data[0].utilities.WATER.previousReading, 10);
    assert.equal(result.data[1].utilities.WATER.previousReading, null);
    assert.equal(result.data[1].tenToaNha, 'Building');
    await invoke(c.listMeterReadings, { query: { period: '2020-02' }, buildingScope: null });
    assert.deepEqual(db.phong.findMany.calls[1][0].where.maToaNha, { not: null });
});
test('meter book handles empty rooms and rejects malformed or out-of-range periods', async () => {
    const { c, db } = setup();
    for (const period of ['', '2020-13', '1999-12', '2101-01', 12]) await invoke(c.listMeterReadings, { query: { period } }, 400);
    assert.deepEqual((await invoke(c.listMeterReadings, { query: { period: '2020-02' } })).data, []);
    assert.equal(db.utilityMeterReading.findMany.calls.length, 0);
});
test('first and subsequent meter readings preserve opening balance and calculate usage', async () => {
    const { c, db } = setup();
    const result = await invoke(c.recordMeterReading, req({ memo: '  checked  ' }), 201);
    assert.equal(result.data.usage, 20);
    assert.equal(db.utilityMeterReading.create.calls[0][0].data.recordedById, 'U1');
    assert.equal(result.data.memo, 'checked');
    const existing = setup({ utilityMeterReading: { findUnique: spy(async () => ({ id: 'R1', previousReading: 10 })) } });
    assert.equal((await invoke(existing.c.recordMeterReading, req({ previousReading: 999 }))).data.usage, 20);
    assert.deepEqual(existing.db.utilityMeterReading.update.calls[0][0].where, { id: 'R1' });
    const prior = setup({ utilityMeterReading: { findFirst: spy(async ({ where }) => where.periodStart.lt ? { currentReading: 10 } : null) } });
    await invoke(prior.c.recordMeterReading, req({ previousReading: '' }), 201);
    await invoke(prior.c.recordMeterReading, req({ previousReading: 11 }), 409);
});
test('meter writes reject invalid values, future periods, missing rooms and inconsistent history', async () => {
    const { c, db } = setup();
    for (const body of [{ utilityType: 'gas' }, { currentReading: -1 }, { currentReading: 1.5 }, { currentReading: 2147483648 }, { previousReading: -1 }, { memo: 'x'.repeat(501) }, { period: '2100-01' }]) await invoke(c.recordMeterReading, req(body), 400);
    await invoke(c.recordMeterReading, req({}, { params: {} }), 400);
    await invoke(c.recordMeterReading, req({ previousReading: null }), 400);
    await invoke(c.recordMeterReading, req({ currentReading: 9 }), 400);
    assert.equal(db.utilityMeterReading.create.calls.length, 0);
    await invoke(setup({ phong: { findUnique: spy(async () => null) } }).c.recordMeterReading, req(), 404);
    await invoke(c.recordMeterReading, req({}, { buildingScope: ['OTHER'] }), 404);
    await invoke(setup({ utilityMeterReading: { findFirst: spy(async () => ({ id: 'future' })) } }).c.recordMeterReading, req(), 409);
});
test('meter dependency failures expose stable status codes', async (t) => {
    t.mock.method(console, 'error', () => {});
    for (const [error, status] of [[{}, 500], [{ status: 422 }, 422], [{ code: 'P2002' }, 409], [{ code: 'P2021', meta: { table: 'UTILITY_METER_READING' } }, 503]]) {
        const { c } = setup({ phong: { findUnique: rejects(error), findMany: rejects(error) } });
        await invoke(c.recordMeterReading, req(), status);
        await invoke(c.listMeterReadings, { query: { period: '2020-02' } }, status);
    }
});
