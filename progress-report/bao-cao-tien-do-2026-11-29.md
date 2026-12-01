# Báo cáo tiến độ đồ án ngày 29/11/2026

| Thông tin | Nội dung |
| --- | --- |
| Đề tài | Thiết kế website quản lý yêu cầu hỗ trợ kỹ thuật |
| Sản phẩm | Trạm Hỗ Trợ v1.3.0 |
| Sinh viên thực hiện duy nhất | Tô Quang Tường, MSSV 170124299, lớp DX24TT8016 |
| Giảng viên hướng dẫn | TS. Nguyễn Nhứt Lam |
| Mốc báo cáo | 29/11/2026 |

## Kết quả thực hiện

- Help Center trở thành trang chủ, có tìm kiếm, FAQ, Kho hướng dẫn và thẻ theo dõi phiếu cá nhân. Cổng quản lý được đặt tại `/admin-management`; điều hướng theo vai trò và phiên đăng nhập được duy trì.
- Bảng quản lý hỗ trợ lọc, tìm kiếm, phân trang, tùy chỉnh cột và mở ngăn xem nhanh. Luồng tạo phiếu nhận nhiều tệp; nhiệm vụ nhóm liên kết nhiều mã phiếu.
- Kho hướng dẫn hỗ trợ chỉnh sửa nội dung định dạng, liên kết và ảnh. Quyền xem nội dung nội bộ được giới hạn theo vai trò.
- Chat trực tiếp cho phép trợ lý trả lời theo kịch bản và chuyển phiên đến tổng đài viên. Tổng đài viên có thể kết thúc phiên hoặc chuyển hội thoại thành phiếu.
- Bổ sung phân công tự động theo mức ưu tiên, chuyên môn và tải công việc; sự kiện phân công được lưu vào lịch sử. Cơ cấu phòng ban và quyền nhân sự có màn hình quản lý riêng.

## Kiểm chứng đã ghi nhận

- Backend trên MySQL đạt 11/11 ca; frontend đạt 4/4 ca. Playwright trên Edge đạt 11 kiểm tra ở độ rộng 1440 px và 390 px.
- TypeScript, Prettier, ESLint và build Angular thành công. Gói khởi tạo khoảng 609 kB, cao hơn ngưỡng cảnh báo 500 kB.
- Kiểm tra gồm Help Center, điều hướng và phân quyền, gợi ý phiếu, danh sách nhân sự, liên kết nhiệm vụ, chỉnh sửa bài hướng dẫn, giao diện nhỏ và chuyển hội thoại thành phiếu.
- Các lượt chạy dùng Docker, MySQL và dữ liệu cục bộ. SMTP, webhook và kiểm tra trên môi trường triển khai không thuộc đợt kiểm tra này.

## Hướng phát triển

Theo dõi dung lượng gói Angular, hoàn thiện cấu hình SMTP/webhook theo môi trường triển khai và tiếp tục rà soát quy trình xử lý trên dữ liệu phù hợp.
