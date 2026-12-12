# Thiết kế hệ thống: Trò chuyện nội bộ

## Luồng dữ liệu

1. Shell Angular hiển thị `TeamChat` khi phiên có quyền `ticket:view` và vai trò nhân viên phù hợp.
2. `GET /api/v1/team-chat/directory` trả danh bạ nhân viên và danh sách kênh đơn vị khả dụng.
3. `GET`/`POST /api/v1/team-chat/:kind/:id` tải tối đa 100 tin mới nhất hoặc ghi một tin nhắn.
4. Backend dựng tập người nhận từ membership, vai trò và unit scope; sự kiện được phát qua inbox/SSE.
5. Truy vấn luôn giới hạn `organization_id`; dữ liệu tin nhắn lưu trong `team_messages`.

## Kiểm soát truy cập

Middleware kiểm tra quyền xem phiếu. API kiểm tra lại người nhận và kênh ở mỗi yêu cầu; ID không thuộc danh bạ/kênh được trả về như tài nguyên không tồn tại.

## Thành phần

`src/backend/src/modules/organizations/team-chat.routes.js`, `src/backend/src/modules/notifications/inbox.js`, `src/frontend/src/app/features/notifications/team-chat.ts`, Prisma model `TeamMessage`.

