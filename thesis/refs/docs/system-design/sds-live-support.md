# Thiết kế hệ thống: Hỗ trợ trực tiếp

## Luồng

Frontend tạo phiên qua `/api/v1/live-support`, tải hội thoại và gửi sự kiện typing/message. Backend lưu trạng thái phiên, kiểm tra quyền, ghép bài viết tri thức công khai và trả phản hồi bot theo `scenarios.json`.

Khi cần nhân viên, phiên chuyển sang `WAITING_AGENT`; Dispatcher đọc queue, lấy context và thực hiện claim/close/convert. Chuyển đổi tạo ticket qua service nghiệp vụ dùng chung và liên kết phiên với phiếu.

## Quyền và dữ liệu

API phân biệt `chat:list`, `chat:view`, `chat:edit`, `chat:queue`, `chat:claim`, `chat:close`, `chat:convert` và quyền `ticket:view` khi đọc ngữ cảnh phiếu. Nội dung session/message gắn với tổ chức và tài khoản, giới hạn kết quả theo cursor.

## Thành phần

`src/backend/src/modules/live-support/`, `src/frontend/src/app/features/live-support/`, `src/backend/src/modules/notifications/`.

