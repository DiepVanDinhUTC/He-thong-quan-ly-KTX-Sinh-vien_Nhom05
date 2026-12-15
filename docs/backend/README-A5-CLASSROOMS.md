# Phòng giảng đường và CSVC A5 NCT

Chạy từ thư mục `backend`:

```sh
npm run seed:locations
npm run seed:a5-classrooms
```

Khởi tạo 9 phòng: 101–103, 201–203, 301–303. Mỗi phòng có 20 bàn học, 40 ghế ngồi, 1 máy chiếu, 1 màn chiếu, 1 bảng viết, 1 bàn giáo viên, 1 ghế giáo viên, 4 quạt trần và 8 đèn chiếu sáng. Ghi chú thiết bị để trống.

Đây là bộ số liệu khởi tạo theo yêu cầu, chưa đối chiếu kiểm kê thực tế. Có thể sửa số lượng và tình trạng trong màn hình **Sơ đồ phòng & cơ sở vật chất**. Chọn khu Nguyễn Chí Thanh → tòa A5 → tầng → phòng để xem CSVC. Chọn tòa sẽ đặt lại bộ lọc loại phòng và tầng.

Phòng giảng đường dùng loại `GIANG_DUONG`, số chỗ nội trú bằng 0 và không có phí nội trú. Có thể thêm hoặc chỉnh sửa phòng giảng đường tại A5; không dùng các phòng này để xếp nội trú.

Lệnh seed chạy trong transaction, bỏ qua phòng và thiết bị đã có, giữ nguyên số lượng/tình trạng được chỉnh sửa. Dừng nếu mã phòng trùng với phòng nội trú hoặc thuộc tòa khác. Không cần thay đổi schema database.
