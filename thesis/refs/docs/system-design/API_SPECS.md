# Đặc tả REST API (`/api/v1`) — Trạm Hỗ Trợ

> **Nguồn đối chiếu:** `local/src/backend/src/app.js` và toàn bộ route files trong `local/src/backend/src/modules/*`.

---

## 1. Quy ước Chung

* **Base URL:** `/api/v1`
* **Xác thực (Chế độ `mysql`):** Sử dụng Cookie `HttpOnly` (`tram_meo_access` JWT 15p và `tram_meo_refresh` 64-hex). Mọi request ghi (`POST`, `PUT`, `PATCH`, `DELETE`) bắt buộc có header `Origin` khớp `CORS_ORIGIN`.
* **Định dạng Phản hồi Thành công:**
  ```json
  {
    "success": true,
    "data": { ... },
    "meta": null
  }
  ```
  *(Với API phân trang danh sách, `meta` chứa `{ "page": 1, "pageSize": 20, "totalItems": 100, "totalPages": 5 }`)*.
* **Định dạng Phản hồi Lỗi:**
  ```json
  {
    "success": false,
    "error": {
      "code": "VALIDATION_ERROR",
      "message": "Dữ liệu không hợp lệ",
      "details": []
    },
    "requestId": "uuid-v4"
  }
  ```

---

## 2. Danh sách Endpoints Chi tiết

### 2.1. Xác thực & Tài khoản (`/api/v1/auth`)
| Method | Endpoint | Auth / Role | Request Body / Query | Response / Status |
| :--- | :--- | :--- | :--- | :--- |
| `GET` | `/auth/mode` | Public | — | `200` `{ data: "mysql" \| "demo" }` |
| `POST` | `/auth/register` | Public | `{ email, fullName, password (>=8) }` | `201` `{ data: { status: "UNASSIGNED" } }` |
| `POST` | `/auth/activate` | Public | `{ token (64 hex) }`, kèm `password` khi lời mời được cấp thủ công | `204` khi token hợp lệ và được tiêu thụ |
| `POST` | `/auth/forgot-password` | Public | `{ email }` | `202` với cùng phản hồi cho email đã và chưa đăng ký. Tài khoản hoạt động nhận mật khẩu tạm trong 30 phút nếu SMTP nhận thư. `503` khi chức năng gửi mail chưa được bật. |
| `POST` | `/auth/reset-password` | Public | `{ token (64 hex), password (>=8) }` | `204` và thu hồi phiên cũ cho liên kết khôi phục phát hành trước khi chuyển sang mật khẩu tạm. |
| `POST` | `/auth/login` | Public | `{ identifier, password }` hoặc `{ email, password }` | `200` Account + Set Cookies. Phiên có `mustChangePassword: true` nhận `403 PASSWORD_CHANGE_REQUIRED` từ API nghiệp vụ. |
| `POST` | `/auth/complete-password-change` | Phiên bắt buộc đổi mật khẩu | `{ password (>=8) }` | `200` Account + phiên mới sau khi xác thực mật khẩu và xóa cờ bắt buộc. |
| `POST` | `/auth/refresh` | Cookie Refresh | — | `200` Account + Rotate Cookies |
| `POST` | `/auth/logout` | Cookie | — | `204` Revoke session & Clear Cookies |
| `GET` | `/auth/me` | `requireAccount` | — | `200` Account (gồm `UNASSIGNED`) |
| `GET` | `/auth/my-organizations` | Phiên cá nhân | `page`, `pageSize` | `200` lịch sử công tác của chính tài khoản, ưu tiên đợt `ACTIVE` |
| `PATCH` | `/auth/me` | `requireAccount` | `{ fullName, email (khớp email hiện tại) }` | `200` Account |

| `PATCH` | `/auth/me/password` | `requireAccount` | `{ currentPassword, newPassword (>=8) }` | `204` & Clear Cookies |

### 2.2. Tổ chức, Đơn vị & Nhân sự (`/api/v1/organizations`, `/api/v1/users`)
*Yêu cầu phiên thành viên và quyền tương ứng. Việc sửa tổ chức yêu cầu `ADMIN` và `organization:edit`.*

