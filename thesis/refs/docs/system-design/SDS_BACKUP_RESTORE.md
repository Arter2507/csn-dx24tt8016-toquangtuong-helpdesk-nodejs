# Thiết kế hệ thống: Sao lưu và khôi phục

## Luồng sao lưu

API sao lưu thu thập dữ liệu từ repository và tệp trong `UPLOAD_DIR`, tạo archive ZIP và ghi metadata của job. Danh sách/detail trả trạng thái, dung lượng và mốc thời gian cho giao diện.

## Luồng khôi phục

1. API tải và kiểm tra archive, schema phiên bản và manifest.
2. Tạo bản sao dự phòng của trạng thái hiện tại.
3. Đặt maintenance guard để chặn API ghi trong thời gian phục hồi.
4. Khôi phục dữ liệu và tệp, ghi kết quả job và tắt maintenance guard.

## Ranh giới truy cập

Route yêu cầu phiên và quyền quản trị. Job và tệp được truy xuất theo ID đã kiểm tra; dữ liệu archive không được xem như input tin cậy.

## Thành phần

`src/backend/src/modules/backups/`, `src/frontend/src/app/features/backups/`, cấu hình `UPLOAD_DIR`/`BACKUP_DIR`.

