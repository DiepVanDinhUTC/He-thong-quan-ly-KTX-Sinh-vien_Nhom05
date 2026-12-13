# Trật tự – Trị an và Y tế

## Chức năng

- `SECURITY`: sổ khách ra/vào (ghi khách vào, ghi nhận giờ ra) và biên bản vi phạm nội quy.
- `MEDICAL_OFFICER`: tra cứu hồ sơ sinh viên đang lưu trú tại mọi tòa nhà trong KTX, hồ sơ sức khỏe và nhật ký sự cố y tế, sơ cứu, cấp thuốc. Quyền hồ sơ sinh viên chỉ đọc.
- `ADMIN`: xem cả hai nhóm để kiểm thử thủ công.

Tài khoản `SECURITY` tra cứu cư dân đang lưu trú và ghi nhận vi phạm trên toàn KTX. Sổ khách vẫn giới hạn theo các tòa đã gán trong `USER_BUILDING_ACCESS`. Tài khoản `MEDICAL_OFFICER` xem cư dân và hồ sơ y tế toàn KTX; danh sách hồ sơ sinh viên chỉ bao gồm người đang hoặc chờ lưu trú. Hồ sơ sức khỏe chỉ dành cho cán bộ y tế và quản trị viên; biên bản và nhật ký sự cố không có thao tác xóa trên giao diện.

## Giao diện trật tự trị an

Tài khoản `SECURITY` đăng nhập vào trang chủ giới thiệu `/security`. Sidebar riêng gồm **Trang chủ**, **Quản lý khách** (`/security/visitors`) và **Ghi nhận vi phạm nội quy** (`/security/violations`). Trang vi phạm cho phép tìm cư dân toàn KTX theo tên, mã sinh viên, phòng hoặc tòa nhà.

Nhân viên hồ sơ xem biên bản và tổng hợp tại mục Thông tin & kỷ luật. Chính sách dựa trên 11 hàng của phụ lục QĐ 2506/QĐ-ĐHGTVT (23/10/2024), trang 13-14; không còn ngưỡng chung 3 biên bản.

1. Bảo vệ chọn đúng nhóm hành vi, thời điểm, mô tả chứng cứ/lời trình bày và biện pháp ban đầu. API chỉ tạo `PENDING`, bỏ qua trạng thái, hình thức xử lý và số lần do client tự gửi.
2. Trưởng Ban (`BOARD_CHAIR`) hoặc quản trị viên (`ADMIN`) xác minh và ra một quyết định duy nhất tại `/discipline`. Phó Ban và hồ sơ chỉ xem. Bác bỏ cần căn cứ, không tính tái phạm.
3. Chỉ `CONFIRMED` được tính, theo từng nhóm hành vi trên toàn bộ hồ sơ. Biên bản xảy ra trước trong cùng nhóm phải được xử lý trước. Báo cáo bổ sung cho sự việc cũ sau khi đã có quyết định cho sự việc xảy ra sau được đánh dấu cần lãnh đạo đối chiếu riêng, không tự áp cột lần 1/lần 2.
4. Hình thức ở lần 1/lần 2 được tính trên server. Hàng 7, lần thứ 3 trở lên và ô trống trong bảng yêu cầu Trưởng Ban quyết định riêng kèm căn cứ. Ghi chú chuyển cơ quan chức năng, khắc phục và tịch thu tang vật được giữ trong quyết định; các bước bàn giao thực tế cần được cán bộ thực hiện. Hệ thống không tự tạo khoản phạt tiền; bồi thường theo Điều 17 cần xác định nguyên giá nguyên kết cấu và nhân công thực tế.
5. `NO_NEXT_TERM` yêu cầu lãnh đạo xác định ngày đầu/ngày kết thúc (không bao gồm) của kỳ kế tiếp theo lịch KTX. Kiểm tra giao nhau với thời gian hợp đồng khi gửi đơn (mặc định kỳ 6 tháng), duyệt hoặc xếp phòng. Quyết định này không hủy hợp đồng đang có. `TERMINATION` hủy hợp đồng còn hiệu lực/chờ thanh toán, dịch vụ đang chờ, kết thúc phân phòng GDQP và tính lại sức chứa trong cùng giao dịch Serializable. Hạn chế do chấm dứt chỉ đến hết đợt lưu trú bị chấm dứt, không phải cấm vĩnh viễn.
6. Lưu người duyệt, thời điểm, lần vi phạm và nội dung quyết định. Xử lý đồng thời bị xung đột trả 409 để tải lại; không ghi đè quyết định đã có.

