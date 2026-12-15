# Tăng coverage backend — 14/12/2026

## Kết quả

| Chỉ số | Trước | Sau |
| --- | ---: | ---: |
| Coverage dòng | 62,71% | **93,37%** |
| Coverage nhánh | 79,52% | 87,56% |
| Coverage hàm | 70,83% | **91,66%** |
| Backend test đạt | 334 | **413** |
| Backend test lỗi | 0 | **0** |
| Backend test bỏ qua | 1 | 1 |

Mục tiêu **coverage dòng > 90%** đã đạt. Coverage nhánh chưa vượt 90%; không đồng nhất ba chỉ số này.

Phạm vi mới gồm **100/100 tệp JavaScript trong `backend/src` và `backend/server.js`**, bao gồm API cũ, cron và job đồng bộ. Phạm vi trước chỉ gồm các tệp `src` được nạp khi chạy test. Không xóa mã, loại API đang hoạt động, thêm chỉ thị bỏ qua coverage hoặc hạ ngưỡng để tăng tỷ lệ. Frontend không nằm trong tỷ lệ backend này; 20 frontend test tiếp tục đạt.

## Thay đổi

Bổ sung 79 test, gồm các nhóm ca kiểm thử tham số hóa bên trong:

- Đăng nhập, token, cập nhật liên hệ, đổi/đặt lại mật khẩu, mã xác minh hết hạn và giới hạn số lần thử; API email được giả lập.
- Quản trị sinh viên/nhân viên, lọc trường cập nhật và trạng thái tạm trú; xung đột dữ liệu và cập nhật đồng thời.
- Hợp đồng, check-in một lần, quản lý tòa/phòng/thiết bị và bảo toàn lịch sử.
- Thu/hoàn hóa đơn tháng, đề nghị chi sửa chữa, sổ giao dịch không đếm trùng biên lai/VNPAY; đền bù chỉ ghi vào kỳ hóa đơn mở.
- Thông báo hóa đơn, đọc theo đúng chủ sở hữu, phân biệt thông báo quân sự, đồng bộ nhắc hạn và quá hạn.
- Chỉ số điện nước thường/GDQP: kỳ hợp lệ, chỉ số đầu/cuối, kỳ đã lập hóa đơn, phạm vi tòa và đợt lưu trú không rõ ràng.
- GDQP: phân phòng, giới tính/sức chứa, cấp/trả quân tư trang, đặt/hủy phòng họp và thông báo.
- Chatbot: tra cứu dữ liệu cá nhân theo sinh viên, FAQ, lỗi và phản hồi rỗng từ nhà cung cấp mô hình.
- SIS: lỗi kết nối/timeout/quyền, thử lại có giới hạn, chuẩn hóa niên khóa và không ghi đè vai trò tài khoản khác.
- Cron: cấu hình lịch, chống chạy chồng, giải phóng khóa sau lỗi; server: health, khởi động/thất bại và đóng tài nguyên.

Các test mới dùng mã ứng dụng thực, giả lập database/Redis/API nhà cung cấp tại ranh giới dependency. Một số bài kiểm thử API cũ chạy HTTP trên Express cục bộ với database giả lập; không phải tích hợp staging hoặc E2E trình duyệt. Test Redis thật hiện có tiếp tục bỏ qua do thiếu `REDIS_TEST_URL`.

## Chạy lại và ngưỡng bắt buộc

Từ thư mục gốc:

```powershell
npm run test:coverage
```

Hoặc tại backend: `npm run test:coverage`. Đã xác minh bằng Node.js v24.18.0; không cài thêm thư viện.

Lệnh này:

1. Chạy toàn bộ backend test bằng Node.js Test Runner và V8 coverage.
2. Bắt buộc coverage dòng **ít nhất 91%**, để bảo đảm lớn hơn 90%.
3. Ghi LCOV tại `backend/coverage/lcov.info` và in bảng coverage ra terminal.
4. Đối chiếu danh sách tệp báo cáo với toàn bộ `src/**/*.js` và `server.js`. Nếu tệp nguồn mới chưa được nạp trong test, lệnh thất bại thay vì âm thầm bỏ tệp đó khỏi phạm vi đo.

Các báo cáo coverage sinh tự động được bỏ qua bởi Git. Log lần chạy đầy đủ nằm trong `audit/system-backend-coverage.log`.

Đã kiểm tra ESLint trực tiếp trên các tệp test/script mới bằng `--no-ignore` vì lệnh lint thông thường của dự án bỏ qua backend. Lệnh lint dự án và 20 frontend test đều đạt.

Chưa xác nhận staging, HTTP p95 dưới tải, hoặc đầy đủ User Stories. Coverage cao hơn không thay thế các bước nghiệm thu này.