| Method | Endpoint | Role tối thiểu | Mô tả & Payload | Status |
| :--- | :--- | :--- | :--- | :--- |
| `GET` | `/organizations` | `ADMIN` | Lấy thông tin tổ chức hiện tại | `200` |
| `PUT` | `/organizations` | `ADMIN` | Cập nhật `{ name, code, description }` | `200` |
| `GET` | `/organizations/units` | `ADMIN` | Danh sách đơn vị chưa xóa mềm | `200` |
| `POST` | `/organizations/units` | `ADMIN` | Tạo đơn vị `{ name, code, parentId, isActive }` | `201` |
| `PUT` | `/organizations/units/:id` | `ADMIN` | Sửa đơn vị `{ name, code, parentId, isActive }` | `200` |
| `DELETE` | `/organizations/units/:id` | `ADMIN` | Xóa mềm đơn vị khi không có nhân sự và đơn vị trực thuộc | `204` |
| `GET` | `/users` | `ADMIN` | Danh sách nhân sự (`search`, `filter` role, `status`, phân trang) | `200` |
| `GET` | `/users/:id` | `ADMIN` | Chi tiết nhân sự | `200` |
| `POST` | `/users/account-lookup` | `ADMIN` | `{ email }`, phát hiện tài khoản cá nhân, thành viên đã rời hoặc bị khóa | `200` |
| `POST` | `/users` | `ADMIN` | Tạo nhân sự, liên kết hoặc khôi phục bằng `{ confirmAccount: { userId, kind }, unitId, sendAccessNotice? }` | `201` / `409` |
| `PATCH` | `/users/:id` | `ADMIN` | Sửa thông tin công tác, vai trò và độ ưu tiên. Hồ sơ định danh đã kích hoạt do người dùng quản lý. | `200` |
| `PATCH` | `/users/:id/membership` | `ADMIN` | `{ status: 'INACTIVE' \| 'LOCKED', reason }`. Thu hồi quyền workspace và ghi lịch sử. | `200` / `422` |
| `PATCH` | `/users/batch-state` | `ADMIN` | Khóa quyền workspace hàng loạt `{ ids, isActive: false, reason }` | `200` |
| `POST` | `/users/:id/invitation` | `ADMIN` | Cấp lại liên kết kích hoạt 24h | `200` |
| `GET` / `POST` | `/users/:id/avatar` | `ADMIN` | Lấy hoặc tải lên avatar nhân sự (`multipart` field `avatar`, ≤ 2 MB) | `200` / `204` |
| `GET` / `PUT` | `/users/:id/categories` | `ADMIN` | Xem / gán chuyên môn `{ categoryIds: number[] }` cho `TECHNICIAN` | `200` |

### 2.3. Hồ sơ cá nhân & Danh bạ (`/api/v1/profile`, `/api/v1/directory`)
| Method | Endpoint | Auth / Role | Mô tả & Payload | Status |
| :--- | :--- | :--- | :--- | :--- |
| `GET` | `/directory` | `ACTIVE` Member | Danh bạ thu gọn (lọc theo phạm vi ticket của User/Tech) | `200` |
| `GET` | `/profile` | `ACTIVE` Member | Lấy hồ sơ cá nhân + `details` JSON | `200` |
| `PATCH` | `/profile` | `ACTIVE` Member | Cập nhật `{ fullName, phone, department, jobTitle, location, birthDate, bio }` | `200` |
| `GET` / `POST` | `/profile/avatar` | `ACTIVE` Member | Tải ảnh đại diện (`?download=1` để tải file) / Upload (`avatar`, ≤ 2 MB) | `200` / `204` |

### 2.4. Danh mục Dịch vụ & Cài đặt (`/api/v1/categories`, `/api/v1/settings/*`)
| Method | Endpoint | Auth / Role | Mô tả & Payload | Status |
| :--- | :--- | :--- | :--- | :--- |
| `GET` | `/categories` | `ACTIVE` Member | Danh sách danh mục (`search`, `isActive`, `page`, `pageSize`, `sortBy`, `sortOrder`) | `200` |
| `GET` | `/categories/:id` | `ACTIVE` Member | Chi tiết danh mục | `200` |
| `GET` | `/categories/:id/usage` | `category:manage` | Trả về `{ tickets, units }` gồm số phiếu chưa lưu trữ và đơn vị được cấu hình tiếp nhận loại phiếu trong tổ chức hiện tại. | `200`, `404` |
| `POST` | `/categories` | `ADMIN` | Tạo `{ code, name, parentId }` | `201` |
| `PATCH` | `/categories/:id` | `ADMIN` | Sửa `{ name?, isActive?, parentId? }` | `200` |
| `PATCH` | `/categories/batch-state` | `ADMIN` | Bật/tắt hàng loạt `{ ids, isActive }` | `200` |
| `GET` | `/settings/ticket-number-rules` | `ADMIN` | Danh sách quy tắc đánh số theo loại phiếu | `200` |
| `PUT` | `/settings/ticket-number-rules/:id` | `ADMIN` | Cập nhật `{ prefix, nextNumber, digits, suffix }` | `204` |
| `GET` / `PUT` | `/settings/sla` | `ADMIN` | Đọc / cập nhật chính sách SLA (`enabled`, `week`, `holidays`, `rules`) | `200` |

