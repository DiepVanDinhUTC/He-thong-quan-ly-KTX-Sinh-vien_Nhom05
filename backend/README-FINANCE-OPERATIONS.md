# Nghiệp vụ kế toán và thủ quỹ

- Kế toán: lập hóa đơn, xem công nợ mọi kỳ, lập đề nghị hoàn hóa đơn tháng và chi sửa chữa, xác minh chứng từ.
- Thủ quỹ: thu hóa đơn/hợp đồng, thực hiện đề nghị chi/hoàn, in chứng từ, kiểm kê và chốt quỹ.
- Trưởng/phó phòng không truy cập các trang và API tài chính (hóa đơn, thu phí, thu chi, công nợ, sổ quỹ). ADMIN có các quyền nghiệp vụ nhưng vẫn phải dùng hai người khác nhau để lập và thực hiện đề nghị chi.
- API dùng các quyền riêng `billing:generate`, `billing:request`, `billing:review`, `billing:collect`, `billing:execute`, `billing:cash-close`.

## Quy trình chi và hoàn tiền

Kế toán lập đề nghị `REQUESTED`. Thủ quỹ chi trả bên ngoài hệ thống, nhập phương thức và mã chứng từ, chuyển sang `NEEDS_REVIEW`. Kế toán đối chiếu và xác nhận `CONFIRMED`. Người thực hiện không được tự xác minh. Kế toán lập đề nghị được đối chiếu sau khi một thủ quỹ khác đã thực hiện.

Khoản hoàn tự động do trả phòng trong 7 ngày tiếp tục được tạo chờ xử lý; thủ quỹ phải ghi nhận chi trả trước khi kế toán xác minh. Hệ thống không tự chuyển tiền. Đề nghị và khoản chưa xác minh chưa được tính vào tổng thu/chi đã xác minh. Sổ tiền mặt tính khoản thực chi ngay khi thủ quỹ ghi nhận, tránh chờ kế toán rồi mới giảm tồn quỹ.

## Công nợ và kiểm kê

`/financial-dashboard/debts` hiển thị hóa đơn chưa thu có số tiền dương trên tất cả các kỳ, tìm theo sinh viên, hóa đơn, tòa/phòng; lọc quá hạn và hiển thị số ngày quá hạn. Nhắc hóa đơn tự động hiện có vẫn giữ nguyên.

`/financial-dashboard/cash-book` hiển thị tiền mặt từ lần chốt gần nhất. Lần đầu nhập tồn đầu trước các giao dịch trong hệ thống; lần sau lấy tồn thực tế đã chốt làm tồn đầu. Mỗi lần chốt lưu thu, chi, tồn sổ, kiểm đếm, chênh lệch và ghi chú bàn giao. Đây là biên bản kiểm kê theo thời điểm, không khóa toàn bộ kỳ kế toán. Giao dịch được đánh dấu đã đưa vào lần chốt để không đếm lại khi kế toán xác minh muộn. Chuyển khoản/VNPAY không tính vào tiền mặt.

In chứng từ từ Quản lý thu chi qua hộp thoại in của trình duyệt, có thể lưu PDF. Đây là biên lai nội bộ, không phải tích hợp hóa đơn điện tử.

## Cập nhật cơ sở dữ liệu

Trong thư mục backend:

```powershell
npx prisma db execute --schema prisma/schema.prisma --file prisma/migrations/20261214030000_finance_operations/migration.sql
npm run db:financial-request-status
npx prisma generate
```

Migration bổ sung trường thực hiện/chốt quỹ vào giao dịch và bảng `CASH_CLOSING`; không xóa dữ liệu. Chỉ áp dụng một lần, sau đó khởi động lại backend để sử dụng Prisma Client mới.

Khoản chi/hoàn thủ công cũ đang chờ xác minh được giữ nguyên. Hệ thống chặn thao tác chi lại; kế toán khác người ghi nhận cần kiểm tra chứng từ thực tế rồi xác minh từng khoản. Không tự động phân loại lại lịch sử. Khoản hoàn tự động hủy hợp đồng chưa xác minh vẫn chờ thủ quỹ thực hiện.

Nhập sao kê và ghép giao dịch tự động, đính kèm ảnh chứng từ, khóa kỳ và báo cáo kế toán chuyên sâu chưa nằm trong đợt cập nhật này.
