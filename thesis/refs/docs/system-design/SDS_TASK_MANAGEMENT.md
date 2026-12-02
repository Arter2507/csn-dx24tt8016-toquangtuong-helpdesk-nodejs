# Thiết kế hệ thống: Bàn làm việc tác vụ

## Thành phần

Angular tải module tác vụ theo route. `TasksPage` quản lý danh sách, bộ lọc, lịch, phân trang và biểu mẫu; `DispatchBoard` hiển thị dữ liệu phân công; các component thẻ và editor tách giao diện tác vụ.

## Dữ liệu và API

Backend module `tasks` kiểm tra phiên, vai trò, quyền sở hữu và liên kết phiếu. Prisma schema cùng migration mô tả chi tiết tác vụ, checklist và nhắc hạn cá nhân. Cập nhật tác vụ sử dụng version để phát hiện ghi đè đồng thời khi endpoint hỗ trợ trường phiên bản.

## Luồng cập nhật

Frontend chuẩn hóa dữ liệu nhập, bỏ checklist rỗng và chuyển ngày giờ theo định dạng API trước khi gửi. Sau phản hồi thành công, danh sách/điều phối được tải lại; lỗi API hiển thị theo thông báo nghiệp vụ.

## Thành phần

`src/frontend/src/app/features/tasks/`, `src/backend/src/modules/tasks/`, `src/backend/prisma/schema.prisma`, các migration `task_details` và `personal_task_reminders`.

