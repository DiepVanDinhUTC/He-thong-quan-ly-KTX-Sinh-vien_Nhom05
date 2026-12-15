# Thu tiền khi chuyển phòng

- Áp dụng khi nhân viên chuyển trực tiếp sinh viên có hợp đồng `ACTIVE`, hoặc duyệt yêu cầu `TRANSFER` của sinh viên.
- Đơn giá lấy từ `phiNoiTruThang` của phòng mới; nếu chưa cấu hình thì dùng bảng giá theo loại phòng và sức chứa, đã phản ánh tiêu chuẩn CSVC. Không tự cộng phí theo số thiết bị trong phòng.
- Kỳ thu 6 tháng kết thúc vào tháng 2 và tháng 8. Tính tròn tháng, bao gồm tháng chuyển và tháng kết thúc kỳ, theo giờ Việt Nam. Chuyển tháng 1/2026 đóng 2 tháng; tháng 2 đóng 1 tháng; tháng 3 đóng 6 tháng; tháng 9 đóng 6 tháng đến tháng 2 năm sau.
- Không tính quá ngày hết hạn hợp đồng. Không khấu trừ hoặc tự hoàn tiền phòng cũ.
- Mỗi lần chuyển tạo hóa đơn `UNPAID` riêng, có khoản `ROOM_TRANSFER`, số tháng, đơn giá, phòng cũ/mới và thời điểm duyệt. Hóa đơn được thanh toán qua luồng thu tại quầy/chuyển khoản/VNPAY hiện có. Hợp đồng đang ở vẫn `ACTIVE`; tổng tiền và biên lai đã thu của hợp đồng được giữ nguyên.
- Việc duyệt, cập nhật phòng/số người và tạo hóa đơn nằm trong cùng giao dịch. Lỗi bất kỳ bước nào sẽ hủy toàn bộ thay đổi.
- Hợp đồng `PENDING_PAYMENT` chưa phải sinh viên đang ở: chuyển phòng chỉ cập nhật tổng tiền theo thời hạn hợp đồng như trước, chưa tạo thêm hóa đơn chuyển phòng.

## Cập nhật cơ sở dữ liệu

Trước khi chạy phiên bản này, áp dụng migration `prisma/migrations/20261213000000_room_transfer_billing/migration.sql` bằng quy trình triển khai migration của dự án. Với cơ sở dữ liệu được quản lý bằng các bản SQL riêng, chạy `npm run db:room-transfers` trong thư mục `backend`; lệnh này có thể chạy lại và chỉ cập nhật cấu trúc hóa đơn cần thiết. Sau đó chạy `npx prisma generate` và khởi động lại backend.

Migration thêm `MonthlyInvoice.billingKey`: hóa đơn điện nước/đền bù thông thường dùng `MONTHLY`, còn hóa đơn chuyển phòng dùng khóa riêng. Nhờ đó có thể lập nhiều hóa đơn chuyển phòng cùng tháng, kể cả khi hóa đơn tháng đã được thu, mà không sửa hóa đơn đã thanh toán. Bản sửa mã nguồn không tự chạy migration trên cơ sở dữ liệu đang kết nối.

Kiểm tra: `npm test`, `npm run lint`, `npm run build` từ thư mục gốc; `npx prisma validate` từ `backend`.
