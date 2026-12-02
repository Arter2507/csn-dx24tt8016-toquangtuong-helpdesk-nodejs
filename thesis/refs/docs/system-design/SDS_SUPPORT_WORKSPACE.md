# Thiết kế hệ thống: Không gian xử lý phiếu

## Thành phần

`Workspace` điều phối bộ lọc, danh sách, tổng hợp theo thư mục và lựa chọn phiếu. `TicketFolders` tạo nhóm theo danh mục, đơn vị hoặc thời gian; tùy chỉnh tên, ghim và màu lưu trong local storage theo tài khoản. `QuickTicket` tải chi tiết, lịch sử, SLA và các thao tác trong drawer.

## Hội thoại

`DrawerConversation` lấy bình luận từ `/api/v1/tickets/:id/comments`, tải lại khi nhận sự kiện phiếu hoặc theo chu kỳ 30 giây, và khóa nhập khi phiên chat hết hạn hoặc phiếu đã gộp. Backend kiểm tra quyền bình luận, trạng thái phiếu và quyền ghi chú nội bộ.

## Danh mục và quyền

Frontend quản lý cây danh mục và quy tắc hiển thị; backend `categories` kiểm tra quyền quản lý, tính duy nhất của mã và các ràng buộc với phiếu. Các thao tác phiếu được thực thi tại `tickets` với kiểm tra quyền ở API.

## Thành phần

`src/frontend/src/app/features/workspace/`, `src/frontend/src/app/features/categories/`, `src/backend/src/modules/tickets/`, `src/backend/src/modules/categories/`.

