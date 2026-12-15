const { test } = require('node:test');
const assert = require('node:assert/strict');
const { load, spy, invoke, rejects, database } = require('./helpers/controllerHarness.cjs');
function setup() {
    const db = database(['hopDong', 'phong']);
    const approval = { approveApplication: spy(async () => ({ maHopDong: 'HD1' })) };
    const policy = { assertRenewalEligible: spy() };
    return { db, approval, policy, c: load('src/controllers/contractController.js', { '../config/prisma': db, '../services/applicationApproval': approval, '../services/violationPolicy': policy }) };
}
const valid = { maDangKy: 'DK1', maPhong: 'P2', ngayBatDau: '2030-01-01', ngayKetThuc: '2031-01-01', tongTien: 1000000 };
test('contract creation validates dates/amounts and performs serializable approval', async () => {
    const { c, db, approval } = setup();
    for (const body of [{}, { ...valid, ngayBatDau: 'bad' }, { ...valid, ngayKetThuc: '2020-01-01' }, { ...valid, tongTien: 0 }, { ...valid, tongTien: 'NaN' }]) await invoke(c.createContract, { body }, 400);
    const result = await invoke(c.createContract, { body: valid }, 201);
    assert.equal(result.data.maHopDong, 'HD1');
    assert.equal(approval.approveApplication.calls[0][1].maDangKy, 'DK1');
    assert.equal(db.$transaction.calls[0][1].isolationLevel, 'Serializable');
    for (const [error, status] of [[{ status: 404 }, 404], [{ code: 'P2034' }, 409], [{}, 500]]) {
        db.$transaction = rejects(error); await invoke(c.createContract, { body: valid }, status);
    }
});
test('contract and room lists respect scope and optional room filters', async () => {
    const { c, db } = setup();
    db.hopDong.findMany = spy(async () => [{ maHopDong: 'HD1', sinhVien: {} }]);
    assert.equal((await invoke(c.getContracts)).data[0].maHopDong, 'HD1');
    assert.deepEqual(db.hopDong.findMany.calls[0][0].where.phong.is.maToaNha, { in: ['A1'] });
    await invoke(c.getContracts, { buildingScope: null });
    await invoke(c.getRooms, { query: { loaiPhong: 'fan' } });
    assert.equal(db.phong.findMany.calls[0][0].where.loaiPhong, 'fan');
    await invoke(c.getRooms, { buildingScope: null });
    db.hopDong.findMany = rejects(); await invoke(c.getContracts, {}, 500);
    db.phong.findMany = rejects(); await invoke(c.getRooms, {}, 500);
});
test('pending contract edits reject invalid states, incompatible rooms and capacity races', async () => {
    const { c, db, policy } = setup();
    const request = { params: { id: 'HD1' }, body: valid };
    await invoke(c.updateContract, {}, 400);
    await invoke(c.updateContract, request, 404);
    db.hopDong.findUnique = spy(async () => ({ trangThai: 'ACTIVE' })); await invoke(c.updateContract, request, 409);
    db.hopDong.findUnique = spy(async () => ({ trangThai: 'PENDING_PAYMENT', maPhong: 'P1', maSinhVien: 'SV1' }));
    await invoke(c.updateContract, request, 404);
    db.phong.findUnique = spy(async ({ where }) => ({ maPhong: where.maPhong, loaiPhong: where.maPhong, soSinhVienToiDa: 4 }));
    await invoke(c.updateContract, request, 400);
    db.phong.findUnique = spy(async ({ where }) => ({ maPhong: where.maPhong, loaiPhong: 'fan', soSinhVienToiDa: 4 }));
    db.phong.updateMany = spy(async () => ({ count: 0 })); await invoke(c.updateContract, request, 409);
    db.phong.updateMany = spy(async () => ({ count: 1 }));
    const updated = await invoke(c.updateContract, request);
    assert.equal(updated.data.maPhong, 'P2');
    assert.equal(db.phong.updateMany.calls[0][0].data.soSinhVienHienTai.increment, 1);
    assert.equal(db.phong.updateMany.calls[1][0].data.soSinhVienHienTai.decrement, 1);
    assert.equal(policy.assertRenewalEligible.calls.at(-1)[1], 'SV1');
    db.hopDong.findUnique = spy(async () => ({ trangThai: 'PENDING_PAYMENT', maPhong: 'P2', maSinhVien: 'SV1' }));
    await invoke(c.updateContract, request);
    assert.equal(db.phong.updateMany.calls.length, 2);
    db.hopDong.update = rejects(); await invoke(c.updateContract, request, 500);
});
test('check-in is an atomic one-time update for active contracts within scope', async () => {
    const { c, db } = setup();
    await invoke(c.checkIn, { params: { id: 'HD1' } });
    const args = db.hopDong.updateMany.calls[0][0];
    assert.equal(args.where.trangThai, 'ACTIVE'); assert.equal(args.where.checkedInAt, null);
    assert.deepEqual(args.where.phong.is.maToaNha.in, ['A1']); assert.equal(args.data.checkedInById, 'U1');
    await invoke(c.checkIn, { buildingScope: null });
    db.hopDong.updateMany = spy(async () => ({ count: 0 })); await invoke(c.checkIn, {}, 409);
    db.hopDong.updateMany = rejects(); await invoke(c.checkIn, {}, 500);
});
