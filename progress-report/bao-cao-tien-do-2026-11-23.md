# Báo cáo tiến độ đồ án ngày 23/11/2026

| Thông tin | Nội dung |
| --- | --- |
| Đề tài | Thiết kế website quản lý yêu cầu hỗ trợ kỹ thuật |
| Tên ứng dụng | Trạm Hỗ Trợ, giao diện tại mốc 0.2.0 |
| Học phần | Thực tập đồ án cơ sở ngành |
| Sinh viên thực hiện duy nhất | Tô Quang Tường, MSSV 170124299, lớp DX24TT8016 |
| Giảng viên hướng dẫn | TS. Nguyễn Nhứt Lam |
| Mốc báo cáo | 23/11/2026 |

## 1. Kết quả thực hiện

Đồ án đã có bản chạy thử tích hợp giao diện Angular, API Node.js/Express và hai chế độ dữ liệu. Bản chạy thử phục vụ trình diễn quy trình tiếp nhận, phân công, theo dõi và xử lý yêu cầu hỗ trợ kỹ thuật.

| Hạng mục | Kết quả tại thời điểm báo cáo | Trạng thái |
| --- | --- | --- |
| Giao diện và nhận diện | Xây dựng giao diện đáp ứng cho máy tính và màn hình nhỏ, có chế độ sáng/tối, điều hướng, trạng thái tải và chuyển cảnh. Nội dung Việt–Anh được quản lý trong JSON. Logo hoạt hình sử dụng mảng lông tam thể và tai nghe tím lavender. | Có trong bản demo |
| Tổng quan theo vai trò | Có góc nhìn quản trị viên, chuyên viên kỹ thuật và người gửi. Màn hình kỹ thuật có yêu cầu trong ngày, lịch tuần, ghi chú nhanh và lối tắt. Góc nhìn người gửi có danh sách và yêu cầu ưu tiên. | Có trong bản demo |
| Quản lý yêu cầu | Có tạo, xem, sửa, phân công, cập nhật trạng thái, lọc và phân trang. Bảng có menu thao tác từng dòng và chọn nhiều yêu cầu để xóa mềm. Nhật ký trạng thái và tệp đính kèm được hỗ trợ trong luồng demo. | Có bản chạy thử |
| Danh mục và người dùng | Có danh sách, tìm kiếm, thêm, sửa và chuyển trạng thái sử dụng. Việc ngừng sử dụng giữ lại dữ liệu đã được yêu cầu tham chiếu. | Có bản chạy thử |
| Báo cáo và tiện ích | Có trang báo cáo, lọc theo thời gian và xuất CSV. Đã xây dựng giao diện hồ sơ, thông báo, cài đặt và sao lưu để trình diễn. | Một phần chạy theo dữ liệu demo |
| API và cơ sở dữ liệu | Có API cho danh mục, người dùng và yêu cầu, với chế độ demo trong bộ nhớ và repository MySQL. Có cấu trúc bảng, migration Prisma và dữ liệu mẫu. Tầng truy cập lúc chạy dùng `mysql2`. | Đã tích hợp bước đầu |

## 2. Kiểm tra và minh chứng

- Build Angular thành công và đạt **2/2** ca kiểm thử Angular.
- Kiểm tra cú pháp **21** tệp JavaScript backend và đạt **5/5** ca kiểm thử API với dữ liệu demo. Các ca bao phủ danh mục, cập nhật đồng thời, tệp đính kèm, lịch sử, xóa mềm và giữ dữ liệu tham chiếu.
- Playwright trên Microsoft Edge đạt **5/5** ca với API demo đang chạy. Kiểm tra tổng quan, menu thao tác, tạo và cập nhật yêu cầu, danh mục và người dùng, bố cục trên nhiều kích thước, cùng lọc và xuất báo cáo.
- Kết quả chạy lại trong đợt này áp dụng cho chế độ demo. Tích hợp MySQL cần thêm kiểm thử đầy đủ cho luồng tạo, phân công và xử lý yêu cầu.

![Tổng quan trên máy tính với dữ liệu demo](minh-chung/2026-11-23-tong-quan-desktop.png)

Bố cục màn hình nhỏ được kiểm tra trên trình duyệt mô phỏng. [Ảnh tổng quan ở kích thước mobile](minh-chung/2026-11-23-tong-quan-mobile.png)

- Có thể trình diễn bằng chế độ demo theo [hướng dẫn chạy](../src/README.md), rồi tạo một yêu cầu, phân công kỹ thuật viên, cập nhật trạng thái và kiểm tra lại trên trang tổng quan.
- Có thể đối chiếu [định nghĩa dữ liệu MySQL](../src/backend/prisma/schema.prisma), [migration](../src/backend/prisma/migrations/20261116060000_init/migration.sql) và [dữ liệu mẫu](../src/backend/sql/tram-ho-tro-test-fixtures.sql).

## 3. Công việc tiếp theo

| Thứ tự | Công việc | Kết quả cần đạt |
| --- | --- | --- |
| 1 | Đăng nhập và phân quyền phía máy chủ | Xác định người thao tác từ phiên đăng nhập. Kiểm soát quyền theo vai trò và theo từng yêu cầu. |
| 2 | Hoàn thiện nghiệp vụ xử lý yêu cầu | Kiểm tra quyền phân công và chuyển trạng thái. Lưu lịch sử và phát thông báo nhất quán với thay đổi dữ liệu. |
| 3 | Lưu trữ tệp và sao lưu | Lưu tệp đính kèm dài hạn, kiểm soát quyền tải xuống và thử khôi phục bản sao lưu trên dữ liệu thử. |
| 4 | Kiểm thử tích hợp và hoàn thiện hồ sơ | Kiểm tra các luồng trên MySQL, bao gồm trường hợp lỗi và xung đột cập nhật. Bổ sung minh chứng, hướng dẫn và tài liệu đồ án. |

Bản hiện tại phù hợp để trình diễn tiến độ trên máy cục bộ. Trước khi sử dụng dữ liệu thực cần hoàn thành xác thực, phân quyền phía máy chủ và kiểm thử tích hợp MySQL cho các luồng nghiệp vụ.
