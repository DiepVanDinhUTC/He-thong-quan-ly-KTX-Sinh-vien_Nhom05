const { test } = require('node:test');
const assert = require('node:assert/strict');
const { load, spy, invoke, rejects } = require('./helpers/controllerHarness.cjs');
const { TEMPORARY_RESIDENCE_STATUSES: S } = require('../src/services/temporaryResidenceStatus');
function setup() {
    const db = { sinhVien: { create: spy(async ({ data }) => data), update: spy(async ({ data }) => data), delete: spy(), findMany: spy(async () => []), findUnique: spy(async () => null) }, dangKyTamTru: { create: spy(), updateMany: spy(async () => ({ count: 1 })) } };
    const sync = { syncStudentsFromSis: spy(async () => ({ count: 2, createdAccounts: 1 })) };
    return { db, sync, c: load('src/controllers/studentController.js', { '../config/prisma': db, '../services/syncStudentService': sync }) };
}
const fields = { maSV: 'SV1', hoTen: 'Student', ngaySinh: '2005-01-01', gioiTinh: false, lop: 'L1', nienKhoa: 'K67', khoa: 'IT', cccd: '123456789012', phone: '0912345678', email: 'student@example.test' };
test('student administration validates required fields and ignores privileged fields', async () => {
    const { db, c, sync } = setup();
    await invoke(c.createStudent, {}, 400);
    await invoke(c.createStudent, { body: { ...fields, nienKhoa: 'K99' } }, 400);
    await invoke(c.updateStudent, { body: { nienKhoa: 'K99' } }, 400);
    assert.deepEqual((await invoke(c.createStudent, { body: { ...fields, role: 'ADMIN' } }, 201)).data, fields);
    await invoke(c.updateStudent, { params: { id: 'SV1' }, body: { email: 'new@example.test', role: 'ADMIN', maSV: 'SV2' } });
    assert.deepEqual(db.sinhVien.update.calls[0][0], { where: { maSV: 'SV1' }, data: { email: 'new@example.test' } });
    await invoke(c.deleteStudent, { params: { id: 'SV1' } });
    assert.deepEqual(db.sinhVien.delete.calls[0][0].where, { maSV: 'SV1' });
    assert.equal((await invoke(c.syncData)).data.createdAccounts, 1);
    sync.syncStudentsFromSis = spy(async () => ({ count: 0 })); await invoke(c.syncData);
    sync.syncStudentsFromSis = rejects(); await invoke(c.syncData, {}, 500);
});
test('student CRUD distinguishes missing, duplicate and referenced records', async () => {
    const { c, db } = setup();
    for (const [name, method, code, status] of [
        ['createStudent', 'create', 'P2002', 400], ['createStudent', 'create', 'ERROR', 500],
        ['updateStudent', 'update', 'P2025', 404], ['updateStudent', 'update', 'P2002', 400], ['updateStudent', 'update', 'ERROR', 500],
        ['deleteStudent', 'delete', 'P2025', 404], ['deleteStudent', 'delete', 'P2003', 409], ['deleteStudent', 'delete', 'ERROR', 500]
    ]) { db.sinhVien[method] = rejects({ code }); await invoke(c[name], { body: fields }, status); }
    await invoke(c.getStudentById, {}, 404);
    db.sinhVien.findUnique = rejects(); await invoke(c.getStudentById, {}, 500);
    db.sinhVien.findMany = rejects(); await invoke(c.getAllStudents, {}, 500);
});
const contract = overrides => ({ maHopDong: 'HD1', tongTien: 100, hoaDons: [{ soTien: 100 }], phong: {}, ...overrides });
test('temporary residence queue includes fully paid contracts only and filters by registration status', async () => {
    const { db, c } = setup();
    db.sinhVien.findMany = spy(async () => [
        { maSV: 'SV1', hopDongs: [contract()] },
        { maSV: 'SV2', hopDongs: [contract({ hoaDons: [{ soTien: 99 }] })] },
        { maSV: 'SV3', hopDongs: [contract({ dangKyTamTru: { trangThai: S.PROCESSING } })] }
    ]);
    await invoke(c.getTemporaryResidenceStudents, { query: { status: 'bad' } }, 400);
    const result = await invoke(c.getTemporaryResidenceStudents, { buildingScope: null });
    assert.deepEqual(result.data.map(x => x.maSV), ['SV1', 'SV3']);
    assert.equal(result.data[0].trangThaiTamTru, S.NOT_REGISTERED);
    const filtered = await invoke(c.getTemporaryResidenceStudents, { query: { status: S.NOT_REGISTERED } });
    assert.deepEqual(filtered.data.map(x => x.maSV), ['SV1']);
    db.sinhVien.findMany = rejects(); await invoke(c.getTemporaryResidenceStudents, {}, 500);
});
test('temporary residence transitions use optimistic updates and handle concurrent creation', async () => {
    const { db, c } = setup();
    const transitions = require('../src/services/temporaryResidenceStatus').temporaryResidenceTransitions;
    const status = transitions[S.NOT_REGISTERED][0];
    const request = { params: { id: 'SV1' }, body: { status } };
    await invoke(c.updateTemporaryResidenceStatus, {}, 400);
    await invoke(c.updateTemporaryResidenceStatus, request, 404);
    db.sinhVien.findUnique = spy(async () => ({ maSV: 'SV1', hopDongs: [] }));
    await invoke(c.updateTemporaryResidenceStatus, request, 409);
    db.sinhVien.findUnique = spy(async () => ({ maSV: 'SV1', hopDongs: [contract()] }));
    await invoke(c.updateTemporaryResidenceStatus, request);
    assert.deepEqual(db.dangKyTamTru.create.calls[0][0].data, { maHopDong: 'HD1', trangThai: status });
    db.dangKyTamTru.create = rejects({ code: 'P2002' }); await invoke(c.updateTemporaryResidenceStatus, request, 409);
    db.dangKyTamTru.create = rejects(); await invoke(c.updateTemporaryResidenceStatus, request, 500);
    db.sinhVien.findUnique = spy(async () => ({ maSV: 'SV1', hopDongs: [contract({ dangKyTamTru: { maDangKyTamTru: 'T1', trangThai: S.NOT_REGISTERED } })] }));
    await invoke(c.updateTemporaryResidenceStatus, request);
    assert.equal(db.dangKyTamTru.updateMany.calls[0][0].where.trangThai, S.NOT_REGISTERED);
    db.dangKyTamTru.updateMany = spy(async () => ({ count: 0 })); await invoke(c.updateTemporaryResidenceStatus, request, 409);
    await invoke(c.updateTemporaryResidenceStatus, { body: { status: S.NOT_REGISTERED } }, 409);
});
