const { test } = require('node:test');
const assert = require('node:assert/strict');
const { load, spy, response, rejects, database } = require('./helpers/controllerHarness.cjs');
const validation = require('../src/middleware/yTeValidation');
function validate(name, req, expected = 200) {
    const res = response(); const next = spy(); validation[name](req, res, next);
    assert.equal(res.statusCode, expected, JSON.stringify(res.body));
    assert.equal(next.calls.length, expected === 200 ? 1 : 0); return req;
}
test('medical validation normalizes identities and blood groups, strips unknown fields and bounds text', () => {
    assert.equal(validate('validateMaSV', { params: { maSV: ' SV1 ' } }).params.maSV, 'SV1');
    validate('validateMaSV', { params: { maSV: '' } }, 400);
    assert.deepEqual(validate('validateTaoHoSo', { body: { maSinhVien: 'SV1', nhomMau: ' ab+ ', diUng: null, unknown: true } }).body, { maSinhVien: 'SV1', nhomMau: 'AB+', diUng: null });
    assert.equal(validate('validateCapNhatHoSo', { body: { nhomMau: ' ' } }).body.nhomMau, null);
    for (const body of [null, [], {}, { nhomMau: 'X' }, { ghiChu: 1 }, { ghiChu: 'x'.repeat(1001) }]) validate('validateCapNhatHoSo', { body }, 400);
    validate('validateTaoHoSo', { body: { maSinhVien: 'x'.repeat(21) } }, 400);
});
test('medical visits accept ISO dates and reject impossible calendar dates and missing timezones', () => {
    const body = { maSinhVien: 'SV1', trieuChung: ' fever ', ketLuan: null };
    assert.equal(validate('validateThemLichSuKham', { body }).body.trieuChung, 'fever');
    for (const ngayKham of ['2024-02-29', '2020-01-01T12:30:00+07:00', '2020-01-01T00:00Z']) assert.ok(validate('validateThemLichSuKham', { body: { ...body, ngayKham } }).body.ngayKham instanceof Date);
    for (const ngayKham of [1, '2023-02-29', '2020-13-01', '2020-01-01T25:00Z', '2020-01-01T12:00', '0000-01-01', '2020-01-01T12:00+99:00']) validate('validateThemLichSuKham', { body: { ...body, ngayKham } }, 400);
    const next = spy(); validation.validateMaSV({}, response(), next);
    assert.ok(next.calls[0][0] instanceof TypeError);
});
test('medical write guard rechecks employee ownership and denies invalid roles or identifiers', async (t) => {
    t.mock.method(console, 'error', () => {});
    const db = database(['nhanVien']);
    const m = load('src/middleware/medicalMiddleware.js', { '../config/prisma': db });
    async function check(user, status, handler = m.requireMedical) {
        const res = response(); const next = spy(); await handler({ user }, res, next);
        assert.equal(res.statusCode, status); assert.equal(next.calls.length, status === 200 ? 1 : 0);
    }
    for (const user of [undefined, { role: 'STUDENT', maNhanVien: 'NV1' }, { role: 'MEDICAL_OFFICER', maNhanVien: ' ' }, { role: 'MEDICAL_OFFICER', maNhanVien: 'x'.repeat(21) }]) await check(user, 403);
    const user = { id: 'U1', role: 'medical_officer', maNhanVien: 'NV1' };
    await check(user, 403);
    db.nhanVien.findUnique = spy(async () => ({ userId: 'OTHER' })); await check(user, 403);
    db.nhanVien.findUnique = spy(async () => ({ userId: 'U1' })); await check(user, 200);
    await check(user, 200, m.allowMedicalRead);
    await check({ role: 'BUILDING_MANAGER' }, 200, m.allowMedicalRead);
    await check({ role: 'STUDENT' }, 403, m.allowMedicalRead);
    db.nhanVien.findUnique = rejects(); await check(user, 500);
});
test('upload boundary limits file size and accepts only supported MIME types', () => {
    let options;
    const multer = input => { options = input; return {}; }; multer.memoryStorage = () => ({});
    load('src/middleware/upload.js', { multer });
    assert.equal(options.limits.fileSize, 5 * 1024 * 1024);
    for (const mimetype of ['image/png', 'image/jpeg', 'image/webp']) {
        const cb = spy(); options.fileFilter({}, { mimetype }, cb); assert.deepEqual(cb.calls[0], [null, true]);
    }
    const cb = spy(); options.fileFilter({}, { mimetype: 'text/html' }, cb); assert.ok(cb.calls[0][0] instanceof Error);
});
