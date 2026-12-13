-- Existing reports lack a verified rule and decision. Do not invent sanctions for them.
BEGIN;
ALTER TABLE "SECURITY_VIOLATION"
 ADD COLUMN "status" VARCHAR(20) NOT NULL DEFAULT 'PENDING',
 ADD COLUMN "occurrence" INTEGER,
 ADD COLUMN "sanction" VARCHAR(30),
 ADD COLUMN "decisionText" VARCHAR(2000),
 ADD COLUMN "reviewedById" TEXT,
 ADD COLUMN "reviewedAt" TIMESTAMP(3),
 ADD COLUMN "banFrom" TIMESTAMP(3),
 ADD COLUMN "banUntil" TIMESTAMP(3),
 ADD COLUMN "requiresManualReview" BOOLEAN NOT NULL DEFAULT false;
UPDATE "SECURITY_VIOLATION" SET "status" = 'LEGACY_REVIEW';
CREATE INDEX "SECURITY_VIOLATION_maSinhVien_category_status_idx" ON "SECURITY_VIOLATION"("maSinhVien", "category", "status");
ALTER TABLE "SECURITY_VIOLATION" ADD CONSTRAINT "SECURITY_VIOLATION_decision_check" CHECK (
 "status" IN ('PENDING', 'LEGACY_REVIEW', 'CONFIRMED', 'REJECTED') AND
 ("status" NOT IN ('CONFIRMED', 'REJECTED') OR ("reviewedById" IS NOT NULL AND "reviewedAt" IS NOT NULL AND "decisionText" IS NOT NULL)) AND
 ("status" <> 'CONFIRMED' OR ("sanction" IS NOT NULL AND "occurrence" IS NOT NULL AND "sanction" IN ('REPRIMAND', 'WARNING', 'NO_NEXT_TERM', 'TERMINATION') AND "occurrence" > 0)) AND
 ("sanction" NOT IN ('NO_NEXT_TERM', 'TERMINATION') OR ("banFrom" IS NOT NULL AND "banUntil" IS NOT NULL AND "banUntil" > "banFrom"))
);
COMMIT;
