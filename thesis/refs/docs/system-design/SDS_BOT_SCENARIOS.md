# SDS — Quản lý kịch bản chatbot

## Thành phần

- Backend: `modules/live-support/scenario.routes.js`, `bot-scenarios.js`, `scenarios.json` và dịch vụ live support.
- Frontend: `features/live-support/bot-scenarios.*`.
- Dữ liệu: model kịch bản và các trạng thái được khai báo trong Prisma/migration.

## Luồng xử lý

API danh sách và mô phỏng kiểm tra quyền `scenario:list`/`scenario:write`. Tạo và sửa kịch bản dùng validation trước khi lưu. Thay đổi trạng thái yêu cầu `scenario:manage`. Bộ máy live support chuẩn hóa nội dung người dùng, dò FAQ và kịch bản theo ngôn ngữ, lựa chọn phản hồi phù hợp và tăng bộ đếm không khớp. Khi đạt ngưỡng chuyển tiếp, phiên được đưa vào hàng đợi `WAITING_AGENT`.

Mô phỏng gọi chung bộ máy khớp nhưng không tạo phiên, không ghi thông điệp nghiệp vụ và không phát sự kiện cho người dùng.
