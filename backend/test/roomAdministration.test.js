const { test } = require('node:test');
const assert = require('node:assert/strict');
const { load, spy, invoke, rejects, database } = require('./helpers/controllerHarness.cjs');
function setup() {
    const db = database(['khu', 'toaNha', 'userBuildingAccess', 'phong', 'thietBiPhong', 'hopDong', 'dangKyKTX', 'sinhVien']);
    const equipment = { equipmentTransaction: async (client, fn) => fn(client), syncTicketEquipment: spy() };
    return { db, equipment, c: load('src/controllers/roomController.js', { '../config/prisma': db, '../services/ticketEquipment': equipment, '../services/violationPolicy': { assertRenewalEligible: spy() } }) };
}
const building = { maToaNha: 'B1', maKhu: 'K1', tenToaNha: ' Building ', soTang: 5 };
test('building creation validates location, grants scoped creator access and handles duplicates', async () => {
    const { c, db } = setup();
    await invoke(c.createBuilding, {}, 400);
    await invoke(c.createBuilding, { body: building }, 404);
    db.khu.findUnique = spy(async () => ({ maKhu: 'K1' }));
    await invoke(c.createBuilding, { body: building }, 403);
    db.userBuildingAccess.findFirst = spy(async () => ({ maToaNha: 'B0' }));
    const result = await invoke(c.createBuilding, { body: building }, 201);
    assert.equal(result.data.tenToaNha, 'Building');
    assert.deepEqual(db.userBuildingAccess.create.calls[0][0].data, { userId: 'U1', maToaNha: 'B1' });
    await invoke(c.createBuilding, { body: building, user: { id: 'admin', role: 'ADMIN' } }, 201);
    assert.equal(db.userBuildingAccess.create.calls.length, 1);
    db.toaNha.create = rejects({ code: 'P2002' }); await invoke(c.createBuilding, { body: building }, 409);
    db.toaNha.create = rejects(); await invoke(c.createBuilding, { body: building }, 500);
});
test('building updates cannot shrink below existing floors and deletion preserves history and assignments', async () => {
    const { c, db } = setup();
    await invoke(c.updateBuilding, {}, 400);
    await invoke(c.updateBuilding, { body: building }, 404);
    db.toaNha.findUnique = spy(async () => ({ maToaNha: 'B1', _count: { phongs: 1 } }));
    db.phong.aggregate = spy(async () => ({ _max: { tang: 6 } }));
    await invoke(c.updateBuilding, { body: building }, 409);
    db.phong.aggregate = spy(async () => ({ _max: { tang: 3 } }));
    assert.equal((await invoke(c.updateBuilding, { body: building })).data.soTang, 5);
    await invoke(c.deleteBuilding, {}, 409);
    db.toaNha.findUnique = spy(async () => ({ maToaNha: 'B1', _count: { phongs: 0 } }));
    db.userBuildingAccess.findMany = spy(async () => [{ userId: 'other' }]);
    await invoke(c.deleteBuilding, {}, 409);
    await invoke(c.deleteBuilding, { user: { role: 'ADMIN' } });
    assert.equal(db.toaNha.delete.calls.length, 1);
    db.toaNha.findUnique = spy(async () => null); await invoke(c.deleteBuilding, {}, 404);
    for (const [code, status] of [['P2025', 404], ['P2002', 409], ['ERROR', 500]]) {
        db.toaNha.findUnique = rejects({ code }); await invoke(c.updateBuilding, { body: building }, status);
    }
    await invoke(c.deleteBuilding, {}, 500);
});
test('location and facility summaries preserve scope and report all equipment states', async () => {
    const { c, db } = setup();
    db.khu.findMany = spy(async () => [{ maKhu: 'K1', tenKhu: 'Area', diaChi: 'Street', toaNhas: [] }]);
    assert.equal((await invoke(c.getLocations)).data[0].maKhu, 'K1');
    assert.deepEqual(db.khu.findMany.calls[0][0].where.toaNhas.some, { maToaNha: { in: ['A1'] } });
    await invoke(c.getLocations, { buildingScope: null });
    db.phong.findMany = spy(async () => [[], [{ trangThai: 'TOT' }], [{ trangThai: 'HU_HONG' }], [{ trangThai: 'HU_HONG' }, { trangThai: 'DANG_BAO_TRI' }]].map(thietBis => ({ maPhong: 'P1', thietBis })));
    assert.deepEqual((await invoke(c.getRooms)).data.map(x => x.trangThaiCSVC), ['CHUA_CAP_NHAT', 'TOT', 'CO_HU_HONG', 'DANG_BAO_TRI']);
    db.khu.findMany = rejects(); await invoke(c.getLocations, {}, 500);
});
const facility = { tenThietBi: ' Desk ', soLuong: '2', trangThai: 'TOT', ghiChu: ' checked ' };
test('facility CRUD validates fields, checks room membership and synchronizes ticket state', async () => {
    const { c, db, equipment } = setup();
    for (const name of ['createFacility', 'updateFacility']) await invoke(c[name], {}, 400);
    await invoke(c.createFacility, { body: facility }, 404);
    db.phong.findUnique = spy(async () => ({ maPhong: 'P1' }));
    const created = await invoke(c.createFacility, { body: facility }, 201);
    assert.equal(created.data.tenThietBi, 'Desk'); assert.equal(created.data.soLuong, 2);
    await invoke(c.updateFacility, { body: facility }, 404);
    db.thietBiPhong.findFirst = spy(async () => ({ maThietBi: 'E1' }));
    db.thietBiPhong.findUnique = spy(async () => ({ maThietBi: 'E1', trangThai: 'TOT' }));
    await invoke(c.updateFacility, { body: facility, params: { id: 'E1', maPhong: 'P1' } });
    assert.equal(equipment.syncTicketEquipment.calls[0][1], 'E1');
    assert.equal(db.thietBiPhong.findFirst.calls.at(-1)[0].where.maPhong, 'P1');
    await invoke(c.deleteFacility);
    db.thietBiPhong.deleteMany = spy(async () => ({ count: 0 })); await invoke(c.deleteFacility, {}, 404);
    db.thietBiPhong.deleteMany = rejects({ code: 'P2003' }); await invoke(c.deleteFacility, {}, 409);
    db.thietBiPhong.deleteMany = rejects(); await invoke(c.deleteFacility, {}, 500);
    db.thietBiPhong.create = rejects(); await invoke(c.createFacility, { body: facility }, 500);
    db.thietBiPhong.update = rejects(); await invoke(c.updateFacility, { body: facility }, 500);
});
test('room deletion rejects contracts/applications and removes equipment only for empty rooms', async () => {
    const { c, db } = setup();
    await invoke(c.deleteRoom, {}, 404);
    db.phong.findUnique = spy(async () => ({ maPhong: 'P1' }));
    db.hopDong.findFirst = spy(async () => ({ maHopDong: 'HD1' })); await invoke(c.deleteRoom, {}, 409);
    db.hopDong.findFirst = spy(async () => null);
    db.dangKyKTX.findFirst = spy(async () => ({ maDangKy: 'DK1' })); await invoke(c.deleteRoom, {}, 409);
    db.dangKyKTX.findFirst = spy(async () => null);
    await invoke(c.deleteRoom, { params: { maPhong: 'P1' } });
    assert.deepEqual(db.thietBiPhong.deleteMany.calls[0][0].where, { maPhong: 'P1' });
    db.phong.delete = rejects(); await invoke(c.deleteRoom, {}, 500);
});
test('removing a resident cancels the contract without deleting history', async () => {
    const { c, db } = setup();
    await invoke(c.removeRoomMember, {}, 404);
    db.hopDong.findFirst = spy(async () => ({ maHopDong: 'HD1' }));
    await invoke(c.removeRoomMember, { params: { maPhong: 'P1', maHopDong: 'HD1' } });
    assert.deepEqual(db.hopDong.update.calls[0][0], { where: { maHopDong: 'HD1' }, data: { trangThai: 'CANCELLED' } });
    assert.equal(db.phong.updateMany.calls[0][0].data.soSinhVienHienTai.decrement, 1);
    db.$transaction = rejects(); await invoke(c.removeRoomMember, {}, 500);
});
