# Kiểm thử nghiệm thu Trạm Hỗ Trợ

[Chỉ mục](../README.md) · [Sitemap hiện hành](../overview/sitemap.md) · [Tài khoản demo](../../../../README.md#demo)

- [Danh mục ca kiểm thử](test-cases.md) và [bảng Excel đọc được](test_cases.csv).
- [Báo cáo nghiệm thu](test-acceptance-report.md).
- [Hướng dẫn các chức năng mới](../guidelines/huong-dan-chuc-nang-moi.md) và [thiết kế vòng đời nhân sự](../system-design/system-design.md).
- [Chương kiểm thử mẫu bằng Word](mau-chuong-kiem-thu-tram-ho-tro.docx).
- [Kiểm thử bổ sung đăng ký, mật khẩu và dữ liệu nhập](validation-supplement.md).
- [Bằng chứng lỗi DEF-01 có chú thích](evidence/annotated/DEF-01-quyen-xem-hang-doi.png) và [ảnh lỗi đăng ký DEF-02](evidence/annotated/DEF-02-email-sai-khong-giai-thich.png).
- [Ảnh giao diện phục vụ quyển báo cáo](ui-screenshot-index.md).
- [Kết quả Newman HTML](evidence/postman/postman_report.html) và [dữ liệu JSON](evidence/postman/postman_results.json).
- [Collection](postman/IT_Helpdesk_API.postman_collection.json) và [môi trường Postman](postman/IT_Helpdesk_Local.postman_environment.json).

## Kiểm tra môi trường demo v1.7.0 ngày 13/12/2026

Khởi chạy `pnpm demo` và kiểm tra qua proxy tại cổng 4290. Dữ liệu nằm trong schema `helpdesk_demo`.

| Kiểm tra | Kết quả thực đo |
| --- | --- |
| POST /api/v1/auth/login với bốn tài khoản trong README | HTTP 200 cho từng tài khoản, lần lượt đúng ADMIN, DISPATCHER, TECHNICIAN và USER |
| GET /api/v1/tickets/technicians?categoryId=2 với ngocmai | HTTP 200, có Trần Minh Khang trong danh sách chuyên môn Mạng |
| Cùng truy vấn với anhduy | HTTP 403, không trả danh sách kỹ thuật viên |

Mã 2 là ID danh mục Mạng của lần chạy này. Khi tạo lại báo cáo từ dữ liệu lưu trước đây, đặt `QA_APP_VERSION` theo phiên bản lúc thu thập. Các kết quả lịch sử bên dưới không được tính lại từ ba phép kiểm tra này.

## Chạy lại

Chạy các lệnh từ thư mục gốc dự án. Bộ kiểm thử ghi bản ghi nghiệp vụ, vì vậy hãy dùng một bản sao MySQL riêng cho QA. Không trỏ biến QA_BASE_URL vào cơ sở dữ liệu đang dùng. Bộ test mặc định trỏ vào Docker QA trên http://127.0.0.1:4301. Các vai trò là ADMIN, DISPATCHER, TECHNICIAN và USER. Chương trình đọc tệp README.accounts.local.md đang bỏ qua trong Git hoặc nhận cặp biến QA_<ROLE>_LOGIN và QA_<ROLE>_PASSWORD. Không lưu bí mật vào Postman Environment phát hành.

Ví dụ tạo bản sao trên PowerShell 7.4 trở lên. Các container MySQL gốc và QA cần cùng phiên bản tương thích. Bước xóa cấu hình SMTP chỉ chạy trong container QA để kiểm thử không gửi thư ra địa chỉ thật. Nếu dự án gốc có cấu hình SMTP qua biến môi trường, cung cấp tệp cấu hình riêng cho QA với các biến SMTP để trống. Giữ bản sao này trên máy cục bộ.

    $env:API_PORT = '3301'
    $env:FRONTEND_PORT = '4301'
    $flags = @('compose','-p','tram-ho-tro-qa','--env-file','docker/.env','-f','docker/compose.yaml')
    docker @flags up -d --wait db
    docker exec tram-ho-tro-db-1 sh -c 'MYSQL_PWD="$MYSQL_ROOT_PASSWORD" mysqldump -h 127.0.0.1 -u root --single-transaction --no-tablespaces --set-gtid-purged=OFF "$MYSQL_DATABASE"' |
      docker exec -i tram-ho-tro-qa-db-1 sh -c 'MYSQL_PWD="$MYSQL_ROOT_PASSWORD" mysql -h 127.0.0.1 -u root "$MYSQL_DATABASE"'
    docker exec tram-ho-tro-qa-db-1 sh -c 'MYSQL_PWD="$MYSQL_ROOT_PASSWORD" mysql -h 127.0.0.1 -u root "$MYSQL_DATABASE" -e "DELETE FROM smtp_settings"'
    $env:SMTP_HOST = ''
    $env:SMTP_USER = ''
    $env:SMTP_PASSWORD = ''
    docker @flags up -d --wait backend frontend

Để kiểm tra thao tác SMTP trong giao diện, chạy máy nhận loopback trong một terminal khác. Máy nhận chỉ chấp nhận địa chỉ thử đã định và ghi số byte đã nhận, không chuyển thư ra ngoài.

    Get-Content -Raw thesis/refs/docs/testing/automation/smtp-loopback.mjs | docker exec -i tram-ho-tro-qa-backend-1 node --input-type=module -

Chạy các bộ test. Microsoft Edge là trình duyệt mặc định. Có thể dùng Chromium đã cài với QA_BROWSER=chromium. Một ca nhận trạng thái Failed làm lệnh trả mã lỗi, bộ test vẫn lưu kết quả.

    npm --prefix thesis/refs/docs/testing/automation ci --ignore-scripts
    $env:QA_BASE_URL = 'http://127.0.0.1:4301'
    $env:QA_ALLOW_WRITES = '1'
    $env:QA_SMTP_LOOPBACK = '1'
    npm run test:e2e
    npm run test:api
    npm run test:validation
    node thesis/refs/docs/testing/automation/capture-report.mjs
    node thesis/refs/docs/testing/automation/annotate-evidence.mjs
    npm run test:report

Newman tự dùng kho cookie của Postman Runtime sau khi đăng nhập. Máy chủ cấp cookie HttpOnly cho phiên. Báo cáo lưu mã trạng thái, thời gian phản hồi, mã truy vết yêu cầu và tên các điều kiện kiểm tra. Tệp tạm của Newman chứa dữ liệu chạy đầy đủ và được dọn khi lệnh kết thúc. Khi chạy trực tiếp trong Postman, nhập collection và environment, bổ sung biến đăng nhập và một runId duy nhất gồm chữ hoặc số, sau đó chạy collection theo thứ tự.

Bộ tích hợp backend dùng schema kiểm thử tự tạo riêng và SMTP loopback nhận thư thật qua TCP. [Cách chạy bộ test của repo](../../../../src/README.md#kiểm-thử-thông-qua-docker).

Muốn chạy một nhóm ca, dùng npm --prefix thesis/refs/docs/testing/automation run test -- --grep 'TC_UI_KB'. Lượt chạy mới thay thế bộ kết quả UI trước đó. Chạy đủ các nhóm một lần trước khi xuất báo cáo chính thức.

Lệnh test:validation lưu kết quả vào evidence/validation-results.json và giữ bộ kết quả Playwright gốc. Các ca email, mật khẩu, dữ liệu sai kiểu, chuỗi định dạng vô hại và SMTP dùng bản sao MySQL đang chạy. Hình chú thích được dựng từ ảnh gốc đã chụp, với lớp đánh dấu và nội dung kết luận. Ảnh gốc vẫn nằm ở thư mục bằng chứng tương ứng.

### Kiểm thử lại và kiểm thử mật khẩu tạm

Trên Docker QA, dừng máy nhận SMTP cũ nếu đang chiếm cổng nội bộ `2525`, rồi chạy máy nhận dành cho tài khoản kiểm thử. Thư đi qua TCP đến hộp thư cục bộ `qa-auth-…@example.test`. Playwright đọc và xóa thư sau khi nhận.

    docker cp thesis/refs/docs/testing/automation/smtp-loopback.mjs tram-ho-tro-qa-backend-1:/app/qa-smtp-loopback.mjs
    docker exec -d -e QA_AUTH_MAIL=1 tram-ho-tro-qa-backend-1 node /app/qa-smtp-loopback.mjs
    $env:QA_ALLOW_WRITES = '1'
    $env:QA_BASE_URL = 'http://127.0.0.1:4301'
    node thesis/refs/docs/testing/automation/node_modules/@playwright/test/cli.js test --config thesis/refs/docs/testing/automation/playwright.release.config.mjs
    node thesis/refs/docs/testing/automation/write-report.mjs

Lượt chạy này lưu tại [evidence/retest](evidence/retest/). Trạng thái của lần nghiệm thu đầu vẫn lấy từ báo cáo gốc. SMTP nội bộ kiểm tra truyền thư và nội dung thực tế của ứng dụng. Việc gửi qua nhà cung cấp email bên ngoài cần một lần nghiệm thu riêng.

### Kiểm thử vòng đời nhân sự

Trên bản sao Docker QA đã áp dụng migration nhân sự, chạy lệnh dưới đây. Bộ kiểm thử tạo tài khoản riêng, thao tác trên Edge cho các ca giao diện và gọi REST API cho các ca điều kiện biên. Hình chụp và JSON kết quả nằm ở [evidence/membership](evidence/membership/).

    $env:QA_ALLOW_WRITES = '1'
    $env:QA_BASE_URL = 'http://127.0.0.1:4301'
    node thesis/refs/docs/testing/automation/node_modules/@playwright/test/cli.js test --config thesis/refs/docs/testing/automation/playwright.membership.config.mjs
    node thesis/refs/docs/testing/automation/write-report.mjs

| Nghiệp vụ | Mã ca | Nội dung xác nhận |
| --- | --- | --- |
| Liên kết, gỡ, tái tuyển dụng | `TC_IAM_01` | Giữ thông tin cá nhân và ảnh đại diện, chặn nghiệp vụ khi nghỉ, lưu đợt công tác mới |
| Khóa, mở khóa | `TC_IAM_02` | Yêu cầu lý do, còn phiên cá nhân, hiển thị lý do khi mở khóa |
| Tra cứu email | `TC_IAM_03` | Quyền khách, chuyên viên, Admin và định dạng email |
| Liên kết lại và dữ liệu sai | `TC_IAM_04` | Xác nhận thiếu hoặc sai ID, đơn vị sai, email đã liên kết |
| Quyền và dữ liệu thu hồi | `TC_IAM_05` | Lý do trắng, lý do quá dài, trạng thái sai, tự khóa và đổi email cá nhân |
| Thao tác đồng thời | `TC_IAM_06` | Một đợt kết thúc khi hai yêu cầu cùng tới máy chủ |
| Khôi phục | `TC_IAM_07` | Từ chối xác nhận cũ, giữ tài khoản khi đổi chức danh |
| Lịch sử cá nhân | `TC_IAM_08` | Phân trang, ưu tiên đợt hoạt động, giới hạn theo phiên của chủ tài khoản |

Các ca `TC_AUTH_ACT_01`, `TC_AUTH_PWD_01`, `TC_MON_01` và `TC_THEME_01` có kết quả riêng ở [lượt kiểm thử xác thực và giám sát](evidence/retest/results.json). Các báo cáo giữ riêng số liệu nghiệm thu ban đầu và các lượt bổ sung. Bộ Word là mẫu trình bày của đợt nghiệm thu ban đầu.

## Sử dụng ảnh trong báo cáo

Ảnh minh họa desktop chụp ở 1440×900 từ Edge với trang đã tải dữ liệu MySQL. Dùng ảnh theo chú thích trong danh mục. Ảnh điện thoại ghi riêng độ phân giải. Ảnh trong validation trình bày việc ứng dụng từ chối thao tác sai như dự kiến. Ảnh trong ui_errors phục vụ chẩn đoán ca thất bại.
