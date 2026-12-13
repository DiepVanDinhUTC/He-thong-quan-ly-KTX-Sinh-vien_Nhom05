# Đánh giá khả năng deploy — 14/12/2026

Kết luận: **chưa đủ điều kiện phát hành production**. Build/test cục bộ đạt, nhưng cấu hình phát hành, lịch sử migration, dependency và một đường API cũ còn vấn đề. Có thể chuẩn bị staging với dữ liệu thử sau khi sửa cấu hình và giải quyết migration.

Phạm vi: working tree hiện tại, gồm nhiều thay đổi chưa commit. Không sửa mã nghiệp vụ, không chạy migration/seed, không cập nhật database. Chỉ tạo báo cáo này và build artifact được Git bỏ qua. Không khởi động toàn bộ server vì server đăng ký cron có khả năng ghi database. Không đánh giá một máy chủ production cụ thể vì chưa có thông tin môi trường đích.

## Các kiểm tra đã chạy

| Kiểm tra | Kết quả |
| --- | --- |
| `npm run build` từ thư mục gốc | Đạt, xuất `frontend/dist` |
| `npm run lint` | Đạt; cấu hình ESLint bỏ qua toàn bộ backend |
| `npm test` | 311/311 test backend đạt |
| `node --test frontend/test/*.test.cjs` | 20/20 test frontend đạt |
| `npm --prefix backend run db:validate` | Prisma schema hợp lệ |
| `prisma migrate status` tại backend | Không đạt: lịch sử local/database lệch nhau |
| `npm audit --omit=dev --json` tại gốc | 4 mục High, 0 Critical |
| `npm audit --omit=dev --json` tại backend | 3 mục High, 1 Moderate, 0 Critical |

Các test đạt không thay thế kiểm thử tích hợp với database thật, thử nghiệm đồng thời và kiểm thử trên môi trường đích. Chưa chạy cài đặt sạch bằng `npm ci`.

## Những việc cần xử lý trước production

### 1. Sửa cấu hình frontend/API và cách phục vụ ứng dụng

- `frontend/.env` đang dùng `VITE_API_URL=http://localhost:5000/api/v1`. Chuỗi này đã xuất hiện trong JavaScript build. Với người dùng truy cập từ máy khác, localhost sẽ trỏ về máy của người dùng.
- `frontend/src/utils/constants.js:1` cũng có fallback localhost.
- `vite.config.mjs` chỉ khai báo proxy trong `server`, không tạo reverse proxy cho bản build production.
- `backend/server.js` chỉ phục vụ API, không phục vụ `frontend/dist`. `npm start` ở gốc chỉ chạy backend.

Cần đặt API HTTPS thực khi build hoặc dùng `/api/v1` cùng reverse proxy; cấu hình static hosting và SPA fallback cho React Router. Chưa thấy cấu hình hosting/reverse proxy production trong repository.

### 2. Đối soát migration trước khi đụng vào database

Prisma đọc được Supabase và báo 29 thư mục migration, migration chung cuối cùng là `20261207000000_temporary_residence_records`.

8 migration chưa được ghi nhận áp dụng:

```text
20261213000000_room_transfer_billing
20261213010000_query_performance
20261214000000_violation_decisions
20261214010000_ticket_room_equipment
20261214020000_remove_service_provider
20261214030000_finance_operations
20261214040000_finance_legacy_execution
20261214040000_financial_transaction_requested_status
```

Migration được database ghi nhận nhưng không có trong lịch sử local:

```text
20261114130000_violation_notifications (Prisma hiển thị hai dòng)
20261114150000_ticket_overdue_reads
20261114140000_violation_renewal_policy
20261114160000_absence_declaration
```

Thư mục `20261214040000_finance_legacy_execution` hiện rỗng, không có `migration.sql`.

Chưa được ghi nhận migration không đồng nghĩa các cột/bảng chắc chắn chưa tồn tại: README còn hướng dẫn chạy SQL trực tiếp. Cần khôi phục file migration còn thiếu, so sánh schema thật, backup và thử phục hồi, diễn tập trên bản sao database rồi mới chốt lịch sử/áp dụng migration. Không chạy mù `migrate deploy`, `db push`, reset hoặc đánh dấu migration đã áp dụng chỉ để hết cảnh báo.

### 3. Xử lý dependency có cảnh báo bảo mật

Nguồn: npm audit trực tiếp trong lần kiểm tra này, chỉ gồm dependency production.

| Cây dependency | Mục được báo |
| --- | --- |
| Gốc | `follow-redirects`, `react-router`, `react-router-dom`, `xlsx`: High |
| Backend | `body-parser`, `follow-redirects`, `multer`: High; `qs`: Moderate |

Đây là số mục theo package, không phải số lỗ hổng độc lập hay bằng chứng mọi advisory đều khai thác được trong ứng dụng này. Advisory React Router liên quan SSR/deserializer cần đánh giá khả năng áp dụng với SPA hiện tại; đường dùng XLSX đã xem chủ yếu là xuất file. Backend đang dùng JSON parser và middleware upload nên cần ưu tiên đánh giá các đường nhận request.

