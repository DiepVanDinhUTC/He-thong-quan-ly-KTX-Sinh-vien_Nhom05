# Báo cáo kiểm tra hệ thống KTX — 14/12/2026

Kiểm tra trạng thái working tree hiện tại, bao gồm các thay đổi chưa commit có sẵn. Không sửa mã nghiệp vụ, không chạy migration, seed hay ghi dữ liệu lên database. Nội dung Gemini được đối chiếu theo phần người dùng đã dán trong hội thoại; liên kết chia sẻ không truy cập được bằng các công cụ hiện có.

## Kết quả kiểm tra thực thi

| Kiểm tra | Kết quả |
| --- | --- |
| `npm test` | 311/311 test backend đạt |
| `node --test frontend/test/*.test.cjs` | 20/20 test frontend đạt |
| `npm run lint` | Đạt; cấu hình hiện bỏ qua toàn bộ backend |
| `npm run build` | Build frontend thành công |
| `npm --prefix backend run db:validate` | Schema Prisma hợp lệ |
| `node --check` trên backend/src và backend/server.js | 98 file không có lỗi cú pháp |
| `node --test audit/schema-review-2026-12-14.cjs` | 4/4 phép tái hiện hành vi lỗi đạt |
| Truy vấn chỉ đọc để đối chiếu cấu trúc database | Không kết nối được tới Supabase pooler cổng 6543 |

Các phép tái hiện trong `schema-review-2026-12-14.cjs` dùng repository giả lập hoặc thay dependency của controller, không kết nối database. Chúng xác nhận hành vi mã hiện tại, KHÔNG có nghĩa những lỗi đó đã được sửa. Chưa kiểm chứng được khóa ngoại, chỉ mục và dữ liệu thực tế đang triển khai; chưa chạy kiểm thử trình duyệt đầu cuối. Không thể kết luận toàn bộ hệ thống không còn lỗi chỉ từ các kết quả trên.

## Đối chiếu 7 nhận định từ Gemini

### BUG-01 — Nhiều nguồn dữ liệu cho cùng nhóm nghiệp vụ: xác nhận, cần ưu tiên cao

**Y tế:** `/api/v1/y-te` gọi `hoSoSucKhoe` và `lichSuKham`, còn `/api/v1/security-medical` gọi `medicalRecord` và `medicalIncident`. Hai nhóm route đều được mount trong `backend/server.js`. Không thấy bước đồng bộ giữa các nhóm bảng trong các luồng này. Vì vậy hồ sơ ghi qua API cũ sẽ không tự xuất hiện ở màn hình dùng API mới.

- Bằng chứng: [yTeController.js](../backend/src/controllers/yTeController.js:26), [securityMedicalController.js](../backend/src/controllers/securityMedicalController.js:326), [server.js](../backend/server.js:57).
- Các model không trùng hoàn toàn cấu trúc: nhóm mới có thông tin thuốc, người cập nhật, liên hệ khẩn cấp và sự cố theo tòa. Hợp nhất cần lập ánh xạ và giữ lịch sử, không thể chỉ xóa model.

**GDQP:** `gdqpAllocationService.executePhanPhong()` ghi `PhanPhongGDQP`, không ghi `MilitaryRoomAssignment`, không cập nhật `Phong` và không kiểm tra các phòng đang được dùng trong nguồn dữ liệu hiện tại. Trong khi đó `roomOccupancy` và các chức năng tìm nơi ở hiện tại đọc `MilitaryRoomAssignment`/`HopDong`. Kết quả phân phòng cũ có thể tồn tại mà sĩ số hiện tại vẫn bằng 0. Luồng cũ còn cho phân lại cùng phòng theo mã đợt khác mà không có kiểm tra thời gian lưu trú; việc các đợt có thực sự trùng thời gian cần dữ liệu thực tế để xác minh.

- Bằng chứng: [gdqpAllocationService.js](../backend/src/services/gdqpAllocationService.js:142), [roomOccupancy.js](../backend/src/services/roomOccupancy.js:6), [schema.prisma](../backend/prisma/schema.prisma:854).
- `PhanPhongGDQP.maPhong` không có quan hệ tới `Phong`; giá trị là mã/số phòng từ danh sách cố định. Thêm khóa ngoại cần ánh xạ đúng khóa phòng hiện tại trước.
- Tái hiện: phép kiểm tra GDQP trong script audit chạy thành công dù repository giả không có `phong` hay `militaryRoomAssignment`; sĩ số theo hàm hiện tại vẫn bằng 0.

