# Trạm Hỗ Trợ v1.5.0

> Tiếp nhận hỗ trợ yêu cầu kỹ thuật

## 1. Thông tin đồ án

| Thông tin | Nội dung |
| --- | --- |
| Tên đề tài | Thiết kế website quản lý yêu cầu hỗ trợ kỹ thuật |
| Môn học | Thực tập đồ án cơ sở ngành |
| Sinh viên thực hiện duy nhất | Tô Quang Tường |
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

## 2. Giới thiệu

Đề tài "Thiết kế Website quản lý yêu cầu hỗ trợ kỹ thuật" hướng đến xây dựng một hệ thống quản lý các yêu cầu hỗ trợ kỹ thuật từ người dùng khi gặp sự cố về hệ thống phần mềm, phần cứng, mạng hoặc tài khoản.

Website hỗ trợ phân loại yêu cầu hỗ trợ, quản lý mức độ ưu tiên theo loại yêu cầu và phân công người phụ trách xử lý. Hệ thống cũng cung cấp chức năng tìm kiếm, thống kê theo loại yêu cầu, trạng thái hoặc thời gian, giúp người quản lý dễ dàng theo dõi và đánh giá hiệu quả xử lý các yêu cầu hỗ trợ.

## 3. Chức năng hiện hành

- Gửi phiếu, đính kèm tệp và theo dõi trạng thái. Người gửi có 10 phút để sửa phiếu thuộc phạm vi của mình.
- Điều phối theo chuyên môn và mức ưu tiên. Chuyên viên có thể chuyển phiếu, trao đổi và ghi kết quả. Người gửi xác nhận đóng hoặc yêu cầu xử lý lại.
- Nhận thông báo và cập nhật danh sách phiếu theo thời gian thực. Theo dõi thời hạn hỗ trợ trên bảng điều phối.
- Tra cứu Kho hướng dẫn, quản lý cơ cấu tổ chức, danh mục, nhiệm vụ nhóm, báo cáo và sao lưu.

Help Center mở tại `/` và yêu cầu đăng nhập để truy cập kho hướng dẫn, FAQ và phiếu cá nhân. Cổng quản lý tại `/admin-management` có bảng phiếu, thư mục, điều phối công việc, tài khoản và cấu hình. [Sitemap và quyền](thesis/refs/markdown/giao-dien-v1-3-0.md) · [Báo cáo tiến độ ngày 10/12/2026](progress-report/bao-cao-tien-do-2026-12-10.md) · [Báo cáo ngày 06/12/2026](progress-report/bao-cao-tien-do-2026-12-06.md) · [Báo cáo ngày 03/12/2026](progress-report/bao-cao-tien-do-2026-12-03.md)

Ứng dụng hỗ trợ đăng nhập bằng email hoặc tên đăng nhập và phân quyền theo vai trò. Phạm vi mở rộng theo phòng ban được lưu tại [Kế hoạch IAM/RBAC](thesis/refs/markdown/ke-hoach-iam-rbac.md).

## 4. Công nghệ

| Thành phần | Công nghệ |
| --- | --- |
| Giao diện | Angular |
| Máy chủ | Node.js, Express.js |
| Cơ sở dữ liệu | MySQL |

Docker Compose dựng môi trường MySQL 8.4 với migration Prisma. Cấu hình production phục vụ Angular tĩnh qua Nginx.

## 5. Cấu trúc thư mục

```text
.
├── docker/            # Cấu hình local và production
├── progress-report/   # Báo cáo tiến độ hằng tuần
├── scripts/           # Kiểm chứng cấu hình production và hiệu năng
├── setup/             # Tệp cài đặt, dữ liệu thử và hướng dẫn triển khai
├── soft/              # Phần mềm liên quan, nếu có
├── src/               # Mã nguồn và tài nguyên của chương trình
├── thesis/            # Tài liệu đồ án và tài liệu tham khảo
└── README.md          # Giới thiệu và hướng dẫn đồ án
```

