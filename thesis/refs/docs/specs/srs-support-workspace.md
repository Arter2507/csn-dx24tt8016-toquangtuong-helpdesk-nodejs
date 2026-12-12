# Đặc tả chức năng: Không gian xử lý phiếu và danh mục

## Phạm vi

Không gian phiếu quản lý danh sách, lọc, thao tác hàng loạt, chi tiết nhanh, thư mục và danh mục nghiệp vụ. Các hành vi UI được triển khai trong `src/frontend/src/app/features/workspace/` và `categories/`; dữ liệu được xử lý bởi module `tickets/` và `categories/` backend.

## Quản lý phiếu

- Danh sách lọc theo trạng thái, mức ưu tiên, người yêu cầu, người xử lý, danh mục và phạm vi hiển thị của phiên.
- Thao tác nhanh hỗ trợ cập nhật trong giới hạn quyền phiên; thao tác hàng loạt áp dụng lựa chọn hiện tại và phản hồi kết quả từng nhóm.
- Drawer hiển thị thông tin phiếu, lịch sử, SLA và hội thoại. Nhân viên xử lý có thể gửi ghi chú nội bộ; người gửi có thể bình luận theo điều kiện trạng thái và quyền.
- Hội thoại làm mới theo sự kiện phiếu hoặc chu kỳ, ngừng nhận nội dung khi thời hạn chat đã hết hoặc phiếu được gộp.
- Kỹ thuật viên đang xử lý có thể ghi Worklog nội bộ, đính kèm minh chứng và nhắc nhân sự liên quan; người gửi không xem nội dung Worklog.
- Nhóm danh mục có thể yêu cầu ảnh nghiệm thu khi hoàn tất phiếu. Backend từ chối chuyển trạng thái nếu thiếu tệp ảnh hợp lệ.
- Khi hoàn tất, báo cáo xử lý được lưu thành sự kiện RESOLUTION trong luồng trao đổi và lịch sử phiếu.

## Thư mục phiếu

- Nhóm phiếu theo danh mục, đơn vị hoặc thời gian tạo.
- Hiển thị số lượng tổng và đang xử lý, cho phép lọc danh sách theo phạm vi thư mục.
- Người dùng có thể đặt bí danh, ghim và chọn màu cá nhân; tùy chỉnh giao diện lưu theo tài khoản trên trình duyệt.
- Danh mục cho phép tổ chức cấu hình thông tin và quy tắc mã phiếu; backend kiểm tra trùng mã và quyền quản lý.

## Thành phần mã nguồn

- `src/frontend/src/app/features/workspace/`
- `src/frontend/src/app/features/categories/`
- `src/backend/src/modules/tickets/`
- `src/backend/src/modules/categories/`
