# Tài liệu Trạm Hỗ Trợ

**Mốc đối chiếu ngày 13/12/2026 · v1.7.0**
[Sitemap](overview/sitemap.md) · [Tổng quan](overview/README.md) · [Chạy demo](../../../README.md#demo) · [Kiểm thử](testing/README.md)

## Cách tra cứu

| Câu hỏi | Tài liệu | Nguồn kiểm tra |
| --- | --- | --- |
| Ai vào được từng trang? | [Vai trò và phạm vi](guidelines/security-and-rbac-matrix.md) | [Router Angular](../../../src/frontend/src/app/app.routes.ts) |
| Phiếu được xử lý thế nào? | [Luồng người dùng](specs/user-flows.md) và [đặc tả chức năng](specs/srs-functional-specs.md) | [Nghiệp vụ phiếu](../../../src/backend/src/modules/tickets/) |
| API nào được đăng ký? | [Hợp đồng API](system-design/api-specs.md) | [Express](../../../src/backend/src/app.js) |
| Lược đồ lưu dữ liệu gì? | [Thiết kế dữ liệu](system-design/database-design.md) | [37 model Prisma](../../../src/backend/prisma/schema.prisma) |
| Cài đặt, triển khai và khôi phục ở đâu? | [Công nghệ](overview/tech-stack.md) · [Kiến trúc](system-design/system-architecture.md) | [Docker](../../../docker/) · [Phục hồi](../../../docker/disaster-recovery.md) |
| Đọc mô tả chi tiết và sơ đồ ở đâu? | [Đặc tả theo mã nguồn](system-design/he-thong-thuc-te.md) · [Use case](system-design/use-case-diagram-guide.md) | [Sơ đồ](../diagrams/) |

## Đối chiếu nghiệp vụ và thiết kế

| Phân hệ | Đặc tả | Thiết kế |
| --- | --- | --- |
| Tổng quan và báo cáo | [SRS](specs/srs-admin-dashboard-reports.md) | [SDS](system-design/sds-dashboard-reports.md) |
| Vai trò, quyền và phạm vi dữ liệu | [SRS](specs/srs-access-governance.md) | [SDS](system-design/sds-access-governance.md) |
| Tài khoản, đăng ký và kích hoạt | [SRS](specs/srs-account-activation.md) | [SDS](system-design/sds-account-activation.md) |
| Sao lưu và phục hồi | [SRS](specs/srs-backup-restore.md) | [SDS](system-design/sds-backup-restore.md) |
| Quản lý kịch bản chatbot | [SRS](specs/srs-bot-scenarios.md) | [SDS](system-design/sds-bot-scenarios.md) |
| Email và SMTP | [SRS](specs/srs-email-operations.md) | [SDS](system-design/sds-email-operations.md) |
| Kho tri thức | [SRS](specs/srs-knowledge-base.md) | [SDS](system-design/sds-knowledge-base.md) |
| Hỗ trợ trực tiếp | [SRS](specs/srs-live-support.md) | [SDS](system-design/sds-live-support.md) |
| Vòng đời thành viên tổ chức | [SRS](specs/srs-organization-membership.md) | [SDS](system-design/sds-organization-membership.md) |
| Không gian xử lý phiếu và danh mục | [SRS](specs/srs-support-workspace.md) | [SDS](system-design/sds-support-workspace.md) |
| Giám sát hệ thống | [SRS](specs/srs-system-monitoring.md) | [SDS](system-design/sds-system-monitoring.md) |
| Bàn làm việc và quản lý tác vụ | [SRS](specs/srs-task-management.md) | [SDS](system-design/sds-task-management.md) |
| Trò chuyện nội bộ | [SRS](specs/srs-team-chat.md) | [SDS](system-design/sds-team-chat.md) |

## Phạm vi cập nhật

- Cổng trợ giúp yêu cầu đăng nhập. Cổng quản lý dùng đường dẫn `/admin-management`. Bốn vai trò nền là USER, DISPATCHER, TECHNICIAN và ADMIN. OWNER chỉ xuất hiện khi mô tả migration cũ.
- Luồng đặt mật khẩu mới kiểm tra độ dài tối thiểu 8 ký tự. Liên kết kích hoạt và mật khẩu tạm khôi phục là hai luồng riêng. Xem [xác thực](../../../src/backend/src/modules/auth/auth.routes.js).
- Môi trường demo dùng MySQL riêng và bốn tài khoản cục bộ. Cấu hình này không thay đổi các route nghiệp vụ, lược đồ hoặc tài khoản của bản triển khai chính.
- Ảnh, báo cáo kiểm thử và video ghi lại phiên bản tại ngày thực hiện. [Kết quả Chương 4](../ui-design/report-figures/chapter-4/so-lieu-kiem-thu-chuong-4.md) và [đo hiệu năng](testing/performance-report.md) không phải kết quả chạy lại toàn bộ trên v1.7.0.
