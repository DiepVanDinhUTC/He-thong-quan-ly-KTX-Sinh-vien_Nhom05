const express = require('express');
const router = express.Router();
const paymentController = require('../../../controllers/paymentController');
const finance = require('../../../controllers/financeOperationsController');
const militaryBilling = require('../../../controllers/militaryBillingController');
const { protect } = require('../../../middleware/authMiddleware');
const { requirePermission, restrictTo, restrictBuildingAccess } = require('../../../middleware/rbacMiddleware');
const ROLES = require('../../../config/roles');

router.get('/mine', protect, restrictTo(ROLES.STUDENT, ROLES.MILITARY_STUDENT), paymentController.getMyPayments);
router.get('/monthly-invoices', protect, requirePermission('billing:read'), restrictBuildingAccess, paymentController.getMonthlyInvoices);
router.get('/contract-invoices', protect, requirePermission('billing:read'), restrictBuildingAccess, paymentController.getContractInvoices);
router.get('/ledger', protect, requirePermission('billing:read'), restrictBuildingAccess, paymentController.listFinancialTransactions);
router.get('/repair-tickets', protect, requirePermission('billing:read'), restrictBuildingAccess, paymentController.getRepairTickets);
router.post('/monthly-invoices/generate', protect, requirePermission('billing:generate'), restrictBuildingAccess, paymentController.generateMonthlyInvoices);
router.post('/military-invoices/generate', protect, requirePermission('billing:generate'), restrictBuildingAccess, militaryBilling.generate);
router.post('/monthly-invoices/:invoiceId/collect', protect, requirePermission('billing:collect'), restrictBuildingAccess, paymentController.collectMonthlyInvoice);
router.post('/monthly-invoices/:invoiceId/refunds', protect, requirePermission('billing:request'), restrictBuildingAccess, paymentController.refundMonthlyInvoice);
router.post('/repair-expenses', protect, requirePermission('billing:request'), restrictBuildingAccess, paymentController.recordRepairExpense);
router.patch('/ledger/:id/review', protect, requirePermission('billing:review'), restrictBuildingAccess, paymentController.reviewFinancialTransaction);

router.get('/cash-book', protect, requirePermission('billing:read'), finance.cashBook);
router.post('/cash-closings', protect, requirePermission('billing:cash-close'), finance.closeCash);
router.post('/ledger/:id/execute', protect, requirePermission('billing:execute'), restrictBuildingAccess, finance.execute);

// Route: POST /api/v1/payments/:maHopDong/pay
router.post(
    '/:maHopDong/pay', 
    protect, 
    requirePermission('billing:collect'),
    restrictBuildingAccess,
    paymentController.processPayment
);
router.post(
    '/vnpay/create',
    protect,
    restrictTo(ROLES.STUDENT, ROLES.MILITARY_STUDENT),
    paymentController.createVnpayPayment
);

module.exports = router;
