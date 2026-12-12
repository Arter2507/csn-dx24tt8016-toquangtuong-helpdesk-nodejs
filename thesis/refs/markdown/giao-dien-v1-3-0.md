> Tư liệu lịch sử v1.3.0. [Sitemap hiện hành](../docs/overview/sitemap.md).

# Thiết kế giao diện v1.3.0

**Đề tài** — Thiết kế website quản lý yêu cầu hỗ trợ kỹ thuật

## Kiến trúc và điều hướng

| Không gian | Đường dẫn | Nội dung |
| --- | --- | --- |
| Trung tâm hỗ trợ | `/` | Tra cứu hướng dẫn, mở câu trả lời thường gặp, gửi yêu cầu và xem phiếu gần đây sau khi đăng nhập. |
| Gửi yêu cầu hỗ trợ | `/help-center/tickets/new` | Gửi phiếu và chọn nhiều ảnh hoặc PDF trong thư viện tệp đính kèm. |
| Yêu cầu của tôi | `/help-center/tickets` | Thẻ phiếu cá nhân có tìm kiếm khi gõ, lọc trạng thái và phân trang. |
| Chi tiết yêu cầu | `/help-center/tickets/:id/view` | Xem tiến độ, trao đổi và mở tệp theo quyền của tài khoản. |
| Hỗ trợ tự phục vụ | `/help-center/knowledge`, `/help-center/faq` | Thành viên đã đăng nhập tra cứu bài dành cho mọi thành viên. |
| Chat trực tiếp | `/help-center/live-support` | Thành viên hỏi trợ lý, gặp tổng đài viên và đánh giá sau khi kết thúc. |
| Tài khoản cá nhân | `/help-center/profile`, `/help-center/notifications`, `/help-center/settings` | Hồ sơ, thông báo cá nhân và tùy chọn. |
| Cổng quản lý | `/admin-management`, `/admin-management/dashboard/technician` | Admin có tổng quan điều phối. Kỹ thuật viên có phiếu được giao, lịch tuần, ghi chú và liên kết tới công việc. |
| Nghiệp vụ quản lý | `/admin-management/tickets`, `/admin-management/tickets/folders`, `/admin-management/tasks`, `/admin-management/knowledge` | Bảng phiếu, thư mục, nhiệm vụ và kho kiến thức theo quyền. |
| Hàng đợi chat | `/admin-management/live-support` | Tổng đài viên nhận, trả lời, kết thúc hoặc chuyển hội thoại thành phiếu. |
| Quản trị | `/admin-management/users`, `/admin-management/settings/organizations?view=departments`, `/admin-management/categories`, `/admin-management/reports`, `/admin-management/backup`, `/admin-management/settings` | Nhân sự và gán vai trò, phòng ban, danh mục, báo cáo, sao lưu và phục hồi, cấu hình hệ thống. |
| Xác thực | `/login`, `/register`, `/activate`, `/forgot-password`, `/reset-password` | Xác thực dùng chung. Tài khoản chưa thuộc tổ chức được chuyển đến màn hình chờ khi mở trang nghiệp vụ. |

Đường dẫn `/help-center` chuyển về `/`. Các đường dẫn cũ dưới `/management` chuyển đến `/admin-management` cùng tham số lọc hiện có. Hai cổng dùng một bản build Angular, một API Express và một database MySQL.

## Luồng yêu cầu và quyền

1. Người gửi tìm hướng dẫn hoặc đăng nhập để gửi phiếu. Help Center giới hạn danh sách theo tài khoản hiện tại.
2. Tổng đài viên phân loại và phân công trong cổng quản lý. Khi hết thời gian chờ theo mức ưu tiên, hệ thống tự tìm chuyên viên đang trực tuyến có chuyên môn phù hợp. Chuyên viên phụ trách tiếp nhận và ghi kết quả.
3. Người gửi có thể yêu cầu xử lý lại hoặc xác nhận đóng. Điểm 1–5 và góp ý là tùy chọn. Điểm được lưu cùng sự kiện đóng trong lịch sử phiếu.
4. Người dùng cuối có thể tra cứu Help Center. Kỹ thuật viên chuyển được giữa hai cổng và chỉ thấy phiếu được giao hoặc phiếu do mình gửi theo quy tắc hiện có. Admin thực hiện thao tác quản lý theo quyền đã được API kiểm tra.
5. Thư mục dùng loại phiếu trực tiếp để tránh đếm trùng danh mục cha và con. Năm và tháng dựa theo ngày tạo tại múi giờ Việt Nam. Nhóm phòng ban theo đơn vị hiện tại của người gửi, với nhóm riêng cho người chưa gán đơn vị. Bảng đã lọc mở ngay trong thư mục, giữ điều hướng, tìm kiếm và phân trang tại chỗ.
6. Nhiệm vụ nhóm mở ở Bảng điều phối. Các tab kế tiếp là Bảng công việc, Lịch và Danh sách. Khi tạo nhiệm vụ, có thể tìm và gắn tới 20 phiếu đang có. Mã phiếu mở chi tiết và trạng thái lấy trực tiếp từ phiếu liên kết.
7. Admin quản lý phòng ban tại tab **Phòng ban** thuộc **Cài đặt → Tổ chức**. Gán vai trò và đọc mô tả quyền tại ô chọn vai trò trong hồ sơ nhân sự. Đường dẫn cũ `/admin-management/roles` chuyển về **Nhân sự**. [Ma trận quyền theo tài nguyên](../docs/guidelines/security-and-rbac-matrix.md)

