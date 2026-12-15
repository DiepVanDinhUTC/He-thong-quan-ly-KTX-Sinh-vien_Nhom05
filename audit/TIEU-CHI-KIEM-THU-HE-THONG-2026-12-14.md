# Đánh giá và điều chỉnh tiêu chí kiểm thử hệ thống KTX

**Cập nhật sau khi bổ sung test:** coverage dòng backend hiện đạt **93,37%**, hàm **91,66%**, nhánh **87,56%**; **413 test đạt, 1 bỏ qua**, đủ **100/100 tệp nguồn**. Chạy `npm run test:coverage` để kiểm tra ngưỡng dòng 91% và sinh LCOV. Xem [báo cáo cải thiện coverage](COVERAGE-IMPROVEMENT-2026-12-14.md). Các số liệu 62,71% và 334 test bên dưới là ảnh chụp hiện trạng trước đợt bổ sung test, dùng để đối chiếu lịch sử.

Ngày kiểm tra: 14/12/2026. Phạm vi: mã nguồn trong workspace và các kiểm tra tự động chạy cục bộ bằng Node.js v24.18.0. Không thay đổi mã nghiệp vụ, không chạy seed/migration, không triển khai staging.

## 1. Điều chỉnh mẫu ban đầu

| Tiêu chí mẫu | Điều chỉnh phù hợp dự án |
| --- | --- |
| Xác minh chức năng theo User Stories | Giữ. Cần bảng ánh xạ từng User Story → tiêu chí chấp nhận → test case → kết quả và bằng chứng. Chưa tìm thấy danh sách 15 User Stories được xác định trong nguồn đã rà soát. |
| Đảm bảo hiệu năng theo NFR | Giữ. Xác định endpoint, dữ liệu, số người dùng đồng thời, vị trí máy chủ/database và percentile trước khi đánh giá. |
| Unit Test bằng Jest | Đổi thành Node.js Test Runner (`node:test`, `node:assert`), đúng công cụ hiện có. Không cần chuyển sang Jest chỉ để khớp mẫu. |
| Coverage ≥ 90% | Giữ như mục tiêu nếu đây là yêu cầu nghiệm thu; hiện chưa đạt. Ghi rõ coverage dòng, nhánh, hàm và phạm vi đo. Không giảm ngưỡng chỉ để biến kết quả hiện tại thành đạt. |
| Integration Test trên Staging | Giữ trong kế hoạch nghiệm thu; lần này chỉ có kiểm thử cục bộ, nhiều test giả lập database/API. Chưa xác nhận tích hợp staging. |
| 15/15 User Stories pass | Bỏ khỏi phần kết quả hiện tại. Số test đạt không chứng minh số User Stories hoàn thành; cần danh sách và ánh xạ trước. |
| API latency < 300ms | Chưa có bằng chứng đạt. Nếu là NFR bắt buộc thì tiếp tục giữ và đo; nếu chỉ là số trong mẫu, thay bằng mục tiêu theo nhóm API được nhóm dự án thống nhất. |
| Socket.IO delay < 100ms | Loại bỏ: chưa thấy triển khai/dependency Socket.IO hoặc WebSocket trong mã ứng dụng đã rà soát. `StudentNotificationBell.jsx` gọi API khi mount và mỗi 60 giây. Kiểm thử thông báo theo cơ chế polling hiện tại. |

## 2. Kết quả thực chạy

| Kiểm tra | Kết quả | Bằng chứng |
| --- | --- | --- |
| Backend: `node --test --experimental-test-coverage --test-coverage-include="src/**/*.js"` tại `backend` | 335 test được ghi nhận: 334 đạt, 0 lỗi, 1 bỏ qua | `system-backend-coverage.log` |
| Frontend: `node --test frontend/test/*.test.cjs` tại gốc | 20 đạt, 0 lỗi | `system-frontend-tests.log` |
| `npm run build` | Thành công | `system-build.log` |
| `npm run lint` | Thành công; cấu hình ESLint bỏ qua `backend/**` | `system-lint.log`, `eslint.config.mjs` |
| Backend coverage | Dòng 62,71%; nhánh 79,52%; hàm 70,83% | Cuối `system-backend-coverage.log` |
| Tích hợp staging, E2E trình duyệt, tải HTTP | Chưa thực hiện | Chưa có kết quả nghiệm thu |

