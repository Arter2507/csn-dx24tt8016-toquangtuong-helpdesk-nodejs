# Tổng quan & Bản đồ Dự án — Trạm Hỗ Trợ (Helpdesk System)

> **Phiên bản** 1.3.0. Tài liệu của đồ án.

---

## 1. Giới thiệu & Mục tiêu Hệ thống

**Trạm Hỗ Trợ** là ứng dụng web quản lý hỗ trợ kỹ thuật, gồm cổng trợ giúp cho người gửi yêu cầu và không gian tác nghiệp cho đội ngũ hỗ trợ. Frontend Angular giao tiếp với API REST Express. Chế độ máy chủ yêu cầu MySQL. Backend dùng `mysql2` và SQL trong lúc chạy, Prisma quản lý schema, migration và seed.

### Bảng tổng quan chức năng hiện tại

| Phân hệ | Người dùng chính | Chức năng đang có trong ứng dụng | Nơi tra cứu trong mã nguồn |
|---|---|---|---|
| Tài khoản và hồ sơ | Tất cả vai trò | Đăng ký, kích hoạt, đăng nhập/đăng xuất, làm mới phiên, khôi phục và đổi mật khẩu, hồ sơ cá nhân và ảnh đại diện. Tài khoản phải được gắn vào tổ chức mới dùng các API thành viên. | `features/auth`, `features/profile`; backend `auth`, `accounts` |
| Ticket | USER, DISPATCHER, TECHNICIAN, ADMIN | Tạo yêu cầu, tìm/lọc và theo dõi, tải tệp, bình luận công khai hoặc nội bộ, ghi nhật ký công việc, bổ sung thông tin, chuyển trạng thái, ghi nhận giải pháp, xác nhận đóng/mở lại, phản hồi, phân loại, ưu tiên, phân công, chuyển tuyến, gộp và lưu trữ. | `features/help-center`, `features/workspace`; backend `tickets` |
| Điều phối và phân công | DISPATCHER, ADMIN, TECHNICIAN | Hàng đợi điều phối, phân người/đơn vị xử lý, tự nhận hoặc chuyển phiếu, xem tình hình khối lượng. Hệ thống định tuyến ticket chưa giao theo hạn, phạm vi đơn vị, chuyên môn và tải kỹ thuật viên. | `features/tasks/dispatch-board`, `features/overview/dispatcher-home`; backend `tickets` |
| Tổ chức, nhân sự và quyền | ADMIN; thành viên xem theo quyền | Quản lý thành viên, vai trò truy cập, quyền tùy chỉnh, đơn vị tổ chức dạng cây, phạm vi xử lý, mã nhân viên và chuyên môn kỹ thuật viên. Quyền hành động và phạm vi dữ liệu cùng quyết định bản ghi được truy cập. | `features/organization`, `features/directory`; backend `organizations`, `accounts` |
| Danh mục và mã ticket | ADMIN | Quản lý danh mục dịch vụ phân cấp, trạng thái hoạt động, quy tắc đánh số và xem trước mã. Backend cấp mã lúc tạo phiếu. | `features/categories`, `features/settings`; backend `categories`, `tickets/numbering.js` |
| SLA | ADMIN và người xử lý theo quyền | Cấu hình mục tiêu và lịch SLA; theo dõi đồng hồ phản hồi đầu tiên/giải quyết, cảnh báo sắp hạn hoặc quá hạn, tạm dừng/tiếp tục đồng hồ giải quyết theo nguyên nhân hợp lệ. | `features/settings/sla-settings.ts`, `features/workspace/ticket-sla.ts`; backend `sla` |
| Tri thức, hướng dẫn và FAQ | Người dùng tra cứu; nhân viên đóng góp; quản trị duyệt | Tìm kiếm bài, nội dung theo loại và phạm vi hiển thị, bản nháp, gửi duyệt, xuất bản, đề xuất sửa bài đã đăng, ghim FAQ, ghi hoạt động, phản hồi và chia sẻ liên kết bài trong trao đổi ticket. | `features/knowledge`, `features/help-center`; backend `knowledge` |
| Hỗ trợ trực tuyến và kịch bản bot | Người gửi, DISPATCHER, ADMIN | Hội thoại bot theo kịch bản tiếng Việt/Anh, bàn giao hàng chờ, điều phối viên tiếp nhận, nhắn tin, kết thúc, đánh giá, xem transcript và chuyển phiên thành ticket. Có màn quản lý kịch bản bot riêng. | `features/live-support`; backend `live-support` |
| Chat nội bộ | Nhân sự hỗ trợ đủ quyền | Tra cứu đồng nghiệp và đơn vị, trao đổi trực tiếp hoặc theo đơn vị, gửi tệp và lưu vị trí đã đọc. | `features/notifications/team-chat.*`; backend `organizations/team-chat.routes.js` |
| Thông báo và email | Thành viên, dịch vụ email | Hộp thư thông báo, cập nhật để giao diện làm mới, cảnh báo SLA/phân công, email trạng thái ticket và nhận email đầu vào để tạo ticket. | `features/notifications`; backend `notifications`, `notifications/incoming-mail.js` |
| Nhiệm vụ | Nhân sự có quyền task | Tạo và cập nhật nhiệm vụ, giao người phụ trách, hạn ngày, mức ưu tiên, checklist, liên kết ticket và nhắc việc cá nhân theo phạm vi. | `features/tasks`; backend `tasks` |
| Dashboard và báo cáo | Dashboard thay đổi theo vai trò; ADMIN có báo cáo | Tổng quan theo vai trò, hàng đợi điều phối, khối lượng kỹ thuật viên, lọc và thống kê ticket theo thời gian, danh mục, đơn vị người gửi, kỹ thuật viên và SLA; xuất bảng tính ở giao diện báo cáo. | `features/overview`; backend `tickets/reports.routes.js`, `tickets/actions.js` |
| Sao lưu và phục hồi | ADMIN | Tạo bản sao lưu, xem/tải/xóa bản lưu, cấu hình lịch và khôi phục dữ liệu có xác nhận. Giao diện kiểm tra lịch tự động khi phiên admin hoạt động. | `features/backups`; backend `backups` |
| Vận hành hệ thống | Quản trị triển khai | Cấu hình Docker phát triển/production, reverse proxy Caddy, volume dữ liệu, bảo trì ghi và tác vụ nền định kỳ. | `docker/`; backend `server.js`, `backups/maintenance.js` |

