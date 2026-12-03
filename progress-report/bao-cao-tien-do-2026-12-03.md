# Báo cáo tiến độ đồ án ngày 03/12/2026

| Thông tin | Nội dung |
| --- | --- |
| Đề tài | Thiết kế website quản lý yêu cầu hỗ trợ kỹ thuật |
| Sản phẩm | Trạm Hỗ Trợ v1.3.0 |
| Sinh viên thực hiện duy nhất | Tô Quang Tường, MSSV 170124299, lớp DX24TT8016 |
| Giảng viên hướng dẫn | TS. Nguyễn Nhứt Lam |
| Mốc báo cáo | 03/12/2026 |

## Kết quả cập nhật

- Quy trình sao lưu bổ sung thông tin người thực hiện cho bản sao thủ công, tự động và bản sao an toàn trước phục hồi. Lịch sử hỗ trợ lưu trữ bản ghi; bản đã lưu trữ bị loại khỏi danh sách và không dùng để tải hoặc phục hồi.
- Dữ liệu sao lưu bao gồm vai trò truy cập, vai trò mặc định, tin nhắn nhóm, hoạt động và đánh giá bài tri thức. Phục hồi kiểm tra checklist tác vụ, chuẩn hóa trạng thái phiên hỗ trợ cũ và bổ sung đơn vị tổ chức cho bài tri thức thiếu dữ liệu này.
- Giao diện sao lưu bổ sung xem chi tiết bản ghi, thao tác lưu trữ có hộp thoại xác nhận, menu hành động và điều khiển chọn khoảng lập lịch.
- Ma trận phân quyền cập nhật quyền tác vụ của Điều phối và Chuyên viên, phạm vi cá nhân/phòng ban/tổ chức, quyền lõi của vai trò mặc định và điều kiện quản trị vai trò.
- Đặc tả API cập nhật endpoint tra cứu mức sử dụng danh mục, điều phối và phân loại phiếu, phạm vi Kho hướng dẫn, tác vụ cá nhân, hội thoại hỗ trợ trực tiếp, báo cáo tổng hợp, lưu trữ bản sao và đổi mật khẩu.

## Commit và phát hành

Các thay đổi của đợt này được chia thành bốn commit theo phạm vi và đẩy riêng lên nhánh `master`:

- `43356bb` — `feat(backups): theo dõi thao tác và lưu trữ lịch sử bản sao`
- `6eecc30` — `refactor(backups-ui): hoàn thiện lịch sử và chi tiết bản sao`
- `481cd9f` — `docs(security): cập nhật phạm vi phân quyền và dữ liệu`
- `16625c7` — `docs(api): cập nhật hợp đồng tác vụ, báo cáo và sao lưu`

## Kiểm tra kỹ thuật

- Đối chiếu nội dung cập nhật với mã backend, giao diện, schema và ma trận phân quyền hiện hành.
- `git diff --check` không phát hiện lỗi khoảng trắng trong các thay đổi đã stage.
- Push từng commit lên `origin/master` thành công.
- Không chạy build hoặc bộ test ứng dụng trong đợt cập nhật này.

## Trạng thái

Các cập nhật sao lưu, phân quyền và hợp đồng API ngày 03/12/2026 đã được ghi nhận trên nhánh `master`. Báo cáo tiến độ là commit cuối của đợt cập nhật.
