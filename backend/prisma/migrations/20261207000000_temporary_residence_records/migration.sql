-- Store temporary-residence workflow separately from KTX occupancy status.
BEGIN;

DO $$
BEGIN
    IF NOT EXISTS (
        SELECT 1 FROM information_schema.columns
        WHERE table_schema = 'public' AND table_name = 'SINH_VIEN'
            AND column_name = 'trangThaiNoiTru'
    ) THEN
        ALTER TABLE public."SINH_VIEN"
            ADD COLUMN "trangThaiNoiTru" VARCHAR(50) NOT NULL DEFAULT 'Chưa đăng ký';

        UPDATE public."SINH_VIEN" AS student
        SET "trangThaiNoiTru" = 'Đang lưu trú'
        WHERE EXISTS (
            SELECT 1 FROM public."HopDong" AS contract
            WHERE contract."maSinhVien" = student."maSV"
                AND contract."trangThai" = 'ACTIVE'
        );
    END IF;
END $$;

CREATE TABLE IF NOT EXISTS "DANG_KY_TAM_TRU" (
    "maDangKyTamTru" VARCHAR(36) NOT NULL,
    "maHopDong" TEXT NOT NULL,
    "trangThai" VARCHAR(50) NOT NULL DEFAULT 'Chưa đăng ký',
    "ngayTao" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "ngayCapNhat" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "DANG_KY_TAM_TRU_pkey" PRIMARY KEY ("maDangKyTamTru"),
    CONSTRAINT "DANG_KY_TAM_TRU_maHopDong_key" UNIQUE ("maHopDong"),
    CONSTRAINT "DANG_KY_TAM_TRU_maHopDong_fkey"
        FOREIGN KEY ("maHopDong") REFERENCES public."HopDong"("maHopDong")
        ON DELETE NO ACTION ON UPDATE NO ACTION
);

CREATE UNIQUE INDEX IF NOT EXISTS "DANG_KY_TAM_TRU_maHopDong_key"
    ON "DANG_KY_TAM_TRU"("maHopDong");
CREATE INDEX IF NOT EXISTS "DANG_KY_TAM_TRU_trangThai_ngayCapNhat_idx"
    ON "DANG_KY_TAM_TRU"("trangThai", "ngayCapNhat");

-- Preserve workflow states written by the previous implementation, if any.
WITH eligible_legacy AS (
    SELECT
        student."maSV",
        contract."maHopDong",
        student."trangThaiNoiTru" AS "trangThai",
        ROW_NUMBER() OVER (
            PARTITION BY student."maSV"
            ORDER BY contract."ngayTao" DESC, contract."maHopDong" DESC
        ) AS contract_rank
    FROM public."SINH_VIEN" AS student
    JOIN public."HopDong" AS contract
        ON contract."maSinhVien" = student."maSV"
    CROSS JOIN LATERAL (
        SELECT COALESCE(SUM(invoice."soTien"), 0) AS paid_total
        FROM public."HoaDon" AS invoice
        WHERE invoice."maHopDong" = contract."maHopDong"
    ) AS payment
    WHERE contract."trangThai" = 'ACTIVE'
        AND student."trangThaiNoiTru" IN (
            'Chưa đăng ký', 'Đang chờ xử lý', 'Đã đăng ký thành công', 'Cần bổ sung hồ sơ'
        )
        AND payment.paid_total >= contract."tongTien"
)
INSERT INTO public."DANG_KY_TAM_TRU" (
    "maDangKyTamTru", "maHopDong", "trangThai", "ngayTao", "ngayCapNhat"
)
SELECT
    md5(eligible."maHopDong" || clock_timestamp()::text),
    eligible."maHopDong",
    eligible."trangThai",
    CURRENT_TIMESTAMP,
    CURRENT_TIMESTAMP
FROM eligible_legacy AS eligible
WHERE eligible.contract_rank = 1
ON CONFLICT ("maHopDong") DO NOTHING;

-- Restore the former shared column to KTX occupancy values only.
UPDATE public."SINH_VIEN" AS student
SET "trangThaiNoiTru" = CASE
    WHEN EXISTS (
        SELECT 1 FROM public."HopDong" AS contract
        WHERE contract."maSinhVien" = student."maSV" AND contract."trangThai" = 'ACTIVE'
    ) THEN 'DANG_O'
    WHEN EXISTS (
        SELECT 1 FROM public."HopDong" AS contract
        WHERE contract."maSinhVien" = student."maSV" AND contract."trangThai" = 'PENDING_PAYMENT'
    ) THEN 'CHO_THANH_TOAN'
    WHEN EXISTS (
        SELECT 1 FROM public."DangKyKTX" AS application
        WHERE application."maSinhVien" = student."maSV" AND application."trangThai" = 'PENDING'
    ) THEN 'CHO_DUYET'
    ELSE 'CHUA_DANG_KY'
END
WHERE student."trangThaiNoiTru" IN (
    'Chưa đăng ký', 'Đang chờ xử lý', 'Đã đăng ký thành công', 'Cần bổ sung hồ sơ'
);

COMMIT;
