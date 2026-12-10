# Hướng dẫn sử dụng chức năng mới — Trạm Hỗ Trợ

## Nhân sự và quyền truy cập tổ chức

### Thêm nhân sự

1. Trong cổng quản trị, mở **Danh mục → Nhân sự → Thêm nhân sự**.
2. Nhập email công việc, sau đó chọn phòng ban, chức vụ và vai trò cho đợt công tác.
3. Khi email đã có tài khoản, kiểm tra thông tin trong hộp xác nhận trước khi lưu. Tùy trường hợp, hệ thống hiện tên chủ tài khoản, chức vụ gần nhất hoặc lý do đã khóa. Thông tin cá nhân lấy từ tài khoản đã có. Bạn có thể chọn gửi email thông báo cấp quyền.
4. Với email chưa đăng ký, chọn gửi email kích hoạt nếu muốn cấp mật khẩu tạm qua SMTP. Hồ sơ mới ở trạng thái chờ kích hoạt.

[Ảnh xác nhận liên kết tài khoản](../testing/evidence/membership/01-xac-nhan-lien-ket.png)

### Gỡ khỏi đơn vị, khóa và khôi phục

| Thao tác | Khi sử dụng | Kết quả |
| --- | --- | --- |
| **Ngưng kích hoạt & gỡ khỏi đơn vị** | Nhân sự kết thúc công tác tại đơn vị | Gỡ khỏi phòng ban hiện tại, ghi lịch sử công tác và thu hồi quyền vào cổng nội bộ. |
| **Khóa quyền truy cập tại tổ chức** | Cần thu hồi quyền nội bộ của thành viên | Lưu lý do khóa và thu hồi quyền vào cổng nội bộ. |
| **Khôi phục vào đơn vị** | Cần cấp lại quyền cho nhân sự cũ | Chọn lại đơn vị và vai trò, rồi xác nhận để mở đợt công tác mới. |

Hai thao tác thu hồi quyền có trong menu của từng dòng và trong khung **Chi tiết nhân sự**. Hãy nhập lý do trước khi xác nhận. Người dùng vẫn đăng nhập được bằng tài khoản cá nhân và sẽ thấy màn hình **Chờ cấp quyền truy cập**.

[Ảnh nhập lý do khóa](../testing/evidence/membership/06-khoa-co-ly-do.png) · [Ảnh xác nhận khôi phục](../testing/evidence/membership/08-canh-bao-mo-khoa.png)

### Xem tổ chức của tôi

Mở **Tổ chức của tôi** từ menu tài khoản hoặc màn hình **Chờ cấp quyền truy cập**. Bảng hiển thị tổ chức, chức vụ, phòng ban, thời gian công tác và trạng thái. Dòng đang tham gia có nút **Truy cập không gian làm việc**. Đợt kết thúc chỉ dùng để xem lịch sử, gồm cả lý do đã ghi nhận. Nút **Hồ sơ** mở thông tin cá nhân.

[Ảnh đợt đang tham gia và đợt đã kết thúc](../testing/evidence/membership/05-dot-moi-va-lich-su.png)

## Kích hoạt và khôi phục mật khẩu

- **Kích hoạt qua email.** Mở liên kết, xác nhận kích hoạt rồi đăng nhập bằng mật khẩu tạm trong thư. Hoàn thành màn hình **Thiết lập mật khẩu mới lần đầu** để sử dụng các chức năng nội bộ. Liên kết kích hoạt dùng một lần trong 24 giờ.
- **Quên mật khẩu.** Ở trang đăng nhập, chọn **Quên mật khẩu?**, nhập email đã đăng ký, sau đó dùng mật khẩu tạm trong thư. Mật khẩu tạm khôi phục có hiệu lực 30 phút. Khi đăng nhập, hệ thống yêu cầu **Đặt lại mật khẩu mới** trước khi cho tiếp tục.
- **Cấu hình gửi thư.** Admin mở **Cài đặt → Email**, xác minh cấu hình SMTP và bật quy tắc cho loại thông báo tương ứng.

[Ảnh thiết lập mật khẩu lần đầu](../testing/evidence/retest/ACT-02-thiet-lap-mat-khau-lan-dau.png) · [Ảnh đặt lại mật khẩu](../testing/evidence/retest/PWD-02-bat-buoc-dat-lai-mat-khau.png)

## Giám sát hệ thống

Admin mở **Giám sát hệ thống** trong nhóm **Quản trị**. Phần trên hiển thị thời gian chạy, RAM và CPU của backend, lưu lượng API trong 5 phút và tỷ lệ lỗi. Bảng **Theo dõi API trực tiếp** cho biết đường dẫn, mã HTTP và thời gian phản hồi.

Tab **API & HTTP Trace** cho thấy mã lỗi và tên trường chưa hợp lệ. Tab **Nhật ký Backend & Docker** cho phép chọn Backend, MySQL hoặc Frontend và xem các dòng chẩn đoán từ Docker. Mỗi tab có bộ lọc mức độ. Dùng **Tạm dừng cuộn** để đọc một dòng và **Xóa màn hình** để dọn khung đang mở. Hệ thống ngắt kết nối nhật ký khi rời trang.

[Ảnh giám sát hệ thống](../testing/evidence/retest/MON-01-giam-sat-navy-sang.png) · [Ảnh terminal ở chế độ tối](../testing/evidence/retest/MON-02-terminal-che-do-toi.png)

## Tạo phiếu từ hội thoại

Quản trị viên hoặc điều phối viên mở **Hỗ trợ trực tuyến** và tiếp nhận phiên. Chọn **Tạo phiếu từ hội thoại** ở đầu khung chat. Biểu mẫu điền người gửi, tiêu đề và các tin nhắn gần nhất. Có thể sửa tiêu đề, mô tả, chọn loại yêu cầu rồi tạo phiếu. Hệ thống lưu liên kết với hội thoại, kết thúc phiên và gửi mã phiếu ngay trong chat để người gửi theo dõi.

## Quyền xem hàng đợi và giao diện

- Chuyên viên dùng **Bàn làm việc** để xem tóm tắt các phiếu đủ điều kiện trong hàng đợi. Sau khi tự nhận, chuyên viên có thể mở chi tiết, lịch sử và tệp đính kèm. Phiếu do chính chuyên viên gửi cũng mở được trong phạm vi quyền hiện tại.
- Form đăng ký giải thích ngay cạnh ô email nếu định dạng sai. Giao diện mặc định dùng Navy `#1E3A8A` cho trình duyệt chưa lưu lựa chọn và dùng favicon THT.

[Ảnh thông báo email sai định dạng](../testing/evidence/retest/DEF-02-email-sai-co-giai-thich.png)

Xem [thiết kế hệ thống](../system-design/SYSTEM_DESIGN.md), [danh mục ảnh](../testing/UI_SCREENSHOT_INDEX.md) và [báo cáo nghiệm thu](../testing/TEST_ACCEPTANCE_REPORT.md).
