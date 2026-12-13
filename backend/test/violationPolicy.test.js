const test = require('node:test');
const assert = require('node:assert/strict');
const { RULES, recommendation, assertRenewalEligible } = require('../src/services/violationPolicy');
const { decideViolation } = require('../src/services/violationDecision');

const expected = [
    ['TERMINATION', null], ['TERMINATION', null], ['WARNING', 'TERMINATION'], ['TERMINATION', null],
    ['WARNING', 'NO_NEXT_TERM'], ['WARNING', 'NO_NEXT_TERM'], [null, null], ['REPRIMAND', 'NO_NEXT_TERM'],
    ['REPRIMAND', 'WARNING'], ['REPRIMAND', 'TERMINATION'], ['REPRIMAND', 'NO_NEXT_TERM']
];
test('all 11 rows match both columns of the QD2506 appendix', () => {
    assert.equal(RULES.length, 11);
    RULES.forEach((rule, index) => {
        for (const occurrence of [1, 2]) {
            const result = recommendation(rule.code, occurrence);
            assert.equal(result.sanction, expected[index][occurrence - 1]);
            assert.equal(result.manual, expected[index][occurrence - 1] === null);
        }
        assert.equal(recommendation(rule.code, 3).manual, true);
    });
    assert.equal(recommendation('NOISE', 1).manual, true);
});

const fixture = (options = {}) => {
    const record = { id: 'V1', maSinhVien: 'SV1', category: 'DAMAGE', status: 'PENDING', occurredAt: new Date('2026-01-01'), createdAt: new Date('2026-01-02'), ...options.record };
    let saved;
    const tx = {
        securityViolation: {
            findUnique: async () => saved || record,
            findFirst: async ({ where }) => { assert.equal(where.maSinhVien, 'SV1'); assert.equal(where.category, record.category); return options.earlier ? { id: 'earlier' } : null; },
            count: async ({ where }) => { assert.deepEqual(where, { maSinhVien: 'SV1', category: record.category, status: 'CONFIRMED' }); return options.count || 0; },
            updateMany: async ({ where, data }) => { assert.equal(where.status, record.status); saved = { ...record, ...data }; return { count: options.conflict ? 0 : 1 }; }
        },
        hopDong: { findMany: async () => [{ maHopDong: 'HD1', maPhong: 'P1', ngayKetThuc: '2099-01-01' }], update: async (args) => { tx.cancelledContract = args; } },
        militaryRoomAssignment: { findMany: async () => [{ id: 'QS1', maPhong: 'P1', endsAt: '2099-01-01' }], update: async (args) => { tx.endedMilitary = args; } },
        studentServiceRegistration: { updateMany: async () => ({ count: 1 }) },
        phong: { findUnique: async () => ({ maPhong: 'P1', soSinhVienToiDa: 4, hopDongs: [], militaryRoomAssignments: [] }), update: async (args) => { tx.updatedRoom = args; } }
    };
    return { tx, decide: (body = {}) => decideViolation(tx, 'V1', 'chair', { status: 'CONFIRMED', decisionText: 'Đã xác minh sự việc và đối chiếu chứng cứ.', ...body }) };
};