Các thư mục con trong `thesis/` sẽ được tổ chức theo quy định: `doc/` cho tài liệu Word, `pdf/` cho tài liệu PDF, `html/` cho tài liệu web, `abs/` cho bài trình bày và tư liệu báo cáo, `refs/` cho tài liệu tham khảo, tùy theo tài liệu thực tế.

Tệp tài liệu và ảnh dùng chữ thường, không dấu và phân tách bằng dấu gạch ngang. Ảnh báo cáo dùng mẫu \`hinh-4-01-dang-nhap.png\`. Mã nguồn và cấu hình giữ quy ước tên của công cụ tương ứng.

Thư mục gốc là nơi chạy lệnh và cập nhật mã nguồn, cấu hình và tài liệu báo cáo.

## 6. Cài đặt và chạy chương trình

Chạy `pnpm dev` từ thư mục gốc khi đã cài Docker Compose, Node và pnpm. [Mở ứng dụng local](http://127.0.0.1:4200/) · [Hướng dẫn cài đặt](src/README.md) · [Cấu hình máy chủ](docker/production.md)

### Triển khai HTTPS và SMTP

Nginx phục vụ Angular, chuyển HTTP sang HTTPS và chuyển tiếp API cùng origin. Thiết lập SMTP hỗ trợ STARTTLS cổng 587 và TLS cổng 465. Các script trong scripts/ kiểm chứng cấu hình trên môi trường QA riêng. [Hướng dẫn triển khai](docker/production.md) · [Báo cáo hiệu năng](thesis/refs/docs/testing/performance-report.md)

### Khởi tạo dữ liệu và tài khoản

Docker áp dụng Prisma migration và nhập FAQ/Tin tức & Hướng dẫn theo cấu hình. Ở môi trường mới, tạo tài khoản quản trị viên theo [hướng dẫn Docker](docker/production.md); hệ thống không dùng mật khẩu mẫu cố định.

[Hướng dẫn phục hồi toàn hệ thống](docker/disaster-recovery.md) · [Quyển báo cáo Word](thesis/doc/bao-cao-thuc-tap-do-an-co-so-nganh-tram-ho-tro-2026.docx)

## 7. Tiến độ và kết quả
### Tuần 1: 04/11/2026 – 10/11/2026

**Ngày 1 — 04/11/2026**

- Xác định đề tài, mục tiêu và phạm vi thực hiện.
- Tạo các thư mục: `docker/`, `progress-report/`, `setup/`, `thesis/`, `soft/` và `src/`.

**Theo dõi tiến độ**

- Báo cáo tiến độ hằng tuần được lưu tại thư mục `progress-report/`.
- [Báo cáo tiến độ ngày 10/12/2026](progress-report/bao-cao-tien-do-2026-12-10.md) · [Báo cáo ngày 06/12/2026](progress-report/bao-cao-tien-do-2026-12-06.md) · [Báo cáo ngày 03/12/2026](progress-report/bao-cao-tien-do-2026-12-03.md)
- [Báo cáo ngày 30/11/2026](progress-report/bao-cao-tien-do-2026-11-30.md)
- [Báo cáo ngày 29/11/2026](progress-report/bao-cao-tien-do-2026-11-29.md)
- [Báo cáo ngày 28/11/2026](progress-report/bao-cao-tien-do-2026-11-28.md)
- [Báo cáo ngày 23/11/2026](progress-report/bao-cao-tien-do-2026-11-23.md)
- [Báo cáo khởi tạo](progress-report/bao-cao-tien-do-2026-11-10.md)

## 8. Tài liệu tham khảo

Tài liệu đồ án và tài liệu tham khảo được sắp xếp trong `thesis/` (`doc/`, `pdf/`, `html/`, `abs/`, `refs/`). Các tệp tham khảo, đặc tả và sơ đồ lưu tại `thesis/refs/`. Bộ ảnh giao diện dành cho Chương 4 nằm trong [Danh mục ảnh Chương 4](thesis/refs/ui-design/report-figures/chapter-4/README.md).

Đo thời gian phản hồi khi đang chạy Docker bằng "pnpm bench:dev".
