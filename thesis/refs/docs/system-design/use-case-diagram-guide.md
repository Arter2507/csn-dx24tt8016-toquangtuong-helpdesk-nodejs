# Chỉ dẫn thiết kế Use Case Diagram tổng quát (Đối chiếu hệ thống thực tế)

[Chỉ mục](../README.md) · [Sitemap hiện hành](../overview/sitemap.md) · [Tài khoản demo](../../../../README.md#demo)

Tài liệu này hướng dẫn thiết kế **Sơ đồ Use Case tổng quát (System-level Use Case Diagram)** cho hệ thống **Trạm Hỗ Trợ (Helpdesk Support Station)**, đảm bảo mọi tác nhân, ranh giới phân hệ và ca sử dụng đều bám sát logic đang vận hành trong mã nguồn `src/backend` và `src/frontend`.

---

## 1. Ranh giới hệ thống và cấu trúc phân vùng (System Boundary)

Khi vẽ Use Case Diagram tổng quát, đặt toàn bộ các Use Case vào trong khung chữ nhật **Hệ thống Trạm Hỗ Trợ (Helpdesk Support Station System)** và chia thành **4 vùng chức năng** (có thể vẽ bằng Package hoặc vùng nét đứt) phản ánh đúng kiến trúc thực tế:

1. **Khối Định danh & Tài khoản (Auth & Account)** — dùng chung cho toàn hệ thống:
   * Frontend: `src/frontend/src/app/core/auth/session.ts`, `features/auth/*`, `features/profile/*`
   * Backend: `src/backend/src/modules/auth/auth.routes.js`, `modules/accounts/profile.routes.js`, `modules/organizations/permissions.js`
2. **Cổng trợ giúp (Help Center — Không gian người dùng cuối)** (`portal: 'help'`):
   * Tuyến đường: `/` và `/help-center/...` (`src/frontend/src/app/app.routes.ts`)
3. **Cổng quản lý (Management Portal)** (`portal: 'management'`):
   * Tuyến đường: `/admin-management/...` (`src/frontend/src/app/app.routes.ts`)
4. **Tiến trình tự động nội bộ (Internal Background Jobs)**:
   * Vận hành bởi bộ đếm nội bộ `setInterval(..., 15000)` trong `src/backend/src/server.js`.

> **Lưu ý quan trọng về Guest & Help Center:**
> Trong mã nguồn hiện tại, toàn bộ `helpRoutes` (kể cả trang chủ `/`, `/help-center/faq`, `/help-center/guides`, `/help-center/knowledge`) đều gắn guard `requireSession` (`app.routes.ts`), và backend `knowledgeRoutes` áp dụng `requireAccount`, `requireMember`, `requirePermission('knowledge:list')` (`modules/knowledge/routes.js`). Vì vậy, **Khách chưa đăng nhập (Guest) KHÔNG truy cập được Cổng trợ giúp**; Guest chỉ nối với các Use Case công khai trong khối **Định danh & Tài khoản**.

---

## 2. Danh sách Tác nhân (Actors) và quan hệ kế thừa

### 2.1. Tác nhân con người (Human Actors)

| Tác nhân | Ký hiệu / Vai trò trong code | Không gian làm việc chính | Ghi chú quan hệ trên sơ đồ |
| :--- | :--- | :--- | :--- |
| **Khách chưa đăng nhập (Guest)** | Chưa có phiên đăng nhập (`account === null`) | Chỉ màn hình Auth công khai | Nối vào: Đăng nhập, Đăng ký, Kích hoạt tài khoản, Quên/Đặt lại mật khẩu. |
| **Người dùng (User)** | `role = 'USER'` | **Cổng trợ giúp** | Có nhóm quyền `common` + `knowledge:list`. Bị chặn truy cập `/admin-management` (trừ khi gán `accessRoleId` tùy chỉnh). |
| **Chuyên viên hỗ trợ kỹ thuật (Technician)** | `role = 'TECHNICIAN'` | **Cổng quản lý** | Có thể chuyển sang **Cổng trợ giúp** để *Tự tạo phiếu hỗ trợ* cá nhân (`ticket:create`). |
| **Điều phối viên (Dispatcher)** | `role = 'DISPATCHER'` | **Cổng quản lý** | Có thể chuyển sang **Cổng trợ giúp** để *Tự tạo phiếu hỗ trợ* cá nhân (`ticket:create`). |
| **Quản trị viên (Admin)** | `role = 'ADMIN'` | **Cổng quản lý** | Toàn quyền cấu hình, quản trị tổ chức, sao lưu, giám sát; cũng có quyền *Tự tạo phiếu hỗ trợ* tại Cổng trợ giúp. |

> **Mẹo rút gọn trên sơ đồ tổng quát:**
> Có thể tạo tác nhân cha trừu tượng **Tài khoản đã xác thực (Authenticated User)** cho `User`, `Technician`, `Dispatcher`, `Admin` cùng kế thừa (Generalization mũi tên tam giác rỗng). Khi đó, các Use Case dùng chung (Quản lý hồ sơ cá nhân, Chọn tổ chức, Xem thông báo, Cài đặt giao diện/ngôn ngữ, Đăng xuất, Tự tạo phiếu hỗ trợ) chỉ cần nối một lần từ tác nhân cha này để sơ đồ không bị rối dây.
> Ngoài ra, hệ thống có cơ chế **Vai trò truy cập tùy chỉnh (`accessRoleId` + `dataScope`: `PERSONAL` / `DEPARTMENT` / `ORGANIZATION`)**, nên trong đặc tả có thể ghi chú quyền theo capability thay vì chỉ 4 role cứng.

### 2.2. Tác nhân ngoài & Bộ kích hoạt thời gian (Secondary / System Actors)

| Tác nhân | Stereotype | Vị trí trên sơ đồ | Vai trò thực tế |
| :--- | :--- | :--- | :--- |
| **Hệ thống Email bên ngoài (External Email Server)** | `<<External System>>` | **Ngoài** biên hệ thống | Nhận email thông báo đi qua SMTP (`smtp.js`, `outgoing-mail.js`, `mail-rules.js`) và đẩy email đến qua webhook `POST /api/v1/mail/inbound` (`incoming-mail.js`). |
| **Bộ đếm thời gian nội bộ (Internal Timer - 15s)** | `<<Timer>>` (tùy chọn) | **Trong** biên hệ thống (hoặc chú thích cạnh khối Background Jobs) | Không phải dịch vụ cron bên ngoài; là `setInterval(run, 15000)` trong `server.js` kích hoạt 6 tác vụ nền định kỳ. |

---

## 3. Danh mục Use Case tổng quát theo từng phân hệ

Để sơ đồ tổng quát giữ được mức **tổng quan (High-level)** mà không bị vỡ thành hàng chục hình oval nhỏ lẻ, hãy **gom các thao tác CRUD chi tiết thành các Use Case đại diện** như bảng dưới đây:

### 3.1. Khối Định danh & Tài khoản (Dùng chung)

| Mã | Tên Use Case | Tác nhân | Chi tiết thực tế trong code |
| :--- | :--- | :--- | :--- |
| `UC-AUTH-01` | Đăng nhập & Làm mới phiên | Guest | `/login`, `/api/v1/auth/login`, `/api/v1/auth/refresh`, `/api/v1/auth/logout`. |
| `UC-AUTH-02` | Đăng ký & Kích hoạt tài khoản | Guest | `/register`, `/activate` (`onboarding.ts`). |
| `UC-AUTH-03` | Khôi phục & Đặt lại mật khẩu | Guest | `/forgot-password`, `/reset-password` (`password-recovery.ts`). |
| `UC-AUTH-04` | Đổi mật khẩu bắt buộc & Chờ phân quyền | Tài khoản đã xác thực | `/complete-password-change`, `/pending-assignment` (khi `user.mustChangePassword = true` hoặc `member.status !== 'ACTIVE'` — gồm `PENDING_ACTIVATION`, `INACTIVE`, `LOCKED` — hoặc chưa thuộc tổ chức, trả `ACCESS_PENDING_ASSIGNMENT`). |
| `UC-AUTH-05` | Quản lý hồ sơ cá nhân & Tổ chức | Tài khoản đã xác thực | `/personal-profile`, `/my-organizations`, cập nhật avatar, đổi mật khẩu, cài đặt theme (`/api/v1/profile/theme`). |

### 3.2. Phân hệ Cổng trợ giúp (Help Center)

| Mã | Tên Use Case | Tác nhân | Chi tiết thực tế trong code |
| :--- | :--- | :--- | :--- |
| `UC-HC-01` | Tra cứu Tri thức & Câu hỏi thường gặp (FAQ) | User *(và Staff)* | `/`, `/help-center/guides`, `/help-center/faq`, `/help-center/knowledge`, đánh giá bài viết hữu ích (`helpful`). |
| `UC-HC-02` | Yêu cầu Hỗ trợ trực tuyến (Live Support) | User *(và Staff)* | `/help-center/live-support`, tương tác với Bot theo kịch bản hoặc trò chuyện trực tiếp với nhân sự, xem transcript. |
| `UC-HC-03` | Tạo phiếu hỗ trợ (Tự phục vụ) | User, Technician, Dispatcher, Admin | `/help-center/tickets/new` (`ticket:create`), đính kèm tệp (`attachments.js`), xem trước mã phiếu. |
| `UC-HC-04` | Theo dõi, Bổ sung thông tin & Đóng phiếu | User *(và Staff cho phiếu cá nhân)* | `/help-center/tickets`, `/help-center/tickets/:id/view`, bình luận, bổ sung thông tin (`supplement`), đóng phiếu (`ticket:close`). |
| `UC-HC-05` | Đánh giá mức độ hài lòng (CSAT) | User *(người tạo phiếu)* | `POST /api/v1/tickets/:id/feedback` (`actions.js`, yêu cầu quyền `ticket:close`). |
| `UC-HC-06` | Xem thông báo & Cài đặt cá nhân | Tài khoản đã xác thực | `/help-center/notifications`, `/help-center/settings` (giao diện, ngôn ngữ). |

### 3.3. Phân hệ Cổng quản lý (Management Portal)

| Mã | Tên Use Case | Tác nhân | Chi tiết thực tế trong code |
| :--- | :--- | :--- | :--- |
| `UC-MG-01` | Xem Bảng điều khiển theo vai trò (Dashboard) | Technician, Dispatcher, Admin | `RoleDashboard`, `DispatcherHome`, `AdminDashboard` tại `/admin-management`. |
| `UC-MG-02` | Tiếp nhận & Điều phối hàng đợi Live Support | Dispatcher *(hoặc quyền `chat:queue`)* | `/admin-management/live-support`: nhận phiên (`chat:claim`), trò chuyện, đóng (`chat:close`), lấy bản nháp (`conversion-draft`) và chuyển thành phiếu (`chat:convert`). |
| `UC-MG-03` | Điều phối, Phân công & Đặt ưu tiên phiếu | Dispatcher, Admin | `PUT .../assignee`, `PUT .../priority`, `PUT .../triage`, `POST /api/v1/tickets/batch` (`actions.js`), bảng điều phối (`dispatch-board`). |
| `UC-MG-04` | Xử lý, Chuyển tuyến & Cập nhật phiếu hỗ trợ | Technician *(và Admin/có quyền)* | `ticket:claim`, `ticket:edit`, `ticket:route`, `POST .../transitions`, `PUT .../sla-hold`, bình luận & `@mentions`, thao tác trên `tasks` (Agent Desk). |
| `UC-MG-05` | Quản lý & Lưu trữ phiếu (Classification / Archive) | Admin *(hoặc quyền `ticket:archive`, `category:manage`)* | `PUT .../classification`, `POST /api/v1/tickets/archive`, xem thư mục phiếu (`view=folders`). |
| `UC-MG-06` | Đóng góp & Quản lý Cơ sở tri thức | Technician (đóng góp), Admin (duyệt) | `/admin-management/knowledge`, tạo bài từ phiếu (`from-ticket/:id`), duyệt bài (`knowledge:review`), quản lý loại nội dung (`content-types`) và ngày xuất bản (`published_at`). |
| `UC-MG-07` | Quản lý Kịch bản Bot hỗ trợ | Dispatcher (`write`), Admin (`manage`) | `/admin-management/bot-scenarios` (`scenario:list`, `scenario:write`, `scenario:manage`). |
| `UC-MG-08` | Trao đổi nội bộ (Team Chat) & Thông báo | Technician, Dispatcher, Admin | `/api/v1/team-chat`, `/admin-management/notifications`. |
| `UC-MG-09` | Quản lý Danh mục, Tổ chức & Phân quyền RBAC | Admin *(hoặc quyền phân cấp)* | `/admin-management/categories`, `users` (tra cứu tài khoản `account-lookup`, vòng đời thành viên `/:id/membership`, quản lý trực tiếp `reports_to`), `departments` (đơn vị), `roles` (vai trò truy cập), `employee-numbering` (`directory-numbering.ts` / `settings/employee-numbering.ts`), `organizations`. |
| `UC-MG-10` | Xem & Xuất Báo cáo thống kê | Admin *(hoặc quyền `report:list`)* | `/admin-management/reports` (`reportRoutes`, bộ lọc khoảng ngày nhanh `date-range-preset`). |
| `UC-MG-11` | Cấu hình SLA & Tích hợp Email (SMTP) | Admin *(SLA có thể cấp qua `settings:sla`)* | `/admin-management/settings/sla`, `/admin-management/settings/email` (SMTP, quy tắc thông báo theo sự kiện `email_notification_rules`, nhật ký gửi `email_logs`). |
| `UC-MG-12` | Sao lưu, Khôi phục & Giám sát hệ thống | Admin | `/admin-management/backup` (chế độ bảo trì `guardWrites`, kiểm tra khóa ngoại `restore-foreign-keys.js`, phục hồi toàn hệ thống `setup/disaster-recovery.mjs`), `/admin-management/system-monitor` (SSE `stream` kèm `containerLogs`). |

### 3.4. Khối Tiến trình tự động & Tích hợp Email

| Mã | Tên Use Case | Tác nhân | Chi tiết thực tế trong code |
| :--- | :--- | :--- | :--- |
| `UC-SYS-01` | Tự động phân công phiếu (Auto-assignment) | Internal Timer (15s) | `autoAssignTickets` (`server.js`). |
| `UC-SYS-02` | Kiểm tra & Cảnh báo SLA / Phân công | Internal Timer (15s) | `warnUpcomingSla`, `warnUpcomingAssignment` (`server.js`). |
| `UC-SYS-03` | Tự động kết thúc phiên Live Support quá hạn | Internal Timer (15s) | `expireLiveSupport` (`server.js`). |
| `UC-SYS-04` | Gửi Email thông báo trạng thái & sự kiện | Internal Timer (15s), External Email Server | `deliverStatusMail`, `deliverEventMail` (`server.js`, `smtp.js`). |
| `UC-SYS-05` | Tiếp nhận Email đến tạo/cập nhật phiếu | External Email Server | `POST /api/v1/mail/inbound` (`incoming-mail.js`). |

---

## 4. Quy tắc vẽ quan hệ `<<include>>` và `<<extend>>` chuẩn UML

Để sơ đồ sạch, đúng chuẩn UML và thể hiện được luồng nghiệp vụ đặc trưng của hệ thống:

* **Quan hệ `<<include>>` (Bắt buộc đi kèm):**
  * Các Use Case nghiệp vụ tại Cổng trợ giúp & Cổng quản lý $\xrightarrow{\text{«include»}}$ `Kiểm tra xác thực & Phân quyền (Session & RBAC)` *(có thể ghi chú chung ở biên phân hệ để tránh nối quá nhiều mũi tên)*.
  * `Tiếp nhận & Điều phối Live Support` $\xrightarrow{\text{«extend»}}$ *(hoặc `«include»` khi chuyển đổi)* `Tạo phiếu hỗ trợ` (`chat:convert`).
  * `Gửi Email thông báo` $\xrightarrow{\text{«include»}}$ `Kết nối SMTP Server ngoài` (nối tới External Email Server).
* **Quan hệ `<<extend>>` (Mở rộng có điều kiện):**
  * `Đăng nhập` $\xleftarrow{\text{«extend»}}$ `Đổi mật khẩu bắt buộc` (nếu `user.mustChangePassword = true`).
  * `Đăng nhập` $\xleftarrow{\text{«extend»}}$ `Chờ phân quyền tổ chức` (nếu `member.status !== 'ACTIVE'` — gồm `PENDING_ACTIVATION`, `INACTIVE`, `LOCKED` — hoặc `!organizationId`).
  * `Tạo phiếu hỗ trợ` $\xleftarrow{\text{«extend»}}$ `Đính kèm tệp`.
  * `Theo dõi & Đóng phiếu` $\xleftarrow{\text{«extend»}}$ `Đánh giá hài lòng (CSAT)` (sau khi đóng/hoàn tất phiếu).
  * `Xử lý & Cập nhật phiếu` $\xleftarrow{\text{«extend»}}$ `Tạm dừng SLA (SLA Hold)` hoặc `Tạo bài viết tri thức từ phiếu`.

---

## 5. Mã nguồn tham khảo dựng nhanh (PlantUML)

Bạn có thể dán đoạn PlantUML dưới đây vào trình render PlantUML (hoặc dùng làm khung tham chiếu để vẽ lại trên Draw.io) để có ngay sơ đồ Use Case tổng quát đúng với hệ thống hiện tại:

```plantuml
@startuml
left to right direction
skinparam packageStyle rectangle

actor "Khách chưa đăng nhập\n(Guest)" as Guest
actor "Tài khoản đã xác thực\n(Authenticated User)" as AuthUser
actor "Người dùng\n(User)" as User
actor "Chuyên viên kỹ thuật\n(Technician)" as Tech
actor "Điều phối viên\n(Dispatcher)" as Dispatcher
actor "Quản trị viên\n(Admin)" as Admin
actor "Hệ thống Email ngoài\n(External Email Server)" as MailServer <<External System>>

User -|> AuthUser
Tech -|> AuthUser
Dispatcher -|> AuthUser
Admin -|> AuthUser

rectangle "HỆ THỐNG TRẠM HỖ TRỢ (Helpdesk Support Station)" {

  package "Định danh & Tài khoản (Dùng chung)" {
    usecase "Đăng nhập & Làm mới phiên" as UC_Login
    usecase "Đăng ký & Kích hoạt tài khoản" as UC_Reg
    usecase "Khôi phục & Đặt lại mật khẩu" as UC_Reset
    usecase "Đổi mật khẩu bắt buộc /\nChờ phân quyền" as UC_Onboarding
    usecase "Quản lý hồ sơ & Tổ chức" as UC_Profile
  }

  package "Cổng trợ giúp (Help Center)" {
    usecase "Tra cứu Tri thức & FAQ" as UC_KB_Read
    usecase "Hỗ trợ trực tuyến\n(Live Support)" as UC_Live_User
    usecase "Tạo phiếu hỗ trợ" as UC_Ticket_Create
    usecase "Theo dõi, Bổ sung &\nĐóng phiếu hỗ trợ" as UC_Ticket_Track
    usecase "Đánh giá hài lòng (CSAT)" as UC_CSAT
    usecase "Xem thông báo & Cài đặt" as UC_User_Notif
  }

  package "Cổng quản lý (Management Portal)" {
    usecase "Xem Dashboard theo vai trò" as UC_Dash
    usecase "Tiếp nhận & Điều phối\nLive Support" as UC_Live_Queue
    usecase "Điều phối, Phân công &\nĐặt ưu tiên phiếu" as UC_Dispatch
    usecase "Xử lý, Chuyển tuyến &\nCập nhật phiếu (Tasks)" as UC_Tech_Work
    usecase "Phân loại & Lưu trữ phiếu" as UC_Archive
    usecase "Đóng góp & Duyệt Tri thức" as UC_KB_Manage
    usecase "Quản lý Kịch bản Bot" as UC_Bot
    usecase "Team Chat nội bộ" as UC_TeamChat
    usecase "Quản lý Danh mục, Tổ chức &\nPhân quyền RBAC" as UC_Org_RBAC
    usecase "Xem & Xuất Báo cáo" as UC_Reports
    usecase "Cấu hình SLA & Email (SMTP)" as UC_Config
    usecase "Sao lưu, Khôi phục &\nGiám sát hệ thống" as UC_SysAdmin
  }

  package "Tiến trình tự động nội bộ (Timer 15s)" {
    usecase "Tự động phân công phiếu" as UC_AutoAssign
    usecase "Cảnh báo SLA & Phân công" as UC_SlaWarn
    usecase "Đóng phiên Live Support quá hạn" as UC_ExpireChat
    usecase "Gửi Email thông báo định kỳ" as UC_MailOut
    usecase "Tiếp nhận Email đến\n(Inbound Mail)" as UC_MailIn
  }
}

' Guest chỉ vào khối Auth công khai
Guest --> UC_Login
Guest --> UC_Reg
Guest --> UC_Reset
UC_Onboarding .> UC_Login : <<extend>>

' Dùng chung cho mọi tài khoản đã đăng nhập
AuthUser --> UC_Profile
AuthUser --> UC_User_Notif
AuthUser --> UC_Ticket_Create : "Tự tạo phiếu"

' User
User --> UC_KB_Read
User --> UC_Live_User
User --> UC_Ticket_Track
UC_CSAT .> UC_Ticket_Track : <<extend>>

' Nhân sự tại Management Portal
Tech --> UC_Dash
Tech --> UC_Tech_Work
Tech --> UC_KB_Manage
Tech --> UC_TeamChat

Dispatcher --> UC_Dash
Dispatcher --> UC_Live_Queue
Dispatcher --> UC_Dispatch
Dispatcher --> UC_Bot
Dispatcher --> UC_TeamChat
UC_Live_Queue .> UC_Ticket_Create : <<include>>\n(khi convert)

Admin --> UC_Dash
Admin --> UC_Dispatch
Admin --> UC_Archive
Admin --> UC_KB_Manage
Admin --> UC_Bot
Admin --> UC_TeamChat
Admin --> UC_Org_RBAC
Admin --> UC_Reports
Admin --> UC_Config
Admin --> UC_SysAdmin

' Hệ thống ngoài
UC_MailOut --> MailServer
MailServer --> UC_MailIn
UC_MailIn .> UC_Ticket_Create : <<include>>
@enduml
```

---

## 6. Đối chiếu thực thể `schema.prisma` phục vụ vẽ sơ đồ (ERD / Sequence / Activity)

Khi vẽ các sơ đồ chi tiết từ Use Case (như Class/ERD, Sequence hoặc Activity), đối chiếu trực tiếp tên bảng và enum trong `src/backend/prisma/schema.prisma`:

| Nhóm Use Case | Bảng / Model chính trong `schema.prisma` | Enum / Trạng thái liên quan trong `schema.prisma` |
| :--- | :--- | :--- |
| **Định danh, Phiên & Vòng đời thành viên** | `users`, `auth_sessions`, `user_profiles`, `organizations`, `organization_units`, `organization_members`, `organization_membership_periods`, `access_roles`, `default_access_roles` | `TempPasswordReason` (`ACTIVATION`, `RECOVERY`), `MemberRole` (`ADMIN`, `DISPATCHER`, `TECHNICIAN`, `USER`), `MembershipStatus` (`ACTIVE`, `PENDING_ACTIVATION`, `INACTIVE`, `LOCKED`), `MembershipEndStatus` (`INACTIVE`, `LOCKED`), `EmploymentStatus` (`EMPLOYED`, `PROBATION`, `LEFT`), `AccessDataScope` (`PERSONAL`, `DEPARTMENT`, `ORGANIZATION`), `CustomerTier` (`STANDARD`, `PRIORITY`) |
| **Phiếu hỗ trợ, SLA & Báo cáo** | `tickets`, `ticket_number_rules`, `ticket_comments`, `ticket_attachments`, `ticket_events`, `categories`, `technician_categories`, `sla_settings` | `TicketCommentKind` (`COMMENT`, `WORKLOG`, `RESOLUTION`); trạng thái phiếu (`NEW`, `IN_PROGRESS`, `PENDING_CUSTOMER`, `RESOLVED`, `CLOSED`) |
| **Nhiệm vụ & Liên kết phiếu** | `task_items`, `task_ticket_links` | `TaskPriority` (`LOW`, `MEDIUM`, `HIGH`, `URGENT`); trạng thái task (`TODO`, `DOING`, `DONE`) |
| **Tri thức & FAQ** | `knowledge_articles`, `knowledge_article_activity`, `knowledge_article_feedback`, `content_types` | `ContentBaseType` (`GUIDE`, `PROCEDURE`, `ANNOUNCEMENT`), `KnowledgeContentType` (`FAQ`, `GUIDE`, `PROCEDURE`, `ANNOUNCEMENT`), `KnowledgeStatus` (`DRAFT`, `PENDING_REVIEW`, `PUBLISHED`), `KnowledgeVisibility` (`PUBLIC`, `INTERNAL`), `FaqPriority` (`LOW`, `MEDIUM`, `HIGH`, `URGENT`) |
| **Hỗ trợ trực tuyến & Bot** | `live_support_sessions`, `live_support_messages`, `bot_scenarios` | `LiveSupportLanguage` (`vi`, `en`), `LiveSupportState` (`BOT`, `WAITING`, `HUMAN`, `CLOSED`, `WAITING_AGENT`), `LiveSupportCloseReason` (`REQUESTER`, `IDLE`, `DISPATCHER`, `CONVERTED`, `BOT_RESOLVED`), `LiveSupportSender` (`REQUESTER`, `DISPATCHER`, `BOT`, `SYSTEM`), `BotScenarioState` (`ACTIVE`, `DISABLED`, `PROPOSED`, `ARCHIVED`) |
| **Chat nội bộ & Thông báo** | `team_messages`, `team_chat_reads`, `notifications` | `TeamChatKind` (`direct`, `unit`) |
| **Email SMTP & Hàng đợi thư** | `smtp_settings`, `email_notification_rules`, `email_logs`, `email_outbox`, `ticket_status_mail`, `inbound_ticket_mail` | `SmtpSecurity` (`NONE`, `TLS`, `STARTTLS`), `EmailDelivery` (`SENT`, `FAILED`) |

---

## 7. Checklist kiểm tra trước khi chốt sơ đồ

- [ ] **Guest** chỉ nối với các Use Case trong khối **Định danh & Tài khoản** (không nối thẳng vào Cổng trợ giúp khi code vẫn giữ `requireSession`).
- [ ] **Tự tạo phiếu hỗ trợ** ở Cổng trợ giúp cho phép cả `User`, `Technician`, `Dispatcher` và `Admin` thực hiện (thể hiện qua tác nhân cha hoặc nối từ các nhân sự có quyền `ticket:create`).
- [ ] **Tiến trình tự động (Background Jobs / Timer 15s)** nằm **bên trong** ranh giới hệ thống (không vẽ như một external actor độc lập).
- [ ] **Hệ thống Email bên ngoài** nằm **ngoài** ranh giới hệ thống với stereotype `<<External System>>`, nối hai chiều qua *Gửi email thông báo (SMTP)* và *Tiếp nhận email đến (`/api/v1/mail/inbound`)*.
- [ ] Các Use Case đặc thù của phiên bản hiện tại không bị bỏ sót: **CSAT (`feedback`)**, **SLA Hold (`sla-hold`)**, **Chuyển Live Support thành Ticket**, **Bot Scenarios**, **Vai trò tùy chỉnh RBAC (`access-roles`)**, **Team Chat**, **Backup/Maintenance Mode**, và **System Monitor**.
