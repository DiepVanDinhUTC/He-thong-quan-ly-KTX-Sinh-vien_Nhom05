const test = require('node:test');
const assert = require('node:assert/strict');
const prisma = { securityViolation: {}, sinhVien: {} };
require('../src/config/prisma');
require.cache[require.resolve('../src/config/prisma')].exports = prisma;
const controller = require('../src/controllers/securityMedicalController');
const { isMissingViolationSchema } = require('../src/services/violationSchema');
const missingColumn = () => Object.assign(new Error('Missing status column'), { code: 'P2022', meta: { modelName: 'SecurityViolation', column: 'SECURITY_VIOLATION.status' } });
const response = () => ({ statusCode: 200, status(code) { this.statusCode = code; return this; }, json(body) { this.body = body; return this; } });
const oldRecord = { id: 'OLD1', maSinhVien: 'SV1', category: 'NOISE', description: 'Biên bản cũ', severity: 'LOW', sinhVien: { maSV: 'SV1', hoTen: 'Sinh viên' } };

test('old-schema reports load with only existing columns, preserving scope and evidence', async () => {
    let calls = 0;
    prisma.securityViolation.findMany = async (args) => {
        calls++;
        if (!args.select) throw missingColumn();
        assert.equal(args.include, undefined);
        assert.equal(args.select.status, undefined);
        assert.equal(args.select.sanction, undefined);
        assert.equal(args.select.description, true);
        assert.deepEqual(args.where, { maToaNha: { in: ['A1'] } });
        assert.deepEqual(args.select.sinhVien, { select: { maSV: true, hoTen: true } });
        return [oldRecord];
    };
    const res = response();
    await controller.listViolations({ buildingScope: ['A1'], query: {} }, res);
    assert.equal(res.statusCode, 200);
    assert.equal(calls, 2);
    assert.equal(res.body.migrationRequired, true);
    assert.equal(res.body.data[0].description, oldRecord.description);
    assert.equal(res.body.data[0].status, 'LEGACY_REVIEW');
    assert.equal(res.body.data[0].occurrence, null);
    assert.equal(res.body.data[0].sanction, null);
});
test('old reports remain visible in the pending queue, never as confirmed decisions', async () => {
    prisma.securityViolation.findMany = async (args) => {
        if (!args.select) throw missingColumn();
        assert.equal(args.orderBy[0].occurredAt, 'asc');
        return [oldRecord];
    };
    const pending = response();
    await controller.listViolations({ buildingScope: null, query: { status: 'PENDING' } }, pending);
    assert.equal(pending.body.data.length, 1);
    const confirmed = response();
    await controller.listViolations({ buildingScope: null, query: { status: 'CONFIRMED' } }, confirmed);
    assert.deepEqual(confirmed.body.data, []);
});
test('legacy summary counts old reports as awaiting review without inventing sanctions', async () => {
    prisma.securityViolation.groupBy = async ({ by }) => {
        if (by.includes('status')) throw missingColumn();
        return [{ maSinhVien: 'SV1', _count: { _all: 4 } }];
    };
    prisma.sinhVien.findMany = async () => [{ maSV: 'SV1', hoTen: 'Sinh viên' }];
    const res = response();
    await controller.violationSummary({}, res);
    assert.equal(res.statusCode, 200);
    assert.deepEqual(res.body.data[0], { maSinhVien: 'SV1', hoTen: 'Sinh viên', count: 0, pending: 4, blocked: false, migrationRequired: true });
});
test('missing schema gives a specific service-unavailable response on decisions', async () => {
    prisma.$transaction = async () => { throw missingColumn(); };
    const res = response();
    await controller.decideViolation({ params: { id: 'OLD1' }, user: { id: 'chair' }, body: {} }, res);
    assert.equal(res.statusCode, 503);
    assert.equal(res.body.migrationRequired, true);
    assert.match(res.body.message, /migration/);
});
test('legacy fallback does not hide database outages or unrelated missing columns', () => {
    assert.equal(isMissingViolationSchema({ code: 'P1001' }), false);
    assert.equal(isMissingViolationSchema({ code: 'P2022', meta: { column: 'SINH_VIEN.otherField' } }), false);
    assert.equal(isMissingViolationSchema(missingColumn()), true);
});
test('migrated-schema records retain their confirmed status and occurrence', async () => {
    prisma.securityViolation.findMany = async () => [{ ...oldRecord, status: 'CONFIRMED', category: 'DAMAGE', occurrence: 2, sanction: 'WARNING' }];
    prisma.securityViolation.groupBy = async () => [{ maSinhVien: 'SV1', category: 'DAMAGE', _count: { _all: 2 } }];
    const res = response();
    await controller.listViolations({ buildingScope: null, query: {} }, res);
    assert.equal(res.statusCode, 200);
    assert.equal(res.body.migrationRequired, undefined);
    assert.equal(res.body.data[0].status, 'CONFIRMED');
    assert.equal(res.body.data[0].recommendation.sanction, 'WARNING');
});
