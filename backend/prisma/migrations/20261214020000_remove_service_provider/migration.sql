BEGIN;

-- Retire provider credentials and detach optional references without deleting
-- student requests, payments or employee records.
CREATE TEMP TABLE retired_service_accounts ON COMMIT DROP AS
SELECT id FROM "USER_ACCOUNT" WHERE role = 'SERVICE_PROVIDER';

DELETE FROM "PASSWORD_RESET_TOKEN" WHERE "userId" IN (SELECT id FROM retired_service_accounts);
DELETE FROM "USER_BUILDING_ACCESS" WHERE "userId" IN (SELECT id FROM retired_service_accounts);
UPDATE "NHAN_VIEN" SET "userId" = NULL WHERE "userId" IN (SELECT id FROM retired_service_accounts);
UPDATE "SINH_VIEN" SET "userId" = NULL WHERE "userId" IN (SELECT id FROM retired_service_accounts);
UPDATE "STUDENT_SERVICE_REGISTRATION" SET "updatedById" = NULL WHERE "updatedById" IN (SELECT id FROM retired_service_accounts);
UPDATE "FINANCIAL_TRANSACTION" SET "createdById" = NULL WHERE "createdById" IN (SELECT id FROM retired_service_accounts);
UPDATE "FINANCIAL_TRANSACTION" SET "reviewedById" = NULL WHERE "reviewedById" IN (SELECT id FROM retired_service_accounts);
UPDATE "UTILITY_METER_READING" SET "updatedById" = NULL WHERE "updatedById" IN (SELECT id FROM retired_service_accounts);

-- Required audit references deliberately prevent deletion and roll back this
-- transaction if a provider account was used outside its supported functions.
DELETE FROM "USER_ACCOUNT" WHERE id IN (SELECT id FROM retired_service_accounts);
ALTER TABLE "MAINTENANCE_TICKET" DROP COLUMN IF EXISTS "assignedProviderId";

COMMIT;
