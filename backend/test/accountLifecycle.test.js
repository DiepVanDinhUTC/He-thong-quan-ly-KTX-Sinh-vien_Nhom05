const { test } = require('node:test');
const assert = require('node:assert/strict');
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const { load, spy, invoke, rejects, environment } = require('./helpers/controllerHarness.cjs');
function setup() {
    const account = { id: 'U1', username: 'student', role: 'STUDENT', isActive: true, password: bcrypt.hashSync('old-password', 4) };
    const db = { user: { findUnique: spy(async () => account), findMany: spy(async () => []), update: spy(async () => account) }, sinhVien: { update: spy() }, nhanVien: { update: spy() } };
    return { account, db, c: load('src/controllers/authController.js', { '../config/prisma': db }) };
}
test('login signs a verifiable token only for active accounts with a valid password and role', async (t) => {
    environment(t).set('JWT_SECRET', 'unit-test-secret');
    const { c, db, account } = setup();
    await invoke(c.login, { body: {} }, 400);
    await invoke(c.login, { body: { username: 'student', password: 'wrong' } }, 401);
    account.isActive = false;
    await invoke(c.login, { body: { username: 'student', password: 'old-password' } }, 401);
    account.isActive = true; account.role = 'UNKNOWN';
    await invoke(c.login, { body: { username: 'student', password: 'old-password' } }, 403);
    account.role = 'STUDENT';
    const result = await invoke(c.login, { body: { email: 'student', password: 'old-password' } });
    assert.equal(jwt.verify(result.token, 'unit-test-secret').id, 'U1');
    assert.equal(result.user.username, 'student');
    assert.equal('password' in result.user, false);
    assert.equal(db.user.findUnique.calls.at(-1)[0].where.username, 'student');
});
test('auth lookup failures distinguish database outages and never leak internal errors', async (t) => {
    t.mock.method(console, 'error', () => {});
    const { c, db } = setup();
    db.user.findUnique = spy(async () => null);
    await invoke(c.me, {}, 404);
    await invoke(c.login, { body: { username: 'student', password: 'old-password' } }, 401);
    for (const [error, status] of [[{ code: 'P1001' }, 503], [{ message: 'connection closed' }, 503], [{}, 500]]) {
        db.user.findUnique = rejects(error);
        for (const name of ['me', 'login']) {
            const result = await invoke(c[name], { body: { username: 'student', password: 'old-password' } }, status);
            assert.equal('error' in result, false);
        }
    }
});
test('admin account testing is gated and returns only public display fields', async (t) => {
    t.mock.method(console, 'error', () => {});
    const { c, db } = setup();
    await invoke(c.listAdminTestAccounts, {}, 403);
    const env = environment(t);
    env.set('NODE_ENV', 'production'); env.set('ALLOW_ADMIN_ROLE_TESTING', 'false');
    const req = { authUser: { role: 'ADMIN' } };
    await invoke(c.listAdminTestAccounts, req, 403);
    env.set('ALLOW_ADMIN_ROLE_TESTING', 'true');
    db.user.findMany = spy(async () => [{ username: 'a', role: 'STUDENT', sinhVien: { hoTen: 'Student' } }, { username: 'b', role: 'MEDICAL_OFFICER', nhanVien: { hoTen: 'Medic' } }, { username: 'c', role: 'LEGACY' }]);
    const result = await invoke(c.listAdminTestAccounts, req);
    assert.deepEqual(result.data.map(x => x.displayName), ['Student', 'Medic', 'c']);
    assert.equal(result.data[2].roleLabel, 'LEGACY');
    assert.equal(db.user.findMany.calls[0][0].where.isActive, true);
    db.user.findMany = rejects(); await invoke(c.listAdminTestAccounts, req, 500);
});
test('contact updates validate fields, keep student names immutable and select the correct profile', async () => {
    const { c, db } = setup();
    const valid = { email: ' student@example.test ', phone: '0912345678' };
    for (const body of [{ ...valid, email: 'bad' }, { ...valid, phone: '123' }, { ...valid, phone: 'x'.repeat(10) }]) await invoke(c.updateMyContact, { body }, 400);
    await invoke(c.updateMyContact, { body: { ...valid, hoTen: 'forged name' } });
    assert.deepEqual(db.sinhVien.update.calls[0][0], { where: { userId: 'U1' }, data: { email: 'student@example.test', phone: '0912345678' } });
    const staff = { user: { id: 'U2', role: 'MEDICAL_OFFICER' }, body: valid };
    await invoke(c.updateMyContact, staff, 400);
    await invoke(c.updateMyContact, { ...staff, body: { ...valid, hoTen: '  Medic  ' } });
    assert.equal(db.nhanVien.update.calls[0][0].data.hoTen, 'Medic');
    db.sinhVien.update = rejects({ code: 'P2025' }); await invoke(c.updateMyContact, { body: valid }, 404);
    db.sinhVien.update = rejects(); await invoke(c.updateMyContact, { body: valid }, 500);
});
test('password changes verify the current password and persist a hash rather than plaintext', async () => {
    const { c, db, account } = setup();
    await invoke(c.changeMyPassword, { body: {} }, 400);
    await invoke(c.changeMyPassword, { body: { currentPassword: 'wrong', newPassword: 'new-password' } }, 400);
    await invoke(c.changeMyPassword, { body: { currentPassword: 'old-password', newPassword: 'new-password' } });
    const write = db.user.update.calls[0][0];
    assert.equal(write.where.id, account.id);
    assert.equal(await bcrypt.compare('new-password', write.data.password), true);
    assert.notEqual(write.data.password, 'new-password');
    db.user.findUnique = rejects();
    await invoke(c.changeMyPassword, { body: { currentPassword: 'old-password', newPassword: 'new-password' } }, 500);
});
