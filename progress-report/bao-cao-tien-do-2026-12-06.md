# Báo cáo tiến độ đồ án ngày 06/12/2026

| Thông tin | Nội dung |
| --- | --- |
| Đề tài | Thiết kế website quản lý yêu cầu hỗ trợ kỹ thuật |
| Sản phẩm | Trạm Hỗ Trợ v1.3.0 |
| Sinh viên thực hiện duy nhất | Tô Quang Tường, MSSV 170124299, lớp DX24TT8016 |
| Giảng viên hướng dẫn | TS. Nguyễn Nhứt Lam |
| Mốc báo cáo | 06/12/2026 |

## Kết quả cập nhật

- Luồng tài khoản bổ sung kích hoạt qua email, mật khẩu tạm, đổi mật khẩu lần đầu và khôi phục mật khẩu; phiên đăng nhập chuyển về trạng thái yêu cầu đổi mật khẩu khi chính sách tài khoản áp dụng.
- Vòng đời thành viên tổ chức lưu lịch sử liên kết, gỡ liên kết, khóa, mở khóa và tái tuyển dụng; API và giao diện nhân sự cung cấp lịch sử và trạng thái hiện hành.
- Quản trị thư điện tử bổ sung cấu hình SMTP, xác minh kết nối, gửi thử, quy tắc gửi theo sự kiện và mẫu thư hệ thống.
- Trang giám sát hiển thị tình trạng API và runtime; các chỉ số được cung cấp qua module giám sát backend.
- Kho tri thức bổ sung loại nội dung, tìm kiếm, nhập dữ liệu FAQ và bài viết, ngày xuất bản và các màn hình quản trị liên quan.
- Chat trực tiếp bổ sung quản lý kịch bản chatbot, kiểm thử mô phỏng và luồng phục vụ theo cấu hình.
- Cơ cấu quyền chuẩn hóa vai trò quản trị và schema MySQL/Prisma cập nhật các migration cho kích hoạt tài khoản, vòng đời thành viên, thư điện tử, tri thức và chatbot.
- Giao diện cập nhật dashboard, báo cáo, drawer, quản lý tổ chức, danh mục, tác vụ, hồ sơ, cài đặt và hiển thị trên chủ đề sáng/tối.
- Bộ SRS/SDS tách tài khoản, vòng đời thành viên, vận hành email, giám sát và kịch bản chatbot thành tài liệu riêng; tài liệu API, kiến trúc, dữ liệu, ma trận bảo mật và luồng người dùng được hiệu chỉnh theo mã nguồn.
- Tài liệu kiểm thử nghiệm thu và kết quả phiên QA được tổ chức tại `thesis/refs/docs/testing/`.

## Kiểm chứng

- Phiên QA ngày 05/12/2026 ghi nhận backend 28/28 ca và Newman 103/103 yêu cầu với 470 assertion đạt. Bộ giao diện Angular 4/4 ca có cảnh báo `ResizeObserver is not defined` và cảnh báo sanitizer.
- Báo cáo nghiệm thu của phiên này ghi 151/155 ca đạt, 2 ca lỗi và 2 ca UAT chưa thực hiện. Hai lỗi là `TC_UI_SPEC_01` về phạm vi xem phiếu và `TC_VAL_11` về phản hồi email sai định dạng. Đây là kết quả của phiên ngày 05/12, không đại diện cho toàn bộ thay đổi ngày 06/12.
- Ngày 06/12 đã đối chiếu cấu trúc hồ sơ và render báo cáo DOCX bằng LibreOffice thành 40 trang. Hai trang đầu là bìa chính và bìa phụ, được giữ nguyên.
- Không chạy build hoặc bộ kiểm thử ứng dụng cho mã nguồn cập nhật ngày 06/12.

## Quản lý thay đổi

Mã nguồn, cấu hình triển khai và tài liệu được chia commit theo module và nhóm hồ sơ. Mỗi commit chỉ gồm các file liên quan đến cùng phạm vi; file môi trường riêng, dependencies và dữ liệu vận hành không thuộc nội dung phát hành.

## Trạng thái

Báo cáo ghi nhận cập nhật mã nguồn và tài liệu đến ngày 06/12/2026. Các thay đổi được chuẩn bị theo module để ghi nhận bằng commit riêng trên repository đồ án.
