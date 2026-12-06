# SRS — Quản lý kịch bản chatbot

## Phạm vi

Phân hệ cấu hình kịch bản trả lời tự động cho Chat trực tiếp, gồm danh sách, mô phỏng, biên tập và chuyển trạng thái kịch bản.

## Yêu cầu chức năng

- Người có quyền đọc kịch bản xem danh sách và trạng thái hiện hành.
- Người có quyền biên tập tạo, cập nhật nội dung, điều kiện khớp và phản hồi của kịch bản.
- Kịch bản mới có thể được gửi duyệt; quản trị viên có quyền quản lý trạng thái bật, tắt hoặc lưu trữ.
- Công cụ mô phỏng nhận nội dung thử và trả về kịch bản phù hợp cùng kết quả xử lý, không tạo phiên hỗ trợ thật.
- Bộ máy hỗ trợ tiếng Việt và tiếng Anh, dùng nội dung FAQ/kịch bản đã xuất bản để gợi ý. Khi không khớp đủ điều kiện, luồng live support chuyển câu hỏi vào hàng đợi chuyên viên theo quy tắc hiện hành.

## Giao diện và API

Trang Kịch bản Chatbot cung cấp danh sách, form soạn, mô phỏng và thao tác trạng thái. API chính: `GET/POST /api/v1/bot-scenarios`, `PUT /:id`, `PATCH /:id/state` và `POST /simulate`.