test('first damage is reprimand; second damage is warning and never a renewal ban', async () => {
    for (const count of [0, 1]) {
        const result = await fixture({ count }).decide();
        assert.equal(result.occurrence, count + 1);
        assert.equal(result.sanction, count === 0 ? 'REPRIMAND' : 'WARNING');
        assert.equal(result.banFrom, undefined);
        assert.match(result.decisionText, /khắc phục hậu quả/);
        assert.match(result.decisionText, /nguyên giá tài sản/i);
        assert.equal(result.reviewedById, 'chair');
    }
});
test('guest recurrence requires a bounded next term and does not cancel the current stay', async () => {
    const f = fixture({ record: { category: 'GUEST_POLICY' }, count: 1 });
    await assert.rejects(f.decide(), { status: 400 });
    await assert.rejects(f.decide({ banFrom: '2099-02-01', banUntil: '2099-01-01' }), { status: 400 });
    const result = await f.decide({ banFrom: '2099-01-01', banUntil: '2099-06-01' });
    assert.equal(result.sanction, 'NO_NEXT_TERM');
    assert.equal(f.tx.cancelledContract, undefined);
});
test('cannot override fixed sanctions, confirm out of order, or process a decision twice', async () => {
    await assert.rejects(fixture().decide({ sanction: 'TERMINATION' }), { status: 400 });
    await assert.rejects(fixture({ earlier: true }).decide(), { status: 409 });
    await assert.rejects(fixture({ record: { status: 'CONFIRMED' } }).decide(), { status: 409 });
    await assert.rejects(fixture({ conflict: true }).decide(), { status: 409 });
});
test('rejected and legacy reports have no sanction; legacy requires reclassification before confirming', async () => {
    const result = await fixture({ earlier: true }).decide({ status: 'REJECTED' });
    assert.equal(result.sanction, undefined);
    assert.equal(result.occurrence, undefined);
    await assert.rejects(fixture({ record: { status: 'LEGACY_REVIEW' } }).decide(), { status: 409 });
});
test('discretionary, third and late reports require an explicit leadership decision', async () => {
    for (const options of [{ record: { category: 'STAFF_DISRESPECT' } }, { count: 2 }, { record: { requiresManualReview: true } }]) {
        const f = fixture(options);
        await assert.rejects(f.decide(), { status: 400 });
        assert.equal((await f.decide({ sanction: 'WARNING' })).sanction, 'WARNING');
    }
    await assert.rejects(fixture({ record: { category: 'STAFF_DISRESPECT' } }).decide({ sanction: 'REPRIMAND' }), { status: 400 });
});
test('termination cancels contracts and military placements, cancels pending services and recounts occupancy', async () => {
    const f = fixture({ record: { category: 'THEFT' } });
    const result = await f.decide();
    assert.equal(result.sanction, 'TERMINATION');
    assert.equal(f.tx.cancelledContract.data.trangThai, 'CANCELLED');
    assert.equal(f.tx.endedMilitary.data.status, 'ENDED');
    assert.equal(f.tx.updatedRoom.data.soSinhVienHienTai, 0);
    assert.equal(result.banUntil.toISOString(), '2099-01-01T00:00:00.000Z');
    assert.match(result.decisionText, /Chuyển cơ quan/);
});
test('eligibility uses confirmed restrictive decisions overlapping the intended contract, excluding expired/future non-overlaps', async () => {
    const records = [
        { status: 'CONFIRMED', sanction: 'NO_NEXT_TERM', banFrom: new Date('2099-01-01'), banUntil: new Date('2099-06-01') },
        { status: 'PENDING', sanction: 'TERMINATION', banFrom: new Date('2098-01-01'), banUntil: new Date('2100-01-01') },
        { status: 'CONFIRMED', sanction: 'WARNING', banFrom: new Date('2098-01-01'), banUntil: new Date('2100-01-01') }
    ];
    const tx = { securityViolation: { findFirst: async ({ where }) => records.find((r) => r.status === where.status && where.sanction.in.includes(r.sanction) && r.banFrom < where.banFrom.lt && r.banUntil > where.banUntil.gt) } };
    await assertRenewalEligible(tx, 'SV1', new Date('2098-01-01'), new Date('2099-01-01'));
    await assert.rejects(assertRenewalEligible(tx, 'SV1', new Date('2099-03-01'), new Date('2099-07-01')), { status: 409 });
    await assertRenewalEligible(tx, 'SV1', new Date('2099-06-01'), new Date('2100-01-01'));
});

test('missing decision columns return an actionable service error without bypassing eligibility', async () => {
    const missing = Object.assign(new Error('Missing status column'), {
        code: 'P2022', meta: { modelName: 'SecurityViolation', column: 't1.status' }
    });
    const tx = { securityViolation: { findFirst: async () => { throw missing; } } };
    await assert.rejects(assertRenewalEligible(tx, 'SV1'), (error) => {
        assert.equal(error.status, 503);
        assert.match(error.message, /liên hệ bộ phận quản lý KTX/);
        assert.equal(error.cause, missing);
        return true;
    });
    const unavailable = new Error('Database unavailable');
    tx.securityViolation.findFirst = async () => { throw unavailable; };
    await assert.rejects(assertRenewalEligible(tx, 'SV1'), (error) => error === unavailable);
});
