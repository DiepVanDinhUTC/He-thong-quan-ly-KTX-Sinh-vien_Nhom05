const { test } = require('node:test');
const assert = require('node:assert/strict');
const express = require('express');
const jwt = require('jsonwebtoken');
const { database, environment } = require('./helpers/controllerHarness.cjs');

// Exercise real routers, JWT verification, permissions and controllers; only DB I/O is replaced.
const db = database(['user', 'userBuildingAccess', 'phong']);
require('../src/config/prisma');
require.cache[require.resolve('../src/config/prisma')].exports = db;
const rooms = require('../src/routes/api/v1/rooms');
const applications = require('../src/routes/api/v1/applications');
const { getRoomOccupancy } = require('../src/services/roomOccupancy');
const SECRET = 'requested-test-cases-only-secret';
const contract = (maHopDong, maSinhVien, trangThai = 'ACTIVE') => ({ maHopDong, maSinhVien, trangThai });
const room = (overrides = {}) => ({
    maPhong: 'A1-101', maToaNha: 'A1', soPhong: '101', soSinhVienToiDa: 4,
    soSinhVienHienTai: 99, hopDongs: [], militaryRoomAssignments: [], ...overrides
});

async function setup(t, { role = 'BUILDING_MANAGER', isActive = true } = {}) {
    environment(t).set('JWT_SECRET', SECRET);
    t.mock.method(db.user, 'findUnique', async () => ({ id: 'U1', role, isActive, sinhVien: { maSV: 'SV1' } }));
    t.mock.method(db.userBuildingAccess, 'findMany', async () => [{ maToaNha: 'A1' }]);
    const app = express();
    app.use(express.json());
    app.use('/rooms', rooms);
    app.use('/applications', applications);
    const server = await new Promise(resolve => {
        const instance = app.listen(0, '127.0.0.1', () => resolve(instance));
    });
    t.after(() => new Promise(resolve => { server.close(resolve); server.closeAllConnections(); }));
    return async (path, authorization = `Bearer ${jwt.sign({ id: 'U1' }, SECRET)}`) => {
        const result = await fetch(`http://127.0.0.1:${server.address().port}${path}`, {
            headers: authorization === null ? {} : { authorization }
        });
        return { status: result.status, body: await result.json() };
    };
}

test('TC01 HTTP: missing or malformed authorization is rejected before database access', async t => {
    const request = await setup(t);
    const lookup = t.mock.method(db.user, 'findUnique', async () => assert.fail('Must not query accounts'));
    for (const header of [null, '', 'Basic abc', 'Bearer', 'Bearer one two']) {
        assert.equal((await request('/rooms', header)).status, 401, String(header));
    }
    assert.equal(lookup.mock.callCount(), 0);
});

test('TC02 HTTP: invalid, expired and incorrectly signed JWTs return 401', async t => {
    const request = await setup(t);
    const lookup = t.mock.method(db.user, 'findUnique', async () => assert.fail('Must not query accounts'));
    for (const token of ['not-a-jwt', jwt.sign({ id: 'U1' }, SECRET, { expiresIn: -1 }), jwt.sign({ id: 'U1' }, 'wrong-secret')]) {
        assert.equal((await request('/rooms', `Bearer ${token}`)).status, 401);
    }
    assert.equal(lookup.mock.callCount(), 0);
});

test('TC03 HTTP: permission comes from the current database role, not the JWT role', async t => {
    const request = await setup(t, { role: 'STUDENT' });
    const reads = t.mock.method(db.phong, 'findMany', async () => []);
    const forgedRole = `Bearer ${jwt.sign({ id: 'U1', role: 'ADMIN' }, SECRET)}`;
    assert.equal((await request('/rooms', forgedRole)).status, 403);
    assert.equal(reads.mock.callCount(), 0);
    t.mock.method(db.user, 'findUnique', async () => ({ id: 'U1', role: 'BUILDING_MANAGER', isActive: true }));
    assert.equal((await request('/rooms', forgedRole)).status, 200);
    assert.equal(reads.mock.callCount(), 1);
});

test('TC04 HTTP: A1 staff cannot query B9 and collection reads keep the assigned scope', async t => {
    const request = await setup(t);
    const reads = t.mock.method(db.phong, 'findMany', async ({ where }) => {
        assert.deepEqual(where, { maToaNha: { in: ['A1'] } });
        return [];
    });
    assert.equal((await request('/rooms?maToaNha=B9')).status, 403);
    assert.equal(reads.mock.callCount(), 0);
    assert.equal((await request('/rooms')).status, 200);
    assert.equal(reads.mock.callCount(), 1);
});

