# Sao lưu và phục hồi Trạm Hỗ Trợ

## Bản sao nghiệp vụ trên web

Quản trị viên có quyền sao lưu có thể chạy ngay, đặt lịch, tải ZIP và phục hồi tại chỗ. Gói lưu dữ liệu nghiệp vụ và tệp đính kèm được tham chiếu. Luồng phục hồi dùng cơ sở dữ liệu đã áp dụng migration, giữ định danh, lịch sử phiên đăng nhập và cấu hình quyền hiện tại, đồng thời tạo bản sao dự phòng trước khi thay dữ liệu. Backend kiểm tra khóa ngoại của dữ liệu được phục hồi bằng metadata của MySQL trước các lệnh UPDATE, DELETE và INSERT. Luồng này hỗ trợ các gói ZIP phiên bản 2 đã tạo trước đó.

## Gói phục hồi toàn hệ thống

Người vận hành Docker tạo gói `.tht` mã hóa AES-256-GCM với khóa dẫn xuất bằng scrypt. Gói gồm cấu trúc, dữ liệu của toàn bộ schema ứng dụng MySQL, bảng lịch sử migration Prisma, các bản ghi tài khoản và xác thực, cấu hình email, người dùng và quyền tổ chức, volume tệp tải lên và volume bản sao nghiệp vụ. Gói còn lưu cấu hình môi trường Compose, migration, Dockerfile và cấu hình trong `docker/nginx/`. Dùng mã nguồn cùng phiên bản để chạy lại ứng dụng. Nhật ký vận hành, cache frontend, chứng chỉ cùng khóa TLS tại `TLS_CERT_DIR` và cơ sở dữ liệu hệ thống của MySQL được quản lý riêng.

Cần Node.js, Docker Compose, một chương trình `tar` và quyền vận hành Docker. Đặt biến `HELPDESK_RECOVERY_KEY` từ trình quản lý bí mật trước khi chạy. Dùng khóa ngẫu nhiên dài ít nhất 24 ký tự và giữ khóa ở một nơi khác với gói đã mã hóa. Các lệnh dưới đây chạy từ thư mục gốc.

```powershell
node setup/disaster-recovery.mjs backup D:/backups/he-thong.tht docker/.env tram-ho-tro dev
node setup/disaster-recovery.mjs restore D:/backups/he-thong.tht D:/backups/recovered.env tram-ho-tro-recovery dev
docker compose -p tram-ho-tro-recovery --env-file D:/backups/recovered.env -f docker/compose.yaml up -d --build --wait
```

1. Lệnh sao lưu tạm dừng backend ở đúng dự án nguồn để nhất quán giữa MySQL và tệp, rồi khởi động lại nếu backend đang chạy. Tạm dừng các tiến trình ghi MySQL ngoài ứng dụng trong thời gian này.
2. Lệnh phục hồi xác thực gói, yêu cầu tên dự án Docker chưa từng có tài nguyên và tệp môi trường đích chưa tồn tại. Lệnh nhập SQL vào schema thử, duyệt mọi khóa ngoại trong `information_schema` bằng MySQL, kèm khóa ghép và quy tắc giá trị NULL. Khi kiểm tra thành công, lệnh nhập dữ liệu vào schema ứng dụng trống và phục hồi hai volume tệp. Backend và frontend vẫn tắt cho đến khi người vận hành chủ động khởi động.
3. Kiểm tra cổng, tên miền, SMTP và các biến ghi đè từ shell trước khi khởi động môi trường phục hồi. Dùng cổng và tên miền riêng nếu chạy đồng thời hai dự án. Với production, dùng chế độ `prod`, tệp môi trường production và `docker/compose.prod.yaml`.
4. Dùng ổ đĩa cục bộ được bảo vệ và đủ dung lượng vì quá trình tạo và phục hồi cần dữ liệu tạm trên máy vận hành. Gói đã giải mã và tệp môi trường chứa thông tin xác thực. Tệp môi trường phục hồi được lưu ngoài thư mục mã nguồn và cần được bảo vệ như tệp môi trường production. Nếu tác vụ lỗi sau khi dựng dự án kiểm tra, giữ môi trường đó để xem xét hoặc dùng tên dự án mới cho lần chạy kế tiếp.