Migration giữ nguyên nội dung biên bản cũ và chuyển sang `LEGACY_REVIEW`, không tự gán kỷ luật. Lãnh đạo đối chiếu, bác bỏ hồ sơ cũ kèm lý do và yêu cầu lập lại đúng nhóm (nếu xác định có vi phạm); hồ sơ gốc vẫn được giữ. Số lần hiển thị là số quyết định đã xác nhận trong nhóm; báo cáo bổ sung cần căn cứ về thứ tự thực tế trong quyết định.

Vai trò này không truy cập quản lý phòng/CSVC hoặc yêu cầu sửa chữa; quyền đọc các API phòng và sửa chữa cũng được loại bỏ. Đường dẫn cũ `/security-medical` chuyển nhân viên trật tự trị an về trang chủ mới. Nghiệp vụ y tế tiếp tục dùng giao diện và quyền riêng của cán bộ y tế.

## Giao diện cán bộ y tế

Các trang y tế dùng chung sidebar xanh, thanh tiêu đề, khung thống kê và biểu mẫu theo bố cục của trang cán bộ quân sự. Sidebar gồm **Hồ sơ sinh viên** (`/students`, chỉ xem), **Hồ sơ sức khỏe** (`/security-medical?section=health`) và **Sự cố y tế & thuốc** (`/security-medical?section=incidents`). Đường dẫn `/security-medical` mặc định mở hồ sơ sức khỏe cho cán bộ y tế. Mục đang chọn được giữ khi tải lại trang hoặc dùng nút quay lại của trình duyệt.

Khi migration quyết định chưa được áp dụng, API danh sách/thống kê vẫn đọc được bảng cũ bằng cách chọn rõ các cột đã có. Biên bản được trình bày là `LEGACY_REVIEW` và `migrationRequired`, không suy diễn quyết định hoặc số lần đã xác nhận. Thao tác ghi/duyệt yêu cầu schema mới và trả 503 kèm hướng dẫn cập nhật nếu còn thiếu cột. Lỗi kết nối hoặc lỗi dữ liệu khác vẫn được báo lỗi, không giả lập dữ liệu trống.

## Cập nhật cơ sở dữ liệu

Chạy từ thư mục `backend`:

```powershell
npx prisma db execute --file .\migrations\20261021_security_and_medical_services.sql --schema .\prisma\schema.prisma
npm run db:violation-policy
npx prisma generate
```

Sau đó khởi động lại backend và frontend. Tài khoản Trật tự–Trị an cần được gán tòa nhà để quản lý sổ khách; nghiệp vụ vi phạm và tài khoản Y tế dùng phạm vi toàn KTX.

## API

- `GET /api/v1/security-medical/residents`
- `GET|POST /api/v1/security-medical/access-logs`
- `PATCH /api/v1/security-medical/access-logs/:accessLogId/checkout`
- `GET|POST /api/v1/security-medical/violations`
- `GET /api/v1/security-medical/violation-summary` (hồ sơ và quản trị viên)
- `GET /api/v1/security-medical/violation-rules` (11 nhóm và khung xử lý)
- `GET /api/v1/security-medical/violations?status=PENDING` (lọc hàng đợi, tối đa 200, sự việc cũ nhất trước)
- `PATCH /api/v1/security-medical/violations/:id/decision` (Trưởng Ban hoặc quản trị viên; `status`, `decisionText`, `sanction` cho trường hợp cần quyết định riêng; `banFrom`, `banUntil` cho kỳ kế tiếp)
- `GET /api/v1/security-medical/health-records`
- `GET|PUT /api/v1/security-medical/health-records/:maSV`
- `GET|POST /api/v1/security-medical/medical-incidents`
