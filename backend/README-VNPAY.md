# Thanh toán VNPAY

Sinh viên và học viên quân sự có thể thanh toán phí hợp đồng và hóa đơn tháng. Backend kiểm tra chủ hóa đơn, trạng thái, hạn thanh toán và số tiền tối thiểu 5.000 đồng trước khi tạo URL có chữ ký HMAC-SHA512. Mỗi lần mở thanh toán có mã giao dịch riêng; giao dịch cũ vẫn nhận được xác nhận nếu người dùng đã thanh toán ở tab khác.

## Chạy Sandbox tại local

Cấu hình `backend/.env`:

```env
VNPAY_URL=https://sandbox.vnpayment.vn/paymentv2/vpcpay.html
VNPAY_TMN_CODE=<terminal Sandbox do VNPAY cấp>
VNPAY_HASH_SECRET=<secret Sandbox do VNPAY cấp>
VNPAY_BANK_CODE=
VNPAY_RETURN_URL=http://localhost:5000/api/v1/webhooks/vnpay-return
FRONTEND_URL=http://localhost:5173
```

Chạy `npm run dev` từ thư mục gốc. Khởi động lại backend sau khi đổi `.env`. Nếu dùng cổng khác, cập nhật các URL tương ứng. Bỏ trống `VNPAY_BANK_CODE` để chọn phương thức trên cổng thanh toán; chỉ đặt `VNPAYQR` khi merchant đã được bật QR, hoặc `NCB` để chọn thẻ NCB Sandbox.

Không cần tiến trình relay ở cổng 5002. Backend chính nhận kết quả tại `/api/v1/webhooks/vnpay-return`, kiểm tra chữ ký, terminal, mã giao dịch và số tiền rồi dùng chung bộ xử lý IPN. Cơ chế xử lý từ browser return chỉ bật với URL Sandbox chính xác và `NODE_ENV` khác `production`. Sau đó chuyển về `/bill-payment` để giao diện đọc trạng thái đã lưu tại backend.

Bộ relay cũ và lệnh `npm run vnpay:sandbox-relay` vẫn được giữ để tương thích, nhưng không cần cho cấu hình mới.

## Kiểm tra thủ công

1. Đăng nhập sinh viên, mở **Hóa đơn & thanh toán**, chọn hóa đơn chưa thanh toán từ 5.000 đồng.
2. Bấm **Thanh toán VNPAY**, chọn thẻ nội địa và NCB. Dùng thông tin thử nghiệm được công bố tại [VNPAY Demo](https://sandbox.vnpayment.vn/apis/vnpay-demo/).
3. Sau thanh toán, kiểm tra hóa đơn đã thanh toán, biên lai và sổ thu chi. Với phí hợp đồng, hợp đồng chuyển sang `ACTIVE`.
4. Hủy giao dịch và thử lại: hóa đơn vẫn chưa thanh toán, lần thử mới có mã giao dịch khác.
5. Callback lặp không tạo thêm khoản thu. Khoản tiền nhận cho hóa đơn đã thanh toán, hóa đơn tháng đổi số tiền hoặc hợp đồng hết hạn/đã đóng được giữ ở `NEEDS_REVIEW` để bộ phận thu phí đối soát.

## Production

```env
NODE_ENV=production
VNPAY_URL=https://pay.vnpay.vn/vpcpay.html
VNPAY_TMN_CODE=<terminal production>
VNPAY_HASH_SECRET=<secret production>
VNPAY_BANK_CODE=
VNPAY_RETURN_URL=https://<backend-domain>/api/v1/webhooks/vnpay-return
FRONTEND_URL=https://<frontend-domain>
```

Đăng ký IPN HTTPS công khai với merchant VNPAY:

```text
https://<backend-domain>/api/v1/webhooks/vnpay-ipn
```

Trong production, browser return chỉ xác thực kết quả và chuyển về giao diện. Chỉ IPN server-to-server cập nhật thanh toán. Nếu IPN chưa đến, giao diện đợi đối soát, không tự coi tham số trên trình duyệt là thanh toán thành công. Giao dịch cơ sở dữ liệu dùng mức cô lập Serializable và thử lại khi gặp xung đột ghi.

## Cơ sở dữ liệu và kiểm thử

Nếu cơ sở dữ liệu chưa có bảng VNPAY_PAYMENT, chạy từ `backend`:

```powershell
npx prisma db execute --file .\migrations\20261023_vnpay_invoice_payments.sql --schema .\prisma\schema.prisma
npx prisma generate
```

Kiểm thử không gọi ngân hàng hoặc ghi cơ sở dữ liệu thật:

```powershell
node --test test/vnpayPayment.test.js test/vnpaySandboxRelay.test.js test/contractPaymentEnforcement.test.js
```

Tham khảo [đặc tả kết nối VNPAY 2.1.0](https://sandbox.vnpayment.vn/apis/docs/thanh-toan-pay/pay.html).
