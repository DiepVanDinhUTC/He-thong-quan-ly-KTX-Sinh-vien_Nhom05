/* Test bills for November 2026. Preview by default; pass --apply to insert. */
require('dotenv').config({ quiet: true });
const { PrismaClient } = require('@prisma/client');
const { randomUUID } = require('crypto');

const prisma = new PrismaClient();
const periodStart = new Date('2026-11-01T00:00:00.000Z');
const periodEnd = new Date('2026-12-01T00:00:00.000Z');
const marker = 'Dữ liệu giả lập kiểm thử tháng 11/2026, không phải chỉ số thực tế.';
const rates = { ELECTRICITY: 3000, WATER: 12000 };

async function main() {
    const apply = process.argv.includes('--apply');
    const result = await prisma.$transaction(async (tx) => {
        const actor = await tx.user.findFirst({ where: { role: 'ADMIN', isActive: true }, orderBy: { username: 'asc' }, select: { id: true } });
        if (!actor) throw new Error('Không tìm thấy ADMIN đang hoạt động.');
        const contracts = await tx.hopDong.findMany({
            where: {
                trangThai: 'ACTIVE', ngayBatDau: { lt: periodEnd }, ngayKetThuc: { gte: periodStart },
                sinhVien: { is: {
                    laHocVienQuanSu: false, role: { not: 'MILITARY_STUDENT' },
                    OR: [{ user: { is: null } }, { user: { is: { role: { not: 'MILITARY_STUDENT' } } } }]
                } }
            },
            select: { maHopDong: true, maSinhVien: true, maPhong: true },
            orderBy: [{ maPhong: 'asc' }, { maSinhVien: 'asc' }]
        });
        const rooms = new Map();
        for (const contract of contracts) {
            if (!rooms.has(contract.maPhong)) rooms.set(contract.maPhong, []);
            rooms.get(contract.maPhong).push(contract);
        }
        const [history, existing] = await Promise.all([
            tx.utilityMeterReading.findMany({ where: { maPhong: { in: [...rooms.keys()] } }, orderBy: { periodStart: 'asc' } }),
            tx.monthlyInvoice.findMany({ where: { periodStart, billingKey: 'MONTHLY', maHopDong: { in: contracts.map((c) => c.maHopDong) } }, select: { maHopDong: true } })
        ]);
        const existingIds = new Set(existing.map((invoice) => invoice.maHopDong));
        const readings = [], invoices = [], items = [];
        for (const [maPhong, residents] of rooms) {
            const amounts = {};
            const hash = [...maPhong].reduce((value, char) => (value * 31 + char.charCodeAt(0)) % 10000, 0);
            for (const utilityType of Object.keys(rates)) {
                const meterHistory = history.filter((row) => row.maPhong === maPhong && row.utilityType === utilityType);
                let reading = meterHistory.find((row) => row.periodStart.getTime() === periodStart.getTime());
                if (!reading) {
                    const previous = meterHistory.filter((row) => row.periodStart < periodStart).at(-1);
                    const next = meterHistory.find((row) => row.periodStart > periodStart);
                    const usage = utilityType === 'ELECTRICITY' ? 60 + hash % 121 : 5 + hash % 16;
                    const previousReading = previous?.currentReading ?? Math.max(0, (next?.previousReading ?? usage) - usage);
                    const currentReading = next?.previousReading ?? previousReading + usage;
                    if (currentReading < previousReading) throw new Error(`Lịch sử công tơ ${maPhong}/${utilityType} không nhất quán.`);
                    reading = { maPhong, utilityType, periodStart, previousReading, currentReading, memo: marker, recordedById: actor.id };
                    readings.push(reading);
                }
                const total = (reading.currentReading - reading.previousReading) * rates[utilityType];
                if (!Number.isSafeInteger(total) || total < 0 || total > 2147483647) throw new Error(`Số tiền không hợp lệ: ${maPhong}.`);
                amounts[utilityType] = { total, reading };
            }
            for (let index = 0; index < residents.length; index += 1) {
                const contract = residents[index];
                if (existingIds.has(contract.maHopDong)) continue;
                const id = randomUUID();
                let totalAmount = 0;
                for (const [type, { total, reading }] of Object.entries(amounts)) {
                    const amount = Math.floor(total / residents.length) + (index < total % residents.length ? 1 : 0);
                    totalAmount += amount;
                    items.push({ invoiceId: id, type, amount, assessedById: actor.id,
                        description: `${marker} ${type === 'ELECTRICITY' ? 'Điện' : 'Nước'} phòng ${maPhong}; chỉ số ${reading.previousReading} → ${reading.currentReading}; đơn giá ${rates[type]} đ; chia ${residents.length} người.` });
                }
                invoices.push({ id, maSinhVien: contract.maSinhVien, maHopDong: contract.maHopDong, periodStart, billingKey: 'MONTHLY', status: 'UNPAID', totalAmount });
            }
        }
        if (apply) {
            if (readings.length) await tx.utilityMeterReading.createMany({ data: readings });
            if (invoices.length) await tx.monthlyInvoice.createMany({ data: invoices });
            if (items.length) await tx.monthlyInvoiceItem.createMany({ data: items });
        }
        return { mode: apply ? 'apply' : 'preview', period: '2026-11', eligibleStudents: new Set(contracts.map((c) => c.maSinhVien)).size,
            rooms: rooms.size, existingInvoicesPreserved: existing.length, newReadings: readings.length,
            newInvoices: invoices.length, newItems: items.length, totalAmount: invoices.reduce((sum, invoice) => sum + invoice.totalAmount, 0), rates };
    }, { isolationLevel: 'Serializable', timeout: 120000, maxWait: 10000 });
    console.log(JSON.stringify(result, null, 2));
}

main().catch((error) => { console.error(error.message); process.exitCode = 1; }).finally(() => prisma.$disconnect());