### 2.5. Yêu cầu Hỗ trợ (Tickets) (`/api/v1/tickets`)

- `GET /tickets/folders` dùng chung bộ lọc tìm kiếm, trạng thái, ưu tiên và phạm vi của danh sách phiếu. Trả số phiếu, số đang xử lý và kỹ thuật viên theo loại, tháng tạo tại Việt Nam và phòng ban người gửi.
- `GET /tickets/overview-workload` trả tối đa 5 kỹ thuật viên đang hoạt động, gồm số phiếu mới hoặc đang xử lý được giao. Dành cho Admin.
- `PUT /tickets/:id/assignee` cho phép Admin hoặc Dispatcher gán phiếu cho kỹ thuật viên phù hợp.
- `PUT /tickets/:id/classification` cho phép Admin chuyển loại phiếu đang mở bằng `{ version, categoryId }`. Hệ thống giữ mã phiếu và ghi lịch sử đổi loại.
- `GET /tickets` nhận `catalogCategoryId`, `createdYear`, `createdMonth` và `unitId` khi mở thư mục. `unitId=0` lọc người gửi chưa gán đơn vị.
| Method | Endpoint | Auth / Role | Mô tả & Payload | Status |
| :--- | :--- | :--- | :--- | :--- |
| `GET` | `/tickets/number-preview` | `ACTIVE` Member | Query `?categoryId=...` → `{ code }` | `200` |
| `GET` | `/tickets/technicians` | `DISPATCHER` | Query `?categoryId=...` → Gợi ý KTV phù hợp | `200` |
| `GET` | `/tickets` | `ACTIVE` Member | Danh sách phiếu theo quyền. Hỗ trợ `search`, `filter` trạng thái, `priority`, `categoryId`, `createdOn`, `createdMonth`, `unitId`, `requesterId`, `assigneeId`. | `200` |
| `GET` | `/tickets/:id` | Admin/Tech | Chi tiết phiếu (kèm `attachments`, `history`, `chatExpiresAt`, `mergedInto`/`mergedTickets`) | `200` |
| `POST` | `/tickets` | `ACTIVE` Member | Tạo phiếu: JSON hoặc `multipart/form-data` (`ticket` JSON + tối đa 5 `attachments` ≤ 50 MB) | `201` |
| `GET` | `/tickets/dispatch-overview` | `DISPATCHER` | Số liệu điều phối, danh sách phiếu chưa phân công và các phiên chat đang mở. | `200` |
| `PUT` | `/tickets/:id/assignee` | `DISPATCHER` | Phân công hoặc chuyển phiếu `{ assigneeId, version }`. Tổng đài viên có thể bỏ phân công khi phiếu còn `NEW`. | `200` |
| `PUT` | `/tickets/:id/triage` | `DISPATCHER` | Cập nhật nguyên tử `{ priority, assigneeId, version }`. | `200` |
| `POST` | `/tickets/:id/transitions` | Chuyên viên phụ trách / người gửi theo bước | Chuyển trạng thái `{ toStatus, note?, version }`. Người gửi có thể xác nhận đóng hoặc yêu cầu xử lý lại. | `200` |
| `POST` | `/tickets/:id/feedback` | Người gửi | Đánh giá một lần sau khi đóng bằng `{ helpful: boolean, note? }`. | `200` |
| `POST` | `/tickets/:ticketId/supplement` | Người gửi | Phản hồi khi đang chờ bổ sung. Gửi `{ body, version }` hoặc multipart có trường `ticket` và tối đa 5 tệp tổng 50 MB. | `201` |
| `PUT` | `/tickets/:id/sla-hold` | Admin hoặc chuyên viên phụ trách | Tạm dừng hoặc tiếp tục RT với `{ version, reason, note }`. Lý do là `MAINTENANCE`, `THIRD_PARTY` hoặc `null` để tiếp tục. | `200` |
| `GET` | `/tickets/:id/history` | Admin/Tech | Lịch sử tối đa 100 sự kiện gần nhất | `200` |
| `POST` | `/tickets/batch` | `ADMIN` gộp / `DISPATCHER` phân công | `{ selection: [{ id, version }...], update: { assigneeId } \| { targetId } }` | `200` |
| `POST` | `/tickets/archive` | `ADMIN` | Xóa mềm `{ ids: number[] }` | `200` |
| `GET` | `/tickets/:ticketId/attachments/:attachmentId` | Admin/Tech | Tải/xem tệp đính kèm | `200` |
| `GET` | `/tickets/:ticketId/comments` | Admin/Tech | Lấy tối đa 100 bình luận (lọc `is_internal` nếu là `USER`) + `meta` chat | `200` |
| `POST` | `/tickets/:ticketId/comments` | Admin/Tech | Gửi `{ body, internal }` (chặn nếu quá 24h hoặc chứa link KB `INTERNAL`) | `201` |

