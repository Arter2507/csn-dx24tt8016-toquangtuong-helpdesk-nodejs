# Sitemap Trạm Hỗ Trợ

Đối chiếu ngày 13/12/2026 với [router Angular](../../../../src/frontend/src/app/app.routes.ts) và [điểm đăng ký API](../../../../src/backend/src/app.js). Sơ đồ mô tả các trang chính. Bảng bên dưới bao gồm cả các trang con và đường dẫn chuyển tiếp.

```mermaid
flowchart TD
  A["Truy cập /"] --> B{"Có phiên hợp lệ?"}
  B -->|Chưa| C["Đăng nhập"]
  C --> D{"Kiểm tra tài khoản"}
  B -->|Có| D
  D -->|Mật khẩu tạm| E["Đổi mật khẩu bắt buộc"]
  D -->|Chưa được cấp quyền| F["Chờ cấp quyền"]
  D -->|Thành viên hợp lệ| G["Cổng trợ giúp"]
  D -->|Nhân sự có quyền| H["Cổng quản lý"]
  G --> I["Gửi phiếu • Theo dõi • Đánh giá"]
  G --> J["Hướng dẫn • FAQ • Chat"]
  H --> K["Tổng quan • Báo cáo • Giám sát"]
  H --> L["Điều phối • Xử lý • Bàn làm việc"]
  H --> M["Nhân sự • Danh mục • Phân quyền"]
  H --> N["Tri thức • Kịch bản • Hỗ trợ trực tuyến"]
  H --> O["Cài đặt • SLA • Email • Sao lưu"]
```

## 1. Xác thực và tài khoản dùng chung

| Đường dẫn tuyệt đối | Mục đích |
| --- | --- |
| `/login`, `/register` | Đăng nhập, tự đăng ký. Đăng ký thành công chưa cấp quyền tổ chức |
| `/activate`, `/forgot-password`, `/reset-password` | Kích hoạt hoặc khôi phục tài khoản |
| `/complete-password-change` | Hoàn tất đổi mật khẩu tạm khi đã có phiên hạn chế |
| `/pending-assignment` | Trạng thái chờ cấp quyền |
| `/my-organizations`, `/personal-profile` | Tổ chức và hồ sơ cá nhân sau đăng nhập |

## 2. Cổng trợ giúp

Trang chủ là `/`. Các đường dẫn trong bảng ghép sau `/help-center/`. Người dùng cần đăng nhập, kể cả khi đọc FAQ.

| Đường dẫn con | Nội dung |
| --- | --- |
| `tickets`, `tickets/new`, `tickets/:id/view` | Danh sách cá nhân, tạo phiếu, theo dõi tiến độ, trao đổi, xác nhận và đánh giá |
| `tickets/:ticketId/transcript` | Hội thoại hỗ trợ gắn với phiếu |
| `guides`, `guides/:id`, `knowledge`, `knowledge/:id` | Tin tức, hướng dẫn và chi tiết |
| `faq`, `faq/:id`, `live-support` | Hỏi đáp và hỗ trợ trực tuyến |
| `notifications`, `profile`, `settings` | Thông báo, hồ sơ và tùy chỉnh cá nhân |

## 3. Cổng quản lý

Trang chủ `/admin-management` chọn bảng tổng quan theo vai trò. Các đường dẫn sau ghép với `/admin-management/`. Quyền tùy chỉnh, phạm vi dữ liệu, người phụ trách và trạng thái phiếu có thể giới hạn thao tác. Danh sách này không cấp quyền thay cho API.

| Đường dẫn con | Nghiệp vụ và quyền tiêu biểu |
| --- | --- |
| `dashboard/technician` | Tổng quan chuyên viên |
| `tickets`, `tickets/new`, `tickets/:id/view` | Danh sách, tạo, chi tiết theo ticket:list, ticket:create, ticket:view |
| `tickets?view=folders` | Xem phiếu theo thư mục |
| `tasks` | Bàn làm việc, điều phối, nhiệm vụ và lịch theo quyền |
| `live-support`, `tickets/:ticketId/transcript` | Hàng đợi chat và bản ghi hỗ trợ |
| `knowledge`, `knowledge/:id`, `knowledge/faq`, `knowledge/faq/:id` | Biên tập nội dung, kiểm duyệt và quản lý FAQ |
| `bot-scenarios` | Kịch bản hỗ trợ theo scenario:list |
| `users`, `users/new`, `users/:id/edit` | Nhân sự theo member:list, member:create, member:edit |
| `categories`, `categories/ticket-types`, `categories/new`, `categories/:id/edit` | Danh mục và loại phiếu |
| `categories/departments`, `categories/roles`, `categories/employee-numbering` | Phòng ban, vai trò và quy tắc đánh số nhân sự |
| `settings/organizations`, `settings/email`, `settings/sla` | Tổ chức, SMTP, chính sách SLA |
| `reports`, `system-monitor`, `backup` | Báo cáo theo report:list. Giám sát và sao lưu dành cho ADMIN |
| `notifications`, `profile`, `settings` | Thông báo, hồ sơ và cài đặt |

## 4. Điều hướng tương thích

- `/help-center` và `/dashboard/user` về `/`. Tiền tố cũ `/management` chuyển sang `/admin-management`.
- Trong Cổng quản lý, `roles` và `departments` chuyển về trang tương ứng dưới `categories/`. `tickets/folders` đổi sang chế độ thư mục trên trang phiếu.
- Trong cả hai cổng, `tickets/:id/edit` chuyển sang `tickets/:id/view`. Các tham số động như `:id` là khóa bản ghi, khác mã hiển thị như NET-0014.
- Các đường dẫn dùng chung cũ được router phân giải theo phiên. Đường dẫn không khớp hiển thị trang không tìm thấy.

[Luồng nghiệp vụ](../specs/user-flows.md) · [Ma trận quyền](../guidelines/security-and-rbac-matrix.md) · [Chạy demo](../../../../README.md#demo)