## Giao diện

- Header hiển thị ảnh đại diện và họ tên. Dòng dưới hiển thị **Quản trị** cho Admin, tên vai trò cho chuyên viên hoặc điều phối viên, và chức danh trong cơ cấu cho người dùng cuối. Trên màn hình hẹp, họ tên và chức danh nằm trong menu tài khoản.

- Help Center có thanh điều hướng riêng gồm biểu tượng thương hiệu, các mục Trang chủ, Kho hướng dẫn và FAQ với chỉ dấu trang hiện tại, cùng khu vực gửi phiếu, cài đặt và tài khoản. Ô tìm hướng dẫn có gợi ý khi gõ. Cổng quản lý có thanh bên và ô tìm nhanh phiếu theo mã, nội dung hoặc loại.
- Tám bộ màu gồm navy, cam đào, hồng phấn, lavender, xanh lá dịu, vàng mật ong, xám khói và xanh ngọc. Mỗi bộ có màu dùng riêng cho sáng và tối.
- Kính mờ dùng bốn ảnh sáng và năm ảnh tối. Khung xem trước có tỷ lệ ngang 16:9. Ảnh nền lấp đầy cửa sổ và giữ hướng gốc. Hộp thoại, danh sách gợi ý và menu dùng nền đặc theo chế độ màu để đọc chữ rõ. Trình duyệt ghi nhớ bộ màu, chế độ hiển thị và ảnh đã chọn.
- Bảng phiếu, nhân sự và kho hướng dẫn hỗ trợ mở menu thao tác từ nút trên dòng hoặc bằng chuột phải. Kho hướng dẫn có mở, sửa và lưu trữ ngay từ bảng. Trình soạn có in đậm, in nghiêng, tiêu đề, danh sách, chèn ảnh và xem trước.
- Xem thêm [quy tắc thiết kế](../docs/system-design/system-design.md) và [kiến trúc hệ thống](../docs/system-design/system-architecture.md).

## Kịch bản nghiệm thu

| Kịch bản | Kết quả mong đợi |
| --- | --- |
| Khách mở Help Center, kho hướng dẫn, FAQ hoặc trang gửi phiếu | Được chuyển đến đăng nhập. Tài khoản User thuộc tổ chức có thể quay lại trang Help Center đã yêu cầu sau khi đăng nhập. |
| Thành viên mở Cài đặt | Có thể chỉnh giao diện và ngôn ngữ từ Help Center. Cài đặt, hồ sơ và thông báo đều yêu cầu phiên đăng nhập. |
| Thành viên tìm hoặc lọc yêu cầu của mình | Kết quả hiển thị dưới dạng thẻ, có trạng thái, thời điểm cập nhật và liên kết xem tiến độ. |
| USER mở cổng quản lý hoặc API thư mục | Giao diện chuyển về Help Center, API trả 403. |
| Technician chuyển cổng rồi mở yêu cầu của tôi | Giữ nguyên phiên và chỉ thấy phiếu do mình gửi trong Help Center. |
| Duyệt cùng loại qua năm và tháng, hoặc mở phòng ban | Bảng giữ đúng phạm vi từ thư mục. Phiếu đã lưu trữ vắng mặt trong kết quả. |
| Gõ tên nhân sự và đổi vai trò hoặc trạng thái | Kết quả thay đổi khi gõ hoặc chọn. Có thể mở nhanh menu dòng bằng chuột phải. |
| Gắn nhiều phiếu khi tạo nhiệm vụ | Mở lại nhiệm vụ thấy đúng mã phiếu, trạng thái mới nhất và liên kết chi tiết. |
| Chọn hai ảnh trong cùng một lần ở form phiếu | Thấy hai ảnh xem trước và có thể gỡ từng tệp trước khi gửi. |
| Người gửi mở phiếu đã xử lý | Có thể yêu cầu xử lý lại, hoặc đóng và gửi đánh giá tùy chọn. |
| Đổi sáng/tối và đổi ảnh nền rồi tải lại | Mỗi chế độ dùng ảnh và màu tương ứng. Lựa chọn được ghi nhớ. |
| Đặt lại mật khẩu bằng liên kết đã nhận | Liên kết chỉ dùng một lần. Phiên cũ bị thu hồi. SMTP phải được bật để gửi email. |


## Cập nhật kho tri thức

- FAQ và Tin tức & Hướng dẫn có phân trang số 6/10/25/50/100 và nút Về đầu trang khi cuộn qua 300 px. FAQ đặt bộ lọc cạnh tiêu đề và giữ thanh chủ đề bên phải. Tin tức & Hướng dẫn dùng tối đa 3 cột, FAQ giữ danh sách một cột. Từ 25 mục, hai trang tải tăng dần theo lô khi cuộn và chỉ hiện nút chuyển trang sau lô cuối. Nền phân trang đục đặc.
- Tin tức & Hướng dẫn hiển thị ngày xuất bản và tác giả từ dataset, huy hiệu cho bài khẩn cấp và nguồn ở cuối nội dung. Ảnh tham chiếu chưa tải lên được bỏ qua trên giao diện.
- Các bảng quản trị dùng thanh công cụ chung. Tìm kiếm và bộ lọc nằm bên trái, thao tác và tùy chỉnh cột ở bên phải.
