# Thiết kế Cơ sở Dữ liệu (Database Design) — Trạm Hỗ Trợ

> **Hệ quản trị:** MySQL 8.4 (`utf8mb4`) · **Nguồn đối chiếu 1-1:** `local/src/backend/prisma/schema.prisma` và các bản migration trong `local/src/backend/prisma/migrations/`.
> Schema Prisma hiện có **37 model**. ERD dưới đây thể hiện các bảng chính của các luồng nghiệp vụ.

---

## 1. Sơ đồ Thực thể Liên kết (ERD)

```mermaid
erDiagram
    users ||--o| user_profiles : "has profile"
    users ||--o| organization_members : "belongs to"
    organizations ||--o{ organization_members : "grants access"
    users ||--o{ organization_membership_periods : "has work history"
    organizations ||--o{ organization_membership_periods : "records work history"
    users ||--o{ auth_sessions : "has sessions"
    users ||--o{ user_roles : "has roles"
    roles ||--o{ user_roles : "assigned to"
    users ||--o{ technician_categories : "specializes in"
    categories ||--o{ technician_categories : "handled by"

    organizations ||--o{ organization_units : "contains"
    organization_units ||--o{ organization_units : "parent/child"
    organization_units ||--o{ organization_members : "groups"
    organizations ||--o| sla_settings : "configures"

    categories ||--o{ categories : "parent/child"
    categories ||--o{ tickets : "classifies"
    categories ||--o{ knowledge_articles : "organizes"

    users ||--o{ tickets : "requests (requester_id)"
    users ||--o{ tickets : "handles (assignee_id)"
    tickets ||--o{ ticket_comments : "has comments"
    tickets ||--o{ ticket_attachments : "has files"
    tickets ||--o{ ticket_events : "logs events"
    tickets ||--o{ notifications : "triggers"
    users ||--o{ notifications : "receives"
    users ||--o{ task_items : "creates/assigned"
    task_items ||--o{ task_ticket_links : "links"
    tickets ||--o{ task_ticket_links : "references"
```

---

## 2. Từ điển Dữ liệu (Data Dictionary)

### 2.1. Nhóm Tài khoản, Tổ chức & Phân quyền (IAM / RBAC)

#### Bảng `users` — Tài khoản người dùng
| Cột | Kiểu dữ liệu | Ràng buộc | Mô tả |
| :--- | :--- | :--- | :--- |
| `id` | `BIGINT UNSIGNED` | PK, `AUTO_INCREMENT` | Khóa chính người dùng |
| `email` | `VARCHAR(254)` | `UNIQUE`, `NOT NULL` | Email đăng nhập (lowercase) |
| `password_hash` | `VARCHAR(255)` | `NULL` | Mật khẩu băm `bcryptjs` (`NULL` khi chờ kích hoạt) |
| `activation_token_hash` | `CHAR(64)` | `UNIQUE` (`uq_users_activation_token_hash`) | SHA-256 của token kích hoạt |
| `activation_expires_at` | `DATETIME(3)` | `NULL` | Hạn token kích hoạt (24 giờ) |
| `activation_password_hash` | `VARCHAR(255)` | `NULL` | Bản băm mật khẩu tạm, lưu trước khi người dùng xác nhận liên kết kích hoạt |
| `must_change_password` | `BOOLEAN` | `DEFAULT false` | Yêu cầu đổi mật khẩu trước khi sử dụng nghiệp vụ |
| `temp_password_expires_at` | `DATETIME(3)` | `NULL` | Hạn dùng mật khẩu tạm. Luồng khôi phục có hạn 30 phút |
| `temp_password_reason` | `ENUM('ACTIVATION','RECOVERY')` | `NULL` | Phân biệt đổi mật khẩu lần đầu và đặt lại mật khẩu |
| `password_reset_token_hash` | `CHAR(64)` | `UNIQUE`, `NULL` | SHA-256 của token đặt lại mật khẩu. Giá trị được xóa sau khi dùng. |
| `password_reset_expires_at` | `DATETIME(3)` | `NULL` | Hạn dùng của liên kết đặt lại mật khẩu cấp từ các phiên bản trước |
| `full_name` | `VARCHAR(150)` | `NOT NULL` | Họ và tên hiển thị |
| `phone` | `VARCHAR(30)` | `NULL` | Số điện thoại |
| `is_active` | `BOOLEAN` | `DEFAULT true` | Trạng thái định danh cá nhân. Quyền tại tổ chức lấy từ `organization_members.status` |
| `created_at` | `DATETIME(3)` | `NOT NULL` | Thời điểm tạo (UTC) |
| `updated_at` | `DATETIME(3)` | `NOT NULL` | Thời điểm cập nhật (UTC) |

