# Đặc tả Yêu cầu & Nghiệp vụ Chức năng (SRS) — Trạm Hỗ Trợ

> **Nguồn đối chiếu thực tế:** `local/src/backend/src/modules/*`, `local/src/backend/prisma/schema.prisma`, `local/src/frontend/src/app/features/*`.
> Các hạng mục có trong kế hoạch thiết kế (`local/documents/markdown/`) nhưng chưa triển khai trong mã nguồn được đánh dấu rõ **`[Draft / Planned]`**.

---

## 1. Quản lý Tổ chức & Phân quyền (IAM / RBAC)

### 1.1. Mô hình Tổ chức & Vai trò
Hệ thống vận hành theo mô hình **một tổ chức (`organizations`) trên mỗi bản cài đặt** (đơn-tenant), sử dụng 4 vai trò phân cấp lưu trong `organization_members.role` (enum `MemberRole`):

| Thứ bậc (`rank`) | Mã vai trò | Tên tiếng Việt | Phạm vi quyền hạn thực tế trong mã nguồn |
| :---: | :--- | :--- | :--- |
| `0` | **`ADMIN`** | Quản trị viên | Quản trị tổ chức, đánh số phiếu, phòng ban, nhân sự, phân quyền, danh mục, SLA, bài hướng dẫn, kịch bản bot, báo cáo và sao lưu. |
| `1` | **`DISPATCHER`** | Tổng đài viên | Nhận chat, chuyển thành phiếu, đổi ưu tiên, giao và chuyển phiếu. |
| `2` | **`TECHNICIAN`** | Chuyên viên kỹ thuật | Xem và xử lý các ticket được phân công (`assignee_id = account.id`) hoặc ticket do chính mình gửi (`requester_id = account.id`); tham gia nhiệm vụ nhóm (`/api/v1/tasks`); xem bài viết KB nội bộ (`INTERNAL`). Không có quyền phân công ticket cho người khác hoặc đổi danh mục. |
| `3` | **`USER`** | Người dùng | Gửi ticket mới, theo dõi/bình luận công khai trên ticket của mình, xác nhận đóng (`CLOSED`) hoặc mở lại (`IN_PROGRESS`) khi ticket đang `RESOLVED`, tra cứu cổng KB công khai (`PUBLIC`) và quản lý hồ sơ cá nhân. |

> **Quản lý thành viên.** Quản trị viên có quyền phân vai được mời thêm quản trị viên và cấp lại liên kết khi tài khoản còn chờ kích hoạt. Thao tác sửa hồ sơ và khóa áp dụng cho tài khoản cấp dưới. Quyền được ủy quyền bị giới hạn theo hành động, vai trò và tổ chức.

### 1.2. Cơ cấu Đơn vị Trực thuộc (`organization_units`)
* **Cây phân cấp:** Mỗi đơn vị có `parent_id` trỏ tới đơn vị cha trong cùng `organization_id` (hỗ trợ xem dạng bảng cây, sơ đồ liên kết và danh sách).
* **Kiểm tra toàn vẹn (`units.routes.js`):**
  * Chống trùng mã `code` (`UNIT_CODE_DUPLICATE` - 409) trong cùng tổ chức.
  * Chống gán `parentId` trỏ tới đơn vị đã xóa hoặc không hoạt động (`UNIT_UNAVAILABLE` - 422).
  * Chống tạo chu trình cây cha–con (`UNIT_CYCLE` - 422).
* **Xóa mềm:** Chỉ `ADMIN` được xóa mềm (`deleted_at = UTC_TIMESTAMP(3), is_active = 0`) khi đơn vị không còn nhân sự (`organization_members.unit_id`) và không còn đơn vị con đang hoạt động (`UNIT_IN_USE` - 409).
* **Hàng đợi theo phòng ban:** Chuyên viên thấy tóm tắt các phiếu đủ điều kiện nhận theo đơn vị và chuyên môn. Với vai trò kỹ thuật mặc định, mô tả, tệp đính kèm và lịch sử chỉ mở cho người được giao hoặc người tạo phiếu. Chuyên viên có thể nhận phiếu đủ điều kiện từ hàng đợi bằng `PUT /api/v1/tickets/:id/claim` rồi mở chi tiết. Vai trò tùy chỉnh áp dụng phạm vi dữ liệu cấu hình riêng.

