# Thông báo đa kênh

## Thông báo trên web

- Khi phân công phiếu hoặc có phản hồi, MySQL lưu thông báo cho tài khoản liên quan. Sau khi giao dịch lưu thành công, kết nối SSE báo cho trình duyệt tải hộp thư mới. Chuông, toast và trang Thông báo dùng chung trạng thái đã đọc. Mở thông báo sẽ đến phiếu tương ứng theo quyền hiện hành.
- Sau mỗi 15 giây, backend kiểm tra phiếu sắp đến hạn phản hồi hoặc xử lý. Cảnh báo được tạo một lần cho mỗi mốc hạn trong cửa sổ 30 phút trước hạn. Nếu chưa có chuyên viên đang hoạt động, cảnh báo đến nhóm quản trị. SLA dùng hạn đã tính theo lịch làm việc trong [cấu hình SLA](ke-hoach-danh-muc-dich-vu-sla.md).
- Trình duyệt mở `GET /api/v1/notifications/stream` bằng phiên đăng nhập. Nếu mất kết nối, hệ thống tải lại hộp thư và kết nối lại. Kết nối có tín hiệu định kỳ để kiểm tra phiên và nhận thông báo từ tiến trình khác.

## Email đi và kích hoạt nhân sự

Quản trị viên cấu hình máy chủ gửi, tài khoản SMTP, cổng, TLS và địa chỉ gửi tại **Cài đặt → Cấu hình Email (SMTP)**. Có thể kiểm tra kết nối, gửi thử, cấu hình các mẫu theo sự kiện và xem Nhật ký gửi. Mật khẩu SMTP được mã hóa khi lưu ở MySQL. Khi có cấu hình trong ứng dụng, hệ thống dùng SMTP của tổ chức. Cấu hình môi trường phục vụ luồng tương thích khi chưa có cấu hình SMTP riêng.

Khi gửi lời mời nhân sự, hệ thống cấp liên kết kích hoạt có hiệu lực 24 giờ. Nhân sự đặt mật khẩu lần đầu để kích hoạt tài khoản. Khi gửi mail thất bại, quản trị viên có thể kiểm tra Nhật ký gửi và mời lại. Email nghiệp vụ như thay đổi trạng thái phiếu vào hàng đợi, có cơ chế thử lại và tra cứu kết quả. Sau khi khôi phục ZIP, các email đang chờ từ dữ liệu trước được dừng.

## Nhận email tạo phiếu

1. Cấu hình một địa chỉ hỗ trợ trên cổng nhận thư của tổ chức. Đặt `INBOUND_MAIL_TOKEN` là chuỗi ngẫu nhiên tối thiểu 32 ký tự và `INBOUND_MAIL_CATEGORY_ID` là ID của loại phiếu đang dùng.
2. Cấu hình relay để xác thực người gửi rồi chuyển MIME gốc bằng `POST /api/v1/mail/inbound` qua HTTPS. Relay phải tự thiết lập `X-Verified-Sender` từ danh tính đã xác thực và gắn `Authorization: Bearer <INBOUND_MAIL_TOKEN>`. Xóa mọi header cùng tên do người gửi cung cấp. Body dùng `Content-Type: message/rfc822`, tối đa 256 KB.
3. Trạm Hỗ Trợ đối chiếu địa chỉ đã xác thực với `From` và tài khoản đang hoạt động. Tiêu đề và nội dung chữ trở thành phiếu trong danh mục đã chọn. Phiếu nhận mã, ưu tiên và SLA từ luồng tạo phiếu chung. Email tự động được bỏ qua. Message-ID giúp relay thử lại mà giữ một phiếu duy nhất.

Email đến hiện lấy nội dung chữ của thư. Tệp đính kèm có thể bổ sung qua trang phiếu. Việc nhận thư từ địa chỉ công khai phụ thuộc vào cấu hình cổng nhận thư của tổ chức.
