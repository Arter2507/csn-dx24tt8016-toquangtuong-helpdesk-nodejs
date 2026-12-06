# SRS — Email và SMTP

## Phạm vi

Phân hệ cấu hình SMTP theo tổ chức, kiểm tra kết nối, gửi thư thử, quản lý quy tắc sự kiện, lưu nhật ký và phát thư nghiệp vụ.

## Yêu cầu chức năng

- Quản trị viên xem, lưu hoặc xóa cấu hình máy chủ SMTP, cổng, bảo mật truyền tải, tài khoản gửi và địa chỉ người nhận thư thử.
- Giao diện cho biết trạng thái có thông tin xác thực; không trả mật khẩu đã lưu về trình duyệt.
- Quản trị viên kiểm tra kết nối và gửi thư thử trước khi bật sự kiện gửi thư.
- Mỗi sự kiện có thể bật/tắt và tùy chỉnh mẫu tiêu đề/nội dung có biến thay thế. Mẫu hỗ trợ nội dung theo ngôn ngữ hệ thống.
- Danh sách nhật ký gửi được phân trang; trạng thái thành công/lỗi gắn với loại sự kiện và thời gian xử lý.
- Thư nghiệp vụ được xếp hàng theo tổ chức, xử lý nền, giới hạn số lần thử và tăng khoảng cách thử lại khi lỗi.
- Quy trình kích hoạt và khôi phục mật khẩu dùng sự kiện thư tương ứng. Máy chủ không gửi nếu cấu hình SMTP hoặc sự kiện đang tắt.

## Giao diện và API

Màn hình Cài đặt Email (SMTP) gồm cấu hình, xác minh, gửi thử, quy tắc sự kiện và nhật ký. API chính: `GET/PUT/DELETE /settings/email`, thao tác `/verify` và `/test`, `GET /settings/email/rules`, `PUT /settings/email/rules/:event`, `GET /settings/email/logs`.

## Tiêu chí nghiệp vụ

Thông tin xác thực được mã hóa ở phía máy chủ. Thay đổi cấu hình, trạng thái sự kiện và lịch sử gửi được lưu trong MySQL theo tổ chức.