Test bị bỏ qua: `real Redis shares counters across instances and sets expiry`, do không có `REDIS_TEST_URL`.

Đã chạy lại theo yêu cầu: backend vẫn 334 đạt/1 bỏ qua/0 lỗi; frontend 20 đạt/0 lỗi; build và lint thành công. Log `system-*.log` đã cập nhật bằng lần chạy lại. Coverage nhánh thay đổi từ 79,49% thành 79,52%; coverage dòng và hàm không đổi. Chưa chạy staging, E2E trình duyệt hoặc đo tải HTTP trong lần chạy lại.

Coverage trên chỉ tính các tệp `backend/src/**/*.js` được nạp trong lần chạy test; không bao gồm frontend, `backend/server.js` hoặc các tệp nguồn chưa được nạp. Đây chưa phải coverage toàn hệ thống. Test frontend có kiểm tra hàm, API adapter và nội dung mã; chưa thay thế kiểm thử thao tác trình duyệt.

Lệnh `npm test` ở gốc hiện chỉ chạy backend. Muốn kiểm tra frontend phải chạy thêm lệnh riêng như bảng trên.

## 3. Phạm vi nghiệp vụ cần nghiệm thu

Các dòng dưới là nhóm chức năng đề xuất dựa trên mã hiện tại, không phải danh sách User Stories đã được phê duyệt. Mỗi nhóm cần ca thành công, đầu vào không hợp lệ, từ chối quyền và chuyển trạng thái sai khi áp dụng.

| Nhóm chức năng | Ca kiểm thử quan trọng |
| --- | --- |
| Tài khoản và phân quyền | Đăng nhập đúng/sai; token hết hạn; tài khoản khóa; sinh viên chỉ đọc dữ liệu mình; nhân viên chỉ truy cập đúng vai trò và phạm vi tòa. |
| Hồ sơ sinh viên | Tra cứu/cập nhật theo quyền; đồng bộ SIS lặp lại không tạo trùng; bảo vệ thông tin cá nhân. |
| Đăng ký KTX và hợp đồng | Nộp/duyệt/từ chối; ưu tiên; giá và hạn thanh toán; không giữ nhiều chỗ trái quy định. |
| Phòng và chỗ ở | Sĩ số khớp danh sách cư trú; không vượt sức chứa; phòng đầy; hai yêu cầu nhận chỗ cuối cùng chạy đồng thời. |
| Chuyển/trả phòng | Quyền duyệt; phòng đích; chênh lệch tiền; tiền hoàn; trạng thái hợp đồng và sĩ số cập nhật nhất quán. |
| Hóa đơn, điện nước | Chỉ số mới không nhỏ hơn chỉ số cũ; cách tính tiền; sinh hóa đơn lặp không trùng; công nợ khớp. |
| Thanh toán và tài chính | VNPAY sandbox; sai chữ ký/số tiền; callback lặp, đến muộn hoặc đảo thứ tự; không thu tiền hai lần; phân tách người chi và người duyệt. |
| Thiết bị và báo hỏng | Thiết bị thuộc đúng phòng/tòa; phân công và trạng thái xử lý; ảnh sai loại/quá dung lượng; sự cố dịch vụ upload. |
| An ninh, tạm trú và y tế | Phạm vi sinh viên/tòa; từ chối truy cập hồ sơ nhạy cảm trái quyền; lưu lịch sử và trạng thái đúng. |
| GDQP | Đồng bộ đợt học; phân phòng; chồng thời gian lưu trú; thống nhất sĩ số giữa các API. |
| Phản ánh, chatbot và thông báo | Phạm vi dữ liệu; lỗi dịch vụ; thông báo xuất hiện ở lần polling tiếp theo; đọc/đánh dấu tất cả không lệch số chưa đọc. |
| Dashboard và báo cáo | Chỉ tiêu khớp dữ liệu gốc; bộ lọc; phạm vi quyền; xuất Excel đúng số liệu. |

