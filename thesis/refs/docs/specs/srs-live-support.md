# Đặc tả chức năng: Hỗ trợ trực tiếp

## Phạm vi

Live Support cung cấp hội thoại giữa người gửi và trợ lý tự phục vụ, có thể chuyển sang hàng đợi nhân viên và tạo ticket khi cần.

## Chức năng

- Người gửi chọn tiếng Việt hoặc tiếng Anh, tạo phiên, gửi nội dung, nhận trạng thái nhập và phản hồi theo chuỗi kịch bản tri thức.
- Trợ lý gợi ý bài viết công khai; bộ đếm lần không khớp điều khiển bước chuyển sang nhân viên.
- Nhân viên có quyền `chat:queue` xem hàng đợi, ngữ cảnh người dùng và ticket liên quan, nhận xử lý hoặc chuyển hội thoại thành ticket.
- Người gửi hoặc nhân viên có thể đóng phiên, phản hồi mức độ hữu ích theo quyền tương ứng.
- Trạng thái hội thoại gồm BOT, WAITING, HUMAN, WAITING_AGENT và CLOSED; lý do đóng được lưu cùng phiên.

## Thành phần mã nguồn

- `src/backend/src/modules/live-support/live-support.routes.js`, `live-support.service.js`, `scenarios.json`
- `src/frontend/src/app/features/live-support/`
- `live_support_sessions`, `live_support_messages` và module thông báo.

