# Triển khai Trạm Hỗ Trợ trên máy chủ

Nginx phục vụ Angular tĩnh qua HTTPS, trả trang SPA khi mở trực tiếp một đường dẫn và chuyển `/api/` sang Express. MySQL và backend nằm trong mạng Docker. Cổng 80 chuyển hướng sang URL HTTPS đã cấu hình.

## Triển khai với tên miền

1. Trỏ DNS tới máy chủ và mở cổng TCP 80/443. Cấp chứng chỉ cho tên miền bằng CA hoặc quy trình ACME của hạ tầng. Đặt chuỗi chứng chỉ tại `fullchain.pem` và khóa tại `privkey.pem` trong thư mục chỉ người vận hành được truy cập.
2. Sao chép `docker/.env.production.example` thành `docker/.env.production`. Điền `APP_DOMAIN`, mật khẩu MySQL, `JWT_SECRET` và `TLS_CERT_DIR` trỏ tới thư mục chứng chỉ. Mặc định thư mục này là `docker/tls/`. Dùng tệp thật nếu chứng chỉ nguồn là symlink trỏ ra ngoài thư mục mount.
3. Với cổng HTTPS ngoài khác 443, đặt đồng thời `HTTPS_PORT=8443`, `HTTPS_REDIRECT_SUFFIX=:8443` và `PUBLIC_ORIGIN=https://ten-mien:8443`. Cookie đăng nhập cần HTTPS và các yêu cầu ghi phải dùng đúng origin này.
4. Cài đặt hoặc gia hạn xong chứng chỉ thì nạp lại Nginx trong service `frontend`.

```powershell
docker compose --env-file docker/.env.production -f docker/compose.prod.yaml config --quiet
docker compose --env-file docker/.env.production -f docker/compose.prod.yaml up -d --build --wait
docker compose --env-file docker/.env.production -f docker/compose.prod.yaml exec frontend nginx -t
docker compose --env-file docker/.env.production -f docker/compose.prod.yaml exec frontend nginx -s reload
```

Bản cài mới dùng tên dự án `tram-ho-tro-production`. Khi nâng cấp một bản đã có dữ liệu, giữ tham số `-p` và tệp môi trường của dự án đang chạy để Compose tiếp tục dùng các volume hiện tại.

## Kiểm tra HTTPS trên localhost

Tạo dự án QA riêng với `APP_DOMAIN=localhost`, `APP_BIND_ADDRESS=127.0.0.1`, cổng 80/443 và mật khẩu MySQL riêng. Dùng cổng syslog khác nếu dự án chính đang chạy. Tạo chứng chỉ cục bộ, dựng stack và cấp tài khoản quản trị QA theo mục bên dưới.

```powershell
pwsh -File scripts/generate-dev-ssl.ps1 -Directory .tmp/tls-qa
$env:NODE_EXTRA_CA_CERTS = (Resolve-Path .tmp/tls-qa/fullchain.pem).Path
$env:QA_TLS_CERT = $env:NODE_EXTRA_CA_CERTS
$env:TLS_CERT_DIR = (Resolve-Path .tmp/tls-qa).Path
docker compose -p tram-ho-tro-production-qa --env-file .tmp/production-qa.env -f docker/compose.prod.yaml up -d --build --wait
node --env-file=.tmp/qa-login.env scripts/verify-production-https.mjs
npm --prefix thesis/refs/docs/testing/automation ci
node --env-file=.tmp/qa-login.env thesis/refs/docs/testing/automation/production-browser.mjs
```

Bộ kiểm thử trình duyệt dùng Microsoft Edge mặc định. Tệp `qa-login.env` cung cấp `QA_ADMIN_LOGIN` và `QA_ADMIN_PASSWORD`. Chứng chỉ được kiểm tra bằng CA cục bộ chỉ trong tiến trình Node. Bộ kiểm thử Edge giới hạn ngoại lệ chứng chỉ bằng dấu vân tay khóa của chứng chỉ QA. Nếu dùng cổng khác, cấu hình thêm `QA_PRODUCTION_URL` và `QA_HTTP_ORIGIN`.

