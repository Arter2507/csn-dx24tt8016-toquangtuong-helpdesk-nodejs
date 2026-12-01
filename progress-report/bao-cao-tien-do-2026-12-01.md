# Báo cáo tiến độ đồ án ngày 01/12/2026

| Thông tin | Nội dung |
| --- | --- |
| Đề tài | Thiết kế website quản lý yêu cầu hỗ trợ kỹ thuật |
| Sản phẩm | Trạm Hỗ Trợ v1.3.0 |
| Sinh viên thực hiện duy nhất | Tô Quang Tường, MSSV 170124299, lớp DX24TT8016 |
| Giảng viên hướng dẫn | TS. Nguyễn Nhứt Lam |
| Mốc báo cáo | 01/12/2026 |

## Kết quả cập nhật

- Cơ cấu tổ chức và phân quyền được mở rộng với vai trò truy cập, mã nhân viên có quy tắc đánh số và dấu thời gian cập nhật đơn vị.
- Tùy chọn mã nhân viên cho phép lưu giá trị rỗng trong cơ sở dữ liệu, phù hợp với hồ sơ cần được bổ sung mã sau này. Migration `20261201100000_employee_code_format` cập nhật cột `employee_code` sang dạng nullable.
- Hoàn thiện drawer và hiệu chỉnh giao diện các bảng, biểu mẫu nhân sự, tổ chức, nhiệm vụ và tạo phiếu; bổ sung thao tác theo lô, bố cục cột và nội dung hướng dẫn tương ứng.
- Các mốc gần nhất hoàn thiện Help Center, chat trực tiếp, phân công tự động, Kho hướng dẫn, bổ sung thông tin phiếu, đánh giá sau đóng và dashboard điều phối.
- README dự án và hướng dẫn Docker được cập nhật theo tên Trạm Hỗ Trợ v1.3.0, đường dẫn Help Center/cổng quản lý và cách sắp xếp tài liệu đồ án trong `thesis/`.

## Tình trạng kiểm chứng

Các kết quả kiểm tra ứng dụng được tổng hợp từ những lượt đã ghi trong báo cáo ngày 29 và 30/11: backend MySQL, Playwright, kiểm tra kiểu/định dạng và build frontend. Build thành công nhưng gói tải ban đầu ở các lượt gần nhất vượt ngưỡng cảnh báo Angular 500 kB. Một lượt chạy gộp bộ test ngày 30/11 gặp lỗi kết nối tại ca giới hạn dung lượng tệp của chế độ mẫu; các nhóm test liên quan đạt khi chạy riêng.

Migration mã nhân viên mới được bổ sung sau các lượt kiểm tra nêu trên; chưa có kết quả chạy migration riêng trong báo cáo này.

## Công việc tiếp theo

Rà soát migration trên cơ sở dữ liệu phát triển, giảm dung lượng gói khởi tạo và kiểm tra lại nhóm test tải tệp theo đúng cấu hình dữ liệu mẫu.