---

## 2. Quản lý Hồ sơ Nhân sự & Luồng Kích hoạt Tài khoản (Onboarding Flow)

### 2.1. Quản lý Nhân sự (`organization_members`)
* **Trạng thái tài khoản (tính động trong `members.repository.js`):**
  * `PENDING_ACTIVATION`: lời mời đang chờ xác thực hoặc đổi mật khẩu lần đầu.
  * `ACTIVE`: thành viên đã được cấp quyền làm việc trong tổ chức.
  * `INACTIVE`: đã kết thúc công tác và gỡ khỏi đơn vị.
  * `LOCKED`: quyền tại tổ chức bị khóa kèm lý do.
  * Thành viên đã rời hoặc bị khóa vẫn có thể đăng nhập cá nhân và xem trang Tổ chức của tôi. API nghiệp vụ trả `403 ACCESS_PENDING_ASSIGNMENT`. [Thiết kế vòng đời nhân sự](../system-design/SYSTEM_DESIGN.md)
* **Thông tin nhân sự:** `fullName`, `email`, `phone`, `employeeCode` (duy nhất trong tổ chức), `unitId` / `department`, `position`, `customerTier` (`STANDARD` | `PRIORITY` — dùng để áp dụng hạn mức SLA), `role`.
* **Thao tác hàng loạt & Thu hồi phiên:** `PATCH /api/v1/users/batch-state` cho phép khóa/mở khóa nhiều nhân sự cấp dưới cùng lúc. Khi khóa tài khoản hoặc thay đổi vai trò, backend tự động thu hồi toàn bộ `auth_sessions` đang hoạt động của tài khoản đó (`revoked_at = UTC_TIMESTAMP(3)`).

### 2.2. Luồng Kích hoạt & Tự đăng ký (Onboarding)
Hệ thống hỗ trợ 2 con đường đưa người dùng vào tổ chức:
1. **Người dùng tự đăng ký (`/register` → `POST /api/v1/auth/register`):**
   * Yêu cầu mật khẩu mới tối thiểu **8 ký tự**, tối đa **72 byte** (`newPassword` trong `auth.routes.js`), băm `bcryptjs` cost `12`.
   * Tài khoản được tạo trong `users` nhưng chưa có bản ghi trong `organization_members` → khi đăng nhập nhận `status: 'UNASSIGNED'` và bị guard `requireSession` điều hướng tới `/pending-assignment` (*Chờ cấp quyền truy cập*).
   * Khi `ADMIN` nhập email đã có tài khoản, hệ thống hiện xác nhận theo tình trạng công tác. Sau khi xác nhận, tạo hoặc khôi phục tư cách thành viên, giữ định danh và mật khẩu cá nhân. Các quyền và thông tin công việc được cấp theo đơn vị mới.
2. **Quản trị viên tạo nhân sự mới (`/users/new` → `POST /api/v1/users`):**
   * Tạo bản ghi `users` với `password_hash = NULL` và sinh token ngẫu nhiên `32 bytes` hex (`64` ký tự), lưu `SHA-256(token)` vào `activation_token_hash` với hạn **24 giờ** (`activation_expires_at`).
   * Khi gửi qua SMTP, thư chứa liên kết một lần và mật khẩu tạm thời ngẫu nhiên 10 ký tự. Bản băm mật khẩu tạm nằm ở `activation_password_hash` trong lúc chờ kích hoạt. Sau khi xác nhận, API chuyển bản băm sang `password_hash`, xóa token và yêu cầu đăng nhập.
   * Lần đăng nhập đầu đưa nhân sự đến `/complete-password-change`. Phiên giới hạn nhận `403 PASSWORD_CHANGE_REQUIRED` từ API nghiệp vụ. `POST /api/v1/auth/complete-password-change` kiểm tra và lưu mật khẩu mới, thu hồi phiên cũ rồi mở quyền theo vai trò.
   * Liên kết mời cấp thủ công qua `POST /api/v1/users/:id/invitation` vẫn cho phép đặt mật khẩu ngay khi kích hoạt.