### Vai trò chính

| Vai trò | Trách nhiệm theo ứng dụng |
|---|---|
| USER | Tạo và theo dõi yêu cầu của mình, trao đổi/bổ sung thông tin, xác nhận kết quả, gửi phản hồi và tra cứu hướng dẫn. |
| TECHNICIAN | Nhận hoặc xử lý ticket trong phạm vi và khi được giao, cập nhật tiến độ, yêu cầu bổ sung, ghi worklog và đề xuất nội dung tri thức. |
| DISPATCHER | Theo dõi hàng đợi, phân loại và định tuyến yêu cầu, phối hợp đội xử lý, nhận hội thoại trực tuyến và chuyển hội thoại thành ticket. |
| ADMIN | Quản lý nhân sự, đơn vị, quyền, danh mục, SLA, nội dung tri thức, báo cáo và sao lưu trong tổ chức. |

Vai trò gốc có thể được mở rộng hoặc thay bằng vai trò truy cập tùy chỉnh theo cấu hình. Vì vậy bảng trên chỉ tóm tắt mục đích thường gặp; API kiểm tra quyền cụ thể và phạm vi dữ liệu của từng tài khoản.

### Luồng nghiệp vụ cốt lõi

Người gửi tạo ticket → backend xác thực thành viên, kiểm tra danh mục/tệp, cấp mã, ước lượng ưu tiên và tính SLA → điều phối hoặc bộ định tuyến chọn đơn vị/người xử lý → kỹ thuật viên trao đổi, cập nhật trạng thái và ghi kết quả → người gửi xác nhận đóng hoặc mở lại → hệ thống ghi lịch sử, thông báo và số liệu báo cáo. Ticket có version để phát hiện cập nhật đồng thời. Live support và task là các phân hệ liên quan, có dữ liệu và vòng đời riêng.

> **Chế độ chạy:** Máy chủ được cấu hình chạy MySQL. Nhánh `demo` trong backend chỉ được chấp nhận khi `NODE_ENV=test`, phục vụ kiểm thử, không phải chế độ dữ liệu demo cho máy chủ đang vận hành.

---

