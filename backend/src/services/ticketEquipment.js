const OPEN_TICKET_STATUSES = ['PENDING', 'APPROVED', 'SCHEDULED', 'IN_PROGRESS', 'WAITING_ACCEPTANCE'];
const REPAIR_STATUSES = new Set(['SCHEDULED', 'IN_PROGRESS', 'WAITING_ACCEPTANCE']);

// Preserve the manual condition while reports are open, including when a report is rejected.
const syncTicketEquipment = async (tx, maThietBi, repaired = false) => {
    const equipment = await tx.thietBiPhong.findUnique({ where: { maThietBi } });
    if (!equipment) return;
    const tickets = await tx.maintenanceTicket.findMany({
        where: { maThietBi, status: { in: OPEN_TICKET_STATUSES } }, select: { status: true }
    });
    const baseline = repaired ? 'TOT' : equipment.trangThaiTruocBaoHong || equipment.trangThai;
    await tx.thietBiPhong.update({
        where: { maThietBi },
        data: {
            trangThai: tickets.length
                ? (tickets.some(({ status }) => REPAIR_STATUSES.has(status)) ? 'DANG_BAO_TRI' : 'HU_HONG')
                : baseline,
            trangThaiTruocBaoHong: tickets.length ? baseline : null
        }
    });
};

const equipmentTransaction = async (db, action) => {
    for (let attempt = 0; ; attempt += 1) {
        try {
            return await db.$transaction(action, { isolationLevel: 'Serializable' });
        } catch (error) {
            if (error.code !== 'P2034' || attempt >= 2) throw error;
        }
    }
};

module.exports = { OPEN_TICKET_STATUSES, syncTicketEquipment, equipmentTransaction };