3. **Quên mật khẩu (`/forgot-password`):** Khi SMTP được thiết lập, `POST /api/v1/auth/forgot-password` trả `202` cho yêu cầu hợp lệ. Tài khoản hoạt động nhận mật khẩu tạm có hiệu lực 30 phút. Sau khi SMTP nhận thư, hệ thống lưu bản băm, thu hồi phiên cũ và áp dụng màn hình bắt buộc đặt lại mật khẩu. Người dùng có thể yêu cầu gửi lại sau khi mật khẩu tạm hết hạn.

### 2.3. Hồ sơ Cá nhân (`/profile`)
* Lưu thông tin mở rộng dạng JSON trong `user_profiles.details` (`department`, `jobTitle`, `location`, `birthDate`, `bio`) cùng `fullName`, `phone` (email ở chế độ chỉ đọc đối với tự sửa).
* Hỗ trợ tải lên/tải về ảnh đại diện (`PNG`, `JPEG`, `WebP`, tối đa **2 MB**, kiểm tra magic bytes trong `profile.routes.js`), lưu `MEDIUMBLOB` trong `user_profiles.avatar`.

---

## 3. Quy trình Xử lý Ticket (Ticket Workflow)

### 3.1. Tạo Ticket, Đánh số, Ưu tiên & SLA
* **Kênh tiếp nhận:**
  1. **Web Portal (`POST /api/v1/tickets`):** Hỗ trợ JSON hoặc `multipart/form-data` kèm tối đa **5 tệp**, tổng dung lượng tối đa **50 MB** (chỉ cho phép `PNG`, `JPEG`, `GIF`, `WebP`, `PDF` qua kiểm tra magic bytes ở `attachments.js`).
  2. **Email-to-Ticket (`POST /api/v1/mail/inbound`):** Nhận email thô `message/rfc822` (tối đa `256kb`) từ relay có `Authorization: Bearer <INBOUND_MAIL_TOKEN>` và header `X-Verified-Sender`; chống trùng lặp bằng `inbound_ticket_mail.fingerprint`.
* **Quy tắc đánh số phiếu (`ticket_number_rules`):**
  * Form tạo phiếu gọi `GET /api/v1/tickets/number-preview?categoryId=...` để xem trước mã dự kiến.
  * Khi lưu vào MySQL, `allocateMysqlCode` khóa dòng mặc định `category_id = 0` (`FOR UPDATE`), ưu tiên quy tắc riêng của `categoryId` (gồm `prefix`, `next_number`, `digits`, `suffix`), tìm mã chưa tồn tại và tăng `next_number`.
* **Ước lượng độ ưu tiên tự động (`priority.js`):** Chuẩn hóa tiếng Việt (bỏ dấu, lowercase) tiêu đề + mô tả và đối chiếu với `priority-rules.json` (`URGENT` → `HIGH` → `LOW`, mặc định `MEDIUM`). Tổng đài viên có thể sửa lại khi phiếu chưa đóng.
* **Tính hạn SLA (`sla/policy.js`):** Nếu tổ chức bật SLA (`policy.enabled = true`), hệ thống lấy cặp `(customerTier, priority)` và tính `response_due_at`, `resolution_due_at` theo lịch làm việc từng ngày trong tuần + danh sách ngày lễ (`holidays`) ở múi giờ Việt Nam (`UTC+7`), lưu bằng `UTC`.

### 3.2. Máy Trạng thái Ticket (State Machine)
Định nghĩa trong `local/src/backend/src/modules/tickets/ticket-status.js`:

Giao diện hiện **Chờ phân công** với phiếu mới chưa có người xử lý và **Đã phân công** sau khi có chuyên viên. Cả hai bước dùng trạng thái lưu trữ `NEW`, phân biệt bằng `assignee_id`. Sau khi chuyên viên tiếp nhận, phiếu chuyển sang `IN_PROGRESS`.