### 2.6. Cơ sở Tri thức, Thông báo, Nhiệm vụ, Mail & Sao lưu

Kho hướng dẫn lọc dữ liệu theo tổ chức và quyền người đọc. Bản nháp và bài chờ duyệt chỉ hiện với tác giả kỹ thuật viên và quản trị viên. `POST /knowledge/:id/review` dành cho quản trị viên để duyệt hoặc trả về bản nháp. Khi đề xuất sửa được duyệt, liên kết bài gốc tiếp tục sử dụng được. `POST /knowledge/:id/activity` lưu lượt đọc và phiếu đánh giá theo tài khoản. `GET /knowledge/from-ticket/:id` tạo dữ liệu nháp cho phiếu hoàn thành. `POST /knowledge/:id/share` thêm liên kết bài xuất bản vào trao đổi của phiếu đang mở.

`GET /tickets?work=1` và `GET /tickets/folders?work=1` áp dụng chuyên môn cá nhân cùng phạm vi phòng ban cho kỹ thuật viên. `GET /reports/tickets?reportFrom=YYYY-MM-DD&reportTo=YYYY-MM-DD` đọc phiếu tiếp nhận, xử lý xong hoặc đóng trong kỳ theo giờ Việt Nam.
| Method | Endpoint | Auth / Role | Mô tả | Status |
| :--- | :--- | :--- | :--- | :--- |
| `GET` | `/knowledge` | Thành viên đang hoạt động | Tìm kiếm bài viết (`q`, `categoryId`, `publicOnly`, `limit`, `before`) | `200` |
| `GET` | `/knowledge/public-topics` | Thành viên đang hoạt động | Số bài FAQ đã xuất bản theo chủ đề, bao gồm danh mục con | `200` |
| GET | /knowledge?type=FAQ&publicOnly=true&page=1&limit=6 | Thành viên đang hoạt động | Phân trang FAQ với limit tối đa 100, lọc category_id và linked_guide_type (GUIDE, PROCEDURE, ANNOUNCEMENT, NONE) và sắp xếp sort_by | 200 |
| GET | /knowledge?type=BLOG&publicOnly=true&sort_by=newest | Thành viên đang hoạt động | Bài hướng dẫn và thông báo, hỗ trợ phân trang với limit tối đa 100, ghim lên đầu, ngày publishedAt, priority, tác giả, nguồn và chỉ dấu hasCover | 200 |
| `GET` | `/knowledge/categories` | Thành viên đang hoạt động | Danh sách danh mục đang hoạt động | `200` |
| `GET` | `/knowledge?publicOnly=true&suggestion=true&q=...` | Thành viên | Tìm trên FAQ và bài hướng dẫn đã xuất bản, trả mảng rỗng khi không có kết quả liên quan | `200` |
| `GET` | `/knowledge/public-topics`, `/knowledge/incident` | Thành viên | Chủ đề FAQ và tối đa ba câu hỏi tiêu biểu, thông báo sự cố còn hiệu lực | `200` |
| `GET` / `POST` / `PUT` | `/knowledge/content-types` | Thành viên đọc. Quản trị viên có quyền duyệt nội dung ghi. | Danh sách, thêm và cập nhật loại nội dung theo tổ chức | `200` / `201` / `204` |
| `PATCH` | `/knowledge/:id/faq-pin` | Quản trị viên có quyền duyệt nội dung | Ghim hoặc bỏ ghim câu hỏi đã xuất bản | `204` |
| `GET` | `/knowledge/:id` | Thành viên đang hoạt động | Chi tiết bài viết và `images` (`INTERNAL` chỉ dành cho Admin và Technician) | `200` |
| `POST` / `PUT` / `DELETE` | `/knowledge` & `/knowledge/:id` | `ADMIN` | Tạo / cập nhật / xóa mềm bài KB. Gửi tùy chọn `images: [{ id, src }]` | `201`/`200`/`204` |
| `GET` | `/notifications/stream` | `ACTIVE` Member | Kết nối SSE nhận sự kiện `event: inbox` | `200` |
| `GET` | `/system-monitor/stream` | `ADMIN` | SSE cập nhật mỗi giây với số đo tiến trình, thống kê HTTP 5 phút và log từ bộ đệm tối đa 500 bản ghi. URL log dùng mẫu route, loại bỏ tham số truy vấn. | `200` / `403` / `429` |
| `GET` | `/notifications` | `ACTIVE` Member | Lấy tối đa 100 thông báo của tài khoản | `200` |
| `PATCH` | `/notifications/read` | `ACTIVE` Member | Đánh dấu đã đọc `{ ids: number[] }` | `204` |
| `GET` | `/tasks/tickets?q=...` | `ADMIN` / `DISPATCHER` / `TECHNICIAN` | Tìm mã hoặc tiêu đề phiếu trong phạm vi quyền đọc. | `200` |
| `GET` / `POST` / `PATCH` | `/tasks` & `/tasks/:id` | `ADMIN` / `DISPATCHER` / `TECHNICIAN` | Quản lý nhiệm vụ với `priority`, `checklist` tối đa 30 mục và `ticketIds` tối đa 20 phiếu. `PATCH` cần `version`. `POST` nhận `personal: true` khi tự giao cho tài khoản hiện tại. Nhắc việc cá nhân chỉ xuất hiện với người tạo. | `200` / `201` |
| `DELETE` | `/tasks/:id` | Người có quyền sửa nhiệm vụ | Lưu trữ mềm bằng `version`. Giữ phiếu yêu cầu và liên kết trong dữ liệu sao lưu. | `204` / `409` |
| `POST` | `/mail/inbound` | Bearer `INBOUND_MAIL_TOKEN` | Nhận email `message/rfc822` tạo ticket tự động | `202` / `204` |
| `GET` / `POST` | `/backups` | `ADMIN` | Lịch sử sao lưu & tạo bản sao lưu thủ công | `200` / `202` |
| `PUT` / `POST` | `/backups/schedule` & `/check` | `ADMIN` | Lưu lịch tự động & kiểm tra kích hoạt | `200` / `202` / `204` |
| `GET` / `POST` | `/backups/:id/download` & `/restore` | `ADMIN` | Tải tệp ZIP / Khôi phục dữ liệu (`{ confirmed: true }`) | `200` |
| `GET` | `/backups/snapshot` | `ADMIN` | Xuất JSON snapshot `users`, `tickets`, `categories` | `200` |