**Thiết bị/báo hỏng:** `/api/v1/bao-hong` dùng `ThietBi` + `BaoHong`; luồng `/api/v1/tickets` và danh sách thiết bị phòng dùng `ThietBiPhong` + `MaintenanceTicket`. Báo hỏng qua route cũ không tự tạo phiếu trong luồng mới và không đi qua cơ chế đồng bộ trạng thái thiết bị mới.

- Bằng chứng: [baoHongRoutes.js](../backend/src/routes/api/v1/baoHongRoutes.js:66), [ticketController.js](../backend/src/controllers/ticketController.js:147).
- Route báo hỏng cũ cũng không kiểm tra thiết bị thuộc phòng hiện tại của sinh viên hoặc phạm vi tòa của nhân viên. Đây là lỗ hổng kiểm tra đối tượng truy cập bên cạnh vấn đề phân mảnh dữ liệu.

Đề xuất: chọn một nguồn chuẩn cho từng nghiệp vụ, chuyển các route cũ thành adapter gọi cùng service, rồi backfill và đối soát trước khi ngừng bảng cũ. Không xóa bảng đang chứa dữ liệu ngay.

### BUG-02 — Bấm đúp tạo nhiều hợp đồng: chưa xác nhận ở luồng hiện tại; thiếu bảo vệ ở database

Đúng là schema và migration trong repository chưa khai báo partial unique index cho đơn PENDING hay hợp đồng ACTIVE/PENDING_PAYMENT theo sinh viên. Không kiểm tra được database thật có thêm chỉ mục ngoài repository hay không.

Tuy nhiên mô tả backend không có chống đồng thời là không đúng với mã hiện tại:

- `createApplication` kiểm tra hợp đồng còn hiệu lực và đơn PENDING bên trong transaction `Serializable`.
- `approveApplication` kiểm tra lại hợp đồng, đổi trạng thái đơn bằng `updateMany` có điều kiện, giữ chỗ bằng phép tăng sĩ số có điều kiện còn chỗ.
- `createContract` cũng gọi service trên trong transaction `Serializable`; xung đột P2034 được trả thành HTTP 409.

Bằng chứng: [applicationController.js](../backend/src/controllers/applicationController.js:21), [applicationApproval.js](../backend/src/services/applicationApproval.js:38), [contractController.js](../backend/src/controllers/contractController.js:28).

Đề xuất: thêm partial unique index để bảo vệ cả script/import/truy cập ngoài service, sau khi kiểm tra và xử lý dữ liệu trùng. Không dùng `@unique(maSinhVien)` thông thường vì sẽ chặn nhiều hợp đồng lịch sử hợp lệ. Chưa thực hiện thử tải đồng thời trên PostgreSQL thực.

### BUG-03 — Tiền dùng Float: xác nhận rủi ro và đã tìm thấy đường nhập tiền lẻ

`HopDong.tongTien` và `HoaDon.soTien` vẫn là `Float`. API tạo và cập nhật hợp đồng kiểm tra số dương/hữu hạn nhưng không bắt buộc số nguyên. Trong phép tái hiện, `tongTien = 1500000.49` qua validation tạo hợp đồng; mã tạo thanh toán VNPAY dùng `Math.round(contract.tongTien)`, utility VNPAY cũng làm tròn số đồng. Webhook ngân hàng tìm hợp đồng theo `tongTien` bằng đúng số nguyên chuyển vào. Các đường thanh toán có thể xử lý khác nhau khi hợp đồng có tiền lẻ.

Bằng chứng: [schema.prisma](../backend/prisma/schema.prisma:284), [contractController.js](../backend/src/controllers/contractController.js:19), [paymentController.js](../backend/src/controllers/paymentController.js:645), [webhookController.js](../backend/src/controllers/webhookController.js:22).

Không phải mọi phép cộng tiền nguyên trong Float đều tự sinh sai số; số nguyên trong miền an toàn của JavaScript được biểu diễn chính xác. Luồng tính giá tự động còn có `Math.round`. Vấn đề đã xác nhận là kiểu lưu trữ và validation chưa thống nhất, không phải đã thấy dữ liệu hiện tại bị lệch 0.0001 đồng.

