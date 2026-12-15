# Bổ sung kiến thức cho chatbot

Chỉnh sửa `backend/data/chatbot-faq.json`. Mỗi phần tử trong `faqs` gồm:

```json
{
  "id": 30,
  "category": "chu_de_moi",
  "questions": ["Câu hỏi chính?", "Một cách hỏi tương đương?"],
  "answer": "Câu trả lời đã được xác nhận.\nCó thể xuống dòng để trình bày các bước."
}
```

- Dùng `id` duy nhất; bổ sung nhiều cách hỏi trong `questions`.
- Chỉ đưa nội dung, địa chỉ, quy trình đã được xác nhận vào `answer`.
- Giữ hướng dẫn khớp với các màn hình của sinh viên. Khi đổi quy định, cập nhật cả các FAQ liên quan để tránh mâu thuẫn.
- File phải là JSON hợp lệ: dùng dấu nháy kép, không thêm comment hoặc dấu phẩy cuối danh sách.
- Khởi động lại backend sau khi sửa vì dữ liệu được đọc lúc khởi động. Không cần huấn luyện lại AI hay sửa frontend.

Kiểm tra từ thư mục gốc dự án:

```powershell
node --test backend/test/chatbotFaq.test.js
```

Chatbot ưu tiên tra cứu dữ liệu cá nhân đối với câu hỏi trạng thái phòng, tạm trú, phiếu báo hỏng. Câu hỏi quy trình/hướng dẫn được chuyển sang FAQ. Khi khớp FAQ, chatbot trả nội dung đã soạn trực tiếp; khi không khớp, dịch vụ AI nhận cùng bộ FAQ làm kiến thức tham chiếu và cần `DEEPSEEK_API_KEY` trên backend.

Các chủ đề đã bổ sung: nội quy tổng quan, quy trình thanh toán VNPAY, báo hỏng CSVC và nghiệm thu, địa chỉ hai khu, góp ý/phản ánh. Theo xác nhận của người quản lý dự án: khu 1 là số 99 Nguyễn Chí Thanh; khu 2 là số 3 Cầu Giấy, Hà Nội.