#### Bảng `user_profiles` — Hồ sơ chi tiết & Ảnh đại diện
| Cột | Kiểu dữ liệu | Ràng buộc | Mô tả |
| :--- | :--- | :--- | :--- |
| `user_id` | `BIGINT UNSIGNED` | PK, FK → `users.id` | Khóa chính & khóa ngoại |
| `details` | `JSON` | `NOT NULL` | Thông tin cá nhân bổ sung như `birthDate`, `bio`. Chức vụ và đơn vị hiện hành lấy từ hồ sơ công tác |
| `avatar` | `MEDIUMBLOB` | `NULL` | Dữ liệu nhị phân ảnh đại diện (tối đa 2 MB) |
| `avatar_mime` | `VARCHAR(32)` | `NULL` | MIME type (`image/png`, `image/jpeg`, `image/webp`) |

#### Bảng `organizations` — Thông tin tổ chức
| Cột | Kiểu dữ liệu | Ràng buộc | Mô tả |
| :--- | :--- | :--- | :--- |
| `id` | `TINYINT UNSIGNED` | PK | Mã tổ chức (hiện dùng đơn-tenant `id = 1`) |
| `name` | `VARCHAR(150)` | `NOT NULL` | Tên tổ chức |
| `code` | `VARCHAR(30)` | `UNIQUE`, `NOT NULL` | Mã định danh tổ chức |
| `description` | `VARCHAR(1000)` | `DEFAULT ""` | Mô tả tổ chức |
| `created_at` | `DATETIME(3)` | `NOT NULL` | Ngày tạo |

#### Bảng `organization_units` — Cơ cấu đơn vị phân cấp (Cây)
| Cột | Kiểu dữ liệu | Ràng buộc / Index | Mô tả |
| :--- | :--- | :--- | :--- |
| `id` | `BIGINT UNSIGNED` | PK, `AUTO_INCREMENT` | Khóa chính đơn vị |
| `organization_id` | `TINYINT UNSIGNED` | FK → `organizations.id` | Tổ chức sở hữu |
| `parent_id` | `BIGINT UNSIGNED` | FK → `(organization_id, id)` | Đơn vị cha (`NULL` nếu là gốc) |
| `code` | `VARCHAR(30)` | `UNIQUE(organization_id, code)` | Mã đơn vị (VD: `HA-TANG`) |
| `name` | `VARCHAR(100)` | `NOT NULL` | Tên đơn vị |
| `work_location` | `VARCHAR(200)` | `DEFAULT ''` | Địa điểm hiển thị trong hồ sơ nhân sự |
| `can_process_tickets` | `BOOLEAN` | `DEFAULT TRUE` | Cho phép chuyên viên trong đơn vị xử lý phiếu |
| `scope_categories` | `JSON` | `NULL` | Danh sách ID loại phiếu được phép xử lý. Danh mục con cần được chọn riêng. |
| `is_active` | `BOOLEAN` | `DEFAULT true` | Trạng thái hoạt động |
| `deleted_at` | `DATETIME(3)` | `NULL` | Thời điểm xóa mềm |
* **Indexes:** `uq_org_units_code`, `uq_org_units_id(organization_id, id)`, `idx_org_units_parent(organization_id, parent_id)`.

