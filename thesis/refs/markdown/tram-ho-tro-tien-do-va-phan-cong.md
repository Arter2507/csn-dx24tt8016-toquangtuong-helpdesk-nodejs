# Trạm Hỗ Trợ — chức năng, tiến độ và kế hoạch thực hiện

Cập nhật **29/11/2026** · Bản **v1.3.0**

## Chức năng hiện có

| Hạng mục | Phạm vi đã chạy được |
| --- | --- |
| Nhiệm vụ nhóm | Điều phối phiếu, kéo thả công việc, lịch và danh sách. Gắn nhiều mã phiếu có thật và mở lại chi tiết từ mã. |
| Quản trị | Tổng quan, biểu đồ trạng thái, hàng đợi chưa phân công. |
| Chuyên viên | Công việc theo ngày, lịch tuần, ghi chú trình duyệt, lối tắt việc được giao; chuyển góc nhìn người gửi. |
| Người dùng | Help Center tại `/` có kho hướng dẫn, FAQ, gửi phiếu, thẻ yêu cầu cá nhân, thông báo và hồ sơ. |
| Quản lý yêu cầu | Tìm mã một phần, gợi ý, lọc trực tiếp, cỡ trang 5–100, bảng ngay trong thư mục, trao đổi và thư viện ảnh đính kèm. Quản trị viên có thể xóa mềm, phân công hoặc gộp nhiều phiếu. |
| Kho hướng dẫn | Tìm trực tiếp, mở hoặc lưu trữ từ bảng quản lý. Trình soạn hỗ trợ định dạng, hình ảnh và xem trước. |
| Tổ chức và phân quyền | Cơ cấu bốn vai trò, ba chế độ xem, hồ sơ nhân sự, tự đăng ký, chờ cấp quyền và kích hoạt qua liên kết. |
| Người dùng và danh mục | Danh mục chung dẫn tới người dùng và loại phiếu. Tạo/sửa và bật/ngưng sử dụng vẫn giữ lịch sử. |
| Báo cáo | Lọc ngày tạo / loại / trạng thái, biểu đồ, bảng, CSV. |
| Hồ sơ, cài đặt, thông báo | Sửa hồ sơ qua MySQL, theme sáng/tối/theo thiết bị, giảm chuyển động, ngôn ngữ, tùy chọn toast. Nút chuông và trang thông báo dùng chung trạng thái đã đọc. |
| Sao lưu | Tạo bản ZIP thủ công hoặc theo lịch khi mở web. Có tiến độ, lịch sử, tải bản sao và khôi phục từ lịch sử. |
| Giao diện | Phase -1, Trạm Hỗ Trợ, VI/EN, sáng/tối, loading, chuyển trang, sidebar. |
| Công cụ và CSDL | Docker Compose cho Angular, Express và MySQL. Có lệnh pnpm dev, build, check và stop; migration tự động khi khởi động MySQL. |

Local và cấu hình production đều dùng MySQL. Bộ local có 10 phiếu nhiều ngày và 7 nhiệm vụ. Trang hồ sơ theo tab, thông báo, tệp và sao lưu đọc dữ liệu thực từ API. Chế độ bộ nhớ phục vụ bộ kiểm thử nhanh.

## Kế hoạch thực hiện cá nhân

Đồ án do **Tô Quang Tường (MSSV 170124299)** thực hiện. Giảng viên hướng dẫn theo dõi tiến độ trên repository đồ án cá nhân theo quy định của trường.

| Mã | Hạng mục thực hiện | Trạng thái tại mốc báo cáo | Kết quả / tiêu chí |
| --- | --- | --- | --- |
| 1 | Xây dựng cấu trúc dữ liệu, migration, seed MySQL và API CRUD cho tài khoản, danh mục, phiếu. | Đã triển khai | Docker tạo database, áp dụng migration và nạp dữ liệu thử; giao diện đọc dữ liệu từ MySQL. |
| 2 | Xây dựng đăng nhập, phiên, phân quyền đa vai trò và quản lý tổ chức. | Đã triển khai | Vai trò lấy từ API; kiểm tra quyền hợp lệ và từ chối thao tác ngoài quyền. |
| 3 | Hoàn thiện giao diện ba vai trò, Help Center, trạng thái, i18n, chủ đề và màn hình nhỏ. | Đã triển khai | Các luồng chính hoạt động trên desktop và mobile; hỗ trợ Edge cùng Chromium. |
| 4 | Tích hợp luồng phiếu, phân công, trao đổi, tệp, thông báo, dashboard, nhiệm vụ và sao lưu. | Đã triển khai | Kiểm tra quyền, lịch sử, cập nhật dữ liệu và khôi phục trên MySQL thử. |
| 5 | Hoàn thiện báo cáo, Docker production, kiểm thử và minh chứng đồ án. | Đang hoàn thiện | Kết quả và giới hạn được ghi theo từng báo cáo; cấu hình production có hướng dẫn riêng. |

### Kiểm chứng và các mốc tiếp theo

Xem [báo cáo tiến độ ngày 29/11/2026](../../progress-report/bao-cao-tien-do-2026-11-29.md) và [kế hoạch IAM/RBAC](ke-hoach-iam-rbac.md).

Đợt này bổ sung tìm và lọc trực tiếp, menu chuột phải và nền đọc rõ hơn cho hộp thoại. Sinh viên thực hiện hoàn thiện Help Center, thư mục phiếu, trình soạn bài, nhiệm vụ, quyền API và bảo toàn liên kết dữ liệu khi sao lưu. [Sitemap và kịch bản nghiệm thu](giao-dien-v1.3.0.md)

### Mốc 16/11/2026

- Cơ sở dữ liệu: `prisma/migrations`, `sql/helpdesk-schema.sql`, `sql/helpdesk-sample-data.sql`, `pnpm db:sample` và repository MySQL users/tickets/categories đã chạy với 5 phiếu trên web.
- Môi trường: hướng dẫn README, `.env.example` và script pnpm gốc repository (`typecheck:lint` / `build` / `re-build` / `dev`).

## Kế hoạch hoàn thiện đồ án

1. **Chốt hợp đồng.** Route, payload, mã lỗi, ma trận quyền, trạng thái ticket, dữ liệu mẫu — trước khi nối UI vào auth MySQL.
2. **Tích hợp luồng cốt lõi.** Auth + API theo contract; UI ưu tiên; thử tạo → phân công → xử lý.
3. **Hoàn thiện dữ liệu và báo cáo.** Lịch sử, tệp, thông báo, thống kê, sao lưu/phục hồi.
4. **Nghiệm thu và nộp bài.** Ảnh, slide, ERD, tài liệu API, hướng dẫn môi trường, chứng cứ kiểm thử.

[Hướng dẫn chạy](../../README.md) · [Thiết kế API](api-contract-demo.md) · [Thiết kế CSDL](database-demo.md) · [Mẫu giao diện](../Phase-1-Design-UI/) · [Các báo cáo tiến độ](../../progress-report/)
