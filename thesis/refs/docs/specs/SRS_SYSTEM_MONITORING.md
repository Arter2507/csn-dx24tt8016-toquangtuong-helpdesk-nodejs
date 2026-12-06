# SRS — Giám sát hệ thống

## Phạm vi

Trang quản trị theo dõi sức khỏe tiến trình API và lưu lượng endpoint trong thời gian gần. Chức năng chỉ dành cho quản trị viên đang hoạt động.

## Yêu cầu chức năng

- Hiển thị uptime, bộ nhớ RSS, mức sử dụng CPU ước tính và phân bố request theo mã kết quả trong cửa sổ năm phút.
- Biểu đồ lưu lượng cập nhật theo luồng sự kiện máy chủ.
- Nhật ký runtime hiển thị sự kiện gần đây theo mức INFO, WARN và ERROR. Bảng request hiển thị phương thức, mẫu đường dẫn, mã HTTP và thời gian phản hồi.
- Hệ thống giới hạn số kết nối stream đồng thời và đóng stream khi phiên không còn quyền quản trị.
- Không ghi nội dung request, query string hoặc thông tin xác thực vào nhật ký giám sát.

## Giao diện và API

Trang Giám sát hệ thống hiển thị chỉ số tiến trình, biểu đồ request, bảng endpoint và nhật ký. API `GET /api/v1/system-monitor/stream` phát dữ liệu qua SSE.
