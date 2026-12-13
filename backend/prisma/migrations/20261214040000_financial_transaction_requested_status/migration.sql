-- Payment requests are recorded before the cashier executes the payment.
-- Keep the existing statuses and allow the initial REQUESTED state.
BEGIN;

ALTER TABLE "FINANCIAL_TRANSACTION"
    DROP CONSTRAINT IF EXISTS "FINANCIAL_TRANSACTION_status_check";

ALTER TABLE "FINANCIAL_TRANSACTION"
    ADD CONSTRAINT "FINANCIAL_TRANSACTION_status_check"
    CHECK ("status" IN ('REQUESTED', 'NEEDS_REVIEW', 'CONFIRMED'));

COMMIT;
