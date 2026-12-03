# Đặc tả chức năng: Sao lưu và khôi phục

## Phạm vi

Module sao lưu bảo vệ dữ liệu nghiệp vụ MySQL và tệp tải lên, cung cấp lịch chạy, tải bản lưu, xem chi tiết và khôi phục.

## Chức năng

- Owner/Admin tạo bản sao lưu thủ công, xem lịch sử, tải gói ZIP hoặc xóa bản sao lưu theo quyền.
- Lịch sao lưu lưu khoảng thời gian và lần chạy kế tiếp; giao diện hiển thị lịch sử, kết quả và chi tiết bản lưu.
- Trước khi khôi phục, backend tạo bản sao dự phòng hiện trạng, xác minh nội dung gói, bật chế độ bảo trì và khôi phục dữ liệu/tệp.
- Tác vụ khôi phục ghi nhận trạng thái, tiến độ và lỗi để giao diện hiển thị kết quả.
- Bộ lập lịch frontend dùng trạng thái tổ chức và thông tin lịch để kích hoạt yêu cầu theo chu kỳ đã cấu hình.

## Thành phần mã nguồn

- `src/backend/src/modules/backups/`
- `src/frontend/src/app/features/backups/`
- `src/backend/src/modules/backups/maintenance.js`

