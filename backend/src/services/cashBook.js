const MAX_AMOUNT = 9_000_000_000_000;
const validAmount = (value) => typeof value === 'number' && Number.isSafeInteger(value) && value >= 0 && value <= MAX_AMOUNT;
const serializeClosing = (row) => row && Object.fromEntries(Object.entries(row).map(([key, value]) => [key, typeof value === 'bigint' ? Number(value) : value]));

// Cash moves at execution time, even when accounting verification is still pending.
const cashMovement = (row) => {
    if (!['CASH', 'COUNTER'].includes(row.method) || row.status === 'REQUESTED') return null;
    if (!['COLLECTION', 'REFUND', 'REPAIR_EXPENSE'].includes(row.transactionType)) return null;
    if (row.status !== 'CONFIRMED' && !row.executedAt && row.transactionType !== 'COLLECTION') return null;
    return { ...row, occurredAt: row.executedAt || row.createdAt, signedAmount: (row.transactionType === 'COLLECTION' ? 1 : -1) * Number(row.amount) };
};

const readCashBook = async (db, at = new Date()) => {
    const previous = await db.cashClosing.findFirst({ orderBy: { closedAt: 'desc' } });
    const since = previous?.closedAt || new Date(0);
    const [entries, receipts] = await Promise.all([
        db.financialTransaction.findMany({ where: { method: { in: ['CASH', 'COUNTER'] } } }),
        db.hoaDon.findMany({ where: { phuongThuc: { in: ['CASH', 'COUNTER'] }, ngayThanhToan: { gt: since, lte: at } } })
    ]);
    const recorded = new Set(entries.filter((row) => row.transactionType === 'COLLECTION' && row.invoiceType === 'CONTRACT').map((row) => row.invoiceId));
    const legacy = receipts.filter((row) => !recorded.has(row.maHopDong)).map((row) => ({ id: `legacy-${row.maHoaDon}`, legacy: true, invoiceId: row.maHopDong, amount: row.soTien, method: 'CASH', transactionType: 'COLLECTION', status: 'CONFIRMED', createdAt: row.ngayThanhToan }));
    // Closing membership prevents late commits or later verification from losing/recounting cash.
    const movements = [...entries.filter((row) => !row.cashClosingId), ...legacy].map(cashMovement).filter(Boolean);
    const collected = movements.filter((row) => row.signedAmount > 0).reduce((sum, row) => sum + row.signedAmount, 0);
    const paidOut = -movements.filter((row) => row.signedAmount < 0).reduce((sum, row) => sum + row.signedAmount, 0);
    const openingAmount = Number(previous?.actualAmount || 0);
    return { previous: serializeClosing(previous), openingAmount, collected, paidOut, expectedAmount: openingAmount + collected - paidOut, movements };
};

module.exports = { readCashBook, cashMovement, validAmount, serializeClosing };
