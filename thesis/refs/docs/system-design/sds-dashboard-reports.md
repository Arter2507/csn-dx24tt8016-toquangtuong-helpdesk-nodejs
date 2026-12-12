# Thiết kế hệ thống: Dashboard và báo cáo

## Thành phần

Dashboard quản trị và báo cáo được tải theo route lazy trong Angular. `AdminDashboard` ghép dữ liệu phiếu, danh mục và tải công việc; `Reports` tính các chỉ số từ dữ liệu phiếu, SLA, lịch sử trạng thái và bộ lọc ngày.

## Luồng dữ liệu

1. Route guard kiểm tra phiên và quyền tương ứng.
2. Dashboard gọi `WorkspaceService` để lấy phiếu trong kỳ, dịch vụ danh mục để lấy nhãn và API workload trong chế độ MySQL.
3. Sự kiện phiếu và timer 30 giây phát yêu cầu tải lại; trạng thái pending/error điều khiển thông báo và nút tải lại.
4. Báo cáo áp dụng bộ lọc ngày, danh mục, đơn vị và chuyên viên trên tập phiếu; tổng hợp theo chủ đề và tạo CSV/bảng tính bằng `report-spreadsheet.ts`.
5. Chi tiết một phiếu mở drawer; xuất và in được thực hiện phía trình duyệt.

## Ranh giới tin cậy

API tiếp tục kiểm tra quyền và phạm vi dữ liệu. Frontend chỉ ẩn hoặc hiện thao tác; kết quả phía máy khách không thay thế kiểm tra quyền backend.

## Thành phần

`src/frontend/src/app/features/overview/`, `src/backend/src/modules/tickets/`, quyền `report:list`.

