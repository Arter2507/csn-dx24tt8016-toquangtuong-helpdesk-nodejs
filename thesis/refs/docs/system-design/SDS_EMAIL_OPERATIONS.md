# SDS — Email và SMTP

## Thành phần

- API: `modules/notifications/smtp.routes.js`, `smtp.js`, `mail-rules.js`, `outgoing-mail.js`.
- Worker: `deliverEventMail()` xử lý `email_outbox`; tác vụ gửi trạng thái phiếu dùng hàng đợi riêng.
- Frontend: `features/settings/email-settings.*` và trang nhật ký.
- CSDL: `smtp_settings`, `email_notification_rules`, `email_outbox`, `email_logs`.

## Luồng gửi thư

API kiểm tra cấu hình, mã hóa thông tin SMTP và lưu theo tổ chức. `smtpSettings()` giải mã thông tin cho phía máy chủ. Quy tắc sự kiện lấy mẫu đã lưu hoặc mẫu ngôn ngữ mặc định. Khi nghiệp vụ xếp thư, worker cấp lease bằng transaction và `FOR UPDATE SKIP LOCKED`, tăng số lần thử và đặt thời gian xử lý tiếp theo. Lỗi kết nối được ghi nhận; số lần thử có giới hạn.

Thư kích hoạt và khôi phục dùng luồng cấp tài khoản. Thư nghiệp vụ dùng các trường dữ liệu của sự kiện và mẫu đã cấu hình. Nhật ký lưu thông tin sự kiện và kết quả gửi, không trả mật khẩu SMTP cho client.

## Cấu hình khóa

Mật khẩu SMTP được mã hóa AES-256-GCM. Khóa `SMTP_ENCRYPTION_KEY` được dùng khi cấu hình; nếu không có khóa riêng, backend dẫn xuất từ `JWT_SECRET`. Khóa phải ổn định để giải mã cấu hình đã lưu.