```mermaid
stateDiagram-v2
    [*] --> NEW : Tạo phiếu (Requester / Inbound Mail)
    NEW --> IN_PROGRESS : Chuyên viên được giao tiếp nhận
    IN_PROGRESS --> PENDING_CUSTOMER : Yêu cầu bổ sung thông tin (Chuyên viên phụ trách, bắt buộc note)
    PENDING_CUSTOMER --> IN_PROGRESS : Người gửi phản hồi public comment hoặc chuyên viên phụ trách chuyển lại
    IN_PROGRESS --> RESOLVED : Hoàn tất xử lý (Chuyên viên phụ trách, bắt buộc note, ghi resolved_at)
    RESOLVED --> CLOSED : Người gửi xác nhận đóng (Requester, ghi closed_at)
    RESOLVED --> IN_PROGRESS : Người gửi mở lại phiếu (Requester, xóa resolved_at)
    CLOSED --> [*] : Kết thúc vòng đời (Không thể sửa/chuyển trạng thái)
```

* **Ràng buộc chuyển trạng thái (`ticket-access.js` & `mysql.repository.js`):**
  * Mọi cập nhật đều yêu cầu **khóa lạc quan (`version`)**; sai `version` hoặc chuyển trạng thái không hợp lệ trả về `409 CONFLICT`.
  * Nếu trạng thái đích khác `NEW`, bắt buộc `assigneeId !== null` (`INVALID_ASSIGNEE` - 422).
  * Chuyển sang `PENDING_CUSTOMER` cần lời nhắn. Khi chuyển sang `RESOLVED`, nội dung bắt buộc phụ thuộc mức độ ưu tiên.
  * Chuyên viên được giao tiếp nhận, yêu cầu bổ sung và ghi kết quả. Tổng đài viên phân công và đổi ưu tiên.
  * Hoàn tất cần mã xử lý. Phiếu mức cao hoặc khẩn cần thêm mã nguyên nhân, nguyên nhân gốc và cách xử lý. Mẫu câu giúp điền nhanh ghi chú.
  * Khi đang ở `RESOLVED`, chỉ **người gửi (`requesterId`)** mới có quyền chuyển sang `CLOSED` hoặc mở lại `IN_PROGRESS`.

### 3.3. Phân công, Xem nhanh (Quick View) & Thao tác Hàng loạt
* **Phân công thủ công & Gợi ý kỹ thuật viên:**
  * `GET /api/v1/tickets/technicians?categoryId=...` trả về danh sách kỹ thuật viên `ACTIVE` có chuyên môn phù hợp (truy vấn đệ quy lên danh mục cha), sắp xếp ưu tiên: **(1)** khớp đúng `categoryId`, **(2)** ít ticket đang mở (`NOT IN ('RESOLVED', 'CLOSED')`) nhất, **(3)** theo tên.
  * Tổng đài viên phân công qua `PUT /api/v1/tickets/:id/assignee` hoặc `PUT /api/v1/tickets/:id/triage` (đổi cả mức ưu tiên và kỹ thuật viên).
  * **Tự động phân công:** Hệ thống kiểm tra mỗi 15 giây. Phiếu mới chưa có người xử lý đủ điều kiện ngay với mức khẩn, sau 5 phút với mức cao và sau 10 phút với các mức còn lại. Chọn chuyên viên trực tuyến trong đơn vị có cấu hình phụ trách loại phiếu, ưu tiên ít phiếu mở. Phiếu chưa có ứng viên hoặc danh mục chưa được cấu hình thì chờ tổng đài viên.
