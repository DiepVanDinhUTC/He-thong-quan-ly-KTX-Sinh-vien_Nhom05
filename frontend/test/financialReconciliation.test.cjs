const { test } = require('node:test');
const assert = require('node:assert/strict');

const loadHelpers = () => import('../src/utils/financialReconciliation.js');
const entries = [
  { id: 'contract', transactionType: 'COLLECTION', status: 'CONFIRMED', amount: 3000000 },
  { id: 'utilities', transactionType: 'COLLECTION', status: 'CONFIRMED', amount: '250000' },
  { id: 'repair', transactionType: 'REPAIR_EXPENSE', status: 'CONFIRMED', amount: 400000 },
  { id: 'pending-collection', transactionType: 'COLLECTION', status: 'NEEDS_REVIEW', amount: 500000 },
  { id: 'pending-expense', transactionType: 'REPAIR_EXPENSE', status: 'NEEDS_REVIEW', amount: 200000 },
  { id: 'refund', transactionType: 'REFUND', status: 'CONFIRMED', amount: 100000 },
  { id: 'pending-refund', transactionType: 'REFUND', status: 'NEEDS_REVIEW', amount: 100000 },
];

test('confirmed totals include refunds and exclude pending transactions', async () => {
  const { reconciliationTotals, reconciliationTransactions } = await loadHelpers();
  assert.deepEqual(reconciliationTotals(entries), { collected: 3250000, repairCost: 400000, refunded: 100000, reviewCount: 3 });
  assert.deepEqual(reconciliationTransactions(entries, 'COLLECTION').map(({ id }) => id), ['contract', 'utilities']);
  assert.deepEqual(reconciliationTransactions(entries, 'REPAIR_EXPENSE').map(({ id }) => id), ['repair']);
  assert.deepEqual(reconciliationTransactions(entries, 'NEEDS_REVIEW').map(({ id }) => id), ['pending-collection', 'pending-expense', 'pending-refund']);
});

test('verification moves income and expenses into their own confirmed categories', async () => {
  const { reconciliationTotals, reconciliationTransactions } = await loadHelpers();
  const verified = entries.map((row) => row.id.startsWith('pending-') && row.transactionType !== 'REFUND' ? { ...row, status: 'CONFIRMED' } : row);
  assert.deepEqual(reconciliationTotals(verified), { collected: 3750000, repairCost: 600000, refunded: 100000, reviewCount: 1 });
  assert.equal(reconciliationTransactions(verified, 'NEEDS_REVIEW')[0].id, 'pending-refund');
  assert.equal(entries[3].status, 'NEEDS_REVIEW');
});

test('merged ledger includes confirmed and pending income and expenses in source order', async () => {
  const { reconciliationTransactions, reconciliationTotals } = await loadHelpers();
  const ledger = reconciliationTransactions(entries, 'ALL');
  assert.deepEqual(ledger.map(({ id }) => id), entries.map(({ id }) => id));
  assert.deepEqual(reconciliationTotals(ledger), reconciliationTotals(entries));
});

test('empty periods produce empty lists and zero totals', async () => {
  const { reconciliationTotals, reconciliationTransactions } = await loadHelpers();
  assert.deepEqual(reconciliationTotals([]), { collected: 0, repairCost: 0, refunded: 0, reviewCount: 0 });
  for (const group of ['ALL', 'COLLECTION', 'REPAIR_EXPENSE', 'NEEDS_REVIEW']) {
    assert.deepEqual(reconciliationTransactions([], group), []);
  }
});

test('requested payments remain outside confirmed totals and automatic refunds are actionable', async () => {
  const { reconciliationTotals, reconciliationTransactions } = await loadHelpers();
  const requested = [
    { id: 'request', transactionType: 'REFUND', amount: 300, status: 'REQUESTED', createdById: 'accountant' },
    { id: 'automatic', transactionType: 'REFUND', amount: 400, status: 'NEEDS_REVIEW' },
    { id: 'legacy', transactionType: 'REFUND', amount: 200, status: 'NEEDS_REVIEW', createdById: 'old-cashier' }
  ];
  assert.deepEqual(reconciliationTransactions(requested, 'REQUESTED').map((row) => row.id), ['request', 'automatic']);
  assert.equal(reconciliationTotals(requested).refunded, 0);
  assert.equal(reconciliationTransactions(requested, 'ALL').length, 3);
});
