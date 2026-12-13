const prisma = require('../config/prisma');
const { readCashBook, validAmount, serializeClosing } = require('../services/cashBook');

const createFinanceOperations = (db = prisma) => ({
    cashBook: async (req, res) => {
        try {
            const book = await db.$transaction((tx) => readCashBook(tx), { isolationLevel: 'Serializable' });
            const history = await db.cashClosing.findMany({ orderBy: { closedAt: 'desc' }, take: 30 });
            return res.json({ success: true, ...book, history: history.map(serializeClosing) });
        } catch (error) {
            console.error('[finance.cash-book]', error.code);
            return res.status(500).json({ success: false, message: 'Không thể tải sổ quỹ. Kiểm tra migration tài chính đã được áp dụng.' });
        }
    },
    closeCash: async (req, res) => {
        const { actualAmount, openingAmount, previousId } = req.body || {};
        const note = typeof req.body?.note === 'string' ? req.body.note.trim() : '';
        if (!validAmount(actualAmount) || !validAmount(openingAmount) || note.length < 5 || note.length > 1000) return res.status(400).json({ success: false, message: 'Nhập số tồn thực tế, tồn đầu và nội dung kiểm kê từ 5 đến 1000 ký tự.' });
        try {
            const closing = await db.$transaction(async (tx) => {
                const closedAt = new Date();
                const book = await readCashBook(tx, closedAt);
                if ((book.previous?.id || null) !== (previousId || null)) throw Object.assign(new Error('Sổ quỹ vừa được chốt. Hãy tải lại trước khi kiểm kê.'), { status: 409 });
                const opening = book.previous ? book.openingAmount : openingAmount;
                const expected = opening + book.collected - book.paidOut;
                const saved = await tx.cashClosing.create({ data: { openingAmount: BigInt(opening), collected: BigInt(book.collected), paidOut: BigInt(book.paidOut), expectedAmount: BigInt(expected), actualAmount: BigInt(actualAmount), difference: BigInt(actualAmount - expected), note, createdById: req.user.id, closedAt } });
                await tx.financialTransaction.updateMany({ where: { id: { in: book.movements.filter((row) => !row.legacy).map((row) => row.id) }, cashClosingId: null }, data: { cashClosingId: saved.id } });
                return saved;
            }, { isolationLevel: 'Serializable' });
            return res.status(201).json({ success: true, closing: serializeClosing(closing), message: 'Đã lưu biên bản kiểm kê và chốt quỹ tại thời điểm hiện tại.' });
        } catch (error) {
            return res.status(error.status || (error.code === 'P2034' ? 409 : 500)).json({ success: false, message: error.status ? error.message : 'Sổ quỹ có thay đổi hoặc không thể lưu. Hãy tải lại và kiểm kê lại.' });
        }
    },
    execute: async (req, res) => {
        const method = req.body?.method;
        const reference = typeof req.body?.reference === 'string' ? req.body.reference.trim() : '';
        if (!['CASH', 'BANK_TRANSFER'].includes(method) || reference.length < 3 || reference.length > 100) return res.status(400).json({ success: false, message: 'Chọn phương thức và nhập mã chứng từ chi từ 3 đến 100 ký tự.' });
        try {
            const transaction = await db.$transaction(async (tx) => {
                const row = await tx.financialTransaction.findUnique({ where: { id: req.params.id } });
                if (!row || (req.buildingScope != null && !req.buildingScope.includes(row.maToaNha))) throw Object.assign(new Error('Không tìm thấy đề nghị trong phạm vi truy cập.'), { status: 404 });
                if (!['REFUND', 'REPAIR_EXPENSE'].includes(row.transactionType) || !['REQUESTED', 'NEEDS_REVIEW'].includes(row.status) || row.executedAt) throw Object.assign(new Error('Khoản này đã được chi hoặc không còn chờ thực hiện.'), { status: 409 });
                if (row.createdById === req.user.id) throw Object.assign(new Error('Người lập đề nghị không được tự thực hiện chi trả.'), { status: 403 });
                if (row.status === 'NEEDS_REVIEW' && row.createdById) throw Object.assign(new Error('Khoản chi/hoàn cũ cần kế toán kiểm tra chứng từ trước; không ghi nhận chi trả lần nữa.'), { status: 409 });
                if (method === 'BANK_TRANSFER' && await tx.financialTransaction.count({ where: { OR: [{ bankReference: reference }, { executionReference: reference }] } })) throw Object.assign(new Error('Mã chuyển khoản đã được sử dụng. Hãy kiểm tra chứng từ.'), { status: 409 });
                return tx.financialTransaction.update({ where: { id: row.id, status: row.status, executedAt: null }, data: { method, executionReference: reference, bankReference: method === 'BANK_TRANSFER' ? reference : null, executedById: req.user.id, executedAt: new Date(), status: 'NEEDS_REVIEW' } });
            }, { isolationLevel: 'Serializable' });
            return res.json({ success: true, transaction, message: 'Đã ghi nhận chi trả; kế toán cần đối chiếu chứng từ.' });
        } catch (error) {
            return res.status(error.status || (['P2034', 'P2025'].includes(error.code) ? 409 : 500)).json({ success: false, message: error.status ? error.message : 'Không thể ghi nhận chi trả. Hãy tải lại để kiểm tra.' });
        }
    }
});

module.exports = { ...createFinanceOperations(), createFinanceOperations };