Đề xuất: thống nhất tiền nguyên VNĐ, kiểm tra `Number.isSafeInteger` và giới hạn tương ứng kiểu PostgreSQL; rà soát số tiền có phần lẻ/vượt giới hạn trước khi chuyển kiểu. Prisma `Int` là số nguyên 32 bit, không phù hợp mọi khoản tổng hợp lớn; cân nhắc BigInt/Decimal theo giới hạn nghiệp vụ và cập nhật serialization.

### BUG-04 — Ảnh Base64 trong database: có thật; nhận định tải toàn bộ ảnh ở danh sách chưa đúng

`TicketPhoto.data` là Text, lưu Base64. Mỗi lần gửi cho phép 1–3 ảnh, tối đa 2 MiB/ảnh; dữ liệu Base64 tăng khoảng 1/3 so với binary. 100 phiếu × 3 ảnh × 2 MiB xấp xỉ 800 MiB chỉ tính nội dung Base64. Một phiếu có thể có ảnh ban đầu, ảnh hoàn thành và các lần làm lại.

Tuy nhiên `TICKET_SUMMARY.photos` chỉ select metadata; danh sách `list`/`mine` không tải trường `data`. `loadTicket(..., true)` mới lấy toàn bộ nội dung ảnh cho một phiếu. Vì vậy chưa có bằng chứng gọi danh sách 100 phiếu hiện tại sẽ tải 800 MiB hay chắc chắn làm Node hết RAM.

Bằng chứng: [schema.prisma](../backend/prisma/schema.prisma:549), [ticketController.js](../backend/src/controllers/ticketController.js:9), [ticketController.js](../backend/src/controllers/ticketController.js:118).

Đề xuất: chuyển ảnh sang object storage, giữ URL/key và metadata, tải ảnh theo nhu cầu; bảo toàn phân quyền đọc ảnh và có kế hoạch chuyển ảnh cũ. Đây là vấn đề dung lượng/khả năng mở rộng đã xác nhận, chưa đo tải thực tế.

### BUG-05 — nienKhoa VarChar(3): có giới hạn, nhưng luồng hiện tại thường từ chối sớm

Schema đúng là `VarChar(3)`. Tuy nhiên API sinh viên chỉ cho `K62`…`K67`, nên `K100`, `2022-2026` thường bị từ chối ở validation trước khi tới PostgreSQL; không thể kết luận mọi đầu vào dài đều đang trả P2000.

Vấn đề rộng hơn: cả API lẫn đồng bộ SIS đóng cứng dải niên khóa. `syncStudentService.getCohort()` thậm chí suy ra một khóa K62–K67 từ checksum mã sinh viên nếu không xác định được khóa — có thể gán sai dữ liệu thay vì báo thiếu thông tin. Nới cột đơn thuần không sửa được validation và logic suy diễn này.

Bằng chứng: [schema.prisma](../backend/prisma/schema.prisma:73), [studentController.js](../backend/src/controllers/studentController.js:21), [syncStudentService.js](../backend/src/services/syncStudentService.js:5), [militaryStudentSyncService.js](../backend/src/services/militaryStudentSyncService.js:27).

Đề xuất: chốt định dạng niên khóa, mở độ dài nếu cần, dùng cùng quy tắc ở frontend/backend/import; báo lỗi hoặc yêu cầu bổ sung khi không xác định được, không gán khóa theo checksum.

### BUG-06 — role ở ba bảng: xác nhận dư thừa, chưa xác nhận phân quyền sai ở JWT guard

`User.role`, `SinhVien.role`, `NhanVien.role` đều tồn tại. Tuy nhiên `authMiddleware` lấy vai trò từ tài khoản User đọc mới mỗi request, không lấy quyền từ role trên hồ sơ. `medicalMiddleware` cũng kiểm tra `req.user.role`, không dựa vào `NhanVien.role`. Vì vậy nhận định việc dư cột đã khiến các guard này phân quyền sai là chưa có căn cứ.

Bằng chứng: [schema.prisma](../backend/prisma/schema.prisma:18), [authMiddleware.js](../backend/src/middleware/authMiddleware.js:47), [medicalMiddleware.js](../backend/src/middleware/medicalMiddleware.js:11).

Đề xuất: đánh dấu role trên hồ sơ là legacy, thống kê các chỗ còn đọc/ghi trong script và tích hợp trước khi loại bỏ. Giữ `laHocVienQuanSu` là thông tin nghiệp vụ độc lập với quyền tài khoản.