#### Bảng `organization_members` — Thành viên tổ chức & Vai trò
| Cột | Kiểu dữ liệu | Ràng buộc / Index | Mô tả |
| :--- | :--- | :--- | :--- |
| `user_id` | `BIGINT UNSIGNED` | PK, FK → `users.id` | Người dùng |
| `organization_id` | `TINYINT UNSIGNED` | FK → `organizations.id` | Tổ chức |
| `employee_code` | `VARCHAR(64)` | `UNIQUE(organization_id, employee_code)` | Mã nhân viên |
| `department` | `VARCHAR(100)` | `DEFAULT ""` | Tên phòng ban (fallback nếu chưa gắn `unit_id`) |
| `unit_id` | `BIGINT UNSIGNED` | FK → `(organization_id, unit_id)` | Đơn vị trực thuộc |
| `position` | `VARCHAR(100)` | `DEFAULT ""` | Chức vụ |
| `customer_tier` | `ENUM('STANDARD','PRIORITY')` | `DEFAULT 'STANDARD'` | Cấp độ hỗ trợ dùng cho SLA |
| `role` | `ENUM('ADMIN','DISPATCHER','TECHNICIAN','USER')` | `NOT NULL` | Vai trò chính trong tổ chức |
| `joined_at` | `DATETIME(3)` | `NOT NULL` | Thời điểm gia nhập |
| `status` | `ENUM('ACTIVE','PENDING_ACTIVATION','INACTIVE','LOCKED')` | `DEFAULT 'ACTIVE'` | Trạng thái quyền truy cập tại tổ chức |
| `end_reason` | `VARCHAR(500)` | `NULL` | Lý do kết thúc hoặc khóa của đợt hiện hành |
| `joined_by` | `BIGINT UNSIGNED` | `NULL` | Mã người thực hiện cấp quyền mở đợt công tác |

Chỉ mục tra cứu gồm `idx_members_org_role(organization_id, role)`, `idx_members_unit(organization_id, unit_id)` và `idx_members_org_status(organization_id, status)`.

#### Bảng `organization_membership_periods` — Lịch sử các đợt công tác

| Cột | Kiểu dữ liệu | Mô tả |
| --- | --- | --- |
| `id` | `BIGINT UNSIGNED` | Khóa chính tự tăng |
| `user_id`, `organization_id` | `BIGINT UNSIGNED`, `TINYINT UNSIGNED` | Khóa ngoại tới tài khoản và tổ chức của đợt công tác |
| `department`, `position`, `role` | `VARCHAR(100)`, `VARCHAR(100)`, `ENUM` | Giá trị chụp tại lúc kết thúc để lần tái tuyển dụng sau có thể dùng đơn vị và vai trò mới |
| `status`, `end_reason` | `ENUM('INACTIVE','LOCKED')`, `VARCHAR(500)` | Trạng thái kết thúc và lý do đã nhập |
| `joined_at`, `left_at` | `DATETIME(3)` | Thời điểm mở và kết thúc đợt công tác |
| `joined_by`, `ended_by` | `BIGINT UNSIGNED` | Mã người cấp và thu hồi quyền, có thể trống trong bản ghi chuyển đổi |

Chỉ mục `idx_membership_periods_user(user_id, left_at, id)` hỗ trợ tra cứu lịch sử của từng tài khoản. Hệ thống ghi đợt kết thúc và cập nhật trạng thái hiện hành trong cùng giao dịch. [Thiết kế vòng đời nhân sự](SYSTEM_DESIGN.md)

#### Bảng `auth_sessions` — Phiên đăng nhập & Refresh Token
| Cột | Kiểu dữ liệu | Ràng buộc / Index | Mô tả |
| :--- | :--- | :--- | :--- |
| `id` | `BIGINT UNSIGNED` | PK, `AUTO_INCREMENT` | Session ID (`sid` trong JWT) |
| `user_id` | `BIGINT UNSIGNED` | FK → `users.id` | Chủ phiên |
| `refresh_token_hash` | `CHAR(64)` | `UNIQUE`, `NOT NULL` | SHA-256 của refresh token |
| `expires_at` | `DATETIME(3)` | `NOT NULL` | Hạn phiên (`REFRESH_TOKEN_DAYS`) |
| `revoked_at` | `DATETIME(3)` | `NULL` | Thời điểm thu hồi phiên |
| `created_at` / `updated_at` | `DATETIME(3)` | `NOT NULL` | Dấu thời gian |
* **Index:** `idx_auth_sessions_user_revoked(user_id, revoked_at)`.