test('TC05: four military residents fill a four-place room', () => {
    const result = getRoomOccupancy(room({ militaryRoomAssignments: Array.from({ length: 4 }, (_, i) => ({ id: `QS${i}`, maSinhVien: `SV${i}`, status: 'ACTIVE' })) }));
    assert.equal(result.soSinhVienHienTai, 4);
    assert.equal(result.choConTrong, 0);
    assert.equal(result.trangThaiSucChua, 'DAY');
});

test('TC06: six places minus four unique students including one payment hold leaves two places', () => {
    const result = getRoomOccupancy(room({
        soSinhVienToiDa: 6,
        hopDongs: [contract('H1', 'SV1'), contract('H2', 'SV1'), contract('H3', 'SV2', 'PENDING_PAYMENT'), contract('H4', 'SV3'), contract('H5', 'SV5', 'CANCELLED'), contract('H6', 'SV6', 'EXPIRED'), contract('H7', 'SV7', 'RETURNED')],
        militaryRoomAssignments: [{ id: 'Q1', maSinhVien: 'SV3', status: 'ACTIVE' }, { id: 'Q2', maSinhVien: 'SV4', status: 'ACTIVE' }, { id: 'Q3', maSinhVien: 'SV8', status: 'ENDED' }]
    }));
    assert.equal(result.soSinhVienHienTai, 4);
    assert.equal(result.soSinhVienDangO, 3);
    assert.equal(result.soChoGiuCho, 1);
    assert.equal(result.choConTrong, 2);
    assert.equal(result.trangThaiSucChua, 'CON_CHO');
    assert.deepEqual(result.thanhVien.map(member => member.maSV).sort(), ['SV1', 'SV2', 'SV3', 'SV4']);
});

test('TC07 HTTP: student availability excludes full rooms even when cached counts disagree', async t => {
    const request = await setup(t, { role: 'STUDENT' });
    t.mock.method(db.phong, 'findMany', async () => [
        room({ soSinhVienHienTai: 0, hopDongs: Array.from({ length: 4 }, (_, i) => contract(`H${i}`, `SV${i}`)) }),
        room({ maPhong: 'A1-102', hopDongs: [contract('H4', 'SV4')] })
    ]);
    const result = await request('/applications/rooms?loaiPhong=CO_BAN');
    assert.equal(result.status, 200);
    assert.deepEqual(result.body.data.map(item => [item.maPhong, item.soSinhVienHienTai, item.choConTrong]), [['A1-102', 1, 3]]);
    for (const key of ['thanhVien', 'hopDongs', 'militaryRoomAssignments']) assert.equal(result.body.data[0][key], undefined);
});

// No absence declaration API/model exists in this revision. Do not label these as passed.
test('TC08: absence declaration rejects impossible dates', { skip: 'Absence declaration API/model is not implemented' }, () => {});
test('TC09: absence declaration derives student and building from authenticated residence', { skip: 'Absence declaration API/model is not implemented' }, () => {});

test('TC10 HTTP: JWTs with no valid account ID, future nbf or disallowed algorithm are rejected', async t => {
    const request = await setup(t);
    for (const payload of [{}, { id: '' }, { id: 123 }, { id: 'U1', nbf: Math.floor(Date.now() / 1000) + 3600 }]) {
        assert.equal((await request('/rooms', `Bearer ${jwt.sign(payload, SECRET)}`)).status, 401);
    }
    assert.equal((await request('/rooms', `Bearer ${jwt.sign({ id: 'U1' }, SECRET, { algorithm: 'HS384' })}`)).status, 401);
});

test('TC11 HTTP: locked and deleted accounts cannot reuse a signed token', async t => {
    const request = await setup(t, { isActive: false });
    assert.equal((await request('/rooms')).status, 401);
    t.mock.method(db.user, 'findUnique', async () => null);
    assert.equal((await request('/rooms')).status, 401);
});

test('TC12 HTTP: staff with no building assignment cannot read a collection', async t => {
    const request = await setup(t);
    t.mock.method(db.userBuildingAccess, 'findMany', async () => []);
    const reads = t.mock.method(db.phong, 'findMany', async () => assert.fail('Must not read rooms'));
    assert.equal((await request('/rooms')).status, 403);
    assert.equal(reads.mock.callCount(), 0);
});

test('TC13: empty and overfull rooms never report negative available places', () => {
    const empty = getRoomOccupancy(room());
    assert.equal(empty.soSinhVienHienTai, 0);
    assert.equal(empty.choConTrong, 4);
    assert.equal(empty.trangThaiSucChua, 'TRONG');
    const overfull = getRoomOccupancy(room({ soSinhVienToiDa: 1, hopDongs: [contract('H1', 'SV1'), contract('H2', 'SV2')] }));
    assert.equal(overfull.soSinhVienHienTai, 2);
    assert.equal(overfull.choConTrong, 0);
    assert.equal(overfull.trangThaiSucChua, 'DAY');
});
