const { MILITARY_STAY_MS } = require('./militaryStay');
const DAY_MS = 86400000;
const VN_OFFSET_MS = 7 * 3600000;
const dayStart = (value) => new Date(Math.floor((+new Date(value) + VN_OFFSET_MS) / DAY_MS) * DAY_MS - VN_OFFSET_MS);

// A full-period meter reading cannot fairly allocate a room transfer or early departure.
function groupMilitaryPeriods(assignments) {
    const groups = new Map();
    const studentPeriods = new Map();
    for (const item of assignments) {
        if (new Date(item.endsAt) - new Date(item.startsAt) !== MILITARY_STAY_MS) continue;
        // Automatic and manual allocations can use different times on the same day.
        const start = dayStart(item.startsAt);
        const end = dayStart(item.endsAt);
        const key = `${item.maPhong}|${start.toISOString()}|${end.toISOString()}`;
        const studentKey = `${item.maSinhVien}|${start.toISOString()}|${end.toISOString()}`;
        studentPeriods.set(studentKey, (studentPeriods.get(studentKey) || 0) + 1);
        if (!groups.has(key)) groups.set(key, { maPhong: item.maPhong, startsAt: start, endsAt: end, recordableAt: end, phong: item.phong, assignments: [] });
        const group = groups.get(key);
        group.assignments.push(item);
        group.recordableAt = new Date(Math.max(+group.recordableAt, +new Date(item.endsAt)));
    }
    const all = [...groups.values()];
    return all.map((group) => ({ ...group, ambiguous: assignments.some((other) => other.maPhong === group.maPhong
        && dayStart(other.startsAt) < group.endsAt && dayStart(other.endsAt) > group.startsAt
        && (+dayStart(other.startsAt) !== +group.startsAt || +dayStart(other.endsAt) !== +group.endsAt)) || group.assignments.some((item) =>
        (item.status === 'ENDED' && !item.endedAt)
        || (item.endedAt && new Date(item.endedAt) < new Date(item.endsAt))
        || studentPeriods.get(`${item.maSinhVien}|${group.startsAt.toISOString()}|${group.endsAt.toISOString()}`) > 1
    ) }));
}

function splitAmount(total, count, index) {
    return Math.floor(total / count) + (index < total % count ? 1 : 0);
}

module.exports = { groupMilitaryPeriods, splitAmount };
