const test = require('node:test');
const assert = require('node:assert/strict');
const { buildA5ClassroomRows, seedA5ClassroomsInTransaction } = require('../seeds/seedA5Classrooms');
const prisma = { toaNha: { findUnique: async () => null }, phong: { create: async () => null } };
require('../src/config/prisma');
require.cache[require.resolve('../src/config/prisma')].exports = prisma;
const { createRoom } = require('../src/controllers/roomController');

test('A5 inventory is repeatable and preserves edited quantities and condition', async () => {
    const rooms = new Map();
    const facilities = [];
    const tx = {
        toaNha: { findUnique: async () => ({ maKhu: 'KHU_NCT', soTang: 3 }) },
        phong: {
            findUnique: async ({ where }) => rooms.get(where.maPhong),
            create: async ({ data }) => rooms.set(data.maPhong, data)
        },
        thietBiPhong: {
            findFirst: async ({ where }) => facilities.find((item) => item.maPhong === where.maPhong && item.tenThietBi === where.tenThietBi),
            create: async ({ data }) => facilities.push(data)
        }
    };
    assert.deepEqual(await seedA5ClassroomsInTransaction(tx), { createdRooms: 9, createdFacilities: 81 });
    facilities[0].soLuong = 17;
    facilities[0].trangThai = 'HU_HONG';
    assert.deepEqual(await seedA5ClassroomsInTransaction(tx), { createdRooms: 0, createdFacilities: 0 });
    assert.equal(facilities[0].soLuong, 17);
    assert.equal(facilities[0].trangThai, 'HU_HONG');
    assert.ok(facilities.every((item) => !item.ghiChu));
    assert.ok(buildA5ClassroomRows().every((room) => room.soSinhVienToiDa === 0 && room.phiNoiTruThang === null));
    rooms.get('NCT-A5-101').loaiPhong = 'CO_BAN';
    await assert.rejects(seedA5ClassroomsInTransaction(tx), /NCT-A5-101/);
});

test('classroom creation requires A5 NCT, zero residential capacity and no rent', async (t) => {
    t.mock.method(prisma.toaNha, 'findUnique', async () => ({ maKhu: 'KHU_NCT', soTang: 3 }));
    t.mock.method(prisma.phong, 'create', async ({ data }) => data);
    const body = { maPhong: 'NCT-A5-104', soPhong: '104', maToaNha: 'A5', tang: 1, loaiPhong: 'GIANG_DUONG', soSinhVienToiDa: 0, phiNoiTruThang: null };
    const run = async (changes = {}) => {
        const res = { status(code) { this.code = code; return this; }, json(data) { this.body = data; return this; } };
        await createRoom({ body: { ...body, ...changes } }, res);
        return res;
    };
    assert.equal((await run()).code, 201);
    for (const invalid of [{ soSinhVienToiDa: 40 }, { phiNoiTruThang: 1000 }, { maToaNha: 'A4' }, { tang: 4 }, { loaiPhong: 'CO_BAN', soSinhVienToiDa: 4 }]) {
        assert.equal((await run(invalid)).code, 400);
    }
});
