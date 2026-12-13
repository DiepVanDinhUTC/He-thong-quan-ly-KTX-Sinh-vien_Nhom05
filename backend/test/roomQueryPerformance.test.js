const test = require('node:test');
const assert = require('node:assert/strict');
const prisma = { phong: { findMany: async () => [] } };
require('../src/config/prisma');
require.cache[require.resolve('../src/config/prisma')].exports = prisma;
const { getRooms } = require('../src/controllers/roomController');
const response = () => ({ code: 200, status(code) { this.code = code; return this; }, json(body) { this.body = body; return this; } });

test('facilities query filters in SQL and never loads resident relations', async (t) => {
    t.mock.method(prisma.phong, 'findMany', async ({ where, include }) => {
        assert.deepEqual(where, { AND: [{ maToaNha: { in: ['A5'] } }, { maToaNha: 'A5' }] });
        assert.equal(include.hopDongs, undefined);
        assert.equal(include.militaryRoomAssignments, undefined);
        assert.equal(include.thietBis, true);
        return [{ maPhong: 'NCT-A5-101', soPhong: '101', maToaNha: 'A5', loaiPhong: 'GIANG_DUONG', thietBis: [
            { maThietBi: 'projector', tenThietBi: 'Projector', soLuong: 1, trangThai: 'TOT' }
        ] }];
    });
    const res = response();
    await getRooms({ query: { view: 'facilities', maToaNha: 'A5' }, buildingScope: ['A5'] }, res);
    assert.equal(res.code, 200);
    assert.equal(res.body.data[0].thietBis[0].soLuong, 1);
    assert.equal(res.body.data[0].trangThaiCSVC, 'TOT');
    assert.equal(res.body.data[0].thanhVien, undefined);
    assert.equal(res.body.data[0].soSinhVienHienTai, undefined);
});

test('building filter cannot widen assigned scope, including an empty assignment', async (t) => {
    for (const scope of [['A1'], []]) {
        const mock = t.mock.method(prisma.phong, 'findMany', async ({ where }) => {
            assert.deepEqual(where, { AND: [{ maToaNha: { in: scope } }, { maToaNha: 'A5' }] });
            return [];
        });
        const res = response();
        await getRooms({ query: { view: 'facilities', maToaNha: 'A5' }, buildingScope: scope }, res);
        assert.deepEqual(res.body.data, []);
        mock.mock.restore();
    }
});

test('malformed building filters are rejected before reaching the database', async (t) => {
    const mock = t.mock.method(prisma.phong, 'findMany');
    for (const maToaNha of ['', ['A5'], { in: ['A5'] }, 'A5'.repeat(20)]) {
        const res = response();
        await getRooms({ query: { maToaNha }, buildingScope: null }, res);
        assert.equal(res.code, 400);
    }
    assert.equal(mock.mock.callCount(), 0);
});
