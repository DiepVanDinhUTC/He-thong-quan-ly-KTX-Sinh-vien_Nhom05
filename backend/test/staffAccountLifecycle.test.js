const { test } = require('node:test');
const assert = require('node:assert/strict');
const bcrypt = require('bcryptjs');
const { load, spy, invoke, rejects, database } = require('./helpers/controllerHarness.cjs');
function setup() {
    const db = database(['user', 'nhanVien', 'passwordResetToken', 'toaNha', 'userBuildingAccess']);
    db.user.findFirst = spy(async () => ({ id: 'U2' }));
    db.user.findUnique = spy(async ({ where }) => where.id ? { username: 'medic', role: 'MEDICAL_OFFICER', buildingAccess: [{ maToaNha: 'A1' }] } : null);
    return { db, c: load('src/controllers/staffAccountController.js', { '../config/prisma': db }) };
}
test('staff profile validation rejects invalid/privileged fields and normalizes supported fields', async () => {
    const { c, db } = setup();
    for (const body of [null, [], {}, { hoTen: 1 }, { hoTen: ' ' }, { hoTen: 'x'.repeat(101) }, { email: 'bad' }, { phone: 'bad' }, { ngaySinh: 'invalid' }, { ngaySinh: '2100-01-01' }, { gioiTinh: 'true' }, { role: 'ADMIN' }, { hoTen: 'Name', isActive: false }]) await invoke(c.updateStaffAccount, { body }, 400);
    const result = await invoke(c.updateStaffAccount, { params: { maNhanVien: 'NV1' }, body: { username: ' new-name ', hoTen: ' Medic ', ngaySinh: '1990-01-01', gioiTinh: false, email: 'medic@example.test', phone: '0912345678' } });
    assert.deepEqual(result.data.buildingIds, ['A1']);
    const profile = db.nhanVien.update.calls[0][0];
    assert.equal(profile.where.maNhanVien, 'NV1'); assert.equal(profile.data.hoTen, 'Medic');
    assert.ok(profile.data.ngaySinh instanceof Date); assert.equal('username' in profile.data, false);
    assert.equal(db.user.update.calls[0][0].data.username, 'new-name');
    await invoke(c.updateStaffAccount, { body: { hoTen: 'Name' } });
});
test('staff listing and profile errors do not leak private fields or DB errors', async (t) => {
    t.mock.method(console, 'error', () => {});
    const { c, db } = setup();
    db.user.findMany = spy(async () => [{ username: 'medic', password: 'SECRET', role: 'MEDICAL_OFFICER', nhanVien: {} }]);
    assert.equal('password' in (await invoke(c.listStaffAccounts)).data[0], false);
    await invoke(c.listAccessBuildings);
    db.user.findUnique = spy(async () => ({ id: 'other' })); await invoke(c.updateStaffAccount, { body: { username: 'taken' } }, 409);
    db.user.findFirst = spy(async () => null); await invoke(c.updateStaffAccount, { body: { hoTen: 'Name' } }, 404);
    for (const [code, status] of [['P2002', 409], ['P2025', 404], ['ERROR', 500]]) {
        db.user.findFirst = rejects({ code }); await invoke(c.updateStaffAccount, { body: { hoTen: 'Name' } }, status);
    }
    db.user.findMany = rejects(); await invoke(c.listStaffAccounts, {}, 500);
    db.toaNha.findMany = rejects(); await invoke(c.listAccessBuildings, {}, 500);
});
test('staff password reset stores a hash and revokes pending reset tokens atomically', async (t) => {
    t.mock.method(console, 'error', () => {});
    const { c, db } = setup();
    await invoke(c.changeStaffPassword, {}, 400);
    await invoke(c.changeStaffPassword, { body: { newPassword: 'new-password' } });
    assert.equal(await bcrypt.compare('new-password', db.user.update.calls[0][0].data.password), true);
    assert.deepEqual(db.passwordResetToken.deleteMany.calls[0][0], { where: { userId: 'U2' } });
    db.user.findFirst = spy(async () => null); await invoke(c.changeStaffPassword, { body: { newPassword: 'new-password' } }, 404);
    db.user.findFirst = rejects(); await invoke(c.changeStaffPassword, { body: { newPassword: 'new-password' } }, 500);
});