* **Xem nhanh (`QuickTicket`):** Component `quick-ticket.ts` mở ngăn bên phải để xem chi tiết phiếu, lịch sử 6 sự kiện gần nhất (`GET /api/v1/tickets/:id/history`) và thực hiện thao tác nhanh (`TicketActions`) mà không rời trang danh sách.
* **Thao tác hàng loạt (`POST /api/v1/tickets/batch` & `POST /api/v1/tickets/archive`):**
  * **Đổi người phụ trách hàng loạt:** Chọn ≥ 2 phiếu cùng `categoryId`, chưa `CLOSED`, gửi kèm `{ id, version }` và `assigneeId`.
  * **Gộp phiếu (Merge):** Chọn ≥ 2 phiếu cùng `categoryId` và cùng `requesterId`, chọn 1 phiếu đích (`targetId`) chưa `CLOSED`. Các phiếu nguồn bị đánh dấu `archived_at` và ghi sự kiện `MERGED_INTO` / `MERGED_TICKET`.
  * **Xóa mềm (Archive):** Chỉ `ADMIN` được lưu trữ phiếu (`archived_at = UTC_TIMESTAMP(3)`).

---

## 4. Kênh Chat Hỗ trợ Trực tiếp (Live Chat Session)

* **Bản chất triển khai (`comments.js` & `workspace.ts`):** Kênh trao đổi nằm trực tiếp trong màn hình chi tiết/sửa phiếu, sử dụng bảng `ticket_comments` và cơ chế đồng bộ qua thông báo SSE + tải lại danh sách bình luận (`GET /api/v1/tickets/:ticketId/comments`).
* **Bình luận công khai vs Ghi chú nội bộ (`is_internal`):**
  * `is_internal = false`: Hiển thị cho cả người gửi, chuyên viên phụ trách và Admin.
  * `is_internal = true`: Chỉ `ADMIN` và `TECHNICIAN` đang phụ trách (`assignee_id`) mới được tạo và xem; người gửi (`USER`) bị lọc bỏ ở tầng SQL.
* **Tự động cập nhật nghiệp vụ khi chat:**
  * Khi nhân sự hỗ trợ (`canHandle`) gửi bình luận công khai đầu tiên, backend tự động ghi `tickets.first_response_at` (làm mốc đo SLA phản hồi).
  * Khi phiếu đang ở `PENDING_CUSTOMER` và người gửi (`requesterId`) gửi bình luận công khai, hệ thống tự động chuyển trạng thái phiếu về `IN_PROGRESS`, tăng `version`, ghi `ticket_events` và đẩy thông báo/email.
* **Cơ chế khóa phiên chat sau 24 giờ (`chat-session.js`):**
  * `chatExpiresAt(ticket)` = `(ticket.closedAt ?? (ticket.status === 'RESOLVED' ? ticket.resolvedAt : null)) + 86,400,000 ms` (24 giờ).
  * Khi quá hạn (`expiresAt <= Date.now()`) hoặc phiếu đã bị gộp (`mergedInto`), giao diện khóa ô nhập liệu (`chatLocked`) và backend từ chối tạo bình luận mới với mã lỗi `409 CHAT_EXPIRED`.

---

## 5. Cơ sở Tri thức (Knowledge Base)

* **Phân loại hiển thị (`knowledge_articles.visibility`):**
  * `PUBLIC`: Công khai trên Help Center (`/help-center/knowledge`, `/help-center/knowledge/:id`, `/help-center/faq`), truy cập được khi chưa đăng nhập.
  * `INTERNAL`: Chỉ hiển thị và cho phép tìm kiếm đối với tài khoản `ACTIVE` có vai trò `ADMIN`, `TECHNICIAN`.
