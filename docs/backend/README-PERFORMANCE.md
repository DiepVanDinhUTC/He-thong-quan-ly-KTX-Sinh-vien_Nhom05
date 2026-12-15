# Hiệu năng truy vấn — kiểm tra ngày 13/12/2026

## Đã xác nhận và xử lý

- CSVC đã lọc tại SQL, bỏ quan hệ thành viên; payload A5 giảm từ 210568 xuống 16198 byte.
- Bật `relationJoins` cho Prisma 5.21.1 để giảm lượt truy vấn qua mạng. Đây là tính năng Preview; cần generate client khi triển khai. [Tài liệu Prisma](https://www.prisma.io/docs/orm/v6/prisma-client/queries/relation-queries#relation-load-strategies-preview).
- Bổ sung index `HopDong(maPhong, trangThai)` và `HopDong(maSinhVien, trangThai, ngayTao)` vào database hiện tại. EXPLAIN ANALYZE trước đó ghi nhận quét bảng hợp đồng 360 lần, mỗi lần loại 252 dòng. Sau index, kế hoạch dùng Index Scan; truy vấn kiểm tra giảm từ 16,493 xuống 1,877 ms.

## So sánh trên cùng dữ liệu

Trung vị ba lượt mỗi trường hợp sau khi bổ sung index. Hai chiến lược dùng cùng database và controller. Đây là phép đo tuần tự, chưa gồm HTTP, render hoặc tải đồng thời. Số SQL gồm cả lệnh quản lý kết nối/transaction.

| Luồng | Query (ms) | Join (ms) | Số SQL: Query → Join |
| --- | ---: | ---: | --- |
| Sơ đồ phòng | 1312 | 501 | 11 → 4 |
| CSVC A5 | 727 | 301 | 7 → 4 |
| Sinh viên | 892 | 433 | 8 → 4 |
| Dashboard | 1643 | 947 | 37–38 → 28 |
| Hợp đồng | 707 | 767 | 6 → 4 |
| Hóa đơn tháng | 1347 | 611 | 13 → 8–9 |
| Hồ sơ tài khoản sinh viên | 1667 | 308 | 14 → 4 |
| Đọc tài khoản trong middleware xác thực | 553 | 291 | 6 → 4 |

Danh sách hợp đồng không cải thiện rõ nên giữ chiến lược query riêng. Benchmark không đăng nhập bằng mật khẩu; phần middleware giả lập kết quả xác minh JWT và chỉ đo đọc tài khoản thật.

Script đối chiếu nội dung phản hồi sau khi chuẩn hóa thứ tự các mảng, không in dữ liệu cá nhân. Kiểm thử nghiệp vụ riêng kiểm tra trạng thái, phân quyền và thứ tự ưu tiên. Log chỉ có số liệu: `performance-read-results.log` và `performance-auth-results.log`.

## Chạy và triển khai

Từ thư mục backend:

```sh
npm run db:generate
npm run db:performance-indexes
npm run benchmark:reads
# Đo riêng một luồng:
npm run benchmark:reads -- --case=auth-guard
```

Khởi động lại backend sau khi generate client. Postinstall đã thêm bước generate cho bản cài mới. Không cần chạy db push toàn bộ schema. Script index có giới hạn chờ khóa 3 giây, thời gian thực thi 10 giây và chạy lại không tạo trùng.

Để điều tra với cách đọc cũ, đặt `PRISMA_RELATION_LOAD_STRATEGY=query` rồi khởi động lại backend. Cờ áp dụng các thao tác đọc của client dùng chung; không đổi isolation của transaction ghi. Benchmark có thể tự đổi chiến lược, nên hãy bỏ cờ này khi chạy benchmark.

## Cần làm tiếp khi dữ liệu tăng

- Chuyển đồng bộ phân trang, tìm kiếm, bộ lọc và thứ tự ưu tiên của sinh viên/hợp đồng/tài sản xuống API và SQL; hiện vẫn phân trang trên trình duyệt.
- Dashboard còn tổng hợp nhiều bản ghi trong JavaScript: chuyển aggregate/groupBy sau khi đối chiếu từng chỉ tiêu bằng test.
- Đo HTTP end-to-end và p95 khi có tải đồng thời trên máy triển khai thật. Truy vấn SELECT 1 từng mất 261 ms; kiểm tra vùng backend–database và pool trước khi đổi thông số.
- Chưa thêm cache hoặc thay pool. Cache sau này phải gắn với phạm vi quyền và vô hiệu khi cập nhật.

## Tối ưu cổng sinh viên

Đã bỏ truy vấn tài khoản lặp giữa middleware và `/auth/me`: middleware riêng đọc hồ sơ đầy đủ rồi chuyển cho controller trong cùng request. Mỗi request vẫn kiểm tra tài khoản trong database; khóa tài khoản và đổi vai trò có hiệu lực như trước. Chế độ thử tài khoản trả đúng hồ sơ sinh viên được chọn.

Danh sách yêu cầu lưu trú và đăng ký dịch vụ dùng mã sinh viên đã xác thực, bỏ lần đọc lại sinh viên và hợp đồng không sử dụng. Các truy vấn hợp đồng, hóa đơn tháng và VNPAY độc lập chạy song song; phép tổng hợp khoản hoàn vẫn chờ danh sách hóa đơn để giữ phạm vi dữ liệu.

Frontend gộp các lần đọc hồ sơ đang chạy theo token và tài khoản thử, không cache kết quả đã hoàn tất. Khung sinh viên không tải lại hồ sơ mỗi lần đổi trang. Phần chuyển/trả phòng dùng hồ sơ từ trang phòng ở, và chỉ tải phòng trống khi hợp đồng đang hiệu lực, không có yêu cầu chờ xử lý.

Đo ngày 13/12/2026 trên cùng tài khoản và database, trung vị 3 lượt cho mỗi luồng:

| Luồng | Trước (ms) | Sau (ms) | Số SQL trước → sau |
| --- | ---: | ---: | ---: |
| Hồ sơ: middleware + controller | 679 | 346 | 8 → 4 |
| Hóa đơn và thanh toán: controller | 1001 | 298 | 12 → 12 |
| Yêu cầu lưu trú: controller | 1093 | 317 | 12 → 4 |
| Đăng ký dịch vụ: controller | 1181 | 326 | 12 → 4 |

Đây là thời gian backend với database qua mạng, chưa gồm HTTP, tải đồng thời hoặc render trình duyệt. Kích thước phản hồi trước/sau bằng nhau ở bốn trường hợp; kiểm thử riêng xác nhận phạm vi sinh viên, phân quyền, biên lai và số tiền hoàn. Lượt đầu của thanh toán sau tối ưu vẫn mất 1017 ms; các lượt tiếp theo 289 và 298 ms, nên vẫn có biến động kết nối.

Chạy lại benchmark chỉ đọc từ thư mục backend:

```sh
npm run benchmark:student
```

Script không ghi database và chỉ in số liệu thời gian, số SQL, kích thước phản hồi. Cần khởi động lại backend đang chạy và tải lại frontend để áp dụng mã mới; không cần migration cho thay đổi này.