#### Bảng `roles` & `user_roles` — Bảng vai trò bổ trợ
* `roles`: `id` (`BIGINT UNSIGNED` PK), `code` (`VARCHAR(30)` `UNIQUE`), `name` (`VARCHAR(100)`).
* `user_roles`: PK `(user_id, role_id)`, `created_at`, Index `idx_user_roles_role_user(role_id, user_id)`. *(Lưu ý: Luồng IAM hiện hành ưu tiên đọc `organization_members.role`; `roles`/`user_roles` được giữ tương thích từ migration khởi tạo).*

---

### 2.2. Nhóm Danh mục, SLA & Quy trình Ticket

#### Bảng `categories` — Danh mục dịch vụ (Cha–Con)
| Cột | Kiểu dữ liệu | Ràng buộc / Index | Mô tả |
| :--- | :--- | :--- | :--- |
| `id` | `BIGINT UNSIGNED` | PK, `AUTO_INCREMENT` | Mã danh mục |
| `code` | `VARCHAR(30)` | `UNIQUE`, `NOT NULL` | Mã loại phiếu (`[A-Z0-9_]+`) |
| `name` | `VARCHAR(100)` | `NOT NULL` | Tên danh mục |
| `parent_id` | `BIGINT UNSIGNED` | FK → `categories.id` (`ON DELETE SET NULL`) | Danh mục cha |
| `is_active` | `BOOLEAN` | `DEFAULT true` | Trạng thái hiển thị |
| `created_at` / `updated_at` | `DATETIME(3)` | `NOT NULL` | Dấu thời gian |
* **Index:** `idx_categories_parent(parent_id)`.

#### Bảng `technician_categories` — Chuyên môn Kỹ thuật viên
* PK `(user_id, category_id)` (FK → `users.id`, `categories.id`), `created_at` (`DATETIME(3)`). Index: `idx_technician_categories_category_user(category_id, user_id)`.

#### Bảng `sla_settings` — Cấu hình Chính sách SLA
* `organization_id` (`TINYINT UNSIGNED` PK, FK → `organizations.id`), `policy` (`JSON` chứa `enabled`, `week`, `holidays`, `rules.STANDARD`, `rules.PRIORITY`).

#### Bảng `ticket_number_rules` — Quy tắc đánh số phiếu
* `category_id` (`BIGINT UNSIGNED` PK — `0` là quy tắc chung mặc định), `prefix` (`VARCHAR(12)`), `next_number` (`INT UNSIGNED`), `digits` (`TINYINT UNSIGNED`), `suffix` (`VARCHAR(12)`).

#### Bảng `tickets` — Yêu cầu hỗ trợ (Trung tâm)
| Cột | Kiểu dữ liệu | Ràng buộc / Index | Mô tả |
| :--- | :--- | :--- | :--- |
| `id` | `BIGINT UNSIGNED` | PK, `AUTO_INCREMENT` | Khóa chính |
| `display_code` | `VARCHAR(40)` | `UNIQUE` (`uq_tickets_display_code`) | Mã phiếu hiển thị (VD: `PYCM00001`) |
| `requester_id` | `BIGINT UNSIGNED` | FK → `users.id` | Người gửi |
| `assignee_id` | `BIGINT UNSIGNED` | `NULL`, FK → `users.id` | Kỹ thuật viên phụ trách |
| `category_id` | `BIGINT UNSIGNED` | FK → `categories.id` | Loại phiếu |
| `title` | `VARCHAR(200)` | `NOT NULL` | Tiêu đề |
| `description` | `TEXT` | `NOT NULL` | Mô tả chi tiết |
| `priority` | `VARCHAR(10)` | `NOT NULL` | `LOW`, `MEDIUM`, `HIGH`, `URGENT` |
| `status` | `VARCHAR(20)` | `NOT NULL` | `NEW`, `IN_PROGRESS`, `PENDING_CUSTOMER`, `RESOLVED`, `CLOSED` |
| `version` | `INT UNSIGNED` | `DEFAULT 1` | Khóa lạc quan (Optimistic Lock) |
| `response_due_at` / `resolution_due_at` | `DATETIME(3)` | `NULL` | Hạn phản hồi / xử lý SLA (UTC) |
| `first_response_at` | `DATETIME(3)` | `NULL` | Mốc phản hồi công khai đầu tiên |
| `response_warning_due_at` / `resolution_warning_due_at` | `DATETIME(3)` | `NULL` | Đánh dấu đã gửi cảnh báo sắp quá hạn |
| `resolved_at` / `closed_at` / `archived_at` | `DATETIME(3)` | `NULL` | Mốc hoàn tất / đóng / xóa mềm |
| `created_at` / `updated_at` | `DATETIME(3)` | `NOT NULL` | Dấu thời gian |
* **Indexes:** `idx_tickets_requester_created`, `idx_tickets_assignee_status_created`, `idx_tickets_status_created`, `idx_tickets_response_due`, `idx_tickets_resolution_due`, `idx_tickets_category_created`.

