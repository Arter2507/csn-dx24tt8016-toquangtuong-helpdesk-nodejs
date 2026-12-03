# Thiết kế hệ thống: Quản trị vai trò và phạm vi dữ liệu

## Thành phần

`access-roles.routes.js` cung cấp danh mục quyền, lựa chọn vai trò, cấu hình vai trò mặc định, lưu vai trò truy cập tùy chỉnh và xóa vai trò. Middleware `requirePermission` chặn endpoint theo quyền của phiên.

## Tính quyền hiệu lực

`permissions.js` kết hợp quyền built-in với quyền bổ sung đã được giới hạn bởi danh mục cho phép. Vai trò tùy chỉnh được lọc theo quyền nền và phạm vi dữ liệu; cấu hình riêng cho tác vụ sử dụng `task_scope`, độc lập với `data_scope`.

## Ranh giới kiểm soát

Frontend `Session` phục vụ guard và trình bày giao diện. API và truy vấn repository xác minh quyền, vai trò mục tiêu, tổ chức và phạm vi dữ liệu trên mỗi thao tác. Giá trị quyền từ client không được dùng để cấp quyền ở backend.

## Thành phần

`src/backend/src/modules/organizations/`, `src/frontend/src/app/features/directory/access-roles.ts`, `src/frontend/src/app/core/auth/session.ts`, schema Prisma và migrations `access_roles`, `routing_and_role_governance`, `chat_and_data_scope`, `role_task_scope`.

