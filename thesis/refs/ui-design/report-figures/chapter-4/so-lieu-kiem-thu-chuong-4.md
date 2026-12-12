# Số liệu điền Chương 4

## Bảng 4.1. Cấu hình môi trường thực nghiệm

| Thành phần | Công nghệ/Cấu hình | Vai trò |
| --- | --- | --- |
| Phần cứng | Intel Core i5-12450H, RAM 8 GB, SSD NVMe 512 GB | Phát triển và kiểm thử |
| Hệ điều hành | Windows 11 Home Single Language, build 26300 | Công cụ phát triển và Docker |
| Frontend | Angular 22.2, TypeScript 6.0, RxJS 7.8 | Hiển thị và tương tác |
| Backend | Node.js 26.13.0 trong container, Express 5.3 | API và nghiệp vụ |
| Cơ sở dữ liệu | MySQL 8.4.13, mysql2 3.24, Prisma 6.19 | Lưu trữ và quản lý lược đồ |
| Triển khai | Docker Engine 29.10.1, Docker Compose 5.8.1, Nginx 1.30.9 | Đóng gói và vận hành dịch vụ qua HTTPS |
| Công cụ kiểm thử | Microsoft Edge, Playwright, Vitest, Node.js test runner, Newman | Kiểm thử giao diện, API và nghiệp vụ |

## Bảng 4.2. Kết quả thực tế theo 22 ca

| Mã TC | Kết quả thực tế | Trạng thái |
| --- | --- | --- |
| TC-01 | Đăng nhập bằng mật khẩu tạm thành công. API nghiệp vụ trả 403 cho tới khi đổi mật khẩu. | PASS |
| TC-02 | Đổi mật khẩu và thu hồi phiên cũ thành công. Mật khẩu tạm đã dùng bị từ chối. Luồng hiện hành dùng mật khẩu tạm một lần nên tiêu chí về liên kết đặt lại chưa được đáp ứng. | FAIL |
| TC-03 | Tạo phiếu trả 201, trạng thái NEW, có mã phiếu. Các phép kiểm xác nhận hạn SLA và tải lại tệp đính kèm. | PASS |
| TC-04 | Dữ liệu sai bị từ chối. Gửi form trống không phát yêu cầu POST. | PASS |
| TC-05 | Phân công thành công cho chuyên viên đủ điều kiện. Chuyên viên ngoài phạm vi bị từ chối. | PASS |
| TC-06 | Phiếu URGENT vẫn chưa có người phụ trách sau 39 giây trong lượt kiểm thử QA. | FAIL |
| TC-07 | Tạm dừng SLA thành công. Khi tiếp tục, hệ thống tính lại hạn xử lý. | PASS |
| TC-08 | Yêu cầu cập nhật theo phiên bản cũ trả HTTP 409. | PASS |
| TC-09 | Giải quyết, mở lại và đóng phiếu đúng luồng. Đánh giá lần hai trả HTTP 409. | PASS |
| TC-10 | Đọc lại được phản hồi, nhật ký công việc, tệp và lịch sử xử lý. | PASS |
| TC-11 | Kết quả tìm kiếm và bộ lọc đúng phạm vi. Phiếu lưu trữ rời danh sách đang xử lý. | PASS |
| TC-12 | Tìm được bài theo từ khóa hoặc mã lỗi. Bài chờ duyệt chỉ hiển thị trong phạm vi cho phép. | PASS |
| TC-13 | Chuyển hội thoại thành phiếu liên kết. Lần chụp Chương 4 tạo phiếu NET-0005. | PASS |
| TC-14 | Lưu nhiệm vụ gắn mã phiếu. Kiểm thử tin nhắn cá nhân và phòng ban đạt. | PASS |
| TC-15 | API từ chối thao tác trái quyền. Phạm vi phiếu và nhiệm vụ được kiểm tra theo vai trò. | PASS |
| TC-16 | Lưu danh mục và SLA thành công. Mailpit nhận đủ 3 loại thư qua STARTTLS 587 và TLS 465. | PASS |
| TC-17 | Số liệu theo bộ lọc được đối chiếu với MySQL. Edge tải được tệp XLSX. | PASS |
| TC-18 | Tạo và phục hồi bản sao hợp lệ. Gói vi phạm khóa ngoại bị từ chối trước khi ghi vào cơ sở dữ liệu đích. | PASS |
| TC-19 | Luồng SSE trả dữ liệu giám sát. Kiểm tra chỉ số và giới hạn 500 dòng nhật ký đạt. | PASS |
| TC-20 | Nhóm API đọc trong lượt đo tuần tự đạt dưới 500 ms theo P95. Lượt tải 15 phút có hai yêu cầu đọc phiếu timeout khoảng 15 giây. | FAIL |
| TC-21 | Đối chiếu cấu trúc frontend/backend theo phân hệ, API và lớp dữ liệu. TypeScript kiểm tra kiểu thành công. | PASS |
| TC-22 | Nginx phục vụ HTTPS và SSE. Edge kiểm tra bố cục tại 390, 1.440 và 1.920 px. | PASS |

Bảng tổng hợp các lần thực thi và kiểm tra theo nhóm yêu cầu. TC-02 giữ nguyên tiêu chí liên kết trong đề bài. TC-20 áp dụng mốc 500 ms của Mục 3.4 khi xét cả kết quả dưới tải.

## Bảng 4.3. Tổng hợp

| Chỉ số | Kết quả |
| --- | ---: |
| Ca được xây dựng | 22 |
| Ca đã thực hiện | 22 |
| PASS | 19 |
| FAIL | 3 |
| NOT RUN | 0 |
| Tỷ lệ kiểm thử thành công (PASS / đã thực hiện) | 86,36% |
| Yêu cầu chức năng và phi chức năng | 20 |
| Yêu cầu được ánh xạ | 20 |
| Độ bao phủ theo ma trận | 100% |

[Bộ kiểm thử tích hợp MySQL](../../../../../src/backend/test/mysql-workflow.test.js) · [Kết quả backend](../../../docs/testing/evidence/retest/backend-final.txt) · [Kết quả frontend 12/12](../../../docs/testing/evidence/integration/frontend-tests-2026-12-12.txt) · [Đo hiệu năng](../../../docs/testing/performance-report.md) · [Kiểm chứng phục hồi](../../../../../progress-report/bao-cao-tien-do-2026-12-10.md)
