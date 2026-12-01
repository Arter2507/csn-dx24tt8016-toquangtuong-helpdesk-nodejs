# Báo cáo tiến độ đồ án ngày 30/11/2026

| Thông tin | Nội dung |
| --- | --- |
| Đề tài | Thiết kế website quản lý yêu cầu hỗ trợ kỹ thuật |
| Sản phẩm | Trạm Hỗ Trợ v1.3.0 |
| Sinh viên thực hiện duy nhất | Tô Quang Tường, MSSV 170124299, lớp DX24TT8016 |
| Giảng viên hướng dẫn | TS. Nguyễn Nhứt Lam |
| Mốc báo cáo | 30/11/2026 |

## Kết quả thực hiện

- Dashboard điều phối hiển thị phiếu và phiên chat cần xử lý. Cửa sổ xem nhanh và trang chi tiết dùng chung cách phân công, gợi ý nhân sự và ghi nhật ký thay đổi.
- Người gửi có thể bổ sung thông tin và tệp theo yêu cầu của chuyên viên; sau khi gửi, phiếu quay lại trạng thái xử lý và thông báo đến người phụ trách. Sau khi đóng phiếu, người gửi có thể đánh giá kết quả.
- Hồ sơ nhân sự hiển thị phòng ban, chức danh và địa điểm. Phạm vi truy cập của chuyên viên được duy trì với phiếu đã từng xử lý sau khi điều chuyển.
- Bảng dữ liệu hỗ trợ chỉnh thứ tự, độ rộng, ghim cột, lọc trang hiện tại và lưu tùy chọn theo tài khoản trên trình duyệt. Help Center có phân trang 10, 20 hoặc 50 mục.
- Docker áp dụng migration và ánh xạ hồ sơ vào đơn vị khi dữ liệu nguồn khớp duy nhất.

## Kiểm chứng đã ghi nhận

- Playwright trên Chromium/Docker kiểm tra đăng nhập theo vai trò, Help Center ở 390 px, tùy chỉnh cột sau khi tải lại và biểu mẫu phòng ban.
- Ba phiên người dùng, tổng đài viên và chuyên viên được dùng để kiểm tra cập nhật hàng điều phối, phân công, cảnh báo dữ liệu chưa lưu và phản hồi bổ sung. MySQL kiểm tra tệp bổ sung, đánh giá sau khi đóng và giới hạn truy cập sau điều chuyển.
- Prisma schema hợp lệ; 5 ca kiểm thử MySQL và 6 ca danh mục/SLA/dữ liệu mẫu đạt khi chạy riêng. Khi chạy gộp, một lượt gặp lỗi kết nối ở ca giới hạn dung lượng tệp chế độ mẫu.
- Frontend qua kiểm tra kiểu, định dạng và 4 kiểm thử tự động. Build hoàn thành; gói khởi tạo khoảng 620 kB so với ngưỡng cảnh báo 500 kB.

## Dữ liệu tổ chức hiện hữu

Hồ sơ thiếu mã và tên đơn vị nguồn hoặc có nhiều đơn vị trùng tên được để ở trạng thái chưa gán. Quản trị viên có thể rà soát và cập nhật đơn vị trong trang Nhân sự.