Ảnh bài hướng dẫn dùng tối đa 3 mục PNG, JPEG, GIF hoặc WebP, 350 KiB mỗi ảnh. `id` là UUID, `src` là data URI base64. Danh sách bài chỉ trả tiêu đề, trích đoạn và thông tin phân loại. Chi tiết bài mới trả nội dung và ảnh.

### 2.7. Chat trực tiếp

| Phương thức | Đường dẫn | Phạm vi |
| --- | --- | --- |
| GET / POST | `/live-support` | Xem các phiên của mình hoặc bắt đầu phiên với `{ language }`. |
| GET | `/live-support/queue` | Tổng đài viên xem phiên đang chờ và phiên mình tiếp nhận. |
| GET | `/live-support/:id` | Người gửi, tổng đài viên phụ trách và tổng đài viên có quyền xem hàng đợi khi phiên ở trạng thái `WAITING_AGENT`. Tham số `before` dùng để đọc tin nhắn cũ hơn. |
| POST | `/live-support/:id/messages`, `/handoff` | Gửi `{ body }` hoặc người gửi yêu cầu gặp tổng đài viên. |
| POST | `/live-support/:id/claim`, `/close`, `/convert` | Tổng đài viên tiếp nhận, kết thúc hoặc tạo phiếu với `{ title, categoryId }`. |
| POST | `/live-support/:id/resolve-bot` | Người gửi xác nhận tự xử lý thành công và đóng phiên với lý do `BOT_RESOLVED`. |
| POST | `/live-support/:id/rate` | Người gửi đánh giá một lần bằng `{ rating }` từ 1 đến 5. |
| GET | `/live-support/tickets/:id` | Đọc lịch sử chat theo đúng phạm vi quyền xem phiếu. |

