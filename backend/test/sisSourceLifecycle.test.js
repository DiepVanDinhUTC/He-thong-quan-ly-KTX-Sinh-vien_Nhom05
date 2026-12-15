const { test } = require('node:test');
const assert = require('node:assert/strict');
const { load, spy, rejects, database, environment } = require('./helpers/controllerHarness.cjs');
const source = require('../src/services/sisStudentSource');
test('SIS fetch validates configuration, propagates credentials and checks response shape', async () => {
    await assert.rejects(source.fetchStudentsFromSis({ env: {} }), error => error.code === 'SIS_CONFIGURATION');
    const http = { get: spy(async () => ({ data: { data: [{ maSV: 'SV1' }] } })) };
    const env = { SIS_UTC_API_URL: 'https://sis.example.test/students', SIS_API_TOKEN: 'test-token', SIS_API_TIMEOUT_MS: '1000' };
    assert.deepEqual(await source.fetchStudentsFromSis({ env, httpClient: http }), [{ maSV: 'SV1' }]);
    assert.deepEqual(http.get.calls[0][1], { timeout: 1000, headers: { Authorization: 'Bearer test-token' } });
    http.get = spy(async () => ({ data: {} }));
    await assert.rejects(source.fetchStudentsFromSis({ env: { SIS_UTC_API_URL: env.SIS_UTC_API_URL }, httpClient: http }), error => error.code === 'SIS_INVALID_RESPONSE');
});
test('SIS errors classify auth, endpoint, HTTP, timeout and network errors with bounded retries', async () => {
    for (const [error, status] of [[{ response: { status: 401 } }, 502], [{ response: { status: 403 } }, 502], [{ response: { status: 404 } }, 502], [{ response: { status: 500 } }, 502], [{ code: 'ETIMEDOUT' }, 504], [{}, 502], [{ code: 'SIS_CUSTOM', status: 418 }, 418]]) {
        await assert.rejects(source.requestSis({ url: 'unused', httpClient: { get: rejects(error) }, maxRetries: 0 }), actual => actual.status === status);
    }
    let calls = 0;
    const result = await source.requestSis({ url: 'unused', httpClient: { get: async () => { if (++calls === 1) throw { response: { status: 429 } }; return 'ok'; } } });
    assert.equal(result, 'ok'); assert.equal(calls, 2);
});
test('student SIS sync derives cohorts, preserves linked users and creates or reuses student accounts', async (t) => {
    environment(t).set('SIS_STUDENT_DEFAULT_PASSWORD', 'test-default');
    const db = database(['sinhVien', 'user']);
    const students = [
        { maSV: 'SV1', nienKhoa: 'K67' }, { maSV: 'SV2', lop: 'IT-K65' },
        { maSV: '21ABC' }, { maSV: 'ABC24' }, { maSV: 'Z' }, { maSV: 'LINKED' }
    ].map(s => ({ ngaySinh: '2005-01-01', hoTen: 'Student', ...s }));
    db.sinhVien.upsert = spy(async ({ where }) => ({ userId: where.maSV === 'LINKED' ? 'existing' : null }));
    db.user.findUnique = spy(async ({ where }) => where.username === 'Z' ? { id: 'existing-Z', role: 'STUDENT' } : null);
    const hash = spy(async () => 'hashed-default');
    const service = load('src/services/syncStudentService.js', { '../config/prisma': db, './sisStudentSource': { fetchStudentsFromSis: spy(async () => students) }, bcryptjs: { hash } });
    assert.deepEqual(await service.syncStudentsFromSis(), { success: true, count: 6, createdAccounts: 4 });
    assert.deepEqual(db.sinhVien.upsert.calls.slice(0, 4).map(([args]) => args.create.nienKhoa), ['K67', 'K65', 'K62', 'K65']);
    assert.equal(db.user.create.calls[0][0].data.password, 'hashed-default');
    assert.equal(db.user.create.calls[0][0].data.role, 'STUDENT');
    assert.equal(hash.calls.length, 1);
    assert.equal(db.sinhVien.update.calls.length, 5);
});
test('SIS sync refuses role collisions and reports safe errors on dependency failure', async (t) => {
    t.mock.method(console, 'error', () => {});
    const db = database(['sinhVien', 'user']);
    db.sinhVien.upsert = spy(async () => ({})); db.user.findUnique = spy(async () => ({ role: 'ADMIN' }));
    const service = load('src/services/syncStudentService.js', { '../config/prisma': db, './sisStudentSource': { fetchStudentsFromSis: spy(async () => [{ maSV: 'SV1' }]) }, bcryptjs: { hash: spy() } });
    await assert.rejects(service.syncStudentsFromSis(), /không phải tài khoản sinh viên/);
    assert.equal(db.sinhVien.update.calls.length, 0);
    const failed = load('src/services/syncStudentService.js', { './sisStudentSource': { fetchStudentsFromSis: rejects() } });
    await assert.rejects(failed.syncStudentsFromSis(), /Không thể đồng bộ/);
});
