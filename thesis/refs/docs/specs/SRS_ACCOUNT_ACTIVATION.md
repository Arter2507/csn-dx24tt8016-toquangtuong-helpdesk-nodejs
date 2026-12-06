# SRS — Tài khoản, đăng ký và kích hoạt

## Phạm vi

Phân hệ xác thực tài khoản, đăng ký người dùng, cấp lời mời, kích hoạt bằng email, khôi phục mật khẩu và bắt buộc đổi mật khẩu tạm. API thuộc `/api/v1/auth`; cấp lời mời gắn với quy trình Nhân sự.

## Yêu cầu chức năng

- Người dùng đăng ký bằng email, họ tên và mật khẩu hợp lệ. Tài khoản mới chưa được cấp quyền tổ chức chỉ truy cập các luồng cá nhân và trang thông báo trạng thái tương ứng.
- Quản trị viên tạo hồ sơ nhân sự. Tài khoản mới có thể nhận liên kết kích hoạt; hệ thống lưu giá trị băm của token và thời hạn sử dụng.
- Liên kết kích hoạt chỉ dùng một lần và có thời hạn 24 giờ. Khi cấp mật khẩu tạm qua email, người đăng nhập phải hoàn thành bước đặt mật khẩu mới trước khi truy cập nghiệp vụ.
- Người dùng yêu cầu khôi phục bằng email. Mật khẩu tạm khôi phục có hiệu lực 30 phút; phiên này chỉ cho phép đổi mật khẩu. Hoàn tất đổi mật khẩu thu hồi các phiên cũ.
- Mật khẩu mới phải đáp ứng chính sách độ dài và độ phức tạp của API, không được trùng mật khẩu hiện tại.
- Người dùng có thể cập nhật hồ sơ cá nhân, kiểm tra trạng thái phiên, làm mới phiên và đăng xuất.

## Giao diện và API

Các màn hình gồm đăng nhập, đăng ký, kích hoạt, đặt lại mật khẩu, hồ sơ cá nhân và trạng thái chưa được cấp quyền tổ chức. API chính: `POST /auth/register`, `/auth/activate`, `/auth/forgot-password`, `/auth/reset-password`, `/auth/login`, `/auth/refresh`, `/auth/logout`, `GET /auth/me`, `PATCH /auth/me/password` và `POST /auth/complete-password-change`.

## Tiêu chí nghiệp vụ

Token hết hạn hoặc đã sử dụng bị từ chối. Tài khoản ở chế độ đổi mật khẩu không thể truy cập endpoint nghiệp vụ. Mật khẩu tạm không thay thế quy trình kích hoạt hoặc cấp quyền tổ chức.