Kênh SSE thông báo thay đổi cho các bên liên quan. Nội dung được tải qua API đã kiểm tra quyền. Phiên hết hạn sau 10 phút không có tin nhắn. Mỗi phiên chỉ gắn với một phiếu.

---

Với danh sách dài, gửi cùng bộ lọc và các tham số page, page_size, limit và batch_offset. Ví dụ page=2&page_size=25&limit=6&batch_offset=6 trả tối đa 6 mục từ vị trí thứ 7 trong trang 2. Metadata vẫn tính theo 25 mục/trang. Giá trị limit được chặn ở phần còn lại của trang.

## 3. Bảng Mã Lỗi Chuẩn (`error.code`)

| HTTP Status | `error.code` | Ngữ cảnh phát sinh |
| :---: | :--- | :--- |
| `400` | `BAD_REQUEST` / `INVALID_UPLOAD` | JSON body sai cú pháp hoặc không đọc được dữ liệu upload |
| `401` | `UNAUTHENTICATED` / `INVALID_CREDENTIALS` | Chưa đăng nhập, token hết hạn, sai mật khẩu hoặc sai `INBOUND_MAIL_TOKEN` |
| `403` | `FORBIDDEN` | Sai `Origin` hoặc vai trò thiếu quyền thực hiện |
| `403` | `ACCESS_PENDING_ASSIGNMENT` | Phiên cá nhân thiếu tư cách thành viên đang hoạt động khi gọi API nội bộ |
| `403` | `PASSWORD_CHANGE_REQUIRED` | Phiên cần đổi mật khẩu trước khi truy cập chức năng được bảo vệ |
| `403` | `PERSONAL_IDENTITY_READ_ONLY` | Admin cố đổi email hoặc ảnh đại diện của tài khoản đã đặt mật khẩu |
| `404` | `NOT_FOUND` / `RECORD_MISSING` | Không tìm thấy tài nguyên hoặc API endpoint |
| `409` | `CONFLICT` / `CHAT_EXPIRED` / `MEMBER_DUPLICATE` / `UNIT_CODE_DUPLICATE` / `UNIT_IN_USE` / `TICKET_NUMBER_EXHAUSTED` | Xung đột `version`/trạng thái, chat quá hạn 24h, trùng email/mã NV/mã đơn vị, đơn vị đang dùng, cạn dãy số |
| `409` | `MEMBERSHIP_CONFIRMATION_REQUIRED` | Xác nhận liên kết hoặc khôi phục thiếu, sai tài khoản, sai trạng thái. Có thể gặp khi yêu cầu kết thúc thứ hai đến đồng thời |
| `413` | `ATTACHMENT_SIZE` / `INVALID_UPLOAD` | Tệp đính kèm vượt quá 50 MB |
| `422` | `VALIDATION_ERROR` / `NOTE_REQUIRED` / `INVALID_ASSIGNEE` / `INVALID_CATEGORY` / `INVALID_REQUESTER` / `INVALID_FILE_TYPE` / `ATTACHMENT_COUNT` / `AVATAR_INVALID` / `INVITATION_INVALID` / `UNIT_UNAVAILABLE` / `UNIT_CYCLE` / `BATCH_CATEGORY` / `BATCH_TARGET` / `BATCH_REQUESTER` / `BATCH_CLOSED` / `KB_INTERNAL_LINK` / `MAIL_SENDER_UNVERIFIED` | Dữ liệu không qua Zod schema hoặc vi phạm ràng buộc nghiệp vụ (thiếu note chuyển trạng thái, link KB nội bộ trong chat công khai, gộp phiếu khác loại/người gửi...) |
| `429` | `LOGIN_LIMIT` | Vượt quá giới hạn thử đăng nhập / đăng ký / kích hoạt |
| `503` | `MAINTENANCE` *(từ `maintenance.js`)* | Hệ thống đang khóa ghi tạm thời để khôi phục sao lưu |
| `500` | `INTERNAL_ERROR` | Lỗi hệ thống không mong muốn |

