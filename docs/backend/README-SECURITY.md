# Redis, Helmet và giới hạn tần suất API

Backend yêu cầu Node.js 22 trở lên. Cài thư viện từ thư mục gốc:

```powershell
npm --prefix backend install --legacy-peer-deps
```

## Hành vi mặc định

Helmet thêm các HTTP header bảo mật cho mọi phản hồi, bao gồm health check và lỗi giới hạn. HSTS và CSP `upgrade-insecure-requests` chỉ bật khi `NODE_ENV=production`, để localhost vẫn dùng được HTTP. Frontend React tiếp tục được phục vụ riêng như hiện tại.

Giới hạn tính theo IP. IPv6 dùng nhóm subnet mặc định của `express-rate-limit` để hạn chế đổi địa chỉ trong cùng subnet nhằm né giới hạn. Mỗi loại có bộ đếm riêng:

| Phạm vi | Mặc định | Biến cấu hình |
| --- | --- | --- |
| `/api/v1/*` | 300 yêu cầu/phút | `API_RATE_LIMIT_MAX`, `API_RATE_LIMIT_WINDOW_MS` |
| `POST /api/v1/auth/login` | 10 yêu cầu/15 phút | `LOGIN_RATE_LIMIT_MAX`, `AUTH_RATE_LIMIT_WINDOW_MS` |
| `POST /api/v1/auth/forgot-password` | 5 yêu cầu/15 phút | `PASSWORD_RESET_RATE_LIMIT_MAX`, `AUTH_RATE_LIMIT_WINDOW_MS` |
| `POST /api/v1/auth/reset-password` | 5 yêu cầu/15 phút | `PASSWORD_RESET_RATE_LIMIT_MAX`, `AUTH_RATE_LIMIT_WINDOW_MS` |
| `POST /api/v1/chatbot/message` | 30 yêu cầu/phút | `CHATBOT_RATE_LIMIT_MAX`, `CHATBOT_RATE_LIMIT_WINDOW_MS` |

Giới hạn riêng áp dụng đồng thời với giới hạn chung và đếm cả yêu cầu thành công lẫn thất bại. Các giá trị phải là số nguyên dương; thời gian tính bằng mili giây. Nếu vượt ngưỡng, backend trả `429`:

```json
{
  "success": false,
  "code": "RATE_LIMIT_EXCEEDED",
  "message": "Bạn gửi quá nhiều yêu cầu. Vui lòng thử lại sau."
}
```

Header `Retry-After` cho biết số giây cần chờ; `RateLimit` và `RateLimit-Policy` mô tả hạn mức. CORS cho phép frontend đọc các header này. Yêu cầu bị chặn dừng trước bước parse JSON và gọi controller.

`GET /api/health`, `GET /api/v1/health` và CORS preflight không tiêu thụ hạn mức. Hai callback `GET /api/v1/webhooks/vnpay-ipn` và `GET /api/v1/webhooks/vnpay-return` được miễn giới hạn chung để VNPAY có thể gửi lại kết quả thanh toán; controller vẫn kiểm tra chữ ký và thông tin giao dịch. Webhook ngân hàng vẫn chịu giới hạn chung. Health chỉ báo tiến trình HTTP còn hoạt động, không xác nhận Redis hoặc database sẵn sàng.

## Bật Redis

Khi `REDIS_URL` trống, backend dùng bộ nhớ trong tiến trình, phù hợp để chạy local một backend. Các bộ đếm mất khi khởi động lại và không được chia sẻ giữa các tiến trình.

Để chạy Redis local, khởi động Docker Desktop rồi chạy từ thư mục gốc:

```powershell
npm --prefix backend run redis:up
```

Thêm vào `backend/.env`, sau đó khởi động lại backend:

```dotenv
REDIS_URL=redis://127.0.0.1:6379
REDIS_KEY_PREFIX=ktx:
```

```powershell
npm run dev
```

Compose chỉ mở cổng Redis trên `127.0.0.1` và lưu dữ liệu trong named volume. Dừng bằng `npm --prefix backend run redis:down`; lệnh này giữ volume. Cấu hình Compose dùng cho phát triển local. Với Redis từ nhà cung cấp, đặt URL có xác thực và dùng `rediss://` nếu dịch vụ yêu cầu TLS; không đưa thông tin kết nối thật vào Git.

Khi triển khai nhiều backend, tất cả phải dùng cùng Redis, `REDIS_KEY_PREFIX` và cấu hình hạn mức. Dùng prefix khác nhau cho các môi trường dùng chung một Redis. Redis hiện lưu bộ đếm có TTL, không cache dữ liệu sinh viên hay dữ liệu nghiệp vụ.

Khi đã cấu hình `REDIS_URL`, backend yêu cầu kết nối Redis thành công trước khi mở cổng HTTP. Nếu Redis lỗi trong lúc chạy, API chịu giới hạn trả `503`, mã `RATE_LIMIT_UNAVAILABLE` và `Retry-After: 5`; không tự chuyển sang bộ đếm riêng hoặc bỏ qua giới hạn. Client thử kết nối lại tối đa 3 lần, sau đó cần khởi động lại backend khi Redis đã hoạt động. Health và hai callback VNPAY vẫn truy cập được trong lúc Redis gián đoạn.

## Chạy sau reverse proxy

Mặc định backend không tin `X-Forwarded-For`. Khi dùng Nginx/proxy, khai báo đúng địa chỉ hoặc subnet của proxy trong `TRUST_PROXY`. Ví dụ proxy chạy cùng máy:

```dotenv
TRUST_PROXY=loopback
```

Nhiều subnet phân cách bằng dấu phẩy. Chỉ tin các proxy thực sự kiểm soát và cấu hình proxy ghi đè header từ client. Không dùng `true` hoặc số hop tùy ý. Nếu không có proxy, để trống. Các client chung IP/NAT sẽ chia sẻ hạn mức; điều chỉnh ngưỡng theo số người dùng thực tế.

## Kiểm thử

```powershell
npm --prefix backend test
```

`test/httpSecurity.test.js` kiểm tra header, CORS, giới hạn API/đăng nhập/đặt lại mật khẩu/chatbot, thời gian hết hạn, proxy giả, IPv6, bộ đếm Redis chia sẻ và lỗi kết nối. Adapter Redis được kiểm tra bằng client giả lập trong bộ kiểm thử mặc định.

Để chạy thêm kiểm thử với Redis thật, dùng Redis dành cho kiểm thử:

```powershell
$env:REDIS_TEST_URL = 'redis://127.0.0.1:6379'
node --test backend/test/httpSecurity.test.js
Remove-Item Env:REDIS_TEST_URL
```

Kiểm thử tạo prefix riêng và chỉ xóa các key của lần chạy đó, không xóa database. Nếu thiếu `REDIS_TEST_URL`, ca Redis thật được đánh dấu bỏ qua.

Tham khảo API thư viện: [Helmet](https://github.com/helmetjs/helmet), [express-rate-limit](https://express-rate-limit.mintlify.app/overview), [RedisStore](https://github.com/express-rate-limit/rate-limit-redis).
