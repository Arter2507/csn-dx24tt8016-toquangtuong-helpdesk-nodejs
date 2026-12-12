# Đặc tả chức năng: Dashboard và báo cáo quản trị

## Phạm vi

Đặc tả bao gồm dashboard điều phối dành cho quản trị viên và báo cáo thống kê theo quyền `report:list`. Frontend triển khai tại `src/frontend/src/app/features/overview/`; API dữ liệu dashboard và báo cáo nằm trong `src/backend/src/modules/tickets/`.

## Dashboard quản trị

- Người dùng chọn khoảng dữ liệu gồm hôm nay, 7 ngày hoặc 30 ngày. Dashboard tải danh sách phiếu được tạo trong khoảng đã chọn, danh mục và tải công việc theo chuyên viên ở chế độ MySQL.
- KPI hiển thị phiếu mới, đang xử lý, chờ khách hàng và tổng số phiếu trong kỳ. Thẻ cảnh báo cho phép lọc nhanh phiếu chưa phân công.
- Biểu đồ khối lượng và trạng thái phản ánh dữ liệu của khoảng thời gian đang chọn. Chỉ số SLA được trình bày cạnh dữ liệu tổng hợp.
- Bảng điều phối nhanh hỗ trợ lọc tất cả, chưa phân công hoặc phiếu nghiêm trọng; mở chi tiết phiếu và thực hiện thao tác phù hợp quyền phiên.
- Tải lại dữ liệu thủ công; dữ liệu cũng được làm mới theo sự kiện phiếu và chu kỳ 30 giây.

## Báo cáo

- Người có quyền báo cáo chọn khoảng ngày, danh mục, đơn vị và chuyên viên; có thể so sánh các khoảng ngày được chọn.
- Báo cáo tổng hợp số tiếp nhận, đã đóng, đang xử lý, quá hạn, tỷ lệ hoàn tất, thời gian xử lý và kết quả SLA.
- Nhóm kết quả theo danh mục, chuyên viên, SLA hoặc đơn vị. Chi tiết phiếu mở bằng drawer.
- Xuất dữ liệu bảng sang CSV hoặc bảng tính và hỗ trợ in báo cáo.
- Thời điểm ngày được diễn giải theo múi giờ Việt Nam. Thời gian xử lý lấy từ dữ liệu hoàn tất và SLA sẵn có trên từng phiếu.

## Quyền truy cập và trạng thái lỗi

Route quản trị và API được giới hạn theo quyền phiên. Trạng thái tải, lỗi truy vấn, không có dữ liệu và thao tác tải lại được hiển thị riêng; lỗi không tạo số liệu thay thế.

## Thành phần mã nguồn

- `src/frontend/src/app/features/overview/admin-dashboard.ts`, `dashboard.html`, `dashboard.css`
- `src/frontend/src/app/features/overview/reports.ts`, `reports.html`, `reports.css`, `report-spreadsheet.ts`
- `src/backend/src/modules/tickets/`