## 2. Sơ đồ Cây Thư mục Dự án (`local/`)

```text
local/
├── .ai/                              # Quy tắc làm việc & chuẩn mã nguồn cho AI Agent
│   └── rules/
│       ├── working-rules.md          # Quy tắc phạm vi local/, nhánh Git, đồng bộ repo
│       └── source-code.md            # Quy ước kiến trúc Backend/Frontend & bảo mật
├── docker/                           # Cấu hình Docker Compose cho Dev & Production
│   ├── compose.yaml                  # Stack Dev (MySQL 8.4 + Express watch + Angular dev + watch)
│   ├── compose.prod.yaml             # Stack Prod (MySQL 8.4 + Express + Caddy HTTPS reverse proxy)
│   ├── backend.Dockerfile            # Image Node.js cho Express API & Prisma
│   ├── frontend.Dockerfile           # Multi-stage Dockerfile (dev server / Caddy static)
│   ├── Caddyfile                     # Reverse proxy /api/* và SPA fallback + nén (trừ SSE)
│   ├── .env.example / .env.production.example
│   ├── README.md                     # Hướng dẫn chạy Docker Dev
│   └── production.md                 # Hướng dẫn triển khai Production HTTPS
├── docs/                             # Bộ tài liệu kỹ thuật chuẩn (tài liệu hiện tại)
│   ├── overview/                     # Tổng quan, bản đồ dự án, tech stack
│   ├── specs/                        # Đặc tả chức năng (SRS) & luồng người dùng (User Flows)
│   ├── system-design/                # Kiến trúc hệ thống, thiết kế CSDL & đặc tả API
│   └── guidelines/                   # Quy chuẩn mã nguồn & ma trận phân quyền RBAC
├── documents/                        # Tài liệu đồ án, bản thảo kế hoạch & thiết kế UI gốc
│   ├── diagrams/                     # Sơ đồ Use-case, Activity (.drawio, .png)
│   ├── markdown/                     # Các bản kế hoạch kỹ thuật (IAM/RBAC, SLA, Đa kênh, API/DB demo)
│   ├── Phase-1-Design-UI/            # Design System, UX/UI Kit & quy định linh vật Mèo
│   ├── docx/, pdf/, xlsx/            # Biểu mẫu báo cáo, rubric, kế hoạch đề tài
├── output/playwright/                # Bộ kiểm thử E2E Playwright & log chạy thử
├── progress-report/                  # Báo cáo tiến độ theo mốc ngày
├── setup/
│   └── docker.mjs                    # Script điều phối `pnpm dev`, `build`, `check`, `stop`
├── src/
│   ├── README.md                     # Hướng dẫn kỹ thuật & kiểm thử chi tiết
│   ├── backend/                      # Express 5 REST API (ESM)
│   │   ├── prisma/                   # schema.prisma, seed.js và migrations/
│   │   ├── scripts/                  # check-syntax, clean-cache, docker-init-db, import-faq...
│   │   ├── sql/                      # SQL thuần tham chiếu (tram-ho-tro-schema.sql, sample-data...)
│   │   ├── test/                     # Unit & Integration test (`node --test`)
│   │   └── src/
│   │       ├── app.js                # Khai báo middleware toàn cục & mount tất cả routes `/api/v1`
│   │       ├── server.js             # Khởi động HTTP server & background jobs (SLA, Mail)
│   │       ├── configs/env.js        # Đọc và chuẩn hóa biến môi trường
│   │       ├── database/pool.js      # Kết nối MySQL2 Pool
│   │       ├── middlewares/          # error.js (AppError -> JSON), validate.js (Zod)
│   │       ├── shared/               # errors.js, async-resource.routes.js, archive.js, batch-state.js
│   │       └── modules/              # Các module nghiệp vụ tách biệt
│   │           ├── accounts/         # Hồ sơ cá nhân (profile.routes.js) & danh bạ/chuyên môn (accounts.routes.js)
│   │           ├── auth/             # Đăng ký, kích hoạt, đăng nhập JWT/Cookie, refresh rotation
│   │           ├── backups/          # Tạo ZIP, tải về, lịch tự động, khôi phục & maintenance lock
│   │           ├── categories/       # Danh mục dịch vụ cha-con (Route -> Controller -> Service -> Repo)
│   │           ├── knowledge/        # Cơ sở tri thức (PUBLIC/INTERNAL, Fulltext search)
│   │           ├── notifications/    # SSE stream, Inbox, SLA warnings job, Outgoing & Inbound mail
│   │           ├── organizations/    # Tổ chức, nhân sự, cây đơn vị, phân quyền RBAC, token kích hoạt
│   │           ├── sla/              # Chính sách SLA, lịch làm việc tuần/ngày lễ, tính hạn UTC+7
│   │           ├── tasks/            # Nhiệm vụ nhóm (TODO/DOING/DONE, optimistic lock)
│   │           ├── tickets/          # Yêu cầu hỗ trợ, state machine, comment/chat, đính kèm, đánh số, batch
│   │           └── users/            # Dữ liệu/schema người dùng cho chế độ demo
│   └── frontend/                     # Angular 22 Standalone SPA (Signals + Vite + Vitest)
│       ├── public/                   # Fonts (Chivo), favicon & bộ minh họa mascot Trạm Hỗ Trợ
│       └── src/app/
│           ├── app.config.ts         # Router, HttpClient + interceptor renewSession, I18n
│           ├── app.routes.ts         # Định tuyến bảo vệ bằng `requireSession` & role `data.access`
│           ├── core/                 # auth/session.ts, http/ (api-response, network-progress), i18n/, preferences/
│           ├── layout/               # Khung giao diện chính (shell.ts / shell.html)
│           ├── shared/               # data/ (workspace.service, iam, types, labels), date/, ui/ (loading, row-menu, batch)
│           └── features/             # Các phân hệ màn hình theo tính năng
│               ├── auth/             # Login & Onboarding (register, activate, pending-assignment)
│               ├── backups/          # Quản lý sao lưu, khôi phục & lịch tự động
│               ├── categories/       # Quản lý loại phiếu & danh mục dịch vụ
│               ├── directory/        # Danh mục chung (nhân sự + loại phiếu)
│               ├── knowledge/        # Cổng tra cứu KB & KnowledgeLinks (gợi ý / picker)
│               ├── notifications/    # Chuông thông báo SSE & trang Hộp thư thông báo
│               ├── organization/     # Cơ cấu tổ chức (cây đơn vị, sơ đồ liên kết) & Nhân sự
│               ├── overview/         # Dashboard Admin, RoleDashboard (Tech/User), Reports
│               ├── profile/          # Hồ sơ cá nhân, đổi mật khẩu, ảnh đại diện
│               ├── settings/         # Cài đặt chung, Quy tắc đánh số phiếu, Cài đặt SLA
│               ├── tasks/            # Nhiệm vụ nhóm (Điều phối, Kanban, Lịch, Danh sách, liên kết phiếu)
│               └── workspace/        # Quản lý Ticket, QuickTicket modal, BulkActions, Live Chat
└── package.json                      # Workspace scripts (`pnpm dev`, `build`, `check`, `stop`)
```