Các luồng giám sát và thông báo dùng SSE qua HTTPS. Nginx tắt buffering cho luồng này và hỗ trợ chuyển tiếp Upgrade cho `/socket.io/`. Dùng cấu hình QA dưới đây để kiểm tra WSS trên một upstream trong mạng Docker. Script upstream chỉ phục vụ ca kiểm tra bắt tay và nhận bản tin. [Cấu hình WebSocket của Nginx](https://nginx.org/en/docs/http/websocket.html)

```powershell
docker compose -p tram-ho-tro-production-qa --env-file .tmp/production-qa.env -f docker/compose.prod.yaml -f docker/compose.https-qa.yaml up -d --wait
$env:QA_WSS_PROBE = '1'
node --env-file=.tmp/qa-login.env scripts/verify-production-https.mjs
```

## Tạo Quản trị viên đầu tiên

Migration khởi tạo tổ chức mặc định. Với cơ sở dữ liệu mới, chạy lệnh dưới đây để tạo Quản trị viên đầu tiên. Khi nâng cấp, tài khoản quản trị trước đây giữ nguyên thông tin đăng nhập và được chuyển sang `ADMIN`. Sau khi đăng nhập, sửa tên tổ chức ở **Cài đặt → Tổ chức** và thêm người ở **Nhân sự**.

```powershell
$env:APP_ADMIN_EMAIL = Read-Host 'Email Quản trị viên'
$env:APP_ADMIN_NAME = Read-Host 'Tên Quản trị viên'
$env:APP_ADMIN_PASSWORD = Read-Host 'Mật khẩu tối thiểu 8 ký tự' -MaskInput
try {
  docker compose --env-file docker/.env.production -f docker/compose.prod.yaml exec -T -e APP_ADMIN_EMAIL -e APP_ADMIN_NAME -e APP_ADMIN_PASSWORD backend node scripts/create-admin.js
} finally {
  Remove-Item Env:APP_ADMIN_PASSWORD
}
```

Liên kết kích hoạt dùng tên miền hiện tại và có hạn 24 giờ. Quản trị viên gửi qua email từ trang Nhân sự sau khi cấu hình máy chủ SMTP. Với tài khoản tự đăng ký, xác minh danh tính người đăng ký trước khi gán quyền theo email.

## Dữ liệu và đường dẫn

- Phiên sử dụng cookie HttpOnly, Secure và SameSite. Express kiểm tra origin của yêu cầu ghi và quyền theo tài nguyên.
- Điều hướng Angular tạo URL từ route và ID thực. Tệp đính kèm dùng route ticket có kiểm tra quyền. Ảnh đại diện lấy qua API hồ sơ, lưu nội dung trong MySQL và tạo URL hiển thị theo phiên. Quản trị viên thao tác bản sao qua API.
- Các volume production `mysql_data`, `uploads`, `backups` giữ database, tệp và ZIP. Thư mục `TLS_CERT_DIR` lưu chứng chỉ và khóa riêng. Dùng `docker compose down` để dừng dịch vụ và giữ các volume. Sao lưu volume và database ra thiết bị hoặc kho khác để khôi phục khi mất máy chủ.
- Bản ZIP nghiệp vụ phục hồi dữ liệu do ứng dụng quản lý. Bản sao CSDL cấp máy chủ cần thiết để phục hồi đầy đủ tài khoản và quyền trên máy mới.

## SMTP bên ngoài

Đặt `SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_PASSWORD` và `MAIL_FROM` trong tệp môi trường production hoặc nhập tại **Cài đặt → Email**. Cổng 587 dùng STARTTLS bắt buộc và cổng 465 dùng TLS ngay khi kết nối. Gmail dùng `smtp.gmail.com` và mật khẩu ứng dụng nếu tài khoản cho phép. Mailtrap Sandbox cấp bộ thông số SMTP riêng. [Gmail SMTP](https://support.google.com/mail/answer/7104828) · [Mailtrap Sandbox](https://docs.mailtrap.io/getting-started/email-sandbox)

Dùng máy chủ QA và hộp thư kiểm thử do người vận hành kiểm soát. Tệp `qa-smtp.env` chứa cấu hình SMTP nói trên và ba biến `QA_SMTP_TEST_TO`, `QA_SMTP_ACTIVATION_TO`, `QA_SMTP_RECOVERY_TO`. Hai địa chỉ tài khoản phải khác nhau và chưa có trong tổ chức QA. Chạy trong tổ chức QA chưa lưu cấu hình SMTP trong cơ sở dữ liệu.

```powershell
$env:QA_ALLOW_WRITES = '1'
node --env-file=.tmp/qa-login.env --env-file=.tmp/qa-smtp.env scripts/verify-external-smtp.js
```

Để đọc tệp EML, cài các gói backend bằng `pnpm -C src/backend install --frozen-lockfile`. Script xác minh kết nối, gửi thư qua ba API nghiệp vụ và kiểm tra trạng thái SMTP trong nhật ký ứng dụng. Để kiểm tra cả việc nhận thư, đặt `QA_SMTP_RECEIPT_DIR` trỏ tới thư mục riêng và lưu email tải từ hộp thư vào đó trong vòng hai phút dưới tên `TEST.eml`, `ACTIVATION.eml` và `PASSWORD.eml`. Script đối chiếu thư rồi thử đăng nhập bằng mật khẩu tạm ở luồng kích hoạt và khôi phục. Bằng chứng JSON chỉ ghi kết quả và định danh nhật ký. Tệp EML chứa mật khẩu tạm nên để trong thư mục QA riêng.

## Kiểm thử tải 15 phút

Dùng cùng stack QA HTTPS, tắt SMTP trong lúc đo tải và cấp một quản trị viên QA. Mặc định tám tài khoản Người dùng riêng được tạo qua API, mỗi tài khoản tạo và đọc phiếu, tìm FAQ và tin tức, đồng thời tài khoản quản trị mở luồng giám sát qua HTTPS. Script đo CPU/RAM theo từng phút, kiểm tra lỗi API, SSE, OOM và restart. Kết quả lưu tại `.tmp/soak-result.json`.

```powershell
$env:QA_ALLOW_WRITES = '1'
$env:QA_COMPOSE_PROJECT = 'tram-ho-tro-production-qa'
node --env-file=.tmp/qa-login.env scripts/soak-test.js
```

## Nghiệm thu trên máy chủ đích

Kiểm tra DNS và chứng chỉ công khai, tải lại một URL chi tiết, đăng nhập từng vai trò, thử truy cập phiếu/tệp ngoài phạm vi, upload và tải lại sau khi restart. Xác nhận tạo và khôi phục bản sao trên CSDL kiểm thử rồi mới đưa tài khoản thật vào. [Kế hoạch IAM và phạm vi quyền theo phòng ban](../thesis/refs/markdown/ke-hoach-iam-rbac.md)

## Phục hồi sau sự cố

Người vận hành Docker có thể tạo và phục hồi gói toàn hệ thống trong một dự án mới. [Hướng dẫn sao lưu và phục hồi](disaster-recovery.md)
