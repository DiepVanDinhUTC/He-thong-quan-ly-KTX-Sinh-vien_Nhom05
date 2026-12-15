const { test } = require('node:test');
const assert = require('node:assert/strict');
const { load, spy, rejects, database, serve, environment } = require('./helpers/controllerHarness.cjs');
test('legacy room HTTP API validates capacities and maps CRUD conflicts', async (t) => {
    t.mock.method(console, 'error', () => {});
    const db = database(['phong']);
    const router = load('src/routes/api/v1/phongRoutes.js', { '@prisma/client': { PrismaClient: function () { return db; } } });
    const request = await serve(t, router);
    await request('GET', '/'); await request('GET', '/?loaiPhong=fan');
    assert.deepEqual(db.phong.findMany.calls[1][0].where, { loaiPhong: 'fan' });
    await request('GET', '/P1', undefined, 404);
    const valid = { maPhong: 'P1', soPhong: '101', loaiPhong: 'fan', soSinhVienToiDa: 4 };
    for (const body of [{}, { ...valid, soSinhVienToiDa: 0 }, { ...valid, soSinhVienHienTai: -1 }, { ...valid, soSinhVienHienTai: 5 }]) await request('POST', '/', body, 400);
    const created = await request('POST', '/', valid, 201);
    assert.equal(created.data.soSinhVienHienTai, 0);
    db.phong.findUnique = spy(async () => ({ ...valid, soSinhVienHienTai: 2 }));
    assert.equal((await request('GET', '/P1')).data.maPhong, 'P1');
    for (const body of [{}, { soSinhVienToiDa: -1 }, { soSinhVienHienTai: -1 }, { soSinhVienToiDa: 1 }]) await request('PUT', '/P1', body, 400);
    await request('PUT', '/P1', { soPhong: '102', loaiPhong: 'air', soSinhVienToiDa: 6, soSinhVienHienTai: 3 });
    assert.equal(db.phong.update.calls[0][0].data.soSinhVienHienTai, 3);
    await request('DELETE', '/P1');
    assert.deepEqual(db.phong.delete.calls[0][0].where, { maPhong: 'P1' });
    db.phong.findUnique = spy(async () => null);
    await request('PUT', '/P1', { soPhong: '102' }, 404); await request('DELETE', '/P1', undefined, 404);
    db.phong.create = rejects({ code: 'P2002' }); await request('POST', '/', valid, 409);
    db.phong.create = rejects(); await request('POST', '/', valid, 500);
    db.phong.findMany = rejects(); await request('GET', '/', undefined, 500);
    db.phong.findUnique = rejects(); await request('GET', '/P1', undefined, 500); await request('PUT', '/P1', valid, 500);
    db.phong.findUnique = spy(async () => valid);
    db.phong.delete = rejects({ code: 'P2003' }); await request('DELETE', '/P1', undefined, 409);
    db.phong.delete = rejects(); await request('DELETE', '/P1', undefined, 500);
});
test('legacy application HTTP API rejects invalid requests and duplicate pending applications', async (t) => {
    t.mock.method(console, 'error', () => {});
    const db = database(['sinhVien', 'dangKyKTX']);
    const router = load('src/routes/api/v1/dangKyKtx.js', { '@prisma/client': { PrismaClient: function () { return db; } } });
    const request = await serve(t, router);
    const valid = { maSinhVien: 'SV1', loaiPhongYeuCau: 'quạt' };
    await request('POST', '/', {}, 400);
    await request('POST', '/', { ...valid, loaiPhongYeuCau: 'bad' }, 400);
    await request('POST', '/', valid, 404);
    db.sinhVien.findUnique = spy(async () => ({ maSV: 'SV1' }));
    db.dangKyKTX.findFirst = spy(async () => ({ maDangKy: 'D1' }));
    await request('POST', '/', valid, 409);
    db.dangKyKTX.findFirst = spy(async () => null);
    const result = await request('POST', '/', valid, 201);
    assert.equal(result.data.maSinhVien, 'SV1');
    await request('GET', '/SV1');
    assert.equal(db.dangKyKTX.findMany.calls[0][0].where.maSinhVien, 'SV1');
    db.dangKyKTX.create = rejects(); await request('POST', '/', valid, 500);
    db.dangKyKTX.findMany = rejects(); await request('GET', '/SV1', undefined, 500);
});
test('legacy damage reporting validates uploads and cleans up uploaded images on failed writes', async (t) => {
    t.mock.method(console, 'error', () => {});
    const env = environment(t);
    for (const name of ['CLOUDINARY_CLOUD_NAME', 'CLOUDINARY_API_KEY', 'CLOUDINARY_API_SECRET']) env.delete(name);
    const db = database(['sinhVien', 'thietBi', 'baoHong']);
    let uploadError, file;
    const cloud = { uploader: { upload: spy(async () => ({ secure_url: 'https://example.test/image', public_id: 'IMG1' })), destroy: spy() } };
    const router = load('src/routes/api/v1/baoHongRoutes.js', {
        '@prisma/client': { PrismaClient: function () { return db; } },
        '../../../middleware/upload': { single: () => (req, res, next) => { req.file = file; next(uploadError); } },
        '../../../config/cloudinary': cloud,
        '../../../middleware/authMiddleware': { protect: (req, res, next) => { req.user = { role: req.body.staff ? 'BUILDING_MANAGER' : 'STUDENT', maSV: 'SV1' }; next(); } },
        '../../../middleware/rbacMiddleware': { restrictTo: () => (req, res, next) => next() }
    });
    const request = await serve(t, router);
    const valid = { maThietBi: 'E1', moTa: ' Broken desk ', maSinhVien: 'forged' };
    uploadError = { code: 'LIMIT_FILE_SIZE' }; await request('POST', '/', valid, 400);
    uploadError = { message: 'invalid image' }; await request('POST', '/', valid, 400);
    uploadError = undefined;
    await request('POST', '/', {}, 400); await request('POST', '/', valid, 404);
    db.sinhVien.findUnique = spy(async () => ({ maSV: 'SV1' }));
    await request('POST', '/', valid, 404);
    db.thietBi.findUnique = spy(async () => ({ maThietBi: 'E1' }));
    const result = await request('POST', '/', valid, 201);
    assert.equal(result.data.maSinhVien, 'SV1'); assert.equal(result.data.moTa, 'Broken desk');
    file = { buffer: Buffer.from('image'), mimetype: 'image/png' };
    await request('POST', '/', valid, 500);
    for (const name of ['CLOUDINARY_CLOUD_NAME', 'CLOUDINARY_API_KEY', 'CLOUDINARY_API_SECRET']) env.set(name, 'test');
    assert.equal((await request('POST', '/', { ...valid, staff: true, maSinhVien: 'SV2' }, 201)).data.maSinhVien, 'SV2');
    db.baoHong.create = rejects(); await request('POST', '/', valid, 500);
    assert.equal(cloud.uploader.destroy.calls[0][0], 'IMG1');
    cloud.uploader.destroy = rejects(); await request('POST', '/', valid, 500);
});