### BUG-07 — Xóa cứng và khóa ngoại: đúng một phần; đã tái hiện lỗi 500 ở xóa phòng

`deleteStudent` đã bắt P2003 và trả HTTP 409. `deleteFacility` cũng xử lý P2003. `deleteRoom` kiểm tra hợp đồng và đơn đăng ký rồi xóa thiết bị/phòng, nhưng không xử lý P2003 từ những bảng lịch sử khác như phân phòng quân sự, chỉ số điện nước, đánh giá vệ sinh, ticket hoặc thiết bị cũ. Khi phòng chỉ có các tham chiếu này, nhánh catch trả HTTP 500 kèm `error.message`. Phép tái hiện audit xác nhận ánh xạ lỗi này.

Bằng chứng: [roomController.js](../backend/src/controllers/roomController.js:303), [studentController.js](../backend/src/controllers/studentController.js:250), [roomController.js](../backend/src/controllers/roomController.js:362).

`NoAction` bảo vệ lịch sử, bản thân nó không phải lỗi. Mô tả mọi quan hệ đều ghi rõ NoAction cũng không hoàn toàn đúng: các model legacy ở cuối schema có quan hệ dùng hành vi mặc định. Thiếu soft delete là lựa chọn thiết kế cần xem theo nghiệp vụ, không tự động đồng nghĩa hệ thống sai.

Đề xuất: trước mắt trả 409 có thông báo rõ cho xung đột tham chiếu; bổ sung chức năng ngừng sử dụng/lưu trữ phòng nếu cần giữ lịch sử. Không dùng Cascade để xóa sạch lịch sử nhằm làm nút xóa hoạt động.

## Phát hiện bổ sung cần ưu tiên

**Ưu tiên cao — API y tế cũ mở rộng quyền đọc ngoài chính sách API mới.** `allowMedicalRead` cho BOARD_CHAIR, BOARD_DEPUTY, BUILDING_MANAGER đọc hồ sơ/khám bệnh; route không chạy kiểm tra phạm vi tòa, controller truy vấn chỉ theo maSV. Trong khi API mới chỉ cho MEDICAL_OFFICER/ADMIN đọc thông tin này. Tái hiện audit xác nhận BUILDING_MANAGER qua guard và nhận hồ sơ giả dù không có buildingScope. Nên thống nhất chính sách và đóng/điều hướng route cũ trước khi chỉ hợp nhất dữ liệu.

Bằng chứng: [medicalMiddleware.js](../backend/src/middleware/medicalMiddleware.js:41), [yTeRoutes.js](../backend/src/routes/api/v1/yTeRoutes.js:17), [securityMedical.js](../backend/src/routes/api/v1/securityMedical.js:61).

**Khoảng trống kiểm tra:** `npm test` chỉ chạy backend; 20 test frontend phải gọi riêng. `npm run lint` bỏ qua `backend/**`; kết quả lint xanh không đánh giá chất lượng backend. Đã bổ sung kiểm tra cú pháp 98 file để giảm khoảng trống lần rà soát này, nhưng nó không thay thế lint hay kiểm thử tích hợp.

Bằng chứng: [package.json](../package.json:7), [eslint.config.mjs](../eslint.config.mjs:7).

## Thứ tự xử lý đề nghị

1. Thống nhất quyền đọc y tế và kiểm tra phòng/tòa trong API báo hỏng cũ.
2. Dùng chung nguồn dữ liệu/service cho y tế, GDQP và thiết bị; di chuyển dữ liệu có đối soát, giữ lịch sử.
3. Chuẩn hóa số tiền và validation; thêm ràng buộc database sau khi kiểm tra dữ liệu.
4. Sửa thông báo xóa phòng; thống nhất định dạng niên khóa và loại bỏ suy diễn bằng checksum.
5. Chuyển ảnh sang storage khi triển khai thực tế; đưa frontend tests/backend lint vào luồng kiểm tra chung.

Muốn kết luận về database đang chạy cần kết nối được Supabase và kiểm tra chỉ đọc: schema drift, chỉ mục thực tế, hợp đồng/đơn bị trùng, tham chiếu GDQP không hợp lệ, tiền lẻ và khối lượng ảnh. Báo cáo này không khẳng định các bản ghi lỗi đó đã tồn tại trên database.
