const { test } = require('node:test');
const assert = require('node:assert/strict');
const { load, spy, invoke, rejects } = require('./helpers/controllerHarness.cjs');
function setup() {
    const db = { sinhVien: { findUnique: spy(async () => ({ maSV: 'SV1' })) },
        hoSoSucKhoe: { create: spy(async ({ data }) => data), findUnique: spy(async () => ({ nhomMau: 'O' })), update: spy(async ({ data }) => data) },
        lichSuKham: { create: spy(async ({ data }) => data), findMany: spy(async () => [{ trieuChung: 'fever' }]) } };
    return { db, c: load('src/controllers/yTeController.js', { '../config/prisma': db }) };
}
test('legacy health records validate student existence and only update editable fields', async () => {
    const { c, db } = setup();
    await invoke(c.taoHoSo, {}, 400);
    assert.equal((await invoke(c.taoHoSo, { body: { maSinhVien: 'SV1', nhomMau: 'O' } }, 201)).data.maSinhVien, 'SV1');
    assert.equal((await invoke(c.layHoSo, { params: { maSV: 'SV1' } })).data.nhomMau, 'O');
    await invoke(c.capNhatHoSo, { body: { maSinhVien: 'SV2' } }, 400);
    const result = await invoke(c.capNhatHoSo, { params: { maSV: 'SV1' }, body: { nhomMau: 'A', diUng: null, maSinhVien: 'SV2' } });
    assert.deepEqual(result.data, { nhomMau: 'A', diUng: null });
    assert.deepEqual(db.hoSoSucKhoe.update.calls[0][0].where, { maSinhVien: 'SV1' });
    db.sinhVien.findUnique = spy(async () => null);
    await invoke(c.taoHoSo, { body: { maSinhVien: 'unknown' } }, 404);
    await invoke(c.themLichSuKham, { body: { maSinhVien: 'unknown', trieuChung: 'pain' } }, 404);
    await invoke(c.layLichSuKham, { params: { maSV: 'unknown' } }, 404);
    db.hoSoSucKhoe.findUnique = spy(async () => null);
    await invoke(c.layHoSo, { params: { maSV: 'unknown' } }, 404);
});
test('medical visit dates and symptoms are validated and history is sorted newest first', async () => {
    const { c, db } = setup();
    await invoke(c.themLichSuKham, { body: { maSinhVien: 'SV1', trieuChung: ' ' } }, 400);
    await invoke(c.themLichSuKham, { body: { maSinhVien: 'SV1', trieuChung: 'pain', ngayKham: 'invalid' } }, 400);
    for (const ngayKham of [undefined, '2020-01-01']) {
        const result = await invoke(c.themLichSuKham, { body: { maSinhVien: 'SV1', trieuChung: ' fever ', ngayKham } }, 201);
        assert.equal(result.data.trieuChung, 'fever');
        assert.ok(result.data.ngayKham instanceof Date);
    }
    assert.equal((await invoke(c.layLichSuKham, { params: { maSV: 'SV1' } })).data.length, 1);
    assert.deepEqual(db.lichSuKham.findMany.calls[0][0], { where: { maSinhVien: 'SV1' }, orderBy: { ngayKham: 'desc' } });
});
test('medical errors distinguish duplicates and missing records from server failures', async (t) => {
    t.mock.method(console, 'error', () => {});
    const { c, db } = setup();
    db.hoSoSucKhoe.create = rejects({ code: 'P2002' });
    await invoke(c.taoHoSo, { body: { maSinhVien: 'SV1' } }, 409);
    db.hoSoSucKhoe.update = rejects({ code: 'P2025' });
    await invoke(c.capNhatHoSo, { body: { nhomMau: 'O' } }, 404);
    db.hoSoSucKhoe.create = rejects(); db.hoSoSucKhoe.update = rejects(); db.hoSoSucKhoe.findUnique = rejects();
    db.lichSuKham.create = rejects(); db.lichSuKham.findMany = rejects();
    for (const [name, body] of [['taoHoSo', { maSinhVien: 'SV1' }], ['capNhatHoSo', { ghiChu: 'note' }], ['layHoSo', {}], ['themLichSuKham', { maSinhVien: 'SV1', trieuChung: 'pain' }], ['layLichSuKham', {}]]) await invoke(c[name], { body }, 500);
});