## Vai trò và quy tắc mã nhân viên

### Tra cứu và xác nhận vòng đời thành viên

| `kind` từ `POST /users/account-lookup` | Cách xử lý |
| --- | --- |
| `NEW` | Email chưa đăng ký. Tạo hồ sơ mới và chọn cách gửi lời mời kích hoạt. |
| `LINK` | Tài khoản cá nhân đã đăng ký. Xác nhận liên kết theo đúng `userId`. |
| `RETURNING` | Nhân sự đã rời tổ chức. Xác nhận theo đúng `userId` và chọn thông tin công tác mới. |
| `LOCKED` | Thành viên bị khóa tại tổ chức. Xem `endReason` và xác nhận khôi phục. |
| `CONFLICT` | Email hiện dùng cho hồ sơ không thể liên kết theo luồng này. Phản hồi chỉ chứa `kind`. |

Khi tạo hồ sơ cho `LINK`, `RETURNING` hoặc `LOCKED`, gửi lại cùng `confirmAccount: { userId, kind }` và `unitId` hợp lệ. Xác nhận cũ trả `409 MEMBERSHIP_CONFIRMATION_REQUIRED`. Gọi `PATCH /users/:id/membership` với `status` là `INACTIVE` hoặc `LOCKED` và lý do sau khi cắt khoảng trắng dài từ 1 đến 500 ký tự. Yêu cầu kết thúc thành công ghi ngày và lý do vào lịch sử.

`GET /auth/my-organizations` nhận `page` từ 1 đến 100.000 và `pageSize` từ 1 đến 100, mặc định lần lượt là 1 và 10. API truy vấn theo người dùng của phiên đăng nhập. Phản hồi gồm `data` và `meta` với `page`, `pageSize`, `totalItems`, `totalPages`. Đợt `ACTIVE` đứng đầu và `leftAt` trống. Trang vượt số trang trả mảng rỗng.

| Phương thức và đường dẫn dưới `/api/v1` | Công dụng |
| --- | --- |
| `GET /organizations/roles` | Danh sách vai trò tùy chỉnh, quyền có thể cấp theo phạm vi và quyền mặc định. |
| `POST /organizations/roles`, `PUT /organizations/roles/:id` | Tạo và cập nhật tên hoặc danh sách quyền. Phạm vi của vai trò đã tạo được giữ cố định. |
| `DELETE /organizations/roles/:id` | Lưu trữ vai trò đã được gỡ khỏi toàn bộ hồ sơ nhân sự. |
| `GET, PUT /organizations/employee-numbering` | Đọc và lưu tiền tố, cách cấp số, số chữ số, số kế tiếp và tùy chọn hậu tố phòng ban. |
| `GET /organizations/employee-numbering/preview?fullName=...&unitId=...` | Xem mã dự kiến từ tên và phòng ban. Yêu cầu quyền tạo hồ sơ nhân sự. |
| `POST /users`, `PATCH /users/:id` | Gán vai trò tùy chỉnh bằng `accessRoleId`. Phản hồi trả mã nhân viên do hệ thống cấp khi tạo. |
| `DELETE /users/:id/avatar` | Gỡ ảnh đại diện khi có quyền sửa hồ sơ. |
| `GET /reports/tickets` | Lấy phiếu theo quyền báo cáo và phạm vi tổ chức. Kết quả phân trang có `closedAt`, `resolvedAt`, `requesterUnitId`, trạng thái SLA và lịch sử trạng thái để đối soát theo kỳ. |


Danh sách Kho hướng dẫn hỗ trợ `search`, `category_id`, `visibility` (`PUBLIC` hoặc `INTERNAL`), `scope` và `sort_by` (`newest`, `most_viewed`, `most_helpful`). Khi gửi `page`, API trả các trường phân trang trong `meta`. Các tham số cũ `q`, `categoryId` và `before` vẫn dùng được với luồng hiện có.

