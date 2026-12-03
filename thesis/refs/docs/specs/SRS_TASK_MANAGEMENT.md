# Đặc tả chức năng: Bàn làm việc và quản lý tác vụ

## Phạm vi

Bàn làm việc gom tác vụ cá nhân, giao việc và điều phối của Dispatcher. Giao diện nằm tại `src/frontend/src/app/features/tasks/`; API và lưu trữ thuộc module tác vụ backend.

## Chức năng

- Danh sách tác vụ hiển thị theo bảng, bảng Kanban, lịch và bàn điều phối; dữ liệu có phân trang và giới hạn số dòng.
- Tác vụ liên kết được với phiếu hỗ trợ, người phụ trách, trạng thái, hạn xử lý, checklist và nhắc hạn cá nhân.
- Người dùng có quyền tạo hoặc sửa tác vụ theo phạm vi vai trò; Dispatcher xem bảng điều phối và tạo tác vụ liên quan phiếu.
- Vai trò tùy chỉnh có thể giới hạn dữ liệu tác vụ theo cá nhân, đơn vị hoặc toàn tổ chức thông qua `task_scope`.
- Bàn điều phối hiển thị trạng thái tải, cập nhật và phân công tác vụ; lịch hiển thị tối đa hai tác vụ trực tiếp mỗi ngày và gom phần còn lại trong vùng mở rộng.
- Khi tạo hoặc cập nhật, frontend kiểm tra dữ liệu ngày và chuẩn hóa checklist trước khi gửi API.

## Lưu trữ

Schema Prisma và migration trong `src/backend/prisma/migrations/` lưu chi tiết tác vụ, checklist, nhắc hạn cá nhân và liên kết phiếu. API xác thực quyền, kiểm tra dữ liệu và trả trạng thái nghiệp vụ cho giao diện.

## Thành phần mã nguồn

- `src/frontend/src/app/features/tasks/`
- `src/backend/src/modules/tasks/`
- `src/backend/prisma/schema.prisma` và migration tác vụ


