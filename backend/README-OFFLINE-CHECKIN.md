# Check-in và hủy hợp đồng trong 7 ngày

Sau khi hợp đồng được thanh toán và có hiệu lực, nhân viên quản lý tòa mở danh sách hợp đồng, xác nhận sinh viên đã trực tiếp nhận chìa khóa. Hệ thống lưu thời điểm máy chủ và tài khoản xác nhận; nhân viên chỉ thao tác trong tòa được phân công.

Sinh viên gửi yêu cầu trả phòng. Nếu thời điểm gửi nằm trong khoảng từ lúc thanh toán hợp đồng thành công đến đúng 168 giờ sau đó, hệ thống tự động hủy hợp đồng, giải phóng chỗ và tạo khoản hoàn bằng số tiền hợp đồng đã thu còn chưa hoàn. Kế toán hoặc thủ quỹ thực hiện chuyển tiền và xác nhận khoản hoàn trong sổ giao dịch. Hệ thống không kết nối cổng chuyển tiền hoàn tự động. Các yêu cầu ngoài khoảng này hoặc hợp đồng chưa có biên lai thanh toán vẫn theo quy trình duyệt trả phòng thông thường.

Mốc bắt đầu là `HoaDon.ngayThanhToan` sớm nhất của hợp đồng; thanh toán bổ sung không gia hạn cửa sổ hủy. Check-in và nhận chìa khóa không ảnh hưởng đến mốc này; sinh viên chưa check-in vẫn có thể hủy. Với VNPAY, biên lai lưu thời điểm thanh toán do callback đã xác thực cung cấp thay vì thời điểm máy chủ xử lý callback. Với thu tại quầy, biên lai lưu thời điểm máy chủ ghi nhận thanh toán thành công. Dữ liệu cũ dùng thời điểm biên lai đã lưu. Thay đổi chính sách này không cần migration mới.

Thời điểm tạo yêu cầu do máy chủ ghi nhận ngay khi tiếp nhận, trước các truy vấn dữ liệu; không lấy ngày do trình duyệt gửi lên. Mốc đúng 7 ngày vẫn được hoàn, quá 1 mili giây chuyển sang quy trình duyệt thông thường. Yêu cầu chuyển phòng không áp dụng chính sách này.

Khoản hoàn được lập ở trạng thái `REQUESTED`, phương thức dự kiến `BANK_TRANSFER`, bằng tổng biên lai hợp đồng trừ mọi khoản hoàn đã lập (gồm khoản đang chờ chi trả hoặc xác minh), không trừ phí phạt. Nếu không còn tiền phải hoàn thì không tạo giao dịch giá trị 0. Thủ quỹ ghi nhận chi trả để chuyển sang `NEEDS_REVIEW`, sau đó kế toán đối chiếu sang `CONFIRMED` theo quy trình tài chính hiện có.

Hủy hợp đồng, giảm số chỗ đang sử dụng, hủy đăng ký dịch vụ đang chờ, lập khoản hoàn và duyệt yêu cầu chạy trong cùng giao dịch `Serializable`. Lỗi ghi khoản hoàn sẽ hoàn tác toàn bộ; yêu cầu trùng hoặc xung đột đồng thời trả về HTTP 409 để tải lại, tránh hủy và hoàn hai lần.

Kiểm thử: chạy `node --test test/offlineCheckinCancellation.test.js test/housingRequests.test.js test/financeOperations.test.js` trong thư mục backend.

Trước khi sử dụng, áp dụng migration Prisma và tạo lại Prisma Client (`npx prisma migrate deploy` và `npm run db:generate` trong thư mục backend), rồi khởi động lại backend.
