const test = require('node:test');
const assert = require('node:assert/strict');
const { createTicketController } = require('../src/controllers/ticketController');
const { syncTicketEquipment, equipmentTransaction } = require('../src/services/ticketEquipment');

const photo = { fileName: 'damage.png', mimeType: 'image/png', data: Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]).toString('base64') };
const setup = ({ military = false, condition = 'TOT' } = {}) => {
    const equipment = { maThietBi: 'equipment-1', maPhong: 'P101', tenThietBi: 'Quạt trần', soLuong: 2, trangThai: condition, trangThaiTruocBaoHong: null };
    const tickets = [];
    const room = { maPhong: 'P101', soPhong: '101' };
    const hydrate = (item) => item && ({ ...item, phong: { ...room, maToaNha: 'A1' }, thietBi: item.maThietBi ? { ...equipment } : null });
    const db = {
        militaryRoomAssignment: { findFirst: async () => military ? { phong: room } : null },
        hopDong: { findFirst: async () => ({ phong: military ? { maPhong: 'OTHER' } : room }) },
        thietBiPhong: {
            findFirst: async ({ where }) => where.maThietBi === equipment.maThietBi && where.maPhong === equipment.maPhong ? { ...equipment } : null,
            findUnique: async () => ({ ...equipment }),
            findMany: async ({ where }) => where.maPhong === equipment.maPhong ? [{ ...equipment }] : [],
            update: async ({ data }) => Object.assign(equipment, data)
        },
        maintenanceTicket: {
            create: async ({ data }) => {
                const ticket = { ...data, id: `ticket-${tickets.length + 1}`, status: 'PENDING', photos: data.photos.create };
                tickets.push(ticket);
                return hydrate(ticket);
            },
            findUnique: async ({ where }) => hydrate(tickets.find(({ id }) => id === where.id)),
            findMany: async ({ where }) => tickets.filter((item) => item.maThietBi === where.maThietBi && where.status.in.includes(item.status)),
            update: async ({ where, data }) => hydrate(Object.assign(tickets.find(({ id }) => id === where.id), data)),
            updateMany: async ({ where, data }) => {
                const item = tickets.find((ticket) => ticket.id === where.id && ticket.status === where.status && ticket.maSinhVien === where.maSinhVien);
                if (!item) return { count: 0 };
                Object.assign(item, data);
                return { count: 1 };
            }
        },
        $transaction: async (action, options) => {
            assert.equal(options.isolationLevel, 'Serializable');
            const snapshot = structuredClone({ equipment, tickets });
            try { return await action(db); } catch (error) {
                Object.assign(equipment, snapshot.equipment);
                tickets.splice(0, tickets.length, ...snapshot.tickets);
                throw error;
            }
        }
    };
    const controller = createTicketController({ db, now: () => new Date('2026-12-14T00:00:00Z') });
    const invoke = async (action, body = {}, id = 'ticket-1') => {
        const res = { statusCode: 200, status(code) { this.statusCode = code; return this; }, json(value) { this.body = value; return this; } };
        await controller[action]({ user: { id: 'user-1', maSV: 'SV1', role: 'STUDENT' }, params: { id }, body }, res);
        return res;
    };
    const create = (extra = {}) => invoke('create', {
        maThietBi: equipment.maThietBi, category: 'dien', title: 'Quạt không chạy', description: 'Quạt trần không hoạt động', photos: [photo], ...extra
    });
    return { db, equipment, tickets, invoke, create };
};

test('report links equipment in the current room and immediately marks it damaged', async () => {
    const { create, equipment, tickets } = setup();
    const res = await create();
    assert.equal(res.statusCode, 201);
    assert.equal(tickets[0].maThietBi, equipment.maThietBi);
    assert.equal(equipment.trangThai, 'HU_HONG');
    assert.equal(res.body.ticket.thietBi.trangThai, 'HU_HONG');
    assert.equal(equipment.trangThaiTruocBaoHong, 'TOT');
});

