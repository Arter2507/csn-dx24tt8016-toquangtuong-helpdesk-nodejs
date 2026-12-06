# Thiết kế hệ thống — Vòng đời nhân sự và tài khoản

## Định danh và quyền tại tổ chức

| Thành phần | Trách nhiệm |
| --- | --- |
| `users` và `user_profiles` | Tài khoản đăng nhập và hồ sơ cá nhân. Chủ tài khoản quản lý thông tin cá nhân sau khi đã đặt mật khẩu. |
| `organization_members` | Hồ sơ công tác hiện hành trong tổ chức của bản cài đặt. Lưu đơn vị, chức vụ, vai trò, trạng thái, người cấp quyền và ngày bắt đầu. |
| `organization_membership_periods` | Ảnh chụp từng đợt kết thúc, gồm phòng ban, chức vụ, thời gian, lý do và người thực hiện. Dữ liệu này được ghi cùng giao dịch khi kết thúc hoặc khóa tư cách thành viên. |

Trạng thái thành viên gồm `PENDING_ACTIVATION`, `ACTIVE`, `INACTIVE` và `LOCKED`. Một tài khoản tự đăng ký chưa có hồ sơ công tác hoặc đã kết thúc công tác vẫn có thể đăng nhập. Phiên chỉ có quyền workspace khi bản ghi hiện hành ở trạng thái `ACTIVE`. API nghiệp vụ trả `403 ACCESS_PENDING_ASSIGNMENT` nếu thiếu quyền workspace. Với phiên yêu cầu đổi mật khẩu, hệ thống ưu tiên `403 PASSWORD_CHANGE_REQUIRED`.

Migration lưu các lần khóa đã có thành lịch sử và chuyển cờ khóa nhân sự cũ sang tư cách thành viên. Ngày kết thúc của dữ liệu cũ lấy từ thời điểm cập nhật gần nhất có sẵn. Lịch sử cũ chưa từng lưu lý do nên giao diện dùng nhãn «Chưa ghi nhận» khi xác nhận khôi phục.

## Thêm, gỡ và khôi phục

1. Admin kiểm tra email qua `POST /api/v1/users/account-lookup`. Kết quả phân biệt tài khoản chưa liên kết, nhân sự trở lại và thành viên bị khóa. Email đang thuộc tổ chức khác trả xung đột chung. API cấp quyền kiểm tra lại tài khoản và trạng thái trong giao dịch, cùng mã tài khoản và loại xác nhận.
2. Khi liên kết, hồ sơ công tác dùng họ tên, email, số điện thoại, ngày sinh và ảnh đại diện từ tài khoản có sẵn. Vai trò, đơn vị, chức danh, quản lý và đợt công tác dùng lựa chọn hiện tại. Admin có thể gửi thông báo cấp quyền qua SMTP. Tài khoản có mật khẩu tiếp tục dùng mật khẩu cá nhân.
3. Khi gỡ khỏi đơn vị, giao dịch lưu lịch sử, đặt `INACTIVE`, bỏ đơn vị và quan hệ quản lý, đánh dấu đã nghỉ việc. Khóa quyền đặt `LOCKED` và lưu lý do. JWT vẫn xác thực được danh tính cá nhân. Các lần gọi API tiếp theo đọc quyền từ tư cách thành viên hiện tại.
4. Khôi phục dùng cùng mã người dùng, tạo mốc bắt đầu mới, lưu người cấp quyền, xóa trạng thái khóa hiện tại và cấp lại vai trò theo lựa chọn mới. Đợt cũ tiếp tục xuất hiện trong lịch sử. Phiếu và nhiệm vụ vẫn thuộc tổ chức lưu trữ ban đầu.

## Tổ chức của tôi

Trang `/my-organizations` lấy dữ liệu theo tài khoản đã đăng nhập từ `GET /api/v1/auth/my-organizations`. Kết quả phân trang theo 10 dòng trên giao diện, sắp xếp đợt đang hoạt động lên đầu. Dòng kết thúc hiện ngày, trạng thái và lý do ở dạng chỉ đọc. Hồ sơ cá nhân tại `/personal-profile` truy cập được ngoài workspace.

## Phạm vi triển khai

Bản cài đặt hiện phục vụ một tổ chức hoạt động. API lịch sử có khóa tổ chức cho mỗi đợt. Việc dùng chung một cơ sở dữ liệu cho nhiều workspace cần bổ sung khóa tổ chức trực tiếp cho các bảng nghiệp vụ và thẩm định các truy vấn báo cáo, danh mục và sao lưu trước khi bật chuyển workspace. Trong mô hình hiện tại, mã tổ chức của hồ sơ công tác hiện hành được giữ cố định để các truy vấn lịch sử phiếu theo người tạo tiếp tục xác định đúng nguồn dữ liệu.

Xem [đặc tả API](API_SPECS.md) và [báo cáo kiểm thử](../testing/TEST_ACCEPTANCE_REPORT.md).
