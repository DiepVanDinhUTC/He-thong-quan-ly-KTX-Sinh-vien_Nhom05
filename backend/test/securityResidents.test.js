const test = require('node:test');
const assert = require('node:assert/strict');
const room = { maPhong: 'A1', soPhong: '101', maToaNha: 'A', toaNha: { tenToaNha: 'A', maKhu: 'K' } };
const prisma = {
    toaNha: { findMany: async () => [] },
    sinhVien: { findMany: async ({ where }) => {
        assert.ok(where.OR.some((part) => part.militaryRoomAssignments));
        return [{ maSV: 'SV1', hoTen: 'Sinh viên', hopDongs: [], militaryRoomAssignments: [{ maPhong: 'A1', phong: room }] }];
    } },
    militaryRoomAssignment: { findFirst: async () => ({ maPhong: 'A1', phong: room }) },
    securityViolation: { create: async ({ data }) => data, findFirst: async () => null }
};
prisma.$transaction = async (callback) => callback(prisma);
require('../src/config/prisma');
require.cache[require.resolve('../src/config/prisma')].exports = prisma;
const controller = require('../src/controllers/securityMedicalController');
const response = () => ({ status(code) { this.statusCode = code; return this; }, json(body) { this.body = body; return this; } });

test('military residents are found and violations use their current room', async () => {
    const directory = response();
    await controller.getResidents({ buildingScope: null }, directory);
    assert.equal(directory.body.data.residents[0].maSV, 'SV1');
    const created = response();
    await controller.createViolation({ buildingScope: null, user: { id: 'security' }, body: { maSinhVien: 'SV1', category: 'LIVING_HYGIENE', description: 'Vi phạm nội quy', occurredAt: '2026-01-01T00:00:00Z' } }, created);
    assert.equal(created.statusCode, 201);
    assert.equal(created.body.data.status, 'PENDING');
    assert.equal(created.body.data.sanction, undefined);
    assert.equal(created.body.data.maPhong, 'A1');
    assert.equal(created.body.data.maToaNha, 'A');
});

test('a reporter cannot forge a confirmed decision, occurrence or sanction', async () => {
    const res = response();
    await controller.createViolation({ buildingScope: null, user: { id: 'security' }, body: {
        maSinhVien: 'SV1', category: 'DAMAGE', description: 'Hư hỏng tài sản trong phòng', occurredAt: '2026-01-01T00:00:00Z',
        status: 'CONFIRMED', sanction: 'TERMINATION', occurrence: 9, reviewedById: 'chair'
    } }, res);
    assert.equal(res.statusCode, 201);
    assert.equal(res.body.data.status, 'PENDING');
    for (const key of ['sanction', 'occurrence', 'reviewedById']) assert.equal(res.body.data[key], undefined);
});

test('reporting rejects generic legacy groups, missing time and future events', async () => {
    for (const change of [{ category: 'NOISE' }, { occurredAt: undefined }, { occurredAt: '2099-01-01T00:00:00Z' }]) {
        const res = response();
        await controller.createViolation({ body: { maSinhVien: 'SV1', category: 'DAMAGE', description: 'Hư hỏng tài sản trong phòng', occurredAt: '2026-01-01T00:00:00Z', ...change } }, res);
        assert.equal(res.statusCode, 400);
    }
});
