# Kiểm tra hiện trạng — 14/12/2026

Đã kiểm tra lại mã hiện tại và chạy kiểm tra cục bộ. Không sửa mã nghiệp vụ, không chạy migration/seed hay khởi động server có cron ghi dữ liệu. Báo cáo cũ trong thư mục audit chỉ dùng làm đầu mối; những kết quả dưới đây đã được kiểm tra lại.

## Kết quả thực thi

| Kiểm tra | Kết quả |
| --- | --- |
| `npm test` | 311/311 backend tests đạt |
| `node --test frontend/test/*.test.cjs` | 20/20 frontend tests đạt |
| `npm run lint` | Đạt, nhưng cấu hình bỏ qua backend |
| `npm run build` | Thành công |
| `npm --prefix backend run db:validate` | Schema hợp lệ |
| `node --test audit/schema-review-2026-12-14.cjs` | 4/4 phép tái hiện hành vi lỗi thành công |
| `prisma migrate status` tại backend | Thất bại: `Schema engine error`, chưa xác định nguyên nhân |

Log của các lần test/lint/build nằm trong `audit/current-*.log`. Các phép tái hiện dùng dependency giả, không phải kiểm thử database hoặc trình duyệt đầu cuối.

## Phát hiện cần xử lý

1. **Cao — Quyền đọc y tế không nhất quán và thiếu phạm vi tòa.** `backend/src/middleware/medicalMiddleware.js:41` cho BUILDING_MANAGER và lãnh đạo qua guard đọc API y tế cũ. Controller truy vấn theo mã sinh viên, không giới hạn tòa. Đã tái hiện quản lý tòa nhận hồ sơ giả dù request không có buildingScope. Cần thống nhất chính sách với API y tế mới và kiểm tra phạm vi ở phía server.

2. **Cao — Báo hỏng cũ thiếu kiểm tra thiết bị thuộc nơi ở/phạm vi quản lý.** `backend/src/routes/api/v1/baoHongRoutes.js:66` chỉ tìm thiết bị theo mã rồi tạo báo hỏng. Không đối chiếu phòng hiện tại của sinh viên hoặc tòa nhân viên được quản lý. Xác nhận bằng rà soát route; chưa thử với database thật.

3. **Cao — Phân phòng GDQP cũ không đi vào nguồn sĩ số hiện tại.** `backend/src/services/gdqpAllocationService.js:142` ghi PhanPhongGDQP; `roomOccupancy.js` đọc HopDong/MilitaryRoomAssignment. Phép tái hiện ghi phân phòng thành công nhưng sĩ số tính từ nguồn hiện tại vẫn bằng 0; cùng phòng cũng được dùng lại cho hai mã đợt. Chưa kết luận các đợt thực tế có trùng thời gian. Cần dùng chung service và nguồn dữ liệu, đối soát dữ liệu lịch sử.

4. **Trung bình — Số tiền hợp đồng và thanh toán chưa thống nhất.** `backend/src/controllers/contractController.js:19` chấp nhận 1500000.49, còn `backend/src/utils/vnpay.js:42` làm tròn số đồng. Webhook ngân hàng tìm theo số tiền nguyên bằng chính xác. Đã tái hiện đầu vào tiền lẻ qua validation; chưa xác nhận database hiện có tiền lẻ. Cần thống nhất tiền nguyên VNĐ hoặc chính sách Decimal và validation.

5. **Trung bình — Xóa phòng có lịch sử trả HTTP 500 và thông tin lỗi nội bộ.** `backend/src/controllers/roomController.js:303` chưa xử lý P2003 cho mọi tham chiếu lịch sử. Đã giả lập xung đột khóa ngoại và nhận 500 kèm error.message. Nên trả 409 rõ nguyên nhân và giữ lịch sử.

6. **Chặn triển khai cho máy khác — Frontend gọi API localhost.** `frontend/.env` đặt VITE_API_URL thành `http://localhost:5000/api/v1`, và chuỗi này có trong `frontend/dist/assets/index-B8ed4Zl2.js` vừa build. Khi truy cập từ máy khác, API trỏ về máy người truy cập. Cần build bằng API môi trường đích hoặc `/api/v1` có reverse proxy phù hợp.

7. **Khoảng trống migration và kiểm tra.** Thư mục `backend/prisma/migrations/20261214040000_finance_legacy_execution` không có migration.sql. Lần này Prisma migrate status thất bại nên chưa xác nhận được lịch sử áp dụng migration trên database. `npm test` chỉ chạy backend, và ESLint bỏ qua backend; kết quả xanh không bao phủ toàn bộ hệ thống.

## Giới hạn và ưu tiên

Ưu tiên sửa quyền y tế và phạm vi báo hỏng, sau đó thống nhất nguồn phân phòng và số tiền. Sửa cấu hình frontend trước khi triển khai cho người dùng ngoài máy phát triển. Cần kiểm thử tích hợp với database thực, kiểm tra lịch sử migration và kiểm thử trình duyệt trước khi kết luận hệ thống hoạt động đầy đủ. Không suy ra dữ liệu thật bị lỗi chỉ từ phép giả lập.
