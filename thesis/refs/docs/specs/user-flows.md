# Luồng Thao tác Người dùng (User Flows) — Trạm Hỗ Trợ

[Chỉ mục](../README.md) · [Sitemap hiện hành](../overview/sitemap.md) · [Tài khoản demo](../../../../README.md#demo)

> Tài liệu mô tả các luồng tương tác đầu–cuối (End-to-End) theo từng vai trò dựa trên mã nguồn `src/frontend` và `src/backend`.

---

## 1. Luồng Xác thực & Kích hoạt Tài khoản (Onboarding Flow)

### 1.1. Người dùng mới tự đăng ký & được cấp quyền
1. Người dùng truy cập `/register`, nhập `fullName`, `email`, `password` (≥ 8 ký tự).
2. Frontend gửi `POST /api/v1/auth/register`. Backend tạo bản ghi trong `users` (chưa có trong `organization_members`).
3. Người dùng đăng nhập tại `/login` (`POST /api/v1/auth/login`). Backend trả về `status: 'UNASSIGNED'`.
4. Guard `requireSession` nhận thấy `organizationId === null` nên điều hướng sang `/pending-assignment` (*Chờ cấp quyền truy cập*).
5. `ADMIN` vào **Nhân sự → Thêm nhân sự**, nhập đúng email đó kèm `role`, `unitId`, `customerTier`. Backend liên kết user vào `organization_members` và thu hồi phiên cũ.
6. Người dùng đăng nhập lại → `status: 'ACTIVE'` → được điều hướng vào không gian tương ứng (`/admin-management` cho Admin, `/admin-management/dashboard/technician` cho Technician và `/` cho User).

### 1.2. Quản trị viên tạo nhân sự & kích hoạt qua liên kết 24 giờ
```mermaid
sequenceDiagram
    actor Admin as Admin
    participant FE as Angular SPA
    participant API as Express API
    participant DB as MySQL
    actor Staff as Nhân sự mới

    Admin->>FE: Mở /admin-management/users/new, điền thông tin & chọn Role
    FE->>API: POST /api/v1/users
    API->>DB: INSERT users (password_hash = NULL) + organization_members
    API->>DB: Lưu activation_token_hash = SHA256(token), hạn 24h
    API-->>FE: Trả về member + invitation.path (/activate#token=...)
    FE-->>Admin: Hiển thị liên kết kích hoạt để sao chép
    Admin-->>Staff: Gửi riêng liên kết kích hoạt
    Staff->>FE: Mở /activate#token=... & đặt mật khẩu (>= 8 ký tự)
    FE->>API: POST /api/v1/auth/activate { token, password }
    API->>DB: Kiểm tra hash & activation_expires_at > UTC_TIMESTAMP(3)
    API->>DB: Cập nhật password_hash (bcrypt 12), xóa token
    API-->>FE: 204 No Content
    FE-->>Staff: Chuyển sang /login để đăng nhập
```

---

## 2. Luồng Tạo Yêu cầu, Tự phục vụ KB & Xử lý Ticket

### 2.1. Người dùng (`USER`) tạo phiếu & theo dõi
1. Tại `/help-center/tickets/new`, người dùng nhập tiêu đề phiếu (≥ 3 ký tự) → component `KnowledgeLinks` (`mode="suggestions"`) tự động gọi `GET /api/v1/knowledge?q=...&publicOnly=true` hiển thị tối đa 5 bài viết `PUBLIC` liên quan.
2. Nếu chưa giải quyết được, người dùng chọn danh mục (`categoryId`). Frontend gọi `GET /api/v1/tickets/number-preview?categoryId=...` hiển thị mã phiếu dự kiến.
3. Người dùng đính kèm tối đa 5 tệp (tổng ≤ 50 MB) và bấm gửi (`POST /api/v1/tickets`).
4. Backend cấp mã chính thức (`allocateMysqlCode`), ước lượng `priority`, tính `responseDueAt` & `resolutionDueAt` theo SLA (nếu bật), lưu tệp và tạo phiếu ở trạng thái `NEW`.

### 2.2. Vòng đời phiếu giữa Tổng đài viên, Chuyên viên và Người gửi
```mermaid
sequenceDiagram
    actor User as Người gửi (USER)
    actor Dispatcher as Tổng đài viên (DISPATCHER)
    actor Tech as Kỹ thuật viên (TECHNICIAN)
    participant API as Express API & MySQL
    participant SSE as SSE Notifications

    User->>API: POST /api/v1/tickets (Tạo phiếu)
    API-->>User: 201 Created (status: NEW, version: 1)

    Dispatcher->>API: GET /api/v1/tickets/technicians?categoryId=...
    API-->>Dispatcher: Danh sách Tech (ưu tiên đúng chuyên môn & ít việc)
    Dispatcher->>API: PUT /api/v1/tickets/:id/assignee { assigneeId, version }
    API->>SSE: Đẩy thông báo ASSIGNEE_CHANGED cho Tech

    Tech->>API: POST /api/v1/tickets/:id/transitions { toStatus: IN_PROGRESS, version }
    Tech->>API: POST /api/v1/tickets/:id/comments { body, internal: false }
    Note over API: Ghi first_response_at nếu là phản hồi công khai đầu tiên

    Tech->>API: POST /api/v1/tickets/:id/transitions { toStatus: PENDING_CUSTOMER, note, version }
    API->>SSE: Đẩy STATUS_CHANGED + queueStatusMail cho User
    User->>API: POST /api/v1/tickets/:id/comments { body, internal: false }
    Note over API: Tự động chuyển trạng thái về IN_PROGRESS & tăng version

    Tech->>API: POST /api/v1/tickets/:id/transitions { toStatus: RESOLVED, note, version }
    Note over API: Ghi resolved_at -> Bắt đầu đếm ngược 24h khóa Live Chat
    User->>API: POST /api/v1/tickets/:id/transitions { toStatus: CLOSED, version }
    Note over API: Ghi closed_at -> Khóa chat sau 24h kể từ closed_at
```

---

## 3. Luồng Live Chat & Chèn nhanh Cơ sở Tri thức (1-Click Insert)

1. Khi mở chi tiết/sửa phiếu (`/tickets/:id/edit` hoặc `/tickets/:id/view`), frontend gọi `GET /api/v1/tickets/:ticketId/comments` để lấy danh sách trao đổi và `meta.chatExpiresAt`.
2. Trên giao diện hỗ trợ, nhân viên (`ADMIN`/`TECHNICIAN`) có thể:
   * Bật/tắt tùy chọn **Ghi chú nội bộ** (`internal: true`) — chỉ hiển thị cho nội bộ nhân sự xử lý phiếu.
   * Dùng khung tìm kiếm `KnowledgeLinks` (`mode="picker"`) để tra cứu bài viết `PUBLIC` hoặc `INTERNAL` và bấm **1-Click** vào tiêu đề bài viết để tự động chèn `<Tiêu đề> /knowledge/<id>` vào ô nhập chat.
3. Khi gửi (`POST /api/v1/tickets/:ticketId/comments`):
   * Nếu `internal: false` và nội dung chứa link tới bài viết `INTERNAL`, backend chặn với `422 KB_INTERNAL_LINK`.
   * Nếu thời điểm hiện tại vượt quá `chatExpiresAt` (24 giờ sau `resolvedAt` hoặc `closedAt`), frontend khóa ô nhập liệu (`chatLocked`) và backend trả về `409 CHAT_EXPIRED`.

---

## 4. Luồng Quản trị Hệ thống (`ADMIN`)

### 4.1. Cấu hình Tổ chức, SLA & Quy tắc đánh số (`ADMIN`)
1. **Cơ cấu tổ chức (`/admin-management/settings/organizations?view=departments`).** Quản trị viên mở **Phòng ban** từ trang Nhân sự hoặc Cài đặt để thêm, sửa và xóa mềm đơn vị. Quản trị viên sửa thông tin chung của tổ chức. Vai trò được thay đổi trong hồ sơ nhân sự tại `/admin-management/users`, với mô tả theo vai trò đang chọn.
2. **Danh mục & Chuyên môn (`/admin-management/categories`, `/admin-management/users/:id/edit`):** `ADMIN` tạo cây danh mục dịch vụ cha–con, bật/tắt hàng loạt loại phiếu và gán danh mục chuyên môn cho từng `TECHNICIAN` (`PUT /api/v1/users/:id/categories`).
3. **Quy tắc đánh số phiếu (`/admin-management/settings`):** `ADMIN` chỉnh `prefix`, `nextNumber`, `digits`, `suffix` cho từng loại phiếu (`PUT /api/v1/settings/ticket-number-rules/:id`).
4. **Cài đặt SLA (`/settings/sla`):** `ADMIN` thiết lập khung giờ làm việc từng ngày trong tuần, ngày nghỉ lễ và hạn phản hồi/xử lý theo `(STANDARD/PRIORITY) × (LOW/MEDIUM/HIGH/URGENT)`.

### 4.2. Sao lưu & Khôi phục Dữ liệu (`ADMIN`)
1. Admin vào `/admin-management/backup`, bấm **Tạo bản sao lưu** (`POST /api/v1/backups`) hoặc cấu hình lịch tự động (`PUT /api/v1/backups/schedule`).
2. Khi cần khôi phục, người quản trị chọn bản sao trong lịch sử và xác nhận (`POST /api/v1/backups/:id/restore` với `{ confirmed: true }`).
3. Backend kích hoạt khóa ghi tạm thời (`maintenance.js`), tạo một bản sao dự phòng tự động trước khi ghi đè dữ liệu nghiệp vụ và tệp đính kèm từ gói ZIP, sau đó mở khóa lại hệ thống.
## 5. Chat trực tiếp và chuyển thành phiếu

1. Thành viên mở **Chat trực tiếp** trong Help Center. Trợ lý trả lời theo kịch bản Việt hoặc Anh.
2. Khi người dùng chọn gặp tổng đài viên hoặc câu hỏi nằm ngoài kịch bản, phiên vào hàng đợi. Một tổng đài viên tiếp nhận và trả lời.
3. Sau tám phút không có tin nhắn, giao diện hiện nhắc. Phiên đóng ở phút thứ mười. Tổng đài viên cũng có thể xác nhận kết thúc và người gửi có thể chấm 1–5 sao.
4. Với sự cố cần xử lý kỹ thuật, tổng đài viên điền tiêu đề và loại phiếu rồi chuyển đổi. Phiếu thuộc về người gửi ban đầu, chứa tóm tắt và liên kết tới toàn bộ hội thoại trong trang chi tiết.


## Tra cứu FAQ theo chủ đề

1. Đăng nhập bằng tài khoản đang hoạt động, mở Help Center và chọn **Câu hỏi thường gặp**.
2. Gõ từ khóa hoặc mã lỗi, chọn chủ đề để lọc danh sách ngay. Có thể lọc theo loại bài hướng dẫn liên kết và đổi thứ tự sắp xếp.
3. FAQ và Tin tức & Hướng dẫn mặc định hiện 6 mục mỗi trang. Chọn 10, 25, 50 hoặc 100 mục, hoặc chuyển trực tiếp bằng số trang. Từ 25 mục, cuộn đến cuối lô hiện tại để tải tiếp. Nút chuyển trang xuất hiện khi trang đã tải đủ mục. Khi cuộn qua 300 px, nút Về đầu trang xuất hiện.
4. Mở câu hỏi để đọc và mở bài liên quan. Trong **Tin tức & Hướng dẫn**, đọc ngày xuất bản, tác giả, nguồn, và ưu tiên các bài mang huy hiệu **Khẩn cấp**.