---

## 3. Vai trò Từng Module Chính

| Module / Thư mục | Trách nhiệm chính |
| :--- | :--- |
| **`auth`** | Xác thực stateless/stateful kết hợp: Access JWT (`15m`) + Refresh Token (`64 hex` băm SHA-256 lưu bảng `auth_sessions` với cơ chế rotate), cookie `HttpOnly` + `SameSite=Strict`, kiểm tra `Origin` chống CSRF, giới hạn tần suất (`checkRate`), tự đăng ký (`UNASSIGNED`) và kích hoạt tài khoản. |
| **`organizations`** | Quản lý thông tin tổ chức (`organizations`), cây đơn vị trực thuộc (`organization_units` hỗ trợ phát hiện chu trình và xóa mềm), quản lý nhân sự (`organization_members`), cấp lại liên kết kích hoạt, khóa/mở khóa hàng loạt và tập trung hàm phân quyền (`isAdmin`, `isTechnician`, `canManage`). |
| **`accounts`** | API hồ sơ cá nhân (`/api/v1/profile`) lưu JSON chi tiết + ảnh đại diện BLOB (`user_profiles`), danh bạ thu gọn cho người dùng/kỹ thuật viên (`/api/v1/directory`) và gán chuyên môn kỹ thuật viên (`technician_categories`). |
| **`categories`** | Quản lý danh mục dịch vụ phân cấp cha–con (`categories.parent_id`), hỗ trợ bật/tắt hàng loạt (`batch-state`) mà không làm đứt liên kết phiếu cũ. |
| **`tickets`** | Trung tâm xử lý yêu cầu: CRUD phiếu, đính kèm tệp (`multer` + kiểm tra magic bytes), cấp mã phiếu tuần tự có khóa (`ticket_number_rules`), tự động ước lượng độ ưu tiên (`priority-rules.json`), máy trạng thái (`NEW` → `IN_PROGRESS` ↔ `PENDING_CUSTOMER` → `RESOLVED` → `CLOSED`), trao đổi/chat khóa sau 24h, thao tác hàng loạt (đổi người phụ trách, gộp phiếu) và xóa mềm (`archived_at`). |
| **`sla`** | Cấu hình lịch làm việc tuần (`week`), ngày nghỉ lễ (`holidays`) và mục tiêu phản hồi/xử lý theo cặp `(customerTier, priority)`. Tính hạn SLA bằng phút làm việc thực tế theo múi giờ Việt Nam (`UTC+7`) và lưu kết quả bằng `UTC`. |
| **`knowledge`** | Kho bài viết hướng dẫn (`PUBLIC` cho cổng Self-Service, `INTERNAL` cho nội bộ nhân viên). Hỗ trợ tìm kiếm MySQL Fulltext kết hợp `LOCATE`, phân trang keyset (`before`) và chặn chèn link bài viết `INTERNAL` vào bình luận công khai. |
| **`notifications`** | Kênh thông báo đa luồng: SSE (`/api/v1/notifications/stream`) đẩy sự kiện làm mới hộp thư, tác vụ nền quét cảnh báo sắp đến hạn SLA (`warnUpcomingSla` mỗi 15s), hàng đợi gửi email trạng thái (`deliverStatusMail` qua `nodemailer`) và nhận email tạo phiếu (`POST /api/v1/mail/inbound` qua `mailparser`). |
| **`tasks`** | Quản lý công việc nội bộ của đội ngũ kỹ thuật/quản trị (`TODO`, `DOING`, `DONE`) với khóa lạc quan (`version`) và phân quyền sửa theo người tạo/người phụ trách/Admin. |
| **`backups`** | Tạo bản sao lưu `.zip` (`yazl`) chứa JSON toàn bộ dữ liệu nghiệp vụ + tệp đính kèm vật lý, lập lịch tự động từ phiên Admin, tải về và khôi phục an toàn (tạo bản dự phòng trước khi ghi đè và bật khóa ghi tạm thời qua `maintenance.js`). |

