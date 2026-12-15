const { test } = require('node:test');
const assert = require('node:assert/strict');
const { load, spy, invoke, rejects, database } = require('./helpers/controllerHarness.cjs');
function setup() {
    const db = database(['sinhVien', 'phong', 'militaryRoomAssignment', 'militaryEquipmentItem', 'militaryEquipmentIssue', 'meetingRoom', 'meetingRoomBooking', 'militaryNotification']);
    const lifecycle = Object.fromEntries(['endExpiredMilitaryStays', 'expireMilitaryStays', 'refreshMilitaryRoomCounts', 'restoreStudentRole'].map(name => [name, spy()]));
    const sync = spy(async () => ({ imported: 2 }));
    const assignment = { selectA1MilitaryRooms: rooms => rooms.filter(room => room.maPhong === 'P103'), assignMilitaryStudentsToA1: spy(async () => ({ assigned: 2, alreadyAssigned: 1, unassignedCount: 3, restrictedCount: 1 })) };
    const c = load('src/controllers/militaryManagementController.js', { '../config/prisma': db,
        '../services/militaryStayLifecycle': lifecycle, '../services/qldtMilitarySyncService': { createQldtMilitarySync: () => sync },
        '../services/militaryRoomAssignmentService': assignment, '../services/violationPolicy': { assertRenewalEligible: spy() } });
    return { db, c, lifecycle, assignment, sync };
}
test('military overview, student listing, sync and room projection return operational data', async () => {
    const { c, db, lifecycle, assignment } = setup();
    db.sinhVien.count = spy(async () => 4);
    assert.equal((await invoke(c.getOverview)).data.studentCount, 4);
    assert.equal(lifecycle.expireMilitaryStays.calls.length, 1);
    await invoke(c.getMilitaryStudents);
    assert.equal(db.sinhVien.findMany.calls[0][0].where.laHocVienQuanSu, true);
    assert.equal((await invoke(c.syncMilitaryStudents)).data.imported, 2);
    db.phong.findMany = spy(async () => [{ maPhong: 'P103', soSinhVienToiDa: 4, hopDongs: [], militaryRoomAssignments: [] }]);
    assert.equal((await invoke(c.getRooms)).data[0].isMilitaryTarget, true);
    await invoke(c.autoAssignRooms, {}, 400);
    const result = await invoke(c.autoAssignRooms, { body: { startsAt: '2030-01-01', batchCode: 'B1' } });
    assert.equal(result.data.assigned, 2); assert.match(result.message, /3/);
    assert.equal(assignment.assignMilitaryStudentsToA1.calls[0][0].assignedById, 'U1');
});
const item = { code: 'UNIFORM', name: ' Uniform ', category: 'Clothing', quantityInStock: 10 };
test('equipment CRUD normalizes fields and validates stock', async () => {
    const { c, db } = setup();
    await invoke(c.getEquipment);
    for (const name of ['createEquipment', 'updateEquipment']) await invoke(c[name], {}, 400);
    const result = await invoke(c.createEquipment, { body: item }, 201);
    assert.equal(result.data.name, 'Uniform'); assert.equal(result.data.unit, 'bộ');
    await invoke(c.updateEquipment, { params: { id: 'E1' }, body: { ...item, isActive: false, unit: 'piece', size: 'M', note: ' checked ' } });
    assert.equal(db.militaryEquipmentItem.update.calls[0][0].data.isActive, false);
    assert.equal(db.militaryEquipmentItem.update.calls[0][0].data.note, 'checked');
});
test('equipment issue and return check balances and update inventory in a serializable transaction', async () => {
    const { c, db } = setup();
    const req = { params: { id: 'E1' }, body: { maSinhVien: 'SV1', quantity: 2, note: ' issue ' } };
    await invoke(c.issueEquipment, {}, 400);
    await invoke(c.issueEquipment, req, 404);
    db.sinhVien.findFirst = spy(async () => ({ maSV: 'SV1' }));
    await invoke(c.issueEquipment, req, 404);
    db.militaryEquipmentItem.findFirst = spy(async () => ({ id: 'E1', quantityInStock: 1 }));
    await invoke(c.issueEquipment, req, 409);
    db.militaryEquipmentItem.findFirst = spy(async () => ({ id: 'E1', quantityInStock: 10 }));
    const result = await invoke(c.issueEquipment, req, 201);
    assert.equal(result.data.issuedById, 'U1'); assert.equal(result.data.quantity, 2);
    assert.deepEqual(db.militaryEquipmentItem.update.calls[0][0].data, { quantityInStock: { decrement: 2 } });
    await invoke(c.returnEquipment, {}, 400);
    await invoke(c.returnEquipment, { ...req, params: { id: 'ISSUE1' } }, 404);
    db.militaryEquipmentIssue.findUnique = spy(async () => ({ id: 'ISSUE1', itemId: 'E1', quantity: 3, returnedQuantity: 2 }));
    await invoke(c.returnEquipment, req, 409);
    await invoke(c.returnEquipment, { ...req, body: { quantity: 1 } });
    assert.equal(db.militaryEquipmentIssue.update.calls[0][0].data.returnedQuantity, 3);
    assert.deepEqual(db.militaryEquipmentItem.update.calls.at(-1)[0].data, { quantityInStock: { increment: 1 } });
    assert.equal(db.$transaction.calls.at(-1)[1].isolationLevel, 'Serializable');
});
const meeting = { code: 'M1', name: 'Room', location: 'A1', capacity: 10 };
const booking = { meetingRoomId: 'M1', title: 'Briefing', purpose: 'Training', startsAt: '2090-01-01T08:00:00Z', endsAt: '2090-01-01T09:00:00Z' };
test('meeting room CRUD and bookings validate fields, reject overlap and notify military students', async () => {
    const { c, db } = setup();
    await invoke(c.getMeetingRooms);
    for (const name of ['createMeetingRoom', 'updateMeetingRoom', 'createMeetingBooking']) await invoke(c[name], {}, 400);
    await invoke(c.createMeetingRoom, { body: meeting }, 201);
    await invoke(c.updateMeetingRoom, { params: { id: 'M1' }, body: { ...meeting, isActive: false } });
    assert.equal(db.meetingRoom.update.calls[0][0].data.isActive, false);
    await invoke(c.createMeetingBooking, { body: booking }, 404);
    db.meetingRoom.findFirst = spy(async () => ({ id: 'M1', name: 'Room', location: 'A1' }));
    db.meetingRoomBooking.findFirst = spy(async () => ({ id: 'old' }));
    await invoke(c.createMeetingBooking, { body: booking }, 409);
    db.meetingRoomBooking.findFirst = spy(async () => null);
    db.sinhVien.findMany = spy(async () => [{ maSV: 'SV1' }, { maSV: 'SV2' }]);
    const result = await invoke(c.createMeetingBooking, { body: booking }, 201);
    assert.equal(result.data.title, 'Briefing');
    const notices = db.militaryNotification.createMany.calls[0][0].data;
    assert.deepEqual(notices.map(x => x.maSinhVien), ['SV1', 'SV2']);
    assert.match(notices[0].message, /Briefing/);
    await invoke(c.cancelMeetingBooking, {}, 404);
    db.meetingRoomBooking.findFirst = spy(async () => ({ id: 'BOOK1' }));
    await invoke(c.cancelMeetingBooking, { params: { id: 'BOOK1' } });
    assert.deepEqual(db.meetingRoomBooking.update.calls[0][0].data, { status: 'CANCELLED' });
    assert.equal(db.militaryNotification.updateMany.calls[0][0].data.readAt, null);
});
test('manual military assignment enforces designated rooms, gender, capacity and existing placements', async () => {
    const { c, db } = setup();
    const req = { body: { maSinhVien: 'SV1', maPhong: 'P103', startsAt: '2030-01-01' } };
    await invoke(c.assignRoom, {}, 400);
    await invoke(c.assignRoom, req, 404);
    db.sinhVien.findFirst = spy(async () => ({ maSV: 'SV1', gioiTinh: true }));
    await invoke(c.assignRoom, req, 404);
    const room = { maPhong: 'P103', soSinhVienHienTai: 0, soSinhVienToiDa: 4 };
    db.phong.findUnique = spy(async () => room);
    await invoke(c.assignRoom, req, 400);
    db.phong.findMany = spy(async () => [room]);
    db.militaryRoomAssignment.findFirst = spy(async () => ({ maPhong: 'P103' }));
    await invoke(c.assignRoom, req, 409);
    db.militaryRoomAssignment.findFirst = spy(async () => null);
    db.militaryRoomAssignment.findMany = spy(async () => [{ sinhVien: { gioiTinh: false } }]);
    await invoke(c.assignRoom, req, 409);
    db.militaryRoomAssignment.findMany = spy(async () => []); room.soSinhVienHienTai = 1;
    await invoke(c.assignRoom, req, 409);
    room.soSinhVienHienTai = 0;
    db.phong.updateMany = spy(async () => ({ count: 0 })); await invoke(c.assignRoom, req, 409);
    db.phong.updateMany = spy(async () => ({ count: 1 }));
    const result = await invoke(c.assignRoom, req, 201);
    assert.equal(result.data.maSinhVien, 'SV1'); assert.equal(result.data.maPhong, 'P103');
    db.militaryRoomAssignment.findFirst = spy(async () => ({ id: 'OLD', maPhong: 'P104', startsAt: new Date('2030-01-01'), endsAt: new Date('2030-01-11') }));
    await invoke(c.assignRoom, req, 201);
    assert.equal(db.militaryRoomAssignment.update.calls[0][0].data.status, 'ENDED');
});
test('ending military assignments refreshes occupancy and restores role', async () => {
    const { c, db, lifecycle } = setup();
    await invoke(c.endRoomAssignment, {}, 404);
    db.militaryRoomAssignment.findFirst = spy(async () => ({ id: 'A1', maPhong: 'P103', maSinhVien: 'SV1', endsAt: new Date(0) }));
    await invoke(c.endRoomAssignment, { params: { id: 'A1' } });
    assert.equal(db.militaryRoomAssignment.update.calls[0][0].data.status, 'ENDED');
    assert.deepEqual(lifecycle.refreshMilitaryRoomCounts.calls[0][1], ['P103']);
    assert.equal(lifecycle.restoreStudentRole.calls[0][1], 'SV1');
});
test('military handlers map dependency failures, unique conflicts and SIS errors to safe responses', async (t) => {
    t.mock.method(console, 'error', () => {});
    const { c, db } = setup();
    for (const model of Object.values(db)) if (typeof model === 'object') for (const method of Object.keys(model)) model[method] = rejects();
    db.$transaction = rejects();
    for (const [name, body] of [
        ['getOverview', {}], ['getMilitaryStudents', {}], ['getRooms', {}], ['getEquipment', {}], ['getMeetingRooms', {}],
        ['createEquipment', item], ['updateEquipment', item], ['issueEquipment', { maSinhVien: 'SV1', quantity: 1 }], ['returnEquipment', { quantity: 1 }],
        ['createMeetingRoom', meeting], ['updateMeetingRoom', meeting], ['createMeetingBooking', booking], ['cancelMeetingBooking', {}],
        ['assignRoom', { maSinhVien: 'SV1', maPhong: 'P103' }], ['endRoomAssignment', {}]
    ]) await invoke(c[name], { body }, 500);
});
