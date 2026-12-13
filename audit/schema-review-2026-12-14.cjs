// Diagnostic reproductions of CURRENT behavior, not regression tests for desired behavior.
// All data is synthetic. No database connection, HTTP request, or application write occurs.
// Run: node --test audit/schema-review-2026-12-14.cjs
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { createRequire } = require('node:module');

function load(relative, overrides = {}) {
  const filename = path.resolve(__dirname, '..', relative);
  const realRequire = createRequire(filename);
  const module = { exports: {} };
  const sandbox = {
    module, exports: module.exports, console, process, Buffer,
    require: (name) => Object.hasOwn(overrides, name) ? overrides[name] : realRequire(name),
  };
  vm.runInNewContext(fs.readFileSync(filename, 'utf8'), sandbox, { filename });
  return module.exports;
}

function response() {
  return {
    statusCode: 200,
    status(code) { this.statusCode = code; return this; },
    json(body) { this.body = body; return this; },
  };
}

test('Observation: building manager can read legacy health record without building scope', async () => {
  const { allowMedicalRead } = load('backend/src/middleware/medicalMiddleware.js', {
    '../config/prisma': {},
  });
  let where;
  const controller = load('backend/src/controllers/yTeController.js', {
    '../config/prisma': {
      hoSoSucKhoe: { findUnique: async (query) => {
        where = query.where;
        return { maSinhVien: 'SYNTHETIC-STUDENT', diUng: 'synthetic health information' };
      } },
    },
  });
  const req = { user: { id: 'synthetic-manager', role: 'BUILDING_MANAGER' }, params: { maSV: 'SYNTHETIC-STUDENT' } };
  const res = response();
  let allowed = false;
  allowMedicalRead(req, res, () => { allowed = true; });
  assert.equal(allowed, true);
  await controller.layHoSo(req, res);
  assert.equal(res.statusCode, 200);
  assert.equal(res.body.data.diUng, 'synthetic health information');
  assert.equal(Object.keys(where).join(','), 'maSinhVien');
  assert.equal(req.buildingScope, undefined);
});

test('Observation: deleteRoom maps a foreign-key conflict from history to HTTP 500', async () => {
  const tx = {
    phong: {
      findUnique: async () => ({ maPhong: 'SYNTHETIC-ROOM' }),
      delete: async () => { throw Object.assign(new Error('synthetic FK conflict: military history'), { code: 'P2003' }); },
    },
    hopDong: { findFirst: async () => null },
    dangKyKTX: { findFirst: async () => null },
    thietBiPhong: { deleteMany: async () => ({ count: 0 }) },
  };
  const controller = load('backend/src/controllers/roomController.js', {
    '../config/prisma': { $transaction: async (run) => run(tx) },
  });
  const res = response();
  await controller.deleteRoom({ params: { maPhong: 'SYNTHETIC-ROOM' } }, res);
  assert.equal(res.statusCode, 500);
  assert.match(res.body.error, /FK conflict/);
});

test('Observation: contract creation accepts fractional VND while VNPAY rounds VND', async () => {
  let submitted;
  const controller = load('backend/src/controllers/contractController.js', {
    '../config/prisma': { $transaction: async (run) => run({}) },
    '../services/applicationApproval': {
      approveApplication: async (_tx, args) => { submitted = args; return args; },
    },
  });
  const res = response();
  await controller.createContract({ body: {
    maDangKy: 'SYNTHETIC-APPLICATION', maPhong: 'SYNTHETIC-ROOM',
    ngayBatDau: '2026-12-14', ngayKetThuc: '2027-06-14', tongTien: 1500000.49,
  } }, res);
  assert.equal(res.statusCode, 201);
  assert.equal(submitted.tongTien, 1500000.49);
  const source = fs.readFileSync(path.resolve(__dirname, '../backend/src/utils/vnpay.js'), 'utf8');
  assert.ok(source.includes('Math.round(amount) * 100'));
});

test('Observation: legacy GDQP allocation writes no canonical occupancy and reuses a room across batches', async () => {
  const { createGdqpAllocationService } = require('../backend/src/services/gdqpAllocationService');
  const { getRoomOccupancy } = require('../backend/src/services/roomOccupancy');
  const allocations = [];
  const db = {
    sinhVien: { findMany: async () => [{ maSV: 'SYNTHETIC-STUDENT', gioiTinh: true }] },
    phanPhongGDQP: {
      findMany: async ({ where }) => allocations.filter((row) => row.maDot === where.maDot),
      createMany: async ({ data }) => { allocations.push(...data); },
    },
    $transaction: async (run) => run(db),
  };
  // Deliberately no phong or militaryRoomAssignment repository: execution still succeeds.
  const service = createGdqpAllocationService({ db, layDangKy: async () => [
    { maSV: 'SYNTHETIC-STUDENT', gioiTinh: true, khoa: 'SYNTHETIC-FACULTY' },
  ] });
  await service.executePhanPhong('SYNTHETIC-BATCH-1', ['SYNTHETIC-FACULTY']);
  await service.executePhanPhong('SYNTHETIC-BATCH-2', ['SYNTHETIC-FACULTY']);
  assert.equal(allocations.length, 2);
  assert.equal(allocations[0].maPhong, allocations[1].maPhong);
  const occupancy = getRoomOccupancy({ maPhong: allocations[0].maPhong, soSinhVienToiDa: 8 });
  assert.equal(occupancy.soSinhVienHienTai, 0);
});
