# SDS — Giám sát hệ thống

## Thành phần và luồng

`modules/monitor/runtime.js` ghi nhận thời điểm request hoàn tất bằng middleware `observeApi()` trong `app.js`. Runtime giữ tối đa 500 sự kiện trong vòng đệm, tổng hợp mã kết quả theo từng giây trong cửa sổ 300 giây và ghi các sự kiện runtime có cấu trúc vào file log riêng.

`modules/monitor/routes.js` mở `GET /stream` dạng SSE. Mỗi giây server gửi snapshot gồm uptime, RSS, CPU, series request, phân bố kết quả và các dòng nhật ký mới. Tối đa 16 stream đồng thời. Mỗi nhịp kiểm tra lại phiên tài khoản và quyền ADMIN; quyền bị thu hồi sẽ kết thúc kết nối.

## Bảo vệ dữ liệu

Đường dẫn được chuẩn hóa theo route template; query string và body không được ghi. Endpoint giám sát và API mode xác thực được loại khỏi phép đo request thông thường. Runtime chỉ ghi mức độ và mã sự kiện, không ghi nội dung bí mật.