---

## 4. Luồng Dữ liệu Tổng thể (High-level Data Flow)

```mermaid
flowchart LR
    U["Trình duyệt / Angular 22 SPA"] -->|"HTTPS / Proxy\nCookies + JSON / Multipart"| API["Express 5 API (/api/v1)"]
    EXT["Mail Relay / Inbound"] -->|"POST /api/v1/mail/inbound\nBearer Token + RFC822"| API

    subgraph Middleware ["Tầng Bảo vệ & Tiền xử lý"]
        M1["Request ID & Maintenance Guard"]
        M2["Same-Origin CSRF Check"]
        M3["JWT Cookie + Session Verification"]
        M4["RBAC Guard (Member/Admin)"]
        M5["Zod Schema Validation"]
        M1 --> M2 --> M3 --> M4 --> M5
    end

    API --> Middleware
    Middleware --> MOD["Modules Nghiệp vụ\n(Tickets, IAM, SLA, KB, Tasks, Backups)"]

    MOD -->|"mysql2 Pool (Transactions & Locks)"| DB[("MySQL 8.4\n20 Bảng dữ liệu")]
    MOD -->|"Lưu tệp đính kèm & ZIP"| FS["Volumes Lưu trữ\n(UPLOAD_DIR / BACKUP_DIR)"]

    subgraph BG ["Tác vụ nền & Thời gian thực (15s interval)"]
        J1["warnUpcomingSla"]
        J2["deliverStatusMail"]
    end

    BG <-->|"SKIP LOCKED / Queue"| DB
    J2 -->|"SMTP"| MAIL["SMTP Server"]
    MOD -->|"EventEmitter"| SSE["SSE Stream (/notifications/stream)"]
    SSE -->|"event: inbox"| U
```
