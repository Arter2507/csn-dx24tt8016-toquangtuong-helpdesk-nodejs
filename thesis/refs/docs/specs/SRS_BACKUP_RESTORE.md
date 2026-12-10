# Đặc tả chức năng sao lưu và phục hồi

| Nghiệp vụ | Người thực hiện | Kết quả |
| --- | --- | --- |
| Tạo và tải bản sao ZIP | Quản trị viên có quyền sao lưu | Gói nghiệp vụ có tệp đính kèm, trạng thái, thời điểm và dung lượng. |
| Lập lịch sao lưu ZIP | Quản trị viên có quyền sao lưu | Công việc được kích hoạt khi tài khoản có phiên hoạt động và lịch đến hạn. |
| Phục hồi ZIP | Quản trị viên có quyền phục hồi | Hệ thống tạo bản dự phòng, kiểm tra ràng buộc rồi phục hồi dữ liệu nghiệp vụ tại chỗ. |
| Phục hồi toàn hệ thống | Người vận hành Docker | Gói mã hóa dựng lại schema MySQL trống, tài khoản, cấu hình và các volume tệp. |

[Hướng dẫn vận hành](../../../../docker/disaster-recovery.md) · [Báo cáo kiểm thử](../../../../progress-report/bao-cao-tien-do-2026-12-10.md)
