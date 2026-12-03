# Đặc tả chức năng: Trò chuyện nội bộ

## Phạm vi

Team Chat hỗ trợ nhân viên có quyền xem phiếu trao đổi trực tiếp theo cá nhân hoặc theo đơn vị đang được phép tham gia.

## Chức năng

- Danh bạ chỉ liệt kê tài khoản hoạt động đã kích hoạt và thuộc cùng tổ chức; tài khoản hiện tại không xuất hiện trong danh sách chat cá nhân.
- Kênh gồm hội thoại trực tiếp một-một và kênh đơn vị. Thành viên kênh đơn vị phụ thuộc đơn vị của nhân sự và quyền quản trị.
- Tin nhắn văn bản tối đa 2.000 ký tự. Backend xác thực người nhận/kênh trước khi đọc hoặc ghi.
- Khi gửi tin, backend phát sự kiện `team-chat` qua hệ thống thông báo đến các thành viên kênh.

## Thành phần mã nguồn

- `src/backend/src/modules/organizations/team-chat.routes.js`
- `src/backend/src/modules/notifications/inbox.js`
- `src/frontend/src/app/features/notifications/team-chat.ts`
- Bảng `team_messages` và migration `worklog_and_help_center`.