npm báo có bản sửa cho các mục trên trừ `xlsx` trong cây gốc. Cần cập nhật/thay thư viện theo đường phân phối được duy trì, rồi chạy lại build/test/audit; không dùng `audit fix --force` thiếu kiểm soát.

### 4. Bảo đảm cài dependency production chạy được

`backend/package.json:44` đặt cả `@prisma/client` và `prisma` trong devDependencies, trong khi backend require `@prisma/client` lúc chạy và postinstall gọi `prisma generate`.

Cài sạch với `npm ci --omit=dev` có nguy cơ thiếu CLI khi postinstall hoặc thiếu client lúc runtime. Chuyển client sang dependencies, xác định bước generate trong build, rồi kiểm tra bằng cài sạch theo đúng quy trình hosting. Repository còn có hai bộ package frontend với phiên bản React/Vite khác nhau ở gốc và `frontend/package.json`; cần chốt một đường build chính thức. Lần kiểm tra này dùng đường gốc theo README.

### 5. Cấu hình và kiểm thử tích hợp production

- Không thấy `NODE_ENV=production` trong file env backend cục bộ. Production cần đặt biến này rõ ràng và tắt `ALLOW_ADMIN_ROLE_TESTING`; middleware cho phép chế độ admin kiểm thử nếu không ở production hoặc nếu biến cho phép bằng `true` (`backend/src/middleware/authMiddleware.js:7`).
- VNPAY đang dùng sandbox; return URL là `http://127.0.0.1:5002/vnpay-return`. Cần URL HTTPS công khai và cấu hình merchant/IPN phù hợp môi trường, thử giao dịch và callback lặp trước phát hành thanh toán thật.
- `RESEND_API_KEY` đang rỗng. Controller yêu cầu cả key và `MAIL_FROM`; thiếu cấu hình sẽ khiến yêu cầu quên mật khẩu nhận 503 trong production (`backend/src/controllers/passwordResetController.js:59`).
- SIS sinh viên đang trỏ tới API mock local; mock route được mount vô điều kiện (`backend/server.js:47`). Luồng GDQP có yêu cầu URL SIS thật trong production (`backend/src/services/sisGdqpService.js:6`). Cần chốt tích hợp thật hoặc phạm vi chức năng được bật.
- File env thật không được Git theo dõi; đây là điểm đạt. Tuy nhiên env mẫu backend chưa mô tả đầy đủ các biến bắt buộc để triển khai.

### 6. Khóa đường API báo hỏng cũ và bổ sung bảo vệ truy cập

`backend/src/routes/api/v1/baoHongRoutes.js:35` vẫn được mount tại `backend/server.js:71`. Đường POST có xác thực và giới hạn vai trò nhưng chỉ tra thiết bị bằng `maThietBi`, không kiểm tra thiết bị thuộc phòng hiện tại của sinh viên hay phạm vi tòa nhân viên được phép. Nó ghi `BaoHong`/`ThietBi`, tách khỏi `MaintenanceTicket`/`ThietBiPhong` của luồng mới.

Cần ngừng expose route cũ hoặc đưa qua cùng service và kiểm tra phạm vi đối tượng. Các test đạt của tickets không chứng minh đường API cũ này đã an toàn.

`backend/server.js:9` dùng CORS mở; chưa thấy rate limit cho login/reset hoặc middleware security headers. Cần xác định biện pháp tại ứng dụng/gateway, hạn chế origin phù hợp và bảo vệ endpoint xác thực trước khi mở Internet. CORS không thay thế phân quyền.

## Những phần vận hành chưa được chứng minh

- Health endpoint hiện chỉ trả JSON 200, không kiểm tra kết nối database (`backend/server.js:11`, `:42`). Cần readiness phù hợp và kiểm tra từ môi trường hosting.
- Chưa thấy xử lý SIGTERM/shutdown trong server; cần xác nhận drain request và đóng kết nối khi restart.
- Cron được khởi động cùng mỗi instance API; trước khi scale nhiều instance cần xác nhận khóa liên instance/idempotency hoặc chạy scheduler riêng. `noOverlap` trong một process không chứng minh chống trùng giữa các instance.
- Chưa có bằng chứng về HTTPS, backup/restore, log/alert, giới hạn tài nguyên, tải thực tế hoặc smoke test đăng nhập → đăng ký → duyệt → thanh toán → báo hỏng trên staging.
- Nhiều thay đổi và migration chưa commit: cần chốt phiên bản phát hành có thể tái tạo/rollback sau khi xử lý các điểm trên.

## Thứ tự đề nghị

1. Đối soát migration và sửa đường API cũ kiểm tra thiếu phạm vi.
2. Chốt cách cài/build/start, sửa dependency runtime và cập nhật dependency cảnh báo.
3. Hoàn thiện env production, frontend API, HTTPS/static hosting và các tích hợp.
4. Deploy staging bằng dữ liệu thử, chạy migration trên bản sao, kiểm thử tích hợp và thử khôi phục.
5. Chỉ chốt production sau khi các điểm chặn được xử lý và smoke test môi trường đích đạt.
