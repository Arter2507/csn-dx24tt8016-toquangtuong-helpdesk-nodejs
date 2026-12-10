# Thiết kế sao lưu và phục hồi

## ZIP nghiệp vụ

Backend thu dữ liệu nghiệp vụ trong một snapshot nhất quán và đóng gói tệp đính kèm. API lưu trạng thái công việc và trả lịch sử, dung lượng cùng thời gian thực hiện. Trong phiên phục hồi, API ghi bản sao dự phòng, chặn ghi, kiểm tra cấu trúc và khóa ngoại rồi cập nhật MySQL trong transaction. Phiên bản phiếu và nhiệm vụ được tăng để phát hiện chỉnh sửa dựa trên dữ liệu cũ.

## Phục hồi toàn hệ thống

`setup/disaster-recovery.mjs` xuất DDL và dữ liệu toàn bộ schema bằng mysqldump, lưu cấu hình Compose và các volume tệp, rồi mã hóa gói với AES-256-GCM. Quá trình phục hồi xác thực gói và kiểm tra bộ migration, nhập thử vào một schema tạm và đối chiếu metadata khóa ngoại với dữ liệu bằng truy vấn MySQL. Sau khi kiểm tra thành công, chương trình nạp vào schema đích trống và phục hồi các volume tệp. Người vận hành chủ động khởi động backend và frontend sau khi rà lại cấu hình môi trường.

[Quy trình vận hành](../../../../docker/disaster-recovery.md)