* **Tìm kiếm (`knowledge/routes.js`):** Kết hợp `MATCH(a.title, a.body) AGAINST (? IN NATURAL LANGUAGE MODE)` của MySQL với fallback `LOCATE` theo từng từ khóa (tối đa 8 token), lọc theo `categoryId` và phân trang keyset (`before`).
* **Quản lý nội dung:** Admin mở, sửa hoặc lưu trữ bài ngay từ danh sách. Trình soạn Tiptap hỗ trợ hoàn tác, kiểu đoạn, định dạng chữ, căn lề, danh sách, liên kết, trích dẫn, mã, xem trước và chèn tối đa 3 ảnh PNG, JPEG, GIF hoặc WebP. Mỗi ảnh tối đa 350 KiB.
* **Gợi ý tự động & Chèn nhanh 1-Click (`KnowledgeLinks` trong `knowledge-links.ts` & `workspace.ts`):**
  * **Gợi ý lúc tạo phiếu (`mode="suggestions"`):** Khi người dùng nhập tiêu đề phiếu (≥ 3 ký tự), hệ thống tự động gợi ý tối đa 5 bài viết `PUBLIC` liên quan để người dùng tự xử lý trước khi gửi phiếu.
  * **1-Click Insert trong Live Chat (`mode="picker"`):** Chuyên viên/Admin tìm kiếm bài viết KB (bao gồm cả `PUBLIC` và `INTERNAL` tùy ngữ cảnh) và bấm 1 lần vào tên bài viết để chèn chuỗi `<Tiêu đề> /knowledge/<id>` vào ô nhập bình luận.
  * **Bảo vệ chống rò rỉ tài liệu nội bộ:** Khi gửi bình luận công khai (`internal = false`), backend quét các đường dẫn `/knowledge/:id` trong nội dung; nếu có bài viết `visibility = 'INTERNAL'`, hệ thống chặn ngay với lỗi `422 KB_INTERNAL_LINK`.

---

## 6. Các Phân hệ Hỗ trợ Khác Đã Triển khai

* **Quản lý Danh mục Dịch vụ (`categories`):** Cây danh mục cha–con (`parent_id`), bật/tắt hàng loạt (`PATCH /api/v1/categories/batch-state`), giữ toàn vẹn liên kết với các phiếu cũ khi ngưng sử dụng.
* **Nhiệm vụ Nhóm (`tasks`):** Quản lý công việc nội bộ (`TODO`, `DOING`, `DONE`) dành cho `ADMIN`/`TECHNICIAN` với bốn góc nhìn theo thứ tự Điều phối phiếu, Kanban kéo thả, Lịch và Danh sách. Mỗi nhiệm vụ có tối đa 20 phiếu đã tồn tại. Liên kết chỉ hiện khi người xem có quyền đọc phiếu và hiển thị trạng thái hiện tại của phiếu. Trạng thái nhiệm vụ cập nhật riêng bằng khóa lạc quan `version`.
* **Thông báo Thời gian thực & Đa kênh (`notifications`):**
  * SSE (`GET /api/v1/notifications/stream`, tối đa 8 kết nối/tài khoản, heartbeat 25s) kích hoạt làm mới chuông thông báo và toast trên giao diện.
  * Tác vụ nền `warnUpcomingSla` (chạy mỗi 15s) cảnh báo trước 30 phút khi sắp quá hạn phản hồi hoặc xử lý.
  * Tác vụ nền `deliverStatusMail` (chạy mỗi 15s) gửi email từ bảng hàng đợi `ticket_status_mail` qua `nodemailer` (hỗ trợ retry).
* **Sao lưu & Khôi phục (`backups`):** Dành cho `ADMIN`. Tạo gói `.zip` (`data.json` + toàn bộ tệp trong `UPLOAD_DIR`), hỗ trợ lập lịch tự động phía client (`30`, `60`, `180`, `360`, `1440` phút), tải về và khôi phục (tự động tạo bản dự phòng trước khi ghi đè, bật chế độ bảo trì khóa API ghi trong lúc xử lý).


## Tra cứu kho tri thức và kích hoạt nhân sự

- Nhân viên, chuyên viên, điều phối viên và quản trị viên đăng nhập Help Center để tra cứu 60 FAQ và 30 bài Tin tức & Hướng dẫn được nhập từ JSON. FAQ hỗ trợ lọc chủ đề, loại bài liên kết và phân trang số. Bài khẩn cấp có huy hiệu và được ghim.
- Quản trị viên cấu hình SMTP, thử kết nối, gửi thử, chỉnh quy tắc thông báo và xem nhật ký gửi. Nhân sự được tiếp nhận qua liên kết kích hoạt 24 giờ. Role nhân viên trong API là USER.