`GET /live-support/:id/context` trả hồ sơ và các phiếu gần đây của người gửi khi tổng đài viên được xem phiên đang chờ hoặc phiên của mình. `POST /live-support/:id/typing` nhận `{ "active": true }` hoặc `{ "active": false }`. Trạng thái gõ hết hạn sau vài giây và được giữ trong bộ nhớ của tiến trình API.

### Điều phối và vai trò

- `GET /tickets?work=1` trả phiếu đang hoạt động. `deskScope=assigned|queue|requested` lọc phạm vi kỹ thuật viên và `handlingUnitId` lọc phòng ban xử lý cho điều phối hoặc quản trị.
- `GET /tickets/:id/routing-options` trả đơn vị khả dụng và kỹ thuật viên có tải đang mở theo quyền. `PUT /tickets/:id/routing` nhận `version`, `unitId`, `assigneeId` và ghi lịch sử. `PUT /tickets/:id/claim` tự nhận theo phiên đăng nhập. `PUT /tickets/:id/transfer` ghi lý do và chuyển về điều phối hoặc đơn vị đích.
- `POST /live-support/:id/convert` nhận tùy chọn `unitId` và `assigneeId`. Việc tạo phiếu, phân công và đóng hội thoại sử dụng cùng giao dịch.
- Vai trò tùy chỉnh mới gửi `dataScope` cho phiếu, `taskScope` cho nhiệm vụ và mảng `permissions`. Hai trường phạm vi dùng `PERSONAL`, `DEPARTMENT` hoặc `ORGANIZATION`. Khi thiếu `taskScope`, vai trò hiện có dùng phạm vi đã lưu hoặc kế thừa `dataScope`. Vai trò cũ vẫn nhận `baseRole`.
- `GET /organizations/roles` trả bộ quyền mặc định và vai trò tùy chỉnh cho quản trị. `GET /organizations/roles/choices` trả lựa chọn dùng cho form Nhân sự. `PUT /organizations/roles/default/:role` sửa mô tả và bổ sung quyền. `PUT /organizations/roles/default/:role/state` đổi trạng thái, bắt buộc có vai trò thay thế nếu đang có thành viên giữ vai trò.

## Báo cáo, bản sao lưu và mật khẩu

- `GET /reports/filters` trả danh sách phòng ban và kỹ thuật viên của tổ chức, kể cả khi kỳ thống kê chưa có phiếu.
- `GET /reports/summary` nhận `start`, `end` và tùy chọn `dates`, `categoryId`, `departmentId`, `assigneeId`, `compare=1`. Thống kê theo phiếu tạo trong kỳ và dùng giờ Việt Nam. Thời gian xử lý trung bình tính từ lúc tạo đến lúc giải quyết.
- `DELETE /backups/:id` lưu trữ mềm bản sao đã hoàn tất hoặc thất bại. Bản sao đã lưu trữ không còn xuất hiện trong lịch sử hoặc dùng để tải và phục hồi qua API.
- `PATCH /auth/me/password` xác minh mật khẩu hiện tại, từ chối dùng lại mật khẩu đó và yêu cầu mật khẩu mới có ít nhất 8 ký tự, chữ hoa, chữ thường và chữ số.

## Cấu hình SMTP theo tổ chức

Các endpoint trong /api/v1/settings/email yêu cầu ADMIN và xác thực phiên. Hai endpoint kích hoạt tuân theo quyền và phạm vi của luồng Nhân sự và Xác thực.

| Method | Endpoint | Chức năng |
| --- | --- | --- |
| GET, PUT, DELETE | /settings/email | Xem cấu hình đã ẩn mật khẩu, lưu thông số SMTP hoặc bỏ cấu hình. |
| POST | /settings/email/verify | Kiểm tra kết nối đến máy chủ gửi theo cấu hình đang lưu. |
| POST | /settings/email/test | Gửi thử đến địa chỉ email kiểm thử chỉ định. |
| GET, PUT | /settings/email/rules và /settings/email/rules/:event | Xem mẫu và điều khiển trạng thái gửi theo sự kiện. |
| GET | /settings/email/logs?page=1 | Tra cứu nhật ký gửi, gồm người nhận và kết quả. |
| POST | /users/:id/invitation | Cấp lại lời mời kích hoạt theo quyền quản lý nhân sự. |
| POST | /auth/activate | Dùng token hợp lệ một lần để đặt mật khẩu và kích hoạt tài khoản. |
