# Trạm Hỗ Trợ v1.7.0

Hệ thống quản lý yêu cầu hỗ trợ kỹ thuật nội bộ. [Sitemap](thesis/refs/docs/overview/sitemap.md) · [4 tài khoản demo](#demo) · [Cài đặt nhanh](#cai-dat) · [Kiểm thử](#kiem-thu) · [Lịch sử phiên bản](CHANGELOG.md) · [Tài liệu](#tai-lieu)

## 1. Thông tin đồ án

| Thông tin | Nội dung |
| --- | --- |
| Tên đề tài | Thiết kế website quản lý yêu cầu hỗ trợ kỹ thuật |
| Môn học | Thực tập đồ án cơ sở ngành |
| Sinh viên thực hiện | Tô Quang Tường |
| Số người thực hiện | 01 |
| Mã số sinh viên | 170124299 |
| Lớp | DX24TT8016 |
| Chuyên ngành | Công nghệ thông tin |
| Giảng viên hướng dẫn | TS. Nguyễn Nhứt Lam |
| Email sinh viên | 170124299@rdi.tvu.vn |
| Email liên hệ | toquangtuong250703.it@gmail.com |
| Số điện thoại | 0917895327 |
| Repository nộp đồ án | [csn-dx24tt8016-toquangtuong-helpdesk-nodejs](https://github.com/Arter2507/csn-dx24tt8016-toquangtuong-helpdesk-nodejs) |
| Trạng thái | Luồng nghiệp vụ MySQL chạy local, đã chuẩn bị cấu hình máy chủ |

<a id="demo"></a>

## Trình diễn với bốn tài khoản

Cài công cụ và tải mã nguồn theo [mục 6](#cai-dat). Mở Docker Desktop, đứng tại thư mục gốc và chạy `pnpm demo`. Sau khi lệnh hoàn tất, mở [Cổng trợ giúp](http://127.0.0.1:4290/) hoặc [Cổng quản lý](http://127.0.0.1:4290/admin-management). Dùng hồ sơ trình duyệt riêng cho từng vai trò để tránh ghi đè phiên đăng nhập.

| Vai trò | Họ tên | Tên đăng nhập | Mật khẩu demo | Thao tác gợi ý |
| --- | --- | --- | --- | --- |
| USER | Phạm Hoàng Anh Duy | `anhduy` | `Demo@Help26` | Tạo phiếu loại Mạng, ghi lại mã phiếu |
| DISPATCHER | Nguyễn Thị Ngọc Mai | `ngocmai` | `Demo@Help26` | Tìm mã phiếu và giao cho Trần Minh Khang |
| TECHNICIAN | Trần Minh Khang | `minhkhang` | `Demo@Help26` | Tiếp nhận, ghi nguyên nhân và kết quả xử lý |
| ADMIN | Tô Quang Tường | `admin` | `Demo@Help26` | Kiểm tra chi tiết, báo cáo và giám sát |

Đăng nhập lại bằng `anhduy` để xác nhận kết quả và đánh giá. [Video đầy đủ](thesis/abs/demo-csn-dx24tt8016-toquangtuong-helpdesk-nodejs.mp4) · [Video rút gọn](thesis/abs/demo-csn-dx24tt8016-toquangtuong-helpdesk-nodejs-rut-gon.webm). Video ghi trên v1.6.0 với dữ liệu riêng nên mã phiếu và số liệu có thể khác lần chạy mới.

Môi trường này chỉ dùng trên máy cá nhân. Compose tạo dự án `tram-ho-tro-demo` với MySQL riêng, API cổng 3090 và giao diện cổng 4290. Lệnh `pnpm demo:stop` dừng demo và giữ dữ liệu. Chạy lại không đặt lại mật khẩu đã thay đổi. Không dùng mật khẩu công khai này cho môi trường chính hoặc production. `pnpm dev` trên cổng 4200 không tự tạo bốn tài khoản trên.

## 2. Tổng quan
Trạm Hỗ Trợ là ứng dụng web quản lý tập trung các yêu cầu hỗ trợ kỹ thuật liên quan đến phần mềm, phần cứng, mạng và tài khoản. Hệ thống tổ chức quy trình tiếp nhận, phân loại, phân công, xử lý, xác nhận kết quả và đánh giá mức độ hài lòng thông qua phiếu yêu cầu (Ticket).

Đồ án hướng đến nhu cầu quản lý hỗ trợ kỹ thuật nội bộ của các tổ chức, doanh nghiệp vừa và nhỏ, thay thế việc theo dõi yêu cầu rời rạc qua tin nhắn hoặc trao đổi trực tiếp.

### 2.1. Mục tiêu
- Chuẩn hóa vòng đời phiếu yêu cầu và lưu lịch sử xử lý.
- Quản lý mức độ ưu tiên, phân công và thời hạn hỗ trợ theo SLA.
- Kiểm soát quyền truy cập theo vai trò và phạm vi dữ liệu.
- Hỗ trợ tra cứu cơ sở tri thức, trao đổi và hỗ trợ trực tuyến.
- Cung cấp công cụ thống kê, giám sát, sao lưu và phục hồi dữ liệu.

### 2.2. Không gian sử dụng
| Không gian | Đường dẫn | Mục đích |
| --- | --- | --- |
| Cổng trợ giúp (Help Center) | / | Tạo và theo dõi phiếu cá nhân, tra cứu hướng dẫn, FAQ và hỗ trợ trực tuyến |
| Cổng quản lý (Workspace) | /admin-management | Điều phối, xử lý phiếu, quản lý tổ chức và vận hành hệ thống theo quyền hạn |

Các chức năng nghiệp vụ yêu cầu tài khoản đã xác thực và quyền truy cập tương ứng.

### 2.3. Vai trò
| Vai trò | Trách nhiệm chính |
| --- | --- |
| Người dùng (USER) | Gửi yêu cầu, theo dõi, bổ sung thông tin, xác nhận kết quả và đánh giá |
| Điều phối viên (DISPATCHER) | Tiếp nhận, phân loại, điều phối, phân công và hỗ trợ trực tuyến |
| Chuyên viên hỗ trợ kỹ thuật (TECHNICIAN) | Xử lý phiếu, trao đổi, ghi nhật ký và cập nhật kết quả |
| Quản trị viên (ADMIN) | Quản lý tổ chức, tài khoản, quyền hạn, cấu hình và vận hành |

Quyền thực tế phụ thuộc vào vai trò, quyền được cấp, phạm vi dữ liệu và điều kiện nghiệp vụ.

## 3. Chức năng hệ thống
| Phân hệ | Chức năng |
| --- | --- |
| Tài khoản và xác thực | Đăng nhập bằng email hoặc tên đăng nhập, quản lý phiên, đổi mật khẩu và khôi phục quyền truy cập |
| Quản lý phiếu yêu cầu | Tạo phiếu, đính kèm tệp, tìm kiếm, theo dõi, trao đổi, cập nhật kết quả và lưu trữ |
| Điều phối và phân công | Phân loại, xác định mức độ ưu tiên, phân công thủ công hoặc tự động, chuyển giao xử lý |
| Quản lý SLA | Theo dõi thời hạn phản hồi và giải quyết, tạm dừng và cảnh báo thời hạn |
| Cơ sở tri thức | Tra cứu hướng dẫn, FAQ, đóng góp và kiểm duyệt nội dung |
| Hỗ trợ trực tuyến | Chatbot theo kịch bản, trao đổi với điều phối viên và chuyển phiên hỗ trợ thành phiếu |
| Nhiệm vụ và trao đổi nội bộ | Quản lý nhiệm vụ liên kết phiếu, trao đổi cá nhân và phòng ban |
| Quản lý tổ chức | Thành viên, đơn vị, danh mục, vai trò và phạm vi dữ liệu |
| Thông báo | Thông báo trong ứng dụng, cập nhật thời gian thực và thư điện tử SMTP |
| Báo cáo và giám sát | Bảng điều khiển, thống kê, xuất XLSX, giám sát hệ thống và nhật ký |
| Sao lưu và phục hồi | Sao lưu dữ liệu nghiệp vụ, kiểm tra tính toàn vẹn và phục hồi dữ liệu |

### 3.1. Vòng đời phiếu yêu cầu
```mermaid
stateDiagram-v2
    [*] --> NEW
    NEW --> IN_PROGRESS: Bắt đầu xử lý
    IN_PROGRESS --> PENDING_CUSTOMER: Yêu cầu bổ sung
    PENDING_CUSTOMER --> IN_PROGRESS: Bổ sung thông tin
    IN_PROGRESS --> RESOLVED: Cập nhật kết quả
    RESOLVED --> IN_PROGRESS: Yêu cầu xử lý lại
    RESOLVED --> CLOSED: Xác nhận kết quả
    CLOSED --> [*]
```
Việc phân công không đồng nghĩa với bắt đầu xử lý. Người gửi có thể đánh giá mức độ hài lòng sau khi phiếu được đóng.

## 4. Kiến trúc và công nghệ

### 4.1. Kiến trúc tổng thể
```mermaid
flowchart LR
    U[Trình duyệt] -->|HTTP/HTTPS| N[Nginx]
    N --> F[Angular SPA]
    N -->|REST API / SSE| B[Node.js / Express]
    B -->|mysql2| D[(MySQL)]
    B --> M[SMTP]
    B --> S[Lưu trữ tệp và bản sao lưu]
    P[Prisma Migration / Seed] --> D
```
Frontend cung cấp giao diện SPA. Backend xử lý nghiệp vụ, xác thực, kiểm soát quyền truy cập và các tác vụ xử lý nền. MySQL lưu trữ dữ liệu quan hệ; Prisma quản lý lược đồ và migration, còn mysql2 thực thi truy vấn SQL trong quá trình vận hành.

### 4.2. Công nghệ sử dụng
| Nhóm | Công nghệ |
| --- | --- |
| Frontend | Angular 22, TypeScript, RxJS |
| Backend | Node.js 26 trong Docker, Express.js 5 |
| Cơ sở dữ liệu | MySQL 8.4, mysql2, Prisma ORM 6 |
| Kiểm tra dữ liệu và tải tệp | Zod, Multer |
| Thư điện tử | Nodemailer, SMTP |
| Giao tiếp | REST API, Server-Sent Events (SSE) |
| Triển khai | Docker, Docker Compose, Nginx |
| Quản lý package | pnpm |
| Kiểm thử | Playwright, Vitest, Node.js test runner, Newman, Microsoft Edge |
| Quản lý mã nguồn | Git, GitHub |
| Phát triển | Visual Studio Code |

Phiên bản chi tiết của môi trường thực nghiệm được trình bày trong Chương 4 của báo cáo đồ án.

## 5. Cấu trúc thư mục

| Đường dẫn | Nội dung |
| --- | --- |
| [src/frontend](src/frontend/) | Angular, các trang chức năng và thành phần dùng chung |
| [src/backend](src/backend/) | API Express, truy vấn MySQL, Prisma và script khởi tạo |
| [docker](docker/) | Compose, Dockerfile, Nginx và cấu hình mẫu |
| [setup](setup/) | Chạy môi trường, đo phản hồi và phục hồi hệ thống |
| [scripts](scripts/) | Kiểm chứng HTTPS, SMTP, tải kéo dài và kích thước Angular |
| [thesis](thesis/) | Báo cáo, sơ đồ, đặc tả và minh chứng kiểm thử |
| [progress-report](progress-report/) | Nhật ký tiến độ theo ngày |

<a id="cai-dat"></a>

## 6. Cài đặt và triển khai

### 6.1. Chạy trên máy mới

Cài Git, Node.js 26 và Docker Desktop có Compose v2 hỗ trợ `--watch` (từ 2.22). Chọn Linux containers. Mở PowerShell 7 và chạy lần lượt các lệnh sau. Nếu đã có đúng phiên bản pnpm, bỏ qua lệnh đầu.

```powershell
npm install -g pnpm@12.16.1
git clone https://github.com/Arter2507/csn-dx24tt8016-toquangtuong-helpdesk-nodejs.git
cd csn-dx24tt8016-toquangtuong-helpdesk-nodejs
docker compose version
pnpm dev
```

Dockerfile cài thư viện trong container. Lần chạy đầu, script tạo `docker/.env` nếu thiếu. Backend áp dụng migration MySQL, nhập FAQ và tin tức theo cấu hình rồi khởi tạo quy tắc đánh số. Chờ Angular biên dịch xong. Giữ terminal mở để Compose Watch nhận thay đổi mã nguồn.

- [Cổng trợ giúp](http://127.0.0.1:4200/) dành cho người dùng đã đăng nhập.
- [Cổng quản lý](http://127.0.0.1:4200/admin-management) yêu cầu quyền tác nghiệp.
- [API kiểm tra chế độ xác thực](http://127.0.0.1:3000/api/v1/auth/mode) trả về JSON.

### 6.2. Tạo quản trị viên đầu tiên

Chỉ thực hiện khi cơ sở dữ liệu mới chưa có quản trị viên. Mở PowerShell 7 thứ hai tại thư mục gốc sau khi backend đã sẵn sàng.

```powershell
$env:APP_ADMIN_EMAIL = Read-Host 'Email quản trị viên'
$env:APP_ADMIN_NAME = Read-Host 'Họ tên'
$env:APP_ADMIN_PASSWORD = Read-Host 'Mật khẩu' -MaskInput
try {
  docker compose -f docker/compose.yaml exec -T -e APP_ADMIN_EMAIL -e APP_ADMIN_NAME -e APP_ADMIN_PASSWORD backend node scripts/create-admin.js
} finally {
  Remove-Item Env:APP_ADMIN_PASSWORD
}
```

Đăng nhập bằng tên mặc định `admin` hoặc email vừa nhập. Vào **Cài đặt → Tổ chức** để cập nhật đơn vị, sau đó vào **Nhân sự** để thêm thành viên và phân vai.

### 6.3. Vận hành tại thư mục gốc

| Lệnh | Công dụng |
| --- | --- |
| `docker compose -f docker/compose.yaml ps` | Xem trạng thái MySQL, backend, frontend và dịch vụ nhật ký |
| `pnpm bench:dev` | Đo 5 lượt mỗi địa chỉ khi ứng dụng đang chạy |
| `pnpm check` | Kiểm tra kiểu, định dạng và lint theo từng gói |
| `pnpm build` | Build image và biên dịch Angular |
| `pnpm stop` | Dừng dự án, gỡ image cục bộ theo script và giữ volume. Docker Desktop có thể dừng nếu không còn container khác chạy |

Nếu gặp `db unhealthy`, xem `docker compose -f docker/compose.yaml logs --tail 60 db`. Với lỗi MySQL 1045 sau khi đổi thư mục, kiểm tra mật khẩu trong `docker/.env` có khớp volume ban đầu. Giữ bản sao an toàn của tệp này khi di chuyển dự án. Tránh xóa volume để xử lý lỗi đăng nhập.

### 6.4. Máy chủ production

Sao chép `docker/.env.production.example` thành `docker/.env.production`, cấu hình tên miền, origin HTTPS, thông tin MySQL, JWT và thư mục chứng chỉ. Nginx chuyển HTTP sang HTTPS và chuyển tiếp API cùng origin. Cấu hình SMTP bằng STARTTLS trên cổng 587 hoặc TLS trên cổng 465. Giữ bí mật và bản sao dữ liệu ngoài Git.

```powershell
docker compose --env-file docker/.env.production -f docker/compose.prod.yaml config --quiet
docker compose --env-file docker/.env.production -f docker/compose.prod.yaml up -d --build --wait
```

Xem [triển khai HTTPS và kiểm tra SMTP](docker/production.md) và [phục hồi toàn hệ thống](docker/disaster-recovery.md).

<a id="kiem-thu"></a>

## 7. Kiểm thử và kết quả

Chạy tại thư mục gốc sau khi đã tạo image. Hai lệnh sau chạy kiểm thử từng gói. Các ca tích hợp MySQL và kiểm thử trình duyệt có cấu hình riêng trong [hướng dẫn kiểm thử](thesis/refs/docs/testing/README.md).

```powershell
docker compose -f docker/compose.yaml run --rm --no-deps backend pnpm test
docker compose -f docker/compose.yaml run --rm --no-deps frontend pnpm test --watch=false
```

[Tổng hợp Chương 4 ngày 12/12/2026](thesis/refs/ui-design/report-figures/chapter-4/so-lieu-kiem-thu-chuong-4.md) ghi nhận **19/22 ca đạt (86,36%)**, 3 ca chưa đạt, 0 ca chưa chạy. Cả 20 yêu cầu đều được ánh xạ tới ca kiểm thử. Đây là số liệu tổng hợp các lần đo trước khi chuẩn hóa phiên bản.

| Ca | Kết quả cần xử lý |
| --- | --- |
| TC-02 | Khôi phục bằng mật khẩu tạm một lần, trong khi tiêu chí kiểm thử yêu cầu liên kết đặt lại |
| TC-06 | Phiếu URGENT chưa được phân công sau 39 giây trong lần đo QA |
| TC-20 | Hai yêu cầu đọc phiếu quá hạn khoảng 15 giây trong đợt chạy tải 15 phút |

## 8. Tiến độ và quy tắc phiên bản

[Khởi tạo](progress-report/bao-cao-tien-do-2026-11-10.md) · [Tích hợp ngày 06/12](progress-report/bao-cao-tien-do-2026-12-06.md) · [Nghiệm thu ngày 10/12](progress-report/bao-cao-tien-do-2026-12-10.md) · [Toàn bộ tiến độ](progress-report/)

Từ v1.4.0, mỗi phiên bản tương ứng một commit. Tăng MAJOR khi phá vỡ tương thích, MINOR khi bổ sung chức năng tương thích và PATCH khi sửa lỗi tương thích. Cập nhật số phiên bản trong ba tệp package.json, tiêu đề README và mục mới nhất của [CHANGELOG](CHANGELOG.md). Chạy `pnpm check:version` trước khi commit. Header lấy phiên bản từ gói frontend.

<a id="tai-lieu"></a>

## 9. Tài liệu dự án

- [Chỉ mục tài liệu và phạm vi đối chiếu](thesis/refs/docs/README.md) · [Sitemap ứng dụng](thesis/refs/docs/overview/sitemap.md)

- [Báo cáo đồ án](thesis/doc/) và [tư liệu tham khảo](thesis/refs/)
- [Hướng dẫn mã nguồn](src/README.md) và [cấu hình Docker](docker/README.md)
- [Đặc tả nghiệp vụ](thesis/refs/docs/specs/) và [thiết kế hệ thống](thesis/refs/docs/system-design/)
- [Đo hiệu năng](thesis/refs/docs/testing/performance-report.md) và [kịch bản kiểm thử](thesis/refs/docs/testing/)

## 10. Hạn chế và hướng phát triển

Ưu tiên thống nhất tiêu chí khôi phục mật khẩu, đo lại thời gian điều phối phiếu khẩn và truy vết các truy vấn quá hạn dưới tải. Kiểm chứng lại ba ca trên môi trường triển khai trước khi kết luận đạt yêu cầu vận hành.