test('equipment from another room is rejected without creating a report or changing condition', async () => {
    const { create, tickets, equipment } = setup();
    const res = await create({ maThietBi: 'other-room-equipment' });
    assert.equal(res.statusCode, 400);
    assert.equal(tickets.length, 0);
    assert.equal(equipment.trangThai, 'TOT');
});

test('student equipment lookup and report use the current military room', async () => {
    const { create, invoke } = setup({ military: true });
    const lookup = await invoke('roomEquipment');
    assert.equal(lookup.body.phong.maPhong, 'P101');
    assert.equal(lookup.body.equipment[0].maThietBi, 'equipment-1');
    const report = await create();
    assert.equal(report.statusCode, 201);
    assert.equal(report.body.ticket.maPhong, 'P101');
});

test('unlisted incidents remain supported and do not change unrelated equipment', async () => {
    const { create, equipment } = setup();
    const res = await create({ maThietBi: null });
    assert.equal(res.statusCode, 201);
    assert.equal(res.body.ticket.maThietBi, null);
    assert.equal(equipment.trangThai, 'TOT');
});

test('scheduling, rework and student acceptance keep equipment in step with the report', async () => {
    const { create, invoke, tickets, equipment } = setup();
    await create();
    await invoke('approve', { priority: 'LOW' });
    const scheduled = await invoke('schedule', { appointmentAt: '2026-12-15T00:00:00Z' });
    assert.equal(scheduled.statusCode, 200);
    assert.equal(equipment.trangThai, 'DANG_BAO_TRI');
    tickets[0].status = 'WAITING_ACCEPTANCE';
    tickets[0].photos.push({ kind: 'COMPLETION' });
    const rework = await invoke('studentRequestRework', { inspected: true, reason: 'Quạt vẫn không chạy' });
    assert.equal(rework.statusCode, 200);
    assert.equal(equipment.trangThai, 'DANG_BAO_TRI');
    tickets[0].status = 'WAITING_ACCEPTANCE';
    const accepted = await invoke('studentAcceptCompletion', { inspected: true, rating: 5 });
    assert.equal(accepted.statusCode, 200);
    assert.equal(equipment.trangThai, 'TOT');
    assert.equal(equipment.trangThaiTruocBaoHong, null);
});

test('accepting one report never clears other open reports for the same equipment', async () => {
    const { create, invoke, tickets, equipment } = setup();
    await create();
    await create();
    tickets[0].status = 'WAITING_ACCEPTANCE';
    tickets[0].photos.push({ kind: 'COMPLETION' });
    await invoke('studentAcceptCompletion', { inspected: true, rating: 5 });
    assert.equal(equipment.trangThai, 'HU_HONG');
    await invoke('reject', { reason: 'Phiếu trùng với phiếu đã hoàn thành' }, 'ticket-2');
    assert.equal(equipment.trangThai, 'TOT');
});

test('rejecting the only report restores the previous manual equipment condition', async () => {
    for (const condition of ['TOT', 'HU_HONG', 'DANG_BAO_TRI']) {
        const { create, invoke, equipment } = setup({ condition });
        await create();
        const rejected = await invoke('reject', { reason: 'Thông tin sự cố chưa chính xác' });
        assert.equal(rejected.statusCode, 200);
        assert.equal(equipment.trangThai, condition);
    }
});

test('repairing reports take priority over pending reports on the same equipment', async () => {
    const { create, db, tickets, equipment } = setup();
    await create();
    await create();
    tickets[0].status = 'IN_PROGRESS';
    await syncTicketEquipment(db, equipment.maThietBi);
    assert.equal(equipment.trangThai, 'DANG_BAO_TRI');
});

test('serialization conflicts are retried, other database errors are not', async () => {
    let calls = 0;
    const db = { $transaction: async () => {
        calls += 1;
        if (calls < 3) throw Object.assign(new Error('conflict'), { code: 'P2034' });
        return 'saved';
    } };
    assert.equal(await equipmentTransaction(db, () => {}), 'saved');
    assert.equal(calls, 3);
    db.$transaction = async () => { throw new Error('offline'); };
    await assert.rejects(equipmentTransaction(db, () => {}), /offline/);
});