Bổ sung kiểm thử tích hợp các API cũ còn được mount trong `backend/server.js`, đặc biệt `/bao-hong`, `/y-te`, `/gdqp`. Các báo cáo trước trong `audit/` đã nêu rủi ro liên quan phạm vi quyền và nguồn sĩ số; bộ test xanh hiện tại không đủ để khép các phát hiện đó. Chưa kiểm thử lại các phát hiện bằng database thật trong đợt này.

## 4. Tiêu chí nghiệm thu đề xuất

- 100% test case bắt buộc của các User Stories trong phạm vi phát hành đạt; không còn lỗi nghiêm trọng về vượt quyền, mất dữ liệu, sai tiền hoặc vượt sức chứa. Phải có bảng ánh xạ và kết quả cụ thể trước khi công bố đạt.
- Chạy unit và kiểm thử thành phần bằng Node.js Test Runner. Mục tiêu coverage ≥ 90% cần ghi rõ loại chỉ số và toàn bộ tập nguồn được tính; kết quả đo hiện tại chưa đạt mốc 90%.
- Chạy tích hợp trên staging với database/dữ liệu thử riêng, Redis thật nếu triển khai dùng Redis, VNPAY sandbox và dịch vụ upload thử. Kiểm tra giao dịch rollback, callback lặp và truy cập đồng thời bằng database thật.
- Chạy E2E các luồng: đăng nhập → đăng ký → duyệt → hợp đồng → thanh toán → nhận phòng; chuyển/trả phòng; báo hỏng và xử lý; từ chối quyền khác vai trò/tòa.
- Với hiệu năng, giữ mốc 300ms nếu đó là NFR đã được chốt. Nếu chưa có NFR chính thức, đề xuất ban đầu để nhóm thảo luận: p95 ≤ 1 giây cho API đọc thông thường, p95 ≤ 2 giây cho dashboard/báo cáo, tỷ lệ HTTP 5xx < 1%, trong bài thử 50 người dùng đồng thời kéo dài 10 phút sau warm-up. Đây là mục tiêu đề xuất, chưa được đo hoặc nghiệm thu; phải chốt dữ liệu thử, tỷ lệ các thao tác và tách thời gian nhà cung cấp thanh toán/upload. Lỗi nghiệp vụ vẫn đánh giá độc lập với tỷ lệ 5xx.
- Với thông báo, kiểm tra dữ liệu xuất hiện khi tải lần đầu và ở chu kỳ polling kế tiếp trong tab đang hoạt động, API thành công; không áp SLA Socket.IO. Không coi 60 giây là giới hạn bảo đảm vì trình duyệt có thể hạn chế timer ở tab nền.
- Bổ sung smoke test trên cấu hình triển khai thật, kiểm tra frontend gọi đúng API từ máy khác; kiểm tra migration trên database staging và thử backup/restore trước phát hành.

Tài liệu `backend/README-PERFORMANCE.md` có các phép đo controller/database ngày 13/12/2026, nhiều luồng vượt 300ms. Đây là số liệu lịch sử, chưa gồm HTTP hoặc tải đồng thời, không dùng làm kết quả latency cho lần kiểm tra này.

## 5. Nội dung ngắn dùng cho báo cáo/slide

**Mục tiêu kiểm thử**
- Xác minh nghiệp vụ quản lý KTX, phân quyền và tính nhất quán dữ liệu theo yêu cầu.
- Đánh giá hiệu năng API theo NFR trên môi trường triển khai.

**Phạm vi kiểm thử**
- Unit/kiểm thử thành phần bằng Node.js Test Runner; kiểm tra build và lint.
- Tích hợp staging và E2E cho đăng ký, phân phòng, hợp đồng, thanh toán, chuyển/trả phòng và báo hỏng: cần thực hiện bổ sung.
- Bảo mật truy cập theo vai trò/tòa; xử lý thanh toán lặp và tranh chấp chỗ ở.

**Kết quả hiện tại**
- Backend: 334 test đạt, 1 bỏ qua; frontend: 20 test đạt; không có test thất bại.
- Build/lint đạt; lint chưa kiểm tra backend.
- Backend line coverage đo được 62,71% trên các tệp được nạp, chưa đạt mục tiêu 90%.
- Chưa đủ bằng chứng xác nhận 15/15 User Stories hoặc API < 300ms; chưa nghiệm thu staging.
- Bỏ tiêu chí Socket.IO vì hệ thống dùng polling thông báo 60 giây.
