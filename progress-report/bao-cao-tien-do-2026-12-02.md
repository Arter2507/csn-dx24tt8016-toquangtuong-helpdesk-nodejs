# Báo cáo tiến độ đồ án ngày 02/12/2026

| Thông tin | Nội dung |
| --- | --- |
| Đề tài | Thiết kế website quản lý yêu cầu hỗ trợ kỹ thuật |
| Sản phẩm | Trạm Hỗ Trợ v1.3.0 |
| Sinh viên thực hiện duy nhất | Tô Quang Tường, MSSV 170124299, lớp DX24TT8016 |
| Giảng viên hướng dẫn | TS. Nguyễn Nhứt Lam |
| Mốc báo cáo | 02/12/2026 |

## Kết quả cập nhật

- Dashboard quản trị bổ sung bộ lọc thời gian, KPI phiếu, biểu đồ trạng thái và khối lượng, hàng đợi điều phối nhanh và tải lại theo sự kiện.
- Dashboard chuyên viên được tổ chức lại theo thông tin công việc và trạng thái xử lý.
- Quản lý phiếu bổ sung nhóm thư mục theo danh mục, đơn vị hoặc thời gian; hỗ trợ ghim, bí danh và màu tùy chỉnh theo tài khoản.
- Báo cáo quản trị hỗ trợ bộ lọc thời gian và nghiệp vụ, nhóm theo danh mục/chuyên viên/SLA/đơn vị, xem chi tiết, xuất CSV/bảng tính và in.
- Drawer phiếu tích hợp hội thoại, ghi chú nội bộ theo quyền, trạng thái hết hạn, thao tác nhanh và tạo hướng dẫn từ phiếu đã hoàn tất.
- Phân quyền bổ sung quyền phân công cho quản trị viên và áp dụng phạm vi chuyên môn cùng đơn vị khi truy vấn, phân công và xử lý phiếu.
- Bàn làm việc tác vụ bổ sung checklist, hạn xử lý, nhắc hạn cá nhân, phân trang cho bảng/Kanban và vùng mở rộng sự kiện lịch.
- Kho tri thức bổ sung cấu trúc quy trình nội dung và liên kết tạo hướng dẫn từ phiếu.
- Cơ cấu tổ chức, danh mục và thiết lập đánh số được cập nhật; schema SQL/Prisma và các migration đi kèm phản ánh thay đổi tác vụ, nhắc hạn và quy trình tri thức.
- Bộ tài liệu SRS/SDS được tách theo dashboard-báo cáo, tác vụ, kho tri thức và không gian xử lý phiếu. Tài liệu nền về luồng người dùng, API, CSDL, kiến trúc và ngăn xếp công nghệ được cập nhật đường dẫn theo cấu trúc repository hiện hành.

## Quản lý thay đổi

Các thay đổi được chia thành commit theo nhóm chức năng và tài liệu. Các commit mã nguồn và tài liệu đã được đẩy lên nhánh `master` sau khi kiểm tra danh sách file được stage. Tiêu đề commit mô tả nội dung chức năng và tuân theo Conventional Commits.

Nhóm cập nhật gồm dashboard quản trị, thư mục phiếu, báo cáo quản trị, drawer, dashboard chuyên viên, RBAC, tác vụ, kho tri thức, cơ cấu tổ chức, danh mục, luồng phiếu, sao lưu, SRS/SDS theo module, tài liệu nền và báo cáo tiến độ.

## Kiểm tra kỹ thuật

- Đối chiếu chức năng và đường dẫn tài liệu với mã nguồn frontend, backend, schema Prisma và migration hiện hành.
- Kiểm tra phạm vi stage của từng commit trước khi tạo commit và push.
- Không chạy build hoặc bộ test ứng dụng trong lượt cập nhật này.
- Docker Desktop và container của ứng dụng đã dừng. Windows service `MySQL267` tiếp tục chạy do phiên hiện tại không có quyền dừng service.

## Trạng thái

Các thay đổi mã nguồn và tài liệu thuộc đợt cập nhật ngày 02/12 đã được push lên repository đồ án. Báo cáo tiến độ này là thay đổi cuối cùng của đợt cập nhật.
