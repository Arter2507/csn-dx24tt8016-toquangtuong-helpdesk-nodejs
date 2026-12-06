# SDS — Tài khoản, đăng ký và kích hoạt

## Thành phần

- Frontend: `src/frontend/src/app/features/auth/`, `core/auth/session.ts` và trang hồ sơ.
- Backend: `modules/auth/auth.routes.js`, `auth.repository.js`, `temporary-password.js`, `modules/organizations/activation.js`.
- Dữ liệu: `users`, `auth_sessions` và cấu hình thư của tổ chức.

## Luồng xử lý

1. API tạo token kích hoạt ngẫu nhiên, chỉ lưu SHA-256 và thời hạn 24 giờ. Mật khẩu tạm được băm bằng bcrypt và gắn cờ bắt buộc đổi.
2. Thư kích hoạt được gửi qua quy tắc `ACTIVATION`; trạng thái gửi và thời điểm gửi được phản ánh trên hồ sơ nhân sự.
3. Khi kích hoạt, máy chủ kiểm tra hash, hạn dùng và trạng thái tài khoản, sau đó lưu mật khẩu do người dùng thiết lập và xóa dữ liệu token/mật khẩu tạm.
4. Khôi phục mật khẩu tạo thông tin tạm có hạn 30 phút. Phiên giới hạn chỉ cho phép hoàn tất đổi mật khẩu. Khi đổi xong, các phiên cũ bị thu hồi.
5. Đăng nhập, refresh và truy cập hồ sơ dùng cookie phiên; các guard từ chối request nghiệp vụ khi `must_change_password` đang bật.

## Ranh giới bảo mật

Token thô chỉ xuất hiện trong liên kết gửi cho người nhận. API không đưa hash mật khẩu hoặc token vào phản hồi hồ sơ. SMTP xử lý gửi thư; dữ liệu mật khẩu không được đưa vào log runtime.
