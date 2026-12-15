const { test } = require('node:test');
const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const bcrypt = require('bcryptjs');
const { load, spy, invoke, rejects, environment } = require('./helpers/controllerHarness.cjs');
function setup(t) {
    const env = environment(t);
    env.set('NODE_ENV', 'test'); env.set('ENABLE_DEBUG_RESET_CODES', 'true');
    env.delete('RESEND_API_KEY'); env.delete('MAIL_FROM');
    t.mock.method(console, 'error', () => {});
    const db = { sinhVien: { findFirst: spy(async () => ({ email: 'student@example.test', hoTen: 'Student', user: { id: 'U1', role: 'STUDENT', isActive: true } })) },
        passwordResetToken: { deleteMany: spy(), create: spy(), update: spy(), findFirst: spy(async () => ({ id: 'R1', attempts: 0, expiresAt: new Date(Date.now() + 60000), tokenHash: crypto.createHash('sha256').update('123456').digest('hex') })) }, user: { update: spy() } };
    db.$transaction = spy(async fn => fn(db));
    return { db, env, c: load('src/controllers/passwordResetController.js', { '../config/prisma': db }) };
}
test('reset requests hash a six digit code, invalidate old tokens and do not enumerate accounts', async (t) => {
    const { db, c, env } = setup(t);
    await invoke(c.requestReset, {}, 400);
    const result = await invoke(c.requestReset, { body: { identifier: ' SV1 ' } });
    assert.match(result.debugCode, /^\d{6}$/);
    const token = db.passwordResetToken.create.calls[0][0].data;
    assert.equal(token.tokenHash, crypto.createHash('sha256').update(result.debugCode).digest('hex'));
    assert.ok(token.expiresAt > new Date());
    assert.deepEqual(db.passwordResetToken.deleteMany.calls[0][0], { where: { userId: 'U1' } });
    db.sinhVien.findFirst = spy(async () => null);
    const missing = await invoke(c.requestReset, { body: { identifier: 'unknown' } });
    assert.equal(missing.message, result.message); assert.equal(missing.debugCode, undefined);
    env.set('ENABLE_DEBUG_RESET_CODES', 'false');
    await invoke(c.requestReset, { body: { identifier: 'SV1' } }, 503);
});
test('email reset hides codes in production and deletes tokens if delivery fails', async (t) => {
    const { db, c, env } = setup(t);
    env.set('NODE_ENV', 'production'); env.set('RESEND_API_KEY', 'test-key'); env.set('MAIL_FROM', 'ktx@example.test');
    const send = t.mock.method(globalThis, 'fetch', async () => ({ ok: true }));
    const result = await invoke(c.requestReset, { body: { identifier: 'SV1' } });
    assert.equal(result.debugCode, undefined);
    const email = JSON.parse(send.mock.calls[0].arguments[1].body);
    assert.deepEqual(email.to, ['student@example.test']);
    send.mock.mockImplementation(async () => ({ ok: false, status: 503 }));
    await invoke(c.requestReset, { body: { identifier: 'SV1' } }, 502);
    assert.equal(db.passwordResetToken.deleteMany.calls.length, 3);
    db.sinhVien.findFirst = rejects();
    await invoke(c.requestReset, { body: { identifier: 'SV1' } }, 500);
});
test('reset confirmation rejects malformed, missing, expired and exhausted tokens', async (t) => {
    const { db, c } = setup(t);
    await invoke(c.confirmReset, {}, 400);
    const body = { identifier: 'SV1', code: '123456', newPassword: 'new-password' };
    for (const token of [null, { expiresAt: new Date(0), attempts: 0 }, { expiresAt: new Date(Date.now() + 60000), attempts: 5 }]) {
        db.passwordResetToken.findFirst = spy(async () => token);
        await invoke(c.confirmReset, { body }, 400);
    }
    assert.equal(db.passwordResetToken.deleteMany.calls.length, 2);
    db.sinhVien.findFirst = spy(async () => ({ user: { id: 'U1', role: 'ADMIN', isActive: true } }));
    await invoke(c.confirmReset, { body }, 400);
    await invoke(c.requestReset, { body }, 200);
});
test('wrong reset codes increment attempts and revoke on fifth failure; correct codes update atomically', async (t) => {
    const { db, c } = setup(t);
    const body = { identifier: 'SV1', code: '000000', newPassword: 'new-password' };
    await invoke(c.confirmReset, { body }, 400);
    assert.deepEqual(db.passwordResetToken.update.calls[0][0].data, { attempts: { increment: 1 } });
    const original = await db.passwordResetToken.findFirst();
    db.passwordResetToken.findFirst = spy(async () => ({ ...original, attempts: 4 }));
    await invoke(c.confirmReset, { body }, 400);
    assert.equal(db.passwordResetToken.deleteMany.calls.length, 1);
    await invoke(c.confirmReset, { body: { ...body, code: '123456' } });
    assert.equal(db.$transaction.calls.length, 1);
    assert.equal(await bcrypt.compare('new-password', db.user.update.calls[0][0].data.password), true);
    assert.equal(db.passwordResetToken.deleteMany.calls.length, 2);
    db.user.update = rejects(); await invoke(c.confirmReset, { body: { ...body, code: '123456' } }, 500);
});
