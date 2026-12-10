# Báo cáo tiến độ ngày 10/12/2026

**Đề tài** Thiết kế website quản lý yêu cầu hỗ trợ kỹ thuật

**Sinh viên thực hiện** Tô Quang Tường, 170124299, DX24TT8016

**Phiên bản** Trạm Hỗ Trợ v1.3.0

## Kết quả hoàn thành

| Hạng mục | Kết quả |
| --- | --- |
| Báo cáo và thống kê | Bộ lọc thời gian có tìm kiếm theo nhóm, chọn khoảng ngày và ngày lẻ, gọi lại API báo cáo sau khi đổi bộ lọc. |
| Sao lưu trên web | Giữ bản sao thủ công và định kỳ, bản dự phòng trước phục hồi và khả năng phục hồi ZIP đã tạo. Backend kiểm tra khóa ngoại trước khi thay dữ liệu. |
| Phục hồi toàn hệ thống | Gói mã hóa chứa DDL, dữ liệu toàn bộ MySQL, tài khoản, phiên, cấu hình Docker và tệp lưu trữ. Quy trình nhập thử và kiểm tra toàn bộ khóa ngoại trước khi nhập vào cơ sở dữ liệu trống. |
| Hoàn thiện hồ sơ | Rà soát tên sản phẩm, quyền theo vai trò hiện hành, hướng dẫn vận hành và bản Word nộp. |

## Kiểm thử trong đợt này

| Hạng mục | Kết quả quan sát |
| --- | --- |
| Frontend | 32/32 ca tự động đạt. Build production thành công. Angular còn cảnh báo ngân sách kích thước gói và CSS. |
| Bộ lọc báo cáo | Edge trên Docker/MySQL trả dữ liệu thật cho kỳ dựng sẵn, tháng, khoảng ngày và ngày lẻ. Đã kiểm tra giao diện sáng, tối và viewport 390 px. |
| Backend | 10 ca nhanh đạt. Bộ tích hợp MySQL được chạy riêng trên schema kiểm thử và đạt 19/19 ca. |
| Phục hồi toàn hệ thống | MySQL phục hồi 40 bảng. Nguồn và đích có cùng số tài khoản, phiên, nhân sự, lịch sử thành viên, phiếu và bài viết. Backend phục hồi phản hồi HTTP 200. Hai tệp kiểm thử được phục hồi đúng nội dung vào hai volume. |
| Ca từ chối | Gói sai khóa mã hóa bị từ chối. Gói chứa dòng vi phạm khóa ngoại bị từ chối, cơ sở dữ liệu ứng dụng đích vẫn có 0 bảng. |

Phạm vi kiểm thử đợt này là Docker/MySQL cục bộ, bộ lọc trên trình duyệt và các bộ kiểm thử tự động đã nêu. Các số liệu kiểm thử từ đợt trước nằm trong báo cáo nghiệm thu tương ứng ngày chạy. Máy chủ production, SMTP bên ngoài và kịch bản tải dài hạn vẫn cần kiểm chứng trên môi trường triển khai.