#### Bảng `ticket_comments`, `ticket_attachments`, `ticket_events`
* **`ticket_comments`:** `id`, `ticket_id` (FK), `author_id` (FK), `body` (`TEXT`), `is_internal` (`BOOLEAN`), `created_at`. Index: `idx_ticket_comments_ticket_created(ticket_id, created_at, id)`.
* **`ticket_attachments`:** `id`, `ticket_id` (FK), `uploader_id` (FK), `original_name` (`VARCHAR(255)`), `storage_key` (`VARCHAR(255)` `UNIQUE`), `archived_at`, `mime_type` (`VARCHAR(100)`), `size_bytes` (`BIGINT UNSIGNED`), `created_at`. Index: `idx_ticket_attachments_ticket_created`.
* **`ticket_events`:** `id`, `ticket_id` (FK), `actor_id` (FK nullable cho tác vụ tự động), `event_type` (`VARCHAR(30)`), `old_value` (`JSON`), `new_value` (`JSON`), `note` (`TEXT`), `created_at`. Sự kiện giao phiếu lưu thông tin người được giao và nguồn phân công. Index `idx_ticket_events_ticket_created`.

---

### 2.3. Nhóm Cơ sở Tri thức, Thông báo, Mail & Nhiệm vụ

* **`knowledge_articles`:** `id`, `category_id` (FK → `categories.id`, `ON DELETE SET NULL`), `title` (`VARCHAR(200)`), `body` (`TEXT`, văn bản và cú pháp định dạng cơ bản), `images` (`JSON`, ảnh nhúng tùy chọn), `visibility` (`ENUM('PUBLIC','INTERNAL')`), `updated_at`, `archived_at`. Indexes: `idx_kb_category`, `FULLTEXT ft_kb_content(title, body)`.
* **`notifications`:** `id`, `user_id` (FK), `ticket_id` (FK, `NULL`), `type` (`VARCHAR(30)`), `title` (`VARCHAR(200)`), `body` (`VARCHAR(500)`), `read_at`, `created_at`. Index: `idx_notifications_user_read_created(user_id, read_at, created_at, id)`.
* **`ticket_status_mail`:** `id`, `ticket_id`, `ticket_code` (`VARCHAR(40)`), `user_id`, `ticket_status` (`VARCHAR(20)`), `attempts` (`SMALLINT UNSIGNED`), `available_at`, `sent_at`, `failed_at`. Index: `idx_ticket_status_mail_ready(sent_at, failed_at, available_at, id)`.
* **`inbound_ticket_mail`:** `fingerprint` (`CHAR(64)` PK), `ticket_id` (`BIGINT UNSIGNED` `NULL`), `created_at`.
* **`task_items`:** `id`, `title` (`VARCHAR(160)`), `description` (`TEXT`), `status` (`VARCHAR(10)`: `TODO`, `DOING`, `DONE`), `due_date` (`DATE`), `assignee_id` (FK → `users.id`), `created_by` (FK → `users.id`), `version` (`INT UNSIGNED` `DEFAULT 1`). Indexes: `task_items_assignee_idx`, `task_items_creator_idx`.
* **`task_ticket_links`:** khóa ghép `(task_id, ticket_id)` và chỉ mục `ticket_id`. Khóa ngoại trỏ tới `task_items` và `tickets`. Bản sao ZIP lưu liên kết cùng dữ liệu nghiệp vụ.

### 2.4. Chat trực tiếp

- `live_support_sessions` lưu tổ chức, người gửi, tổng đài viên đã nhận, trạng thái, thời điểm hoạt động, lý do đóng và điểm đánh giá. `ticket_id` duy nhất bảo đảm một phiên liên kết tối đa một phiếu.
- `live_support_messages` lưu người gửi theo loại, nội dung, thời điểm và khóa ngoại đến phiên. Toàn bộ hội thoại được giữ trong MySQL và kèm trong bản sao ZIP. Người được phép đọc phiếu có thể mở hội thoại qua liên kết.

