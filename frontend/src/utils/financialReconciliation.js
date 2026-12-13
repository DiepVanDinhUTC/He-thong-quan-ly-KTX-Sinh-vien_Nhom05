export const reconciliationGroups = {
  REFUND: { title: 'Các khoản hoàn tiền đã xác minh', description: 'Khoản hoàn đã thực hiện và được kế toán đối chiếu.' },
  REQUESTED: { title: 'Đề nghị chi và hoàn tiền', description: 'Khoản chờ thủ quỹ thực hiện; chưa tính vào tổng thu chi.' },
  ALL: {
    title: 'Sổ giao dịch thu chi',
    description: 'Toàn bộ khoản thu và chi sửa chữa trong kỳ, gồm giao dịch đã xác minh và đang chờ đối chiếu. Chọn từng mục phía trên để xem riêng các khoản đã thu, đã chi hoặc cần xác minh.',
  },
  COLLECTION: {
    title: 'Các khoản thu đã xác minh',
    description: 'Tiền nội trú, điện nước và các khoản phí đã thu, đã đối chiếu trong kỳ. Không gồm giao dịch chờ xác minh.',
  },
  REPAIR_EXPENSE: {
    title: 'Các khoản chi sửa chữa đã xác minh',
    description: 'Chi phí thực tế đã ghi sổ cho phiếu sửa chữa CSVC, đã đối chiếu trong kỳ. Không gồm phiếu chưa ghi chi phí hoặc giao dịch chờ xác minh.',
  },
  NEEDS_REVIEW: {
    title: 'Các khoản thu, chi cần xác minh',
    description: 'Giao dịch thu hoặc chi chưa đối chiếu, chưa tính vào tổng đã thu và đã chi. Kiểm tra sao kê, biên lai và căn cứ trước khi xác minh.',
  },
};

export const reconciliationTransactions = (transactions, group) => transactions.filter((row) => {
  if (!['COLLECTION', 'REPAIR_EXPENSE', 'REFUND'].includes(row.transactionType)) return false;
  if (group === 'ALL') return true;
  if (group === 'REQUESTED') return row.status === 'REQUESTED' || (row.transactionType === 'REFUND' && row.status === 'NEEDS_REVIEW' && !row.executedAt && !row.createdById);
  return group === 'NEEDS_REVIEW'
    ? row.status === 'NEEDS_REVIEW'
    : row.transactionType === group && row.status === 'CONFIRMED';
});

export const reconciliationTotals = (transactions) => ({
  collected: reconciliationTransactions(transactions, 'COLLECTION').reduce((sum, row) => sum + Number(row.amount || 0), 0),
  repairCost: reconciliationTransactions(transactions, 'REPAIR_EXPENSE').reduce((sum, row) => sum + Number(row.amount || 0), 0),
  refunded: reconciliationTransactions(transactions, 'REFUND').reduce((sum, row) => sum + Number(row.amount || 0), 0),
  reviewCount: reconciliationTransactions(transactions, 'NEEDS_REVIEW').length,
});
