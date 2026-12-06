# SRS — Vòng đời thành viên tổ chức

## Phạm vi

Phân hệ quản lý hồ sơ công tác tách khỏi tài khoản đăng nhập. Trạng thái thành viên được lưu trong `organization_members`; lịch sử các đợt kết thúc được lưu trong `organization_membership_periods`.

## Quy tắc nghiệp vụ

- Trạng thái thành viên gồm `PENDING_ACTIVATION`, `ACTIVE`, `INACTIVE` và `LOCKED`.
- Quản trị viên tra cứu email để phân biệt tài khoản mới, tài khoản có thể liên kết, nhân sự quay lại và tài khoản đang khóa. Trường hợp xung đột được xử lý trước khi lưu hồ sơ.
- Hồ sơ công tác xác định vai trò, đơn vị, chức vụ, mã nhân viên, cấp quản lý và trạng thái việc làm. Thông tin cá nhân thuộc tài khoản được giữ riêng.
- Kết thúc công tác hoặc khóa quyền truy cập yêu cầu lý do. Hệ thống lưu snapshot của đợt công tác, người thực hiện và thời điểm kết thúc; gỡ đơn vị và quan hệ quản lý theo trạng thái.
- Khôi phục thành viên dùng lại tài khoản, tạo đợt công tác mới và giữ nguyên lịch sử trước đó. Phiếu, nhiệm vụ và dữ liệu cá nhân không bị xóa cùng hồ sơ công tác.
- Người dùng xem các tổ chức và đợt công tác của mình. Quyền workspace chỉ được cấp khi thành viên hiện tại ở trạng thái `ACTIVE`.

## Giao diện và API

Màn hình Nhân sự hỗ trợ tra cứu tài khoản, xác nhận liên kết, thêm mới, gỡ khỏi đơn vị, khóa và khôi phục. Trang Tổ chức của tôi hiển thị đợt hiện tại và lịch sử. API chính gồm `POST /users/account-lookup`, CRUD `/users`, `PATCH /users/:id/membership`, batch status và `GET /auth/my-organizations`.

## Kiểm soát

Các thay đổi nhân sự chạy trong transaction khóa dòng tổ chức và kiểm tra lại quyền actor cùng hồ sơ mục tiêu. Quy trình kết thúc không xóa tài khoản người dùng.
