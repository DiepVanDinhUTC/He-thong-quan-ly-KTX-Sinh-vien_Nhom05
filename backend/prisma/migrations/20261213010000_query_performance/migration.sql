CREATE INDEX IF NOT EXISTS "HopDong_maPhong_trangThai_idx" ON "HopDong" ("maPhong", "trangThai");
CREATE INDEX IF NOT EXISTS "HopDong_maSinhVien_trangThai_ngayTao_idx" ON "HopDong" ("maSinhVien", "trangThai", "ngayTao");