## Đánh số nhân viên và vai trò tùy chỉnh

| Bảng hoặc trường | Nội dung |
| --- | --- |
| `organizations.employee_number_rule` | JSON chứa cách đặt tiền tố, cách chọn số, số kế tiếp, số chữ số tối thiểu và tùy chọn thêm mã phòng ban làm hậu tố. Giao dịch tạo hồ sơ khóa dòng tổ chức trước khi cấp mã. |
| `access_roles` | Tên duy nhất trong tổ chức, vai trò cơ sở quy định phạm vi, danh sách quyền JSON và thời điểm lưu trữ. |
| `organization_members.access_role_id` | Khóa ngoại ghép với `organization_id` để vai trò và thành viên thuộc cùng tổ chức. |

## Nhập FAQ, Tin tức & Hướng dẫn và danh mục vai trò

FAQ và bài hướng dẫn dùng chung bảng `knowledge_articles` và khóa bài viết cho phản hồi, Live Chat và sao lưu. Hai SQL view `faq_articles` và `guide_articles` phân luồng đọc theo loại nội dung. Mã nguồn FAQ và Blog duy nhất theo tổ chức. `image_ref` lưu thông tin tham chiếu. Ảnh hiển thị lấy từ ảnh đã tải lên qua trình soạn.


| Trường JSON Blog | Lưu trữ và hiển thị |
| --- | --- |
| id, title | external_id chống trùng theo tổ chức, title và slug tạo từ tiêu đề |
| category | category_id trỏ danh mục chuẩn. Từ khóa Cảnh báo, Bảo trì, Thông báo trong danh mục hoặc tiêu đề xác định ANNOUNCEMENT, giá trị mặc định là GUIDE |
| index_topic | tags dùng cho tìm kiếm |
| priority | URGENT bật featured, đọc dưới dạng is_pinned ở guide_articles |
| publish_date | published_at lưu ngày gốc, dùng khi sắp xếp mới nhất |
| summary, content | short_summary và body, đọc qua summary/content ở guide_articles |
| image_ref, author, source | Tham chiếu ảnh, tên hiển thị tác giả, author_id khi khớp tên trong tổ chức và nguồn tham khảo |

Migration 20261205010000_knowledge_publication_date thêm published_at và cập nhật view guide_articles. Bài đã xuất bản trước migration dùng updated_at làm ngày xuất bản ban đầu.

Bốn mã vai trò trong MySQL là `ADMIN`, `DISPATCHER`, `TECHNICIAN` và `USER`, tương ứng quản trị viên, điều phối viên, chuyên viên và người dùng nội bộ.

| Nghiệp vụ | Nơi lưu hiện tại |
| --- | --- |
| Phòng ban và phân quyền | `organization_units`, `organization_members`, `access_roles`, `default_access_roles` |
| Nhật ký phiếu, ghi chú nội bộ, tệp đính kèm | `ticket_events`, `ticket_comments` với loại ghi chú nội bộ, `ticket_attachments` |
| Phản hồi bài viết | `knowledge_article_feedback` và `knowledge_article_activity` |
| Live Chat và bot | `live_support_sessions`, `live_support_messages`, `bot_scenarios` |
| Trao đổi nội bộ IT | `team_messages`, `team_chat_reads` |
| Lịch sử sao lưu | Tệp chỉ mục và bản sao ZIP trong volume sao lưu |

## Cấu trúc cấu hình thư

| Đối tượng | Dữ liệu |
| --- | --- |
| smtp_settings | Nhà cung cấp, máy chủ, cổng, chế độ kết nối, địa chỉ gửi, mật khẩu đã mã hóa và kết quả xác minh theo tổ chức. |
| email_notification_rules | Cờ bật gửi, mẫu tiêu đề và nội dung theo sự kiện của tổ chức. |
| email_outbox | Hàng đợi gửi mail nghiệp vụ và trạng thái thử lại. |
| email_logs | Nhật ký gửi, người nhận, sự kiện và kết quả gửi. |
