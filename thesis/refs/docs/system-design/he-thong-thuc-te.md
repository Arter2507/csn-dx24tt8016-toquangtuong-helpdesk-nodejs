# Trạm Hỗ Trợ — đặc tả hệ thống theo mã nguồn ngày 12/12/2026

[Chỉ mục](../README.md) · [Sitemap hiện hành](../overview/sitemap.md) · [Tài khoản demo](../../../../README.md#demo)

**Phạm vi và thời điểm.** Tài liệu đối chiếu trạng thái mã nguồn ngày 12/12/2026. Nội dung mô tả hành vi được triển khai trong backend, frontend, Prisma schema và migrations; không hàm ý mọi môi trường đã áp dụng cùng phiên bản schema. API được thống kê từ các router Express; cấu trúc dữ liệu dựa trên Prisma schema và migrations.

**Tổng quan hiện tại.** Hệ thống có hai giao diện Angular là cổng trợ giúp và Cổng quản lý. Backend Express phục vụ API cho ticket, điều phối, IAM/tổ chức, vòng đời thành viên, danh mục, SLA, tri thức, live support, chat nội bộ, task, thông báo/email SMTP, giám sát hệ thống (`system-monitor`), báo cáo và sao lưu/phục hồi. MySQL là nguồn dữ liệu vận hành; Node.js còn chạy các job định kỳ phục vụ SLA, phân công, gửi email trạng thái/sự kiện và phiên live support. Các mục dưới đây mô tả luồng đang được đăng ký trong mã nguồn hiện tại.

## 1. Kiến trúc và ranh giới hệ thống

Người dùng vào cổng trợ giúp để tra cứu, trao đổi và tạo yêu cầu. Nhân sự hỗ trợ dùng không gian quản trị để tiếp nhận, điều phối và xử lý. Hai không gian dùng chung danh tính và dữ liệu. **Ticket** là hồ sơ sự cố có người yêu cầu, người phụ trách, thời hạn và lịch sử. **Task** là việc cần làm, có thể liên kết nhiều ticket. **Phiên live support** lưu hội thoại riêng, có thể chuyển thành ticket. Khi vẽ UML, ba đối tượng này có vòng đời riêng.

```mermaid
flowchart LR
  U[Người dùng] --> UI[Angular]
  UI -->|HTTP /api/v1| API[Express]
  API -->|mysql2 và SQL| DB[(MySQL)]
  API --> F[Kho tệp và bản sao lưu]
  M[Cổng thư đến] -->|POST mail/inbound| API
  J[Tác vụ nền Node.js] --> DB
  J --> SMTP[Máy chủ SMTP]
```

| Thành phần | Vai trò khi hệ thống chạy |
|---|---|
| Angular, TypeScript, Angular Router, RxJS | Định tuyến, nạp màn hình theo nhu cầu, giữ phiên, gọi API, hiển thị dữ liệu theo quyền. Các trang tập trung trong `src/frontend/src/app/features`. |
| Express 5, Node.js, Zod, Multer | Đăng ký middleware theo thứ tự, kiểm tra query/params/body, nhận multipart, gọi nghiệp vụ và chuẩn hóa lỗi. |
| MySQL, mysql2, Prisma 6 | Repository và một số handler dùng SQL trực tiếp qua pool. Prisma mô tả model, migration và seed. Khi vẽ sequence xử lý ticket, thành phần truy cập DB là repository/mysql2. |
| Nodemailer, kênh thông báo, bộ hẹn giờ | Thư và cảnh báo có thời điểm xử lý riêng so với request thay đổi ticket. |
| Docker Compose, Dockerfile, Nginx | Có cấu hình phát triển và production trong `docker/`. API mặc định cổng 3000, origin giao diện phát triển mặc định cổng 4200. |

**Trình tự khởi động.** `server.js` đọc cấu hình, yêu cầu MySQL, kiểm tra HTTPS origin và độ dài bí mật JWT ở production. Sau khi listen thành công, `startRuntimeMonitor()` nạp phần cuối log runtime từ file và ghi nhận sự kiện khởi động; sáu job chạy ngay rồi kiểm tra mỗi 15 giây: cảnh báo SLA, cảnh báo sắp đến hạn phân công, gửi thư trạng thái, gửi thư sự kiện (`deliverEventMail`), đóng chat hết hạn và tự phân công. Mỗi job có cờ tránh chồng lượt trong tiến trình và đi qua cổng kiểm soát ghi khi bảo trì. Nhánh demo trong `app.js` dùng dữ liệu bộ nhớ phục vụ test. Không dùng hành vi sửa ticket trực tiếp của nhánh này để vẽ quy trình vận hành.

**Một request.** Express cấp UUID và header `X-Request-Id`, gắn middleware `observeApi` ghi nhận thống kê lưu lượng 300 giây gần nhất và tối đa 500 log API gần nhất (kèm `errorCode` và `fields` khi phát sinh lỗi) cho `system-monitor`, rồi áp dụng bộ kiểm soát ghi. Knowledge được mount sớm, tự gắn kiểm tra origin, tài khoản, thành viên và quyền đọc, có parser riêng cho nội dung lớn. API thông thường dùng JSON giới hạn 100 KB. Endpoint thư đến và nhóm xác thực có vị trí riêng trước cổng kiểm tra thành viên chung. Sau xác thực, `requirePersonalAccount` và `requireMember` chặn tài khoản đang có cờ `mustChangePassword` (`403 PASSWORD_CHANGE_REQUIRED`); `requireMember` còn yêu cầu thành viên ở trạng thái `ACTIVE` và có tổ chức. Route tiếp tục kiểm tra quyền thao tác và quyền trên bản ghi. Các API JSON thông thường trả `success`, `data`, `meta`; danh sách phân trang có page, pageSize, totalItems, totalPages. Download trả tệp, một số thao tác thành công trả 204.

## 2. Tác nhân và ca sử dụng

| Tác nhân | Ca sử dụng tiêu biểu | Điều kiện cần thể hiện trong đặc tả |
|---|---|---|
| Người chưa đăng nhập | Đăng ký, kích hoạt, đăng nhập, yêu cầu đặt lại mật khẩu | Có tài khoản và được tham gia tổ chức là hai bước khác nhau. |
| USER | Tạo và theo dõi yêu cầu, phản hồi, bổ sung thông tin, xác nhận kết quả, đọc hướng dẫn, liên hệ hỗ trợ | Hành động đóng/mở lại gắn với người gửi của chính ticket. |
| DISPATCHER | Xem hàng chờ, phân loại ưu tiên, điều phối đơn vị/người nhận, tiếp nhận chat và chuyển hội thoại thành yêu cầu | Việc phân công và việc bắt đầu xử lý là hai hành động riêng. |
| TECHNICIAN | Nhận việc trong phạm vi, chuyển tuyến, cập nhật tiến độ, ghi nhật ký, yêu cầu bổ sung, giải quyết, đóng góp hướng dẫn | Xử lý ticket cần kiểm tra người được giao và đơn vị đủ điều kiện. |
| ADMIN | Quản trị nhân sự, đơn vị, danh mục, SLA, phân quyền, tri thức, báo cáo và sao lưu trong tổ chức | Vai trò ADMIN mặc định trong danh sách thành viên. Một số thao tác còn kiểm tra requireAdmin cùng với quyền thao tác. |
| Hệ thống thư, bộ định giờ | Tiếp nhận email, phát thư trạng thái, cảnh báo và phân công tự động | Biểu diễn thành tác nhân ngoài hoặc sự kiện thời gian tùy ranh giới sơ đồ. |

Vai trò chính được lấy từ `organization_members.role`. Tài khoản mẫu `admin` đăng nhập với `ADMIN`. Migration IAM ban đầu từng gán `OWNER` cho quản trị viên đầu tiên và một số route còn dùng guard riêng. Migration `20261204020000_merge_owner_into_admin` chuyển các hồ sơ đó về `ADMIN`, giữ nguyên ID tài khoản và bỏ cột `organizations.owner_id` từng lưu chủ sở hữu cố định.

Quyền hiệu lực phụ thuộc vai trò gốc, cấu hình mặc định, quyền bổ sung hoặc vai trò tùy chỉnh. Với vai trò tùy chỉnh, backend lọc tập quyền đã gán qua danh sách cho phép. Các scope PERSONAL, DEPARTMENT, ORGANIZATION điều khiển tập bản ghi, task còn có taskScope. Trong sequence nên có hai nhánh kiểm tra: “được làm gì” và “được làm trên hồ sơ nào”. Middleware requirePermission nhận nhiều khóa theo nghĩa **ít nhất một**; nhiều middleware liên tiếp phải cùng đạt. Bảng quyền mặc định đầy đủ nằm ở phần tra cứu cuối tài liệu.

## 3. Vòng đời yêu cầu hỗ trợ

### Tiếp nhận và cấp mã

1. Form gửi tiêu đề (1–200 ký tự), mô tả (1–10.000), danh mục và thông tin người yêu cầu theo schema; có thể gửi kèm tệp. Khi tạo qua API MySQL, backend lấy requesterId từ tài khoản của phiên.
2. Trong transaction, repository kiểm tra danh mục hoạt động, người yêu cầu hợp lệ và tệp. Với thư đến, backend dùng fingerprint để nhận biết thư đã tạo ticket và trả về ID cũ khi gặp lại.
3. Cấp mã hiển thị theo quy tắc đánh số. Ưu tiên lấy từ cụm từ trong tiêu đề hoặc mô tả sau khi chuẩn hóa chữ thường, dấu tiếng Việt, khoảng trắng và dấu câu. Dùng quy tắc khớp đầu tiên, mặc định MEDIUM. Khách hạng PRIORITY có kết quả LOW/MEDIUM được nâng lên HIGH.
4. Tính kế hoạch SLA và thời hạn tại lúc tạo. Nếu có đúng một đơn vị đủ điều kiện thì điền handlingUnitId. Ticket ban đầu NEW, version 1, assigneeId rỗng.
5. Ghi sự kiện CREATED, metadata tệp và thông báo cho điều phối viên cùng tổ chức, trừ người gửi. Nếu URGENT, thêm ADMIN đang hoạt động và đã kích hoạt. Commit rồi phát cập nhật và đọc lại ticket. Khi lỗi thực hiện rollback.

```mermaid
sequenceDiagram
  actor U as Người gửi
  participant UI as Cổng trợ giúp
  participant API as Express
  participant R as Tickets repository
  participant DB as MySQL
  U->>UI: Gửi biểu mẫu
  UI->>API: POST /api/v1/tickets
  API->>API: Kiểm tra phiên, quyền, payload và tệp
  API->>R: create với requesterId từ phiên
  R->>DB: BEGIN, kiểm tra danh mục và người gửi
  R->>DB: Cấp mã, tính SLA, chọn đơn vị
  R->>DB: INSERT ticket, sự kiện, tệp và thông báo
  alt Mọi bước thành công
    R->>DB: COMMIT
    R->>R: Phát cập nhật
    R-->>API: Hồ sơ đã tạo
    API-->>UI: Kết quả tạo
  else Ghi dữ liệu thất bại
    R->>DB: ROLLBACK
    API-->>UI: Phản hồi lỗi
  end
```

### Điều phối, xử lý và xác nhận

```mermaid
stateDiagram-v2
  [*] --> NEW
  NEW --> IN_PROGRESS: Kỹ thuật viên bắt đầu
  IN_PROGRESS --> PENDING_CUSTOMER: Yêu cầu bổ sung
  PENDING_CUSTOMER --> IN_PROGRESS: Tiếp tục hoặc nhận bổ sung
  IN_PROGRESS --> RESOLVED: Ghi nhận kết quả
  RESOLVED --> IN_PROGRESS: Người gửi mở lại và ghi lý do
  RESOLVED --> CLOSED: Người gửi xác nhận
  CLOSED --> [*]
```

- **Điều phối.** Có các thao tác phân người, đổi ưu tiên, triage, định tuyến, tự nhận và chuyển đơn vị. Khi đổi danh mục, backend kiểm tra danh mục mới đang hoạt động và kỹ thuật viên hiện tại vẫn phù hợp. Phiếu đã lưu trữ, RESOLVED hoặc CLOSED bị chặn đổi danh mục. Khi chuyển tuyến làm mất quyền xem, kết quả có thể chỉ trả thông tin tối thiểu kèm accessLost.
- **Tự phân công.** Xét ticket NEW, thiếu người nhận, chưa lưu trữ và đủ điều kiện định tuyến tự động. Hạn tính từ lúc tạo: URGENT ngay, HIGH sau 5 phút, còn lại sau 10 phút. Mỗi lượt lấy tối đa 30 ứng viên ticket theo ID; khóa tổ chức và kiểm tra lại ticket trong transaction. Chọn kỹ thuật viên đang online, không phải người gửi, phù hợp danh mục và đơn vị. Thứ tự SQL ưu tiên workload thấp, tiếp đó khớp chuyên môn cụ thể, rồi ID. Nếu chưa có người đủ điều kiện, ticket được xét lại ở lượt sau. Gán người chỉ tăng version, chưa chuyển khỏi NEW.
- **Xử lý.** Chỉ kỹ thuật viên được giao có quyền sửa mới thực hiện chuyển trạng thái nghiệp vụ trước RESOLVED. Ra khỏi NEW cần có assignee. Chờ người gửi cần ghi chú. Khi khách bổ sung qua endpoint chuyên biệt, backend ghi trao đổi, chuyển lại IN_PROGRESS, ghi sự kiện và thông báo. Gửi comment thường ở nhánh khách đang chờ bổ sung bị từ chối.
- **Kết quả.** Chuyển sang RESOLVED yêu cầu mã xử lý, mã nguyên nhân hoặc mô tả nguyên nhân, ghi chú ít nhất 20 ký tự. Nếu danh mục yêu cầu minh chứng hình ảnh thì phải có ảnh. Người gửi có quyền ticket:close mới xác nhận đóng hoặc mở lại; mở lại cần ghi chú. Sau CLOSED, người gửi có thể đánh giá một lần. Lưu trong ticket_events với loại FEEDBACK_GIVEN.
- **Đồng thời.** Client gửi version hiện biết. Backend kiểm tra lại khi khóa bản ghi; version cũ hoặc chuyển trạng thái sai trả 409. PATCH tổng quát của ticket trong chế độ MySQL trả 403. Mỗi nút nghiệp vụ dùng endpoint riêng. Batch phân công/gộp nhận từ 2–100 cặp id/version khác nhau và kiểm tra quyền tương ứng.
- **Hội thoại.** Comment công khai phục vụ trao đổi với người gửi. Ghi chú nội bộ có bộ lọc người đọc riêng. WORKLOG chỉ hợp lệ khi IN_PROGRESS. Phản hồi công khai đầu tiên của kỹ thuật viên có thể đặt firstResponseAt. Lịch sử API lấy tối đa 100 sự kiện gần nhất và trả theo thứ tự thời gian tăng dần.
- **SLA.** Hai đồng hồ riêng đo phản hồi đầu tiên và giải quyết. Thời gian tính theo lịch phủ trong kế hoạch. Trạng thái hiển thị gồm open, near, overdue, paused, met, missed. Chờ khách làm dừng đồng hồ giải quyết; lý do chờ ngoài gồm MAINTENANCE và THIRD_PARTY. Khi tiếp tục, tính lại phần thời gian còn lại theo lịch và tích lũy thời gian loại trừ. Dừng sau hạn không xóa vi phạm đã phát sinh. Đổi ưu tiên có thể tính lại hạn từ thời điểm tạo với các điều kiện bảo toàn hạn đã vi phạm.

## 4. Quy trình các phân hệ liên quan

| Phân hệ | Đầu vào và trình tự | Kết quả hoặc nhánh cần vẽ |
|---|---|---|
| Tài khoản và phiên | Đăng ký/kích hoạt → đăng nhập → tải danh tính, tổ chức (`my-organizations`) và trạng thái thành viên → vào cổng tương ứng. Hỗ trợ mật khẩu tạm thời (`mustChangePassword`, bắt buộc đổi qua `complete-password-change`), refresh, logout, đổi mật khẩu, cài đặt theme cá nhân (`/profile/theme`), yêu cầu và xác nhận đặt lại mật khẩu. | Link khôi phục dùng một lần. Đặt lại mật khẩu thu hồi phiên hiện hành. Tài khoản đang dùng mật khẩu tạm bị chặn ở `requirePersonalAccount`/`requireMember` đến khi hoàn tất đổi mật khẩu. |
| Tổ chức và nhân sự | Quản trị tạo/sửa đơn vị, tra cứu tài khoản (`account-lookup`), gán thành viên, quản lý trực tiếp (`reports_to`), ngày vào làm/trạng thái công tác, vai trò, cấu hình mã nhân viên, chuyên môn kỹ thuật viên và cập nhật tư cách thành viên (`/:id/membership`). Người được mời kích hoạt tài khoản. | Thành viên có vòng đời trạng thái (`ACTIVE`, `PENDING_ACTIVATION`, `INACTIVE`, `LOCKED`); khi kết thúc hoặc khóa sẽ ghi nhận giai đoạn vào `organization_membership_periods`. Đơn vị có phạm vi danh mục và khả năng xử lý. |
| Danh mục và đánh số | Quản trị duy trì danh mục, trạng thái hoạt động, quy tắc mã. UI có thể xem trước mã trước khi gửi. | Mã hiển thị được cấp trong thao tác tạo. Xem trước không dành chỗ. ID nội bộ vẫn là khóa tham chiếu. |
| Nhiệm vụ | Tạo tiêu đề, mô tả, trạng thái TODO/DOING/DONE, người phụ trách, hạn ngày, ưu tiên, checklist tối đa 30 mục, tối đa 20 ID ticket khác nhau. | Quan hệ task–ticket qua bảng nối. Có nhắc việc cá nhân giới hạn theo người tạo. Sửa/xóa có kiểm tra version; tập người có thể giao phụ thuộc phạm vi. |
| Tri thức và FAQ | Chọn loại nội dung, danh mục, phạm vi hiển thị, soạn bài. Người đóng góp mặc định tạo DRAFT, admin mặc định PUBLISHED. Gửi PENDING_REVIEW để duyệt. | Duyệt đăng thành PUBLISHED hoặc trả về DRAFT. Có ghim FAQ, tìm kiếm, ghi hoạt động, phản hồi và chia sẻ. PUBLIC trong kho tri thức vẫn có cổng xác thực của router. Loại nội dung quản lý theo tổ chức dựa trên GUIDE, PROCEDURE, ANNOUNCEMENT. |
| Hỗ trợ trực tuyến | Người gửi chọn vi/en, bắt đầu ở BOT, dùng kịch bản hoặc câu trả lời nhanh, có thể kết thúc khi bot giải quyết hoặc yêu cầu bàn giao. | Hàng chờ WAITING_AGENT → điều phối viên nhận → HUMAN. Có gửi tệp, trạng thái đang nhập, kết thúc, đánh giá, lấy bản nháp chuyển đổi (`conversion-draft`), chuyển thành ticket và đọc lại transcript theo quyền. Job đóng phiên hết hoạt động. |
| Kịch bản bot | Quản lý nội dung hội thoại theo các quyền scenario:list/write/manage. Điều phối viên có quyền đọc/viết mặc định; quản trị có quyền quản lý. | Các trạng thái trong schema gồm PROPOSED, ACTIVE, DISABLED, ARCHIVED. Phân biệt đề xuất kịch bản với chuyển trạng thái một phiên chat. |
| Chat nội bộ | Chọn đối tượng trực tiếp hoặc đơn vị từ directory, tải tin nhắn, gửi nội dung/tệp, cập nhật vị trí đã đọc. | TeamMessage và TeamChatRead phục vụ trao đổi nội bộ. Người tham gia, endpoint và dữ liệu khác phiên hỗ trợ khách. |
| Thông báo và thư | Một nghiệp vụ ghi thông báo trong giao dịch, phát cập nhật sau commit. Người nhận đọc hộp thư. Thư trạng thái (`ticket_status_mail`) và thư sự kiện (`email_outbox`) có hàng đợi riêng, job nền gửi qua SMTP (cấu hình theo tổ chức hoặc biến môi trường) và ghi `email_logs`. | Admin cấu hình SMTP, kiểm tra/gửi thử, bật tắt quy tắc theo sự kiện (`ACTIVATION`, `PASSWORD`, `TICKET_ASSIGNMENT`, `TICKET_UPDATE`, `TASK_SLA`) và xem log gửi. Thư đến dùng endpoint có cấu hình token/danh mục. |
| Dashboard và báo cáo | Màn hình theo vai trò lấy danh sách, workload hoặc tổng quan điều phối. Reports dùng quyền report:list, có API dữ liệu và tùy chọn lọc (bao gồm bộ chọn khoảng ngày nhanh `date-range-preset`); frontend có chức năng xuất bảng tính. Truy vấn lọc ngày trên `tickets` được hỗ trợ bởi index `idx_tickets_live_created`. | Tổng quan điều phối đếm ticket chưa giao, sắp đến hạn, chờ khách và các phiên chờ/đang hỗ trợ. Workload quản trị lấy tối đa năm kỹ thuật viên, đếm ticket NEW/IN_PROGRESS. |
| Sao lưu và phục hồi | Admin tạo job thủ công (202), xem danh sách, tải tệp, cấu hình lịch, xác nhận phục hồi bằng confirmed=true. Giao diện đủ điều kiện kiểm tra lịch lúc khởi tạo, mỗi 30 giây và khi đổi trạng thái hiển thị. | Kiểm tra lịch trả 204 khi chưa có job, 202 khi bắt đầu. Phục hồi kiểm tra dữ liệu, toàn vẹn khóa ngoại (`assertRestoreForeignKeys`, trả `422 RESTORE_FOREIGN_KEY` nếu vi phạm) và quản lý phiên bản ticket/task. GET snapshot lấy tối đa 1.000 người dùng, ticket và danh mục mỗi loại, không phải file backup ZIP đầy đủ. |
| Giám sát hệ thống | Admin mở màn hình `system-monitor` để nhận SSE stream (`/api/v1/system-monitor/stream`) mỗi 1 giây. | Hiển thị uptime, bộ nhớ RSS, CPU%, chuỗi lưu lượng 300 giây (bước 10 giây), phân bố mã trạng thái (`ok`, `redirect`, `client`, `server`), tối đa 500 log API/runtime gần nhất theo tổ chức và `containerLogs` (từ `CONTAINER_LOG_FILE`, tối đa 512 KB). Giới hạn tối đa 16 kết nối SSE đồng thời. |

### Activity xử lý yêu cầu chờ bổ sung

```mermaid
flowchart TD
 A[Kỹ thuật viên được giao yêu cầu bổ sung] --> B{Quyền, version và trạng thái hợp lệ?}
 B -->|Không| X[Trả lỗi cho giao diện]
 B -->|Có| C[Ghi chú và chuyển PENDING_CUSTOMER]
 C --> D[Tạm dừng SLA giải quyết]
 D --> E[Người gửi cung cấp nội dung bổ sung]
 E --> F{Vẫn đang chờ và version còn đúng?}
 F -->|Không| X
 F -->|Có| G[Ghi trao đổi và sự kiện]
 G --> H[Tiếp tục IN_PROGRESS và cập nhật SLA]
 H --> I[Thông báo cho người phụ trách]
```


## 5. ERD và từ điển dữ liệu

Tên trong sơ đồ là tên bảng vật lý. Mỗi cạnh dưới đây lấy từ trường có @relation(fields...) trong Prisma. Đầu phía bảng cha biểu thị khóa ngoại bắt buộc hoặc có thể rỗng; phía bảng con xét tính duy nhất của khóa ngoại. Các quan hệ do mã nghiệp vụ quản lý mà thiếu khai báo relation cần tra trong phần cột và truy vấn trước khi bổ sung vào ERD vật lý.

```mermaid
erDiagram
  organizations ||--o{ organization_units : "organization"
  organization_units |o--o{ organization_units : "parent"
  organizations ||--o{ access_roles : "organization"
  organizations ||--o{ default_access_roles : "organization"
  users ||--o| organization_members : "user"
  users |o--o{ organization_members : "manager"
  organizations ||--o{ organization_members : "organization"
  organization_units |o--o{ organization_members : "unit"
  access_roles |o--o{ organization_members : "accessRole"
  users ||--o{ organization_membership_periods : "user"
  organizations ||--o{ organization_membership_periods : "organization"
  users ||--o{ user_roles : "user"
  roles ||--o{ user_roles : "role"
  users ||--o{ auth_sessions : "user"
  categories |o--o{ categories : "parent"
```

```mermaid
erDiagram
  organizations ||--o{ content_types : "organization"
  content_types |o--o{ knowledge_articles : "dynamicType"
  organizations ||--o{ knowledge_articles : "organization"
  users |o--o{ knowledge_articles : "author"
  categories |o--o{ knowledge_articles : "category"
  users ||--o{ knowledge_article_activity : "user"
  users ||--o{ technician_categories : "user"
  categories ||--o{ technician_categories : "category"
  organization_units |o--o{ tickets : "handlingUnit"
  users ||--o{ tickets : "requester"
  users |o--o{ tickets : "assignee"
  categories ||--o{ tickets : "category"
  tickets ||--o{ ticket_comments : "ticket"
  users ||--o{ ticket_comments : "author"
  tickets ||--o{ ticket_attachments : "ticket"
  users ||--o{ ticket_attachments : "uploader"
  ticket_comments |o--o{ ticket_attachments : "comment"
  tickets ||--o{ ticket_events : "ticket"
  users |o--o{ ticket_events : "actor"
  organizations ||--o{ live_support_sessions : "organization"
  users ||--o{ live_support_sessions : "requester"
  users |o--o{ live_support_sessions : "dispatcher"
  tickets |o--o| live_support_sessions : "ticket"
```

```mermaid
erDiagram
  live_support_sessions ||--o{ live_support_messages : "session"
  users ||--o{ notifications : "user"
  tickets |o--o{ notifications : "ticket"
  users ||--o| user_profiles : "user"
  users |o--o{ task_items : "assignee"
  users ||--o{ task_items : "creator"
  task_items ||--o{ task_ticket_links : "task"
  tickets ||--o{ task_ticket_links : "ticket"
  organizations ||--o| smtp_settings : "organization"
  organizations ||--o{ email_notification_rules : "organization"
  organizations ||--o{ email_logs : "organization"
  organizations ||--o{ email_outbox : "organization"
  users ||--o{ email_outbox : "user"
```

### Miền giá trị

| Kiểu | Giá trị lưu được |
|---|---|
| MemberRole | ADMIN, DISPATCHER, TECHNICIAN, USER |
| AccessDataScope | PERSONAL, DEPARTMENT, ORGANIZATION |
| CustomerTier | STANDARD, PRIORITY |
| ContentBaseType | GUIDE, PROCEDURE, ANNOUNCEMENT |
| KnowledgeStatus | DRAFT, PENDING_REVIEW, PUBLISHED |
| KnowledgeVisibility | PUBLIC, INTERNAL |
| LiveSupportLanguage | vi, en |
| LiveSupportState | BOT, WAITING, HUMAN, CLOSED, WAITING_AGENT |
| LiveSupportCloseReason | REQUESTER, IDLE, DISPATCHER, CONVERTED, BOT_RESOLVED |
| LiveSupportSender | REQUESTER, DISPATCHER, BOT, SYSTEM |
| TaskPriority | LOW, MEDIUM, HIGH, URGENT |
| TicketCommentKind | COMMENT, WORKLOG, RESOLUTION |
| KnowledgeContentType | FAQ, GUIDE, PROCEDURE, ANNOUNCEMENT |
| TeamChatKind | direct, unit |
| BotScenarioState | ACTIVE, DISABLED, PROPOSED, ARCHIVED |
| TempPasswordReason | ACTIVATION, RECOVERY |
| MembershipStatus | ACTIVE, PENDING_ACTIVATION, INACTIVE, LOCKED |
| MembershipEndStatus | INACTIVE, LOCKED |
| EmploymentStatus | EMPLOYED, PROBATION, LEFT |
| FaqPriority | LOW, MEDIUM, HIGH, URGENT |
| SmtpSecurity | NONE, TLS, STARTTLS |
| EmailDelivery | SENT, FAILED |

### Từng bảng và ràng buộc

Kiểu theo Prisma; cột cuối giữ kiểu MySQL, giá trị mặc định và khóa theo khai báo. Dấu “Có” ở cột NULL cho biết có thể để trống. Các trường điều hướng ORM được trình bày bằng cạnh trong ERD.

#### users (User)

| Cột MySQL | Kiểu logic | NULL | Ràng buộc và kiểu lưu |
|---|---|---|---|
| `id` | BigInt | Không | `@id @default(autoincrement()) @db.UnsignedBigInt` |
| `email` | String | Không | `@unique @db.VarChar(254)` |
| `username` | String | Có | `@unique(map: "uq_users_username") @db.VarChar(32)` |
| `password_hash` | String | Có | `@db.VarChar(255)` |
| `must_change_password` | Boolean | Không | `@default(false)` |
| `temp_password_expires_at` | DateTime | Có | `@db.DateTime(3)` |
| `temp_password_reason` | TempPasswordReason | Có | — |
| `activation_password_hash` | String | Có | `@db.VarChar(255)` |
| `activation_token_hash` | String | Có | `@unique(map: "uq_users_activation_token_hash")  @db.Char(64)` |
| `activation_sent_at` | DateTime | Có | `@db.DateTime(3)` |
| `theme_settings` | Json | Có | — |
| `activation_expires_at` | DateTime | Có | `@db.DateTime(3)` |
| `password_reset_token_hash` | String | Có | `@unique(map: "uq_users_password_reset_token_hash")  @db.Char(64)` |
| `password_reset_expires_at` | DateTime | Có | `@db.DateTime(3)` |
| `full_name` | String | Không | `@db.VarChar(150)` |
| `phone` | String | Có | `@db.VarChar(30)` |
| `is_active` | Boolean | Không | `@default(true)` |
| `created_at` | DateTime | Không | `@db.DateTime(3)` |
| `updated_at` | DateTime | Không | `@db.DateTime(3)` |

#### organizations (Organization)

| Cột MySQL | Kiểu logic | NULL | Ràng buộc và kiểu lưu |
|---|---|---|---|
| `id` | Int | Không | `@id @db.UnsignedTinyInt` |
| `name` | String | Không | `@db.VarChar(150)` |
| `code` | String | Không | `@unique @db.VarChar(30)` |
| `description` | String | Không | `@default("") @db.VarChar(1000)` |
| `created_at` | DateTime | Không | `@db.DateTime(3)` |
| `employee_number_rule` | Json | Có | — |

#### organization_units (OrganizationUnit)

| Cột MySQL | Kiểu logic | NULL | Ràng buộc và kiểu lưu |
|---|---|---|---|
| `id` | BigInt | Không | `@id @default(autoincrement()) @db.UnsignedBigInt` |
| `organization_id` | Int | Không | `@db.UnsignedTinyInt` |
| `parent_id` | BigInt | Có | `@db.UnsignedBigInt` |
| `code` | String | Không | `@db.VarChar(30)` |
| `name` | String | Không | `@db.VarChar(100)` |
| `is_active` | Boolean | Không | `@default(true)` |
| `deleted_at` | DateTime | Có | `@db.DateTime(3)` |
| `updated_at` | DateTime | Có | `@db.DateTime(3)` |
| `work_location` | String | Không | `@default("")  @db.VarChar(200)` |
| `can_process_tickets` | Boolean | Không | `@default(true)` |
| `scope_categories` | Json | Có | — |

Ràng buộc cấp bảng: `@@unique([organizationId, code], map: "uq_org_units_code")`.

Ràng buộc cấp bảng: `@@unique([organizationId, id], map: "uq_org_units_id")`.

Ràng buộc cấp bảng: `@@index([organizationId, parentId], map: "idx_org_units_parent")`.

#### access_roles (AccessRole)

| Cột MySQL | Kiểu logic | NULL | Ràng buộc và kiểu lưu |
|---|---|---|---|
| `id` | BigInt | Không | `@id @default(autoincrement()) @db.UnsignedBigInt` |
| `organization_id` | Int | Không | `@db.UnsignedTinyInt` |
| `name` | String | Không | `@db.VarChar(80)` |
| `description` | String | Không | `@default("") @db.VarChar(500)` |
| `base_role` | MemberRole | Không | — |
| `data_scope` | AccessDataScope | Có | — |
| `task_scope` | AccessDataScope | Có | — |
| `permissions` | Json | Không | — |
| `archived_at` | DateTime | Có | `@db.DateTime(3)` |

Ràng buộc cấp bảng: `@@unique([organizationId, name], map: "uq_access_roles_name")`.

Ràng buộc cấp bảng: `@@unique([organizationId, id], map: "uq_access_roles_id")`.

#### default_access_roles (DefaultAccessRole)

| Cột MySQL | Kiểu logic | NULL | Ràng buộc và kiểu lưu |
|---|---|---|---|
| `organization_id` | Int | Không | `@db.UnsignedTinyInt` |
| `role` | MemberRole | Không | — |
| `description` | String | Không | `@default("") @db.VarChar(500)` |
| `extra_permissions` | Json | Không | — |
| `is_active` | Boolean | Không | `@default(true)` |

Ràng buộc cấp bảng: `@@id([organizationId, role])`.

#### organization_members (OrganizationMember)

| Cột MySQL | Kiểu logic | NULL | Ràng buộc và kiểu lưu |
|---|---|---|---|
| `user_id` | BigInt | Không | `@id  @db.UnsignedBigInt` |
| `organization_id` | Int | Không | `@db.UnsignedTinyInt` |
| `employee_code` | String | Có | `@db.VarChar(64)` |
| `department` | String | Không | `@default("") @db.VarChar(100)` |
| `unit_id` | BigInt | Có | `@db.UnsignedBigInt` |
| `position` | String | Không | `@default("") @db.VarChar(100)` |
| `customer_tier` | CustomerTier | Không | `@default(STANDARD)` |
| `role` | MemberRole | Không | — |
| `access_role_id` | BigInt | Có | `@db.UnsignedBigInt` |
| `reports_to` | BigInt | Có | `@db.UnsignedBigInt` |
| `employment_started` | DateTime | Có | `@db.Date` |
| `employment_status` | EmploymentStatus | Không | `@default(EMPLOYED)` |
| `joined_at` | DateTime | Không | `@db.DateTime(3)` |
| `status` | MembershipStatus | Không | `@default(ACTIVE)` |
| `end_reason` | String | Có | `@db.VarChar(500)` |
| `joined_by` | BigInt | Có | `@db.UnsignedBigInt` |

Ràng buộc cấp bảng: `@@index([organizationId, accessRoleId], map: "idx_members_access_role")`.

Ràng buộc cấp bảng: `@@unique([organizationId, employeeCode], map: "uq_members_employee_code")`.

Ràng buộc cấp bảng: `@@index([organizationId, role], map: "idx_members_org_role")`.

Ràng buộc cấp bảng: `@@index([organizationId, unitId], map: "idx_members_unit")`.

Ràng buộc cấp bảng: `@@index([organizationId, status], map: "idx_members_org_status")`.

#### organization_membership_periods (OrganizationMembershipPeriod)

| Cột MySQL | Kiểu logic | NULL | Ràng buộc và kiểu lưu |
|---|---|---|---|
| `id` | BigInt | Không | `@id @default(autoincrement()) @db.UnsignedBigInt` |
| `user_id` | BigInt | Không | `@db.UnsignedBigInt` |
| `organization_id` | Int | Không | `@db.UnsignedTinyInt` |
| `department` | String | Không | `@db.VarChar(100)` |
| `position` | String | Không | `@db.VarChar(100)` |
| `role` | MemberRole | Không | — |
| `status` | MembershipEndStatus | Không | — |
| `end_reason` | String | Có | `@db.VarChar(500)` |
| `joined_by` | BigInt | Có | `@db.UnsignedBigInt` |
| `ended_by` | BigInt | Có | `@db.UnsignedBigInt` |
| `joined_at` | DateTime | Không | `@db.DateTime(3)` |
| `left_at` | DateTime | Không | `@db.DateTime(3)` |

Ràng buộc cấp bảng: `@@index([userId, leftAt, id], map: "idx_membership_periods_user")`.

#### sla_settings (SlaSettings)

| Cột MySQL | Kiểu logic | NULL | Ràng buộc và kiểu lưu |
|---|---|---|---|
| `organization_id` | Int | Không | `@id  @db.UnsignedTinyInt` |
| `policy` | Json | Không | — |

#### roles (Role)

| Cột MySQL | Kiểu logic | NULL | Ràng buộc và kiểu lưu |
|---|---|---|---|
| `id` | BigInt | Không | `@id @default(autoincrement()) @db.UnsignedBigInt` |
| `code` | String | Không | `@unique @db.VarChar(30)` |
| `name` | String | Không | `@db.VarChar(100)` |

#### user_roles (UserRole)

| Cột MySQL | Kiểu logic | NULL | Ràng buộc và kiểu lưu |
|---|---|---|---|
| `user_id` | BigInt | Không | `@db.UnsignedBigInt` |
| `role_id` | BigInt | Không | `@db.UnsignedBigInt` |
| `created_at` | DateTime | Không | `@db.DateTime(3)` |

Ràng buộc cấp bảng: `@@id([userId, roleId])`.

Ràng buộc cấp bảng: `@@index([roleId, userId], map: "idx_user_roles_role_user")`.

#### auth_sessions (AuthSession)

| Cột MySQL | Kiểu logic | NULL | Ràng buộc và kiểu lưu |
|---|---|---|---|
| `id` | BigInt | Không | `@id @default(autoincrement()) @db.UnsignedBigInt` |
| `user_id` | BigInt | Không | `@db.UnsignedBigInt` |
| `refresh_token_hash` | String | Không | `@unique  @db.Char(64)` |
| `expires_at` | DateTime | Không | `@db.DateTime(3)` |
| `revoked_at` | DateTime | Có | `@db.DateTime(3)` |
| `created_at` | DateTime | Không | `@db.DateTime(3)` |
| `updated_at` | DateTime | Không | `@db.DateTime(3)` |

Ràng buộc cấp bảng: `@@index([userId, revokedAt], map: "idx_auth_sessions_user_revoked")`.

#### categories (Category)

| Cột MySQL | Kiểu logic | NULL | Ràng buộc và kiểu lưu |
|---|---|---|---|
| `require_resolution_image` | Boolean | Không | `@default(false)` |
| `id` | BigInt | Không | `@id @default(autoincrement()) @db.UnsignedBigInt` |
| `code` | String | Không | `@unique @db.VarChar(30)` |
| `name` | String | Không | `@db.VarChar(100)` |
| `parent_id` | BigInt | Có | `@db.UnsignedBigInt` |
| `is_active` | Boolean | Không | `@default(true)` |
| `created_at` | DateTime | Không | `@db.DateTime(3)` |
| `updated_at` | DateTime | Không | `@db.DateTime(3)` |

Ràng buộc cấp bảng: `@@index([parentId], map: "idx_categories_parent")`.

#### content_types (ContentType)

| Cột MySQL | Kiểu logic | NULL | Ràng buộc và kiểu lưu |
|---|---|---|---|
| `id` | BigInt | Không | `@id @default(autoincrement()) @db.UnsignedBigInt` |
| `organization_id` | Int | Không | `@db.UnsignedTinyInt` |
| `name` | String | Không | `@db.VarChar(80)` |
| `base_type` | ContentBaseType | Không | — |
| `seed_key` | String | Có | `@db.VarChar(20)` |
| `is_active` | Boolean | Không | `@default(true)` |

Ràng buộc cấp bảng: `@@unique([organizationId, name], map: "uq_content_type_name")`.

Ràng buộc cấp bảng: `@@unique([organizationId, seedKey], map: "uq_content_type_seed")`.

#### knowledge_articles (KnowledgeArticle)

| Cột MySQL | Kiểu logic | NULL | Ràng buộc và kiểu lưu |
|---|---|---|---|
| `published_at` | DateTime | Có | `@db.DateTime(3)` |
| `external_id` | String | Có | `@db.VarChar(100)` |
| `slug` | String | Có | `@db.VarChar(160)` |
| `error_code` | String | Có | `@db.VarChar(50)` |
| `priority` | FaqPriority | Không | `@default(MEDIUM)` |
| `image_ref` | String | Có | `@db.VarChar(500)` |
| `author_name` | String | Có | `@db.VarChar(255)` |
| `source` | String | Có | `@db.VarChar(255)` |
| `content_type_id` | BigInt | Có | `@db.UnsignedBigInt` |
| `incident_until` | DateTime | Có | `@db.DateTime(3)` |
| `content_type` | KnowledgeContentType | Không | `@default(GUIDE)` |
| `organization_id` | Int | Không | `@db.UnsignedTinyInt` |
| `author_id` | BigInt | Có | `@db.UnsignedBigInt` |
| `status` | KnowledgeStatus | Không | `@default(PUBLISHED)` |
| `source_article_id` | BigInt | Có | `@db.UnsignedBigInt` |
| `source_updated_at` | DateTime | Có | `@db.DateTime(3)` |
| `id` | BigInt | Không | `@id @default(autoincrement()) @db.UnsignedBigInt` |
| `category_id` | BigInt | Có | `@db.UnsignedBigInt` |
| `title` | String | Không | `@db.VarChar(255)` |
| `body` | String | Không | `@db.LongText` |
| `images` | Json | Có | — |
| `tags` | Json | Có | — |
| `cover_image` | String | Có | `@db.MediumText` |
| `short_summary` | String | Không | `@default("")  @db.VarChar(500)` |
| `featured` | Boolean | Không | `@default(false)` |
| `related_guide_id` | BigInt | Có | `@db.UnsignedBigInt` |
| `faq_order` | Int | Không | `@default(0)  @db.UnsignedInt` |
| `faq_pinned_at` | DateTime | Có | `@db.DateTime(3)` |
| `visibility` | KnowledgeVisibility | Không | `@default(INTERNAL)` |
| `updated_at` | DateTime | Không | `@default(now())  @db.DateTime(3)` |
| `archived_at` | DateTime | Có | `@db.DateTime(3)` |

Ràng buộc cấp bảng: `@@unique([organizationId, externalId], map: "uq_kb_external")`.

Ràng buộc cấp bảng: `@@index([organizationId, errorCode], map: "idx_kb_error")`.

Ràng buộc cấp bảng: `@@index([categoryId], map: "idx_kb_category")`.

Ràng buộc cấp bảng: `@@index([organizationId, status, authorId], map: "idx_kb_org_workflow")`.

Ràng buộc cấp bảng: `@@fulltext([title, body], map: "ft_kb_content")`.

#### knowledge_article_activity (KnowledgeArticleActivity)

| Cột MySQL | Kiểu logic | NULL | Ràng buộc và kiểu lưu |
|---|---|---|---|
| `article_id` | BigInt | Không | `@db.UnsignedBigInt` |
| `user_id` | BigInt | Không | `@db.UnsignedBigInt` |
| `viewed` | Boolean | Không | `@default(false)` |
| `helpful` | Boolean | Có | — |

Ràng buộc cấp bảng: `@@id([articleId, userId])`.

#### technician_categories (TechnicianCategory)

| Cột MySQL | Kiểu logic | NULL | Ràng buộc và kiểu lưu |
|---|---|---|---|
| `user_id` | BigInt | Không | `@db.UnsignedBigInt` |
| `category_id` | BigInt | Không | `@db.UnsignedBigInt` |
| `created_at` | DateTime | Không | `@db.DateTime(3)` |

Ràng buộc cấp bảng: `@@id([userId, categoryId])`.

Ràng buộc cấp bảng: `@@index([categoryId, userId], map: "idx_technician_categories_category_user")`.

#### tickets (Ticket)

| Cột MySQL | Kiểu logic | NULL | Ràng buộc và kiểu lưu |
|---|---|---|---|
| `id` | BigInt | Không | `@id @default(autoincrement()) @db.UnsignedBigInt` |
| `display_code` | String | Không | `@unique(map: "uq_tickets_display_code")  @db.VarChar(40)` |
| `requester_id` | BigInt | Không | `@db.UnsignedBigInt` |
| `assignee_id` | BigInt | Có | `@db.UnsignedBigInt` |
| `handling_unit_id` | BigInt | Có | `@db.UnsignedBigInt` |
| `manual_routing` | Boolean | Không | `@default(false)` |
| `category_id` | BigInt | Không | `@db.UnsignedBigInt` |
| `title` | String | Không | `@db.VarChar(200)` |
| `description` | String | Không | `@db.Text` |
| `priority` | String | Không | `@db.VarChar(10)` |
| `status` | String | Không | `@db.VarChar(20)` |
| `version` | Int | Không | `@default(1) @db.UnsignedInt` |
| `resolved_at` | DateTime | Có | `@db.DateTime(3)` |
| `response_due_at` | DateTime | Có | `@db.DateTime(3)` |
| `resolution_due_at` | DateTime | Có | `@db.DateTime(3)` |
| `first_response_at` | DateTime | Có | `@db.DateTime(3)` |
| `response_warning_due_at` | DateTime | Có | `@db.DateTime(3)` |
| `resolution_warning_due_at` | DateTime | Có | `@db.DateTime(3)` |
| `sla_plan` | Json | Có | — |
| `sla_hold_at` | DateTime | Có | `@db.DateTime(3)` |
| `sla_hold_reason` | String | Có | `@db.VarChar(24)` |
| `sla_excluded_ms` | BigInt | Không | `@default(0)  @db.UnsignedBigInt` |
| `response_risk_at` | DateTime | Có | `@db.DateTime(3)` |
| `resolution_risk_at` | DateTime | Có | `@db.DateTime(3)` |
| `response_breached_due_at` | DateTime | Có | `@db.DateTime(3)` |
| `resolution_breached_due_at` | DateTime | Có | `@db.DateTime(3)` |
| `assignment_warning_at` | DateTime | Có | `@db.DateTime(3)` |
| `closed_at` | DateTime | Có | `@db.DateTime(3)` |
| `archived_at` | DateTime | Có | `@db.DateTime(3)` |
| `created_at` | DateTime | Không | `@db.DateTime(3)` |
| `updated_at` | DateTime | Không | `@db.DateTime(3)` |

Ràng buộc cấp bảng: `@@index([requesterId, createdAt, id], map: "idx_tickets_requester_created")`.

Ràng buộc cấp bảng: `@@index([assigneeId, status, createdAt, id], map: "idx_tickets_assignee_status_created")`.

Ràng buộc cấp bảng: `@@index([status, createdAt, id], map: "idx_tickets_status_created")`.

Ràng buộc cấp bảng: `@@index([archivedAt, createdAt, id], map: "idx_tickets_live_created")`.

Ràng buộc cấp bảng: `@@index([responseDueAt], map: "idx_tickets_response_due")`.

Ràng buộc cấp bảng: `@@index([resolutionDueAt], map: "idx_tickets_resolution_due")`.

Ràng buộc cấp bảng: `@@index([categoryId, createdAt, id], map: "idx_tickets_category_created")`.

Ràng buộc cấp bảng: `@@index([handlingUnitId, status, assigneeId], map: "idx_ticket_handling_unit")`.

#### ticket_number_rules (TicketNumberRule)

| Cột MySQL | Kiểu logic | NULL | Ràng buộc và kiểu lưu |
|---|---|---|---|
| `category_id` | BigInt | Không | `@id  @db.UnsignedBigInt` |
| `prefix` | String | Không | `@default("") @db.VarChar(12)` |
| `next_number` | Int | Không | `@default(1)  @db.UnsignedInt` |
| `digits` | Int | Không | `@default(4) @db.UnsignedTinyInt` |
| `suffix` | String | Không | `@default("") @db.VarChar(12)` |

#### ticket_comments (TicketComment)

| Cột MySQL | Kiểu logic | NULL | Ràng buộc và kiểu lưu |
|---|---|---|---|
| `kind` | TicketCommentKind | Không | `@default(COMMENT)` |
| `id` | BigInt | Không | `@id @default(autoincrement()) @db.UnsignedBigInt` |
| `ticket_id` | BigInt | Không | `@db.UnsignedBigInt` |
| `author_id` | BigInt | Không | `@db.UnsignedBigInt` |
| `body` | String | Không | `@db.Text` |
| `is_internal` | Boolean | Không | `@default(false)` |
| `is_system` | Boolean | Không | `@default(false)` |
| `created_at` | DateTime | Không | `@db.DateTime(3)` |

Ràng buộc cấp bảng: `@@index([ticketId, createdAt, id], map: "idx_ticket_comments_ticket_created")`.

#### ticket_attachments (TicketAttachment)

| Cột MySQL | Kiểu logic | NULL | Ràng buộc và kiểu lưu |
|---|---|---|---|
| `id` | BigInt | Không | `@id @default(autoincrement()) @db.UnsignedBigInt` |
| `ticket_id` | BigInt | Không | `@db.UnsignedBigInt` |
| `uploader_id` | BigInt | Không | `@db.UnsignedBigInt` |
| `original_name` | String | Không | `@db.VarChar(255)` |
| `storage_key` | String | Không | `@unique  @db.VarChar(255)` |
| `archived_at` | DateTime | Có | `@db.DateTime(3)` |
| `mime_type` | String | Không | `@db.VarChar(100)` |
| `size_bytes` | BigInt | Không | `@db.UnsignedBigInt` |
| `comment_id` | BigInt | Có | `@db.UnsignedBigInt` |
| `created_at` | DateTime | Không | `@db.DateTime(3)` |

Ràng buộc cấp bảng: `@@index([commentId], map: "idx_ticket_attachment_comment")`.

Ràng buộc cấp bảng: `@@index([ticketId, createdAt, id], map: "idx_ticket_attachments_ticket_created")`.

#### ticket_events (TicketEvent)

| Cột MySQL | Kiểu logic | NULL | Ràng buộc và kiểu lưu |
|---|---|---|---|
| `id` | BigInt | Không | `@id @default(autoincrement()) @db.UnsignedBigInt` |
| `ticket_id` | BigInt | Không | `@db.UnsignedBigInt` |
| `actor_id` | BigInt | Có | `@db.UnsignedBigInt` |
| `event_type` | String | Không | `@db.VarChar(30)` |
| `old_value` | Json | Có | — |
| `new_value` | Json | Có | — |
| `note` | String | Có | `@db.Text` |
| `created_at` | DateTime | Không | `@db.DateTime(3)` |

Ràng buộc cấp bảng: `@@index([ticketId, createdAt, id], map: "idx_ticket_events_ticket_created")`.

#### live_support_sessions (LiveSupportSession)

| Cột MySQL | Kiểu logic | NULL | Ràng buộc và kiểu lưu |
|---|---|---|---|
| `id` | BigInt | Không | `@id @default(autoincrement()) @db.UnsignedBigInt` |
| `organization_id` | Int | Không | `@db.UnsignedTinyInt` |
| `requester_id` | BigInt | Không | `@db.UnsignedBigInt` |
| `dispatcher_id` | BigInt | Có | `@db.UnsignedBigInt` |
| `ticket_id` | BigInt | Có | `@unique(map: "uq_live_support_ticket")  @db.UnsignedBigInt` |
| `language` | LiveSupportLanguage | Không | — |
| `state` | LiveSupportState | Không | — |
| `last_activity_at` | DateTime | Không | `@db.DateTime(3)` |
| `created_at` | DateTime | Không | `@db.DateTime(3)` |
| `closed_at` | DateTime | Có | `@db.DateTime(3)` |
| `bot_misses` | Int | Không | `@default(0)  @db.UnsignedTinyInt` |
| `close_reason` | LiveSupportCloseReason | Có | — |
| `rating` | Int | Có | `@db.UnsignedTinyInt` |

Ràng buộc cấp bảng: `@@index([state, lastActivityAt], map: "idx_live_support_expiry")`.

Ràng buộc cấp bảng: `@@index([organizationId, state, dispatcherId, id], map: "idx_live_support_queue")`.

Ràng buộc cấp bảng: `@@index([requesterId, id], map: "idx_live_support_requester")`.

#### live_support_messages (LiveSupportMessage)

| Cột MySQL | Kiểu logic | NULL | Ràng buộc và kiểu lưu |
|---|---|---|---|
| `id` | BigInt | Không | `@id @default(autoincrement()) @db.UnsignedBigInt` |
| `session_id` | BigInt | Không | `@db.UnsignedBigInt` |
| `sender` | LiveSupportSender | Không | — |
| `attachments` | Json | Có | — |
| `quick_replies` | Json | Có | — |
| `quick_reply_used` | Boolean | Không | `@default(false)` |
| `article_id` | BigInt | Có | `@db.UnsignedBigInt` |
| `body` | String | Không | `@db.VarChar(2000)` |
| `created_at` | DateTime | Không | `@db.DateTime(3)` |

Ràng buộc cấp bảng: `@@index([sessionId, id], map: "idx_live_support_message")`.

#### ticket_status_mail (TicketStatusMail)

| Cột MySQL | Kiểu logic | NULL | Ràng buộc và kiểu lưu |
|---|---|---|---|
| `id` | BigInt | Không | `@id @default(autoincrement()) @db.UnsignedBigInt` |
| `ticket_id` | BigInt | Không | `@db.UnsignedBigInt` |
| `ticket_code` | String | Không | `@db.VarChar(40)` |
| `user_id` | BigInt | Không | `@db.UnsignedBigInt` |
| `ticket_status` | String | Không | `@db.VarChar(20)` |
| `attempts` | Int | Không | `@default(0) @db.UnsignedSmallInt` |
| `available_at` | DateTime | Không | `@default(now())  @db.DateTime(3)` |
| `sent_at` | DateTime | Có | `@db.DateTime(3)` |
| `failed_at` | DateTime | Có | `@db.DateTime(3)` |

Ràng buộc cấp bảng: `@@index([sentAt, failedAt, availableAt, id], map: "idx_ticket_status_mail_ready")`.

#### inbound_ticket_mail (InboundTicketMail)

| Cột MySQL | Kiểu logic | NULL | Ràng buộc và kiểu lưu |
|---|---|---|---|
| `fingerprint` | String | Không | `@id @db.Char(64)` |
| `ticket_id` | BigInt | Có | `@db.UnsignedBigInt` |
| `created_at` | DateTime | Không | `@default(now())  @db.DateTime(3)` |

#### notifications (Notification)

| Cột MySQL | Kiểu logic | NULL | Ràng buộc và kiểu lưu |
|---|---|---|---|
| `id` | BigInt | Không | `@id @default(autoincrement()) @db.UnsignedBigInt` |
| `user_id` | BigInt | Không | `@db.UnsignedBigInt` |
| `ticket_id` | BigInt | Có | `@db.UnsignedBigInt` |
| `type` | String | Không | `@db.VarChar(30)` |
| `title` | String | Không | `@db.VarChar(200)` |
| `body` | String | Không | `@db.VarChar(500)` |
| `read_at` | DateTime | Có | `@db.DateTime(3)` |
| `created_at` | DateTime | Không | `@db.DateTime(3)` |

Ràng buộc cấp bảng: `@@index([userId, readAt, createdAt, id], map: "idx_notifications_user_read_created")`.

#### user_profiles (UserProfile)

| Cột MySQL | Kiểu logic | NULL | Ràng buộc và kiểu lưu |
|---|---|---|---|
| `user_id` | BigInt | Không | `@id  @db.UnsignedBigInt` |
| `details` | Json | Không | — |
| `avatar` | Bytes | Có | `@db.MediumBlob` |
| `avatar_mime` | String | Có | `@db.VarChar(32)` |

#### task_items (TaskItem)

| Cột MySQL | Kiểu logic | NULL | Ràng buộc và kiểu lưu |
|---|---|---|---|
| `priority` | TaskPriority | Không | `@default(MEDIUM)` |
| `is_personal` | Boolean | Không | `@default(false)` |
| `checklist` | Json | Có | — |
| `archived_at` | DateTime | Có | `@db.DateTime(3)` |
| `id` | BigInt | Không | `@id @default(autoincrement()) @db.UnsignedBigInt` |
| `title` | String | Không | `@db.VarChar(160)` |
| `description` | String | Không | `@db.Text` |
| `status` | String | Không | `@db.VarChar(10)` |
| `due_date` | DateTime | Có | `@db.Date` |
| `assignee_id` | BigInt | Có | `@db.UnsignedBigInt` |
| `created_by` | BigInt | Không | `@db.UnsignedBigInt` |
| `version` | Int | Không | `@default(1) @db.UnsignedInt` |

Ràng buộc cấp bảng: `@@index([assigneeId], map: "task_items_assignee_idx")`.

Ràng buộc cấp bảng: `@@index([createdBy], map: "task_items_creator_idx")`.

#### task_ticket_links (TaskTicketLink)

| Cột MySQL | Kiểu logic | NULL | Ràng buộc và kiểu lưu |
|---|---|---|---|
| `task_id` | BigInt | Không | `@db.UnsignedBigInt` |
| `ticket_id` | BigInt | Không | `@db.UnsignedBigInt` |

Ràng buộc cấp bảng: `@@id([taskId, ticketId])`.

Ràng buộc cấp bảng: `@@index([ticketId], map: "idx_task_ticket_ticket")`.

#### knowledge_article_feedback (KnowledgeArticleFeedback)

| Cột MySQL | Kiểu logic | NULL | Ràng buộc và kiểu lưu |
|---|---|---|---|
| `article_id` | BigInt | Không | `@db.UnsignedBigInt` |
| `user_id` | BigInt | Không | `@db.UnsignedBigInt` |
| `reason` | String | Không | `@db.VarChar(20)` |
| `body` | String | Không | `@db.VarChar(1000)` |
| `updated_at` | DateTime | Không | `@default(now())  @db.DateTime(3)` |

Ràng buộc cấp bảng: `@@id([articleId, userId])`.

#### team_messages (TeamMessage)

| Cột MySQL | Kiểu logic | NULL | Ràng buộc và kiểu lưu |
|---|---|---|---|
| `id` | BigInt | Không | `@id @default(autoincrement()) @db.UnsignedBigInt` |
| `organization_id` | Int | Không | `@db.UnsignedTinyInt` |
| `sender_id` | BigInt | Không | `@db.UnsignedBigInt` |
| `recipient_id` | BigInt | Có | `@db.UnsignedBigInt` |
| `unit_id` | BigInt | Có | `@db.UnsignedBigInt` |
| `body` | String | Không | `@db.VarChar(2000)` |
| `attachments` | Json | Có | — |
| `created_at` | DateTime | Không | `@default(now())  @db.DateTime(3)` |

Ràng buộc cấp bảng: `@@index([organizationId, unitId, id], map: "idx_team_unit")`.

Ràng buộc cấp bảng: `@@index([organizationId, senderId, recipientId, id], map: "idx_team_dm")`.

#### team_chat_reads (TeamChatRead)

| Cột MySQL | Kiểu logic | NULL | Ràng buộc và kiểu lưu |
|---|---|---|---|
| `organization_id` | Int | Không | `@db.UnsignedTinyInt` |
| `user_id` | BigInt | Không | `@db.UnsignedBigInt` |
| `kind` | TeamChatKind | Không | — |
| `target_id` | BigInt | Không | `@db.UnsignedBigInt` |
| `message_id` | BigInt | Không | `@db.UnsignedBigInt` |

Ràng buộc cấp bảng: `@@id([organizationId, userId, kind, targetId])`.

#### bot_scenarios (BotScenario)

| Cột MySQL | Kiểu logic | NULL | Ràng buộc và kiểu lưu |
|---|---|---|---|
| `id` | BigInt | Không | `@id @default(autoincrement()) @db.UnsignedBigInt` |
| `organization_id` | Int | Không | `@db.UnsignedTinyInt` |
| `seed_key` | String | Có | `@db.VarChar(30)` |
| `category_id` | BigInt | Có | `@db.UnsignedBigInt` |
| `author_id` | BigInt | Có | `@db.UnsignedBigInt` |
| `source_id` | BigInt | Có | `@db.UnsignedBigInt` |
| `source_version` | Int | Có | `@db.UnsignedInt` |
| `version` | Int | Không | `@default(1) @db.UnsignedInt` |
| `name` | String | Không | `@db.VarChar(120)` |
| `keywords` | Json | Không | — |
| `response` | String | Không | `@db.Text` |
| `response_en` | String | Có | `@db.Text` |
| `article_id` | BigInt | Có | `@db.UnsignedBigInt` |
| `quick_replies` | Json | Không | — |
| `hits` | Int | Không | `@default(0) @db.UnsignedInt` |
| `state` | BotScenarioState | Không | — |

Ràng buộc cấp bảng: `@@unique([organizationId, seedKey], map: "uq_bot_seed")`.

Ràng buộc cấp bảng: `@@index([organizationId, state], map: "idx_bot_org_state")`.

#### smtp_settings (SmtpSetting)

| Cột MySQL | Kiểu logic | NULL | Ràng buộc và kiểu lưu |
|---|---|---|---|
| `organization_id` | Int | Không | `@id @db.UnsignedTinyInt` |
| `provider` | String | Không | `@db.VarChar(20)` |
| `host` | String | Không | `@db.VarChar(253)` |
| `port` | Int | Không | `@db.UnsignedSmallInt` |
| `secure_type` | SmtpSecurity | Không | — |
| `username` | String | Không | `@db.VarChar(254)` |
| `encrypted_password` | String | Không | `@db.VarChar(2048)` |
| `from_email` | String | Không | `@db.VarChar(254)` |
| `from_name` | String | Không | `@db.VarChar(150)` |
| `is_active` | Boolean | Không | `@default(true)` |
| `verified_at` | DateTime | Có | `@db.DateTime(3)` |

#### email_notification_rules (EmailNotificationRule)

| Cột MySQL | Kiểu logic | NULL | Ràng buộc và kiểu lưu |
|---|---|---|---|
| `organization_id` | Int | Không | `@db.UnsignedTinyInt` |
| `event_type` | String | Không | `@db.VarChar(30)` |
| `is_enabled` | Boolean | Không | `@default(true)` |
| `subject_template` | Json | Có | — |
| `body_template` | Json | Có | — |

Ràng buộc cấp bảng: `@@id([organizationId, eventType])`.

#### email_logs (EmailLog)

| Cột MySQL | Kiểu logic | NULL | Ràng buộc và kiểu lưu |
|---|---|---|---|
| `id` | BigInt | Không | `@id @default(autoincrement()) @db.UnsignedBigInt` |
| `organization_id` | Int | Không | `@db.UnsignedTinyInt` |
| `recipient` | String | Không | `@db.VarChar(254)` |
| `event_type` | String | Không | `@db.VarChar(30)` |
| `subject` | String | Không | `@db.VarChar(255)` |
| `status` | EmailDelivery | Không | — |
| `error_message` | String | Có | `@db.VarChar(500)` |
| `sent_at` | DateTime | Không | `@default(now()) @db.DateTime(3)` |

Ràng buộc cấp bảng: `@@index([organizationId, id], map: "ix_email_logs_org")`.

#### email_outbox (EmailOutbox)

| Cột MySQL | Kiểu logic | NULL | Ràng buộc và kiểu lưu |
|---|---|---|---|
| `id` | BigInt | Không | `@id @default(autoincrement()) @db.UnsignedBigInt` |
| `organization_id` | Int | Không | `@db.UnsignedTinyInt` |
| `user_id` | BigInt | Không | `@db.UnsignedBigInt` |
| `event_type` | String | Không | `@db.VarChar(30)` |
| `fields` | Json | Không | — |
| `attempts` | Int | Không | `@default(0) @db.UnsignedTinyInt` |
| `available_at` | DateTime | Không | `@default(now()) @db.DateTime(3)` |

Ràng buộc cấp bảng: `@@index([availableAt, id], map: "ix_email_outbox_ready")`.

## 6. Danh mục API đang đăng ký trong chế độ MySQL

Các URL dưới đây lấy từ router đã nạp, gồm cả đường dẫn dựng bằng vòng lặp và router lồng. Hai khai báo cùng method/URL được gộp một dòng (middleware cấp quyền có thể đăng ký riêng với handler). Tham số có dấu hai chấm được thay bằng ID hoặc giá trị tương ứng khi gọi.

### knowledge

| HTTP | Đường dẫn |
|---|---|
| GET | `/api/v1/knowledge` |
| GET | `/api/v1/knowledge/public-topics` |
| GET | `/api/v1/knowledge/link-options` |
| GET | `/api/v1/knowledge/categories` |
| GET | `/api/v1/knowledge/from-ticket/:id` |
| GET | `/api/v1/knowledge/:id/cover` |
| GET | `/api/v1/knowledge/:id/author-avatar` |
| GET | `/api/v1/knowledge/content-types` |
| POST | `/api/v1/knowledge/content-types` |
| PUT | `/api/v1/knowledge/content-types/:id` |
| DELETE | `/api/v1/knowledge/content-types/:id` |
| GET | `/api/v1/knowledge/keywords` |
| GET | `/api/v1/knowledge/incident` |
| PATCH | `/api/v1/knowledge/:id/faq-pin` |
| GET | `/api/v1/knowledge/:id` |
| POST | `/api/v1/knowledge/:id/activity` |
| GET | `/api/v1/knowledge/:id/feedback` |
| POST | `/api/v1/knowledge/:id/feedback` |
| POST | `/api/v1/knowledge/:id/share` |
| POST | `/api/v1/knowledge` |
| PUT | `/api/v1/knowledge/:id` |
| POST | `/api/v1/knowledge/:id/review` |
| DELETE | `/api/v1/knowledge/:id` |

### auth

| HTTP | Đường dẫn |
|---|---|
| GET | `/api/v1/auth/mode` |
| POST | `/api/v1/auth/forgot-password` |
| POST | `/api/v1/auth/reset-password` |
| POST | `/api/v1/auth/register` |
| POST | `/api/v1/auth/activate` |
| POST | `/api/v1/auth/login` |
| POST | `/api/v1/auth/refresh` |
| POST | `/api/v1/auth/logout` |
| GET | `/api/v1/auth/me` |
| GET | `/api/v1/auth/my-organizations` |
| PATCH | `/api/v1/auth/me` |
| PATCH | `/api/v1/auth/me/password` |
| POST | `/api/v1/auth/complete-password-change` |

### mail

| HTTP | Đường dẫn |
|---|---|
| POST | `/api/v1/mail/inbound` |

### profile

| HTTP | Đường dẫn |
|---|---|
| GET | `/api/v1/profile/theme` |
| PUT | `/api/v1/profile/theme` |
| GET | `/api/v1/profile` |
| PATCH | `/api/v1/profile` |
| POST | `/api/v1/profile/avatar` |
| GET | `/api/v1/profile/avatar` |

### tasks

| HTTP | Đường dẫn |
|---|---|
| GET | `/api/v1/tasks/tickets` |
| GET | `/api/v1/tasks` |
| POST | `/api/v1/tasks` |
| PATCH | `/api/v1/tasks/:id` |
| DELETE | `/api/v1/tasks/:id` |

### categories

| HTTP | Đường dẫn |
|---|---|
| GET | `/api/v1/categories` |
| PATCH | `/api/v1/categories/batch-state` |
| GET | `/api/v1/categories/:id` |
| GET | `/api/v1/categories/:id/usage` |
| POST | `/api/v1/categories` |
| PATCH | `/api/v1/categories/:id` |

### settings

| HTTP | Đường dẫn |
|---|---|
| GET | `/api/v1/settings/ticket-number-rules` |
| PUT | `/api/v1/settings/ticket-number-rules/:id` |
| GET | `/api/v1/settings/sla` |
| PUT | `/api/v1/settings/sla` |

### settings/email

| HTTP | Đường dẫn |
|---|---|
| GET | `/api/v1/settings/email` |
| PUT | `/api/v1/settings/email` |
| DELETE | `/api/v1/settings/email` |
| POST | `/api/v1/settings/email/verify` |
| POST | `/api/v1/settings/email/test` |
| GET | `/api/v1/settings/email/rules` |
| PUT | `/api/v1/settings/email/rules/:event` |
| GET | `/api/v1/settings/email/logs` |

### system-monitor

| HTTP | Đường dẫn |
|---|---|
| GET | `/api/v1/system-monitor/stream` |

### tickets

| HTTP | Đường dẫn |
|---|---|
| GET | `/api/v1/tickets/number-preview` |
| GET | `/api/v1/tickets/:ticketId/attachments/:attachmentId` |
| GET | `/api/v1/tickets/:ticketId/mentions` |
| GET | `/api/v1/tickets/:ticketId/comments` |
| POST | `/api/v1/tickets/:ticketId/comments` |
| POST | `/api/v1/tickets/:ticketId/supplement` |
| POST | `/api/v1/tickets/archive` |
| GET | `/api/v1/tickets/dispatch-overview` |
| GET | `/api/v1/tickets/folders` |
| GET | `/api/v1/tickets/overview-workload` |
| GET | `/api/v1/tickets/technicians` |
| POST | `/api/v1/tickets/batch` |
| GET | `/api/v1/tickets/routing-options` |
| GET | `/api/v1/tickets/handling-units` |
| GET | `/api/v1/tickets/:id/routing-options` |
| PUT | `/api/v1/tickets/:id/routing` |
| PUT | `/api/v1/tickets/:id/claim` |
| PUT | `/api/v1/tickets/:id/transfer` |
| GET | `/api/v1/tickets/:id/assignee` |
| PUT | `/api/v1/tickets/:id/assignee` |
| PUT | `/api/v1/tickets/:id/priority` |
| PUT | `/api/v1/tickets/:id/triage` |
| PUT | `/api/v1/tickets/:id/classification` |
| POST | `/api/v1/tickets/:id/transitions` |
| PUT | `/api/v1/tickets/:id/sla-hold` |
| POST | `/api/v1/tickets/:id/feedback` |
| GET | `/api/v1/tickets/:id/history` |
| PATCH | `/api/v1/tickets/:id` |
| GET | `/api/v1/tickets` |
| GET | `/api/v1/tickets/:id` |
| POST | `/api/v1/tickets` |

### directory

| HTTP | Đường dẫn |
|---|---|
| GET | `/api/v1/directory` |

### notifications

| HTTP | Đường dẫn |
|---|---|
| GET | `/api/v1/notifications/stream` |
| GET | `/api/v1/notifications` |
| PATCH | `/api/v1/notifications/read` |

### team-chat

| HTTP | Đường dẫn |
|---|---|
| GET | `/api/v1/team-chat/directory` |
| GET | `/api/v1/team-chat/avatar/:id` |
| GET | `/api/v1/team-chat/:kind/:id` |
| PUT | `/api/v1/team-chat/:kind/:id/read` |
| GET | `/api/v1/team-chat/:kind/:id/messages/:messageId/attachments/:file` |
| POST | `/api/v1/team-chat/:kind/:id` |

### live-support

| HTTP | Đường dẫn |
|---|---|
| GET | `/api/v1/live-support` |
| GET | `/api/v1/live-support/queue` |
| GET | `/api/v1/live-support/tickets/:id` |
| GET | `/api/v1/live-support/tickets/:id/messages/:messageId/attachments/:file` |
| GET | `/api/v1/live-support/:id/messages/:messageId/attachments/:file` |
| GET | `/api/v1/live-support/:id/avatar` |
| GET | `/api/v1/live-support/:id/context` |
| GET | `/api/v1/live-support/:id` |
| POST | `/api/v1/live-support` |
| POST | `/api/v1/live-support/:id/typing` |
| POST | `/api/v1/live-support/:id/messages` |
| POST | `/api/v1/live-support/:id/quick-reply` |
| POST | `/api/v1/live-support/:id/end` |
| POST | `/api/v1/live-support/:id/handoff` |
| POST | `/api/v1/live-support/:id/claim` |
| POST | `/api/v1/live-support/:id/close` |
| POST | `/api/v1/live-support/:id/resolve-bot` |
| GET | `/api/v1/live-support/:id/conversion-draft` |
| POST | `/api/v1/live-support/:id/convert` |
| POST | `/api/v1/live-support/:id/rate` |

### bot-scenarios

| HTTP | Đường dẫn |
|---|---|
| GET | `/api/v1/bot-scenarios` |
| POST | `/api/v1/bot-scenarios/simulate` |
| POST | `/api/v1/bot-scenarios` |
| PUT | `/api/v1/bot-scenarios/:id` |
| PATCH | `/api/v1/bot-scenarios/:id/state` |

### users

| HTTP | Đường dẫn |
|---|---|
| GET | `/api/v1/users/:id/categories` |
| PUT | `/api/v1/users/:id/categories` |
| PATCH | `/api/v1/users/batch-state` |
| POST | `/api/v1/users/account-lookup` |
| PATCH | `/api/v1/users/:id/membership` |
| GET | `/api/v1/users/manager-choices` |
| POST | `/api/v1/users/:id/invitation` |
| GET | `/api/v1/users/:id/avatar` |
| POST | `/api/v1/users/:id/avatar` |
| DELETE | `/api/v1/users/:id/avatar` |
| GET | `/api/v1/users` |
| GET | `/api/v1/users/:id` |
| POST | `/api/v1/users` |
| PATCH | `/api/v1/users/:id` |

### organizations

| HTTP | Đường dẫn |
|---|---|
| GET | `/api/v1/organizations/roles/choices` |
| GET | `/api/v1/organizations/roles` |
| PUT | `/api/v1/organizations/roles/default/:role` |
| PUT | `/api/v1/organizations/roles/default/:role/state` |
| POST | `/api/v1/organizations/roles` |
| PUT | `/api/v1/organizations/roles/:id` |
| DELETE | `/api/v1/organizations/roles/:id` |
| GET | `/api/v1/organizations/units` |
| POST | `/api/v1/organizations/units` |
| PUT | `/api/v1/organizations/units/:id` |
| DELETE | `/api/v1/organizations/units/:id` |
| GET | `/api/v1/organizations/employee-numbering/preview` |
| GET | `/api/v1/organizations/employee-numbering` |
| PUT | `/api/v1/organizations/employee-numbering` |
| GET | `/api/v1/organizations` |
| PUT | `/api/v1/organizations` |

### reports

| HTTP | Đường dẫn |
|---|---|
| GET | `/api/v1/reports/filters` |
| GET | `/api/v1/reports/summary` |
| GET | `/api/v1/reports/tickets` |

### backups

| HTTP | Đường dẫn |
|---|---|
| GET | `/api/v1/backups/snapshot` |
| GET | `/api/v1/backups` |
| POST | `/api/v1/backups` |
| PUT | `/api/v1/backups/schedule` |
| POST | `/api/v1/backups/schedule/check` |
| GET | `/api/v1/backups/:id/download` |
| POST | `/api/v1/backups/:id/restore` |
| DELETE | `/api/v1/backups/:id` |

### Quyền gốc theo vai trò

- **ADMIN** — `ticket:list`, `ticket:view`, `ticket:create`, `ticket:close`, `ticket:comment`, `chat:list`, `chat:view`, `chat:create`, `chat:edit`, `ticket:archive`, `ticket:merge`, `member:list`, `member:view`, `member:create`, `member:edit`, `department:list`, `department:create`, `department:edit`, `department:archive`, `report:list`, `settings:sla`, `settings:numbering`, `category:manage`, `roles:manage`, `organization:edit`, `knowledge:list`, `task:list`, `task:edit`, `knowledge:contribute`, `ticket:assign`, `ticket:priority`, `knowledge:review`, `scenario:list`, `scenario:write`, `scenario:manage`.
- **DISPATCHER** — `ticket:list`, `ticket:view`, `ticket:create`, `ticket:close`, `ticket:comment`, `chat:list`, `chat:view`, `chat:create`, `chat:edit`, `ticket:assign`, `ticket:priority`, `chat:queue`, `chat:claim`, `chat:close`, `chat:convert`, `knowledge:list`, `scenario:list`, `scenario:write`.
- **TECHNICIAN** — `ticket:list`, `ticket:view`, `ticket:create`, `ticket:close`, `ticket:comment`, `chat:list`, `chat:view`, `chat:create`, `chat:edit`, `knowledge:list`, `task:list`, `task:edit`, `knowledge:contribute`, `ticket:edit`, `ticket:claim`, `ticket:route`.
- **USER** — `ticket:list`, `ticket:view`, `ticket:create`, `ticket:close`, `ticket:comment`, `chat:list`, `chat:view`, `chat:create`, `chat:edit`, `knowledge:list`.

## 7. Đối chiếu mã nguồn và kịch bản kiểm chứng

Các đường dẫn dưới đây tính từ thư mục gốc. Test được liệt kê theo khai báo để truy dấu hành vi; danh sách không chứng nhận kết quả chạy.

### categories.test.js

- category API validates, creates, filters, updates and reports errors

### mysql-workflow.test.js

- MySQL enforces organization roles, sessions and ticket workflows
- IT direct and department channels require authorized membership
- task details persist and private reminders are scoped to their creator
- knowledge contributions stay private until reviewed
- report data and independent filter options come from MySQL
- ticket search and transactional batch workflows
- organization units and atomic member and category status changes
- administrators can reclassify an open ticket and assign qualified staff
- password recovery sends a one-use link and revokes active sessions
- structured scenarios require review, match device intents and protect live attachments
- FAQ and Guides retain distinct metadata
- live support routes a bot chat to a dispatcher and converts it exactly once
- custom role data scope applies to ticket and task access independently of permissions
- work queue honors individual technical specialties
- department routing separates the archive, self-claim, and transfer
- default roles are additive and require atomic replacement before deactivation

### sla-policy.test.js

- SLA uses Vietnam working hours, breaks, weekends and holidays
- resolution pause excludes working time without erasing a breach
- SLA goals support continuous coverage and extended shifts

### system-monitor.test.js

- runtime keeps only the latest 500 logs and measures the full traffic window

### workspace.test.js

- demo user and ticket management preserves state on a stale update
- ticket attachments and status history are saved together
- bulk delete validates the whole selection and keeps archived data in backup
- inactive categories and accounts remain visible on existing requests

### Bản đồ triển khai backend

- **accounts** — `accounts.routes.js`, `profile.routes.js`.
- **auth** — `auth.repository.js`, `auth.routes.js`, `temporary-password.js`, `username.js`.
- **backups** — `backup-data.js`, `backup.routes.js`, `backup.service.js`, `maintenance.js`, `restore.js`, `restore-foreign-keys.js`.
- **categories** — `category.controller.js`, `category.routes.js`, `category.service.js`, `category.validator.js`, `demo.repository.js`, `hierarchy.js`, `mysql.repository.js`.
- **knowledge** — `article-excerpt.js`, `content-types.js`, `routes.js`, `search.js`.
- **live-support** — `bot-scenarios.js`, `live-support.routes.js`, `live-support.service.js`, `scenario.routes.js`, `scenarios.json`.
- **monitor** — `container-logs.js`, `routes.js`, `runtime.js`.
- **notifications** — `inbox.js`, `incoming-mail.js`, `mail-rules.js`, `mail-templates.json`, `outgoing-mail.js`, `sla-warnings.js`, `smtp.js`, `smtp.routes.js`, `system-mail-templates.json`.
- **organizations** — `access-roles.routes.js`, `activation.js`, `employee-numbering.js`, `members.repository.js`, `membership-history.js`, `organization.routes.js`, `permissions.js`, `team-chat.routes.js`, `units.routes.js`.
- **sla** — `clock.js`, `policy.js`, `sla.routes.js`.
- **tasks** — `task.routes.js`.
- **tickets** — `actions.js`, `assignment-policy.js`, `attachments.js`, `auto-assignment.js`, `chat-session.js`, `comments.js`, `mysql.repository.js`, `numbering.js`, `priority-rules.json`, `priority.js`, `reports.routes.js`, `resolution.js`, `ticket-access.js`, `ticket-status.js`, `tickets.js`, `unit-scope.js`.
- **users** — `users.js`.

### Bản đồ màn hình Angular

- **auth** — `login.ts`, `my-organizations.ts`, `onboarding.ts`, `password-recovery.ts`.
- **backups** — `backup-detail-modal.ts`, `backup-scheduler.ts`, `backups.ts`.
- **categories** — `catalog.ts`, `categories-page.ts`.
- **directory** — `access-roles.ts`, `directory-numbering.ts`, `directory-page.ts`.
- **help-center** — `help-articles.ts`, `help-home.ts`, `my-requests.ts`.
- **knowledge** — `article-content.ts`, `article-cover.ts`, `article-editor-engine.ts`, `article-editor.ts`, `article-html.ts`, `article-select.ts`, `content-type-manager.ts`, `help-search-suggestions.ts`, `keyword-field.ts`, `knowledge-links.ts`, `knowledge-page.ts`, `knowledge.service.ts`.
- **live-support** — `bot-scenarios.ts`, `live-support.ts`.
- **notifications** — `inbox-page.ts`, `notification-bell.ts`, `notifications.ts`, `team-chat-access.ts`, `team-chat.ts`.
- **organization** — `members.ts`, `org-canvas.ts`, `organization.ts`, `unit-tree.ts`.
- **overview** — `admin-dashboard.ts`, `dispatcher-home.ts`, `pages.ts`, `report-spreadsheet.ts`, `reports.ts`, `role-dashboard.ts`.
- **profile** — `profile.ts`.
- **settings** — `email-settings.ts`, `employee-numbering.ts`, `settings-nav.ts`, `settings-page.ts`, `sla-settings.ts`, `theme-settings.ts`, `ticket-number-settings.ts`.
- **system-monitor** — `system-monitor.ts`.
- **tasks** — `dispatch-board.ts`, `tasks.ts`.
- **workspace** — `bulk-actions.ts`, `drawer-conversation.ts`, `folder-colors.ts`, `quick-ticket.ts`, `ticket-actions.ts`, `ticket-folders.ts`, `ticket-quick-actions.ts`, `ticket-sla.ts`, `ticket-supplement.ts`, `workspace.ts`.

## 8. Chi tiết dùng để đặc tả ca sử dụng và thông điệp UML

### Hợp đồng giao tiếp của các thao tác trọng tâm

| Thao tác | Đầu vào và quy tắc | Kết quả quan sát được |
|---|---|---|
| Đăng nhập và duy trì phiên | Cookie access có hiệu lực 15 phút, path /api/v1. Cookie refresh có path /api/v1/auth, thời hạn cấu hình từ 1–30 ngày, mặc định 7. Cookie HttpOnly, SameSite=Strict, Secure ở production. Backend lưu digest của refresh token khi tạo phiên. | UI khởi tạo session, lấy danh tính, chọn trang chủ theo vai trò/quyền. Guard giao diện và middleware API đều tham gia. |
| Liệt kê tài nguyên có phân trang | page mặc định 1, pageSize mặc định 20, tối đa 100; chuỗi search tối đa 100 ký tự; sortOrder asc/desc. Ticket mở rộng lọc mã phiếu, ưu tiên, danh mục, ngày tạo, người gửi, người nhận, hàng chờ và đơn vị xử lý. | Trả trang dữ liệu và tổng số bản ghi/trang; điều kiện truy cập vẫn áp dụng khi có bộ lọc. |
| Tạo/sửa danh mục | code khi tạo dài 1–30, chỉ gồm A–Z, 0–9 và dấu gạch dưới. name dài 1–100. Có parentId và requireResolutionImage. Sửa cho phép name, isActive, parentId hoặc cờ ảnh; cần ít nhất một trường. | Danh mục tạo thành cây; cờ ảnh được kiểm tra ở bước giải quyết ticket. |
| Upload ticket | multipart/form-data có một trường ticket chứa chuỗi JSON và các phần attachments. Tối đa 5 tệp và tổng 50.000.000 byte. | Multer lưu tệp trên đĩa; MySQL lưu thông tin tham chiếu. Tải về đi qua kiểm tra quyền xem ticket; lỗi kích thước có thể trả 413. |
| PUT …/routing, …/claim, …/transfer | routing nhận version, unitId và assigneeId có thể null, note tùy chọn. claim nhận version. transfer cần version, unitId có thể null và note có nội dung. | Kiểm tra quyền tương ứng, ticket nhìn thấy được, người/đơn vị hợp lệ; kết quả có thể làm thay đổi tập phiếu người thao tác được thấy. |
| POST …/transitions | version và toStatus; note tối đa 2.000 ký tự. cause, causeCode, resolutionCode và firstContact dành cho RESOLVED. Mã nguyên nhân: USER_ACTION, HARDWARE, NETWORK, SOFTWARE, CONFIGURATION, OTHER. Mã xử lý: GUIDED, RESTARTED, PERMISSION_GRANTED, REPLACED, PATCHED, CONFIGURED, OTHER. | 403 với sai tác nhân; 409 khi version hoặc bước chuyển xung đột; 422 nếu thiếu nội dung nghiệp vụ. |
| PUT …/sla-hold | version, note 1–2.000 ký tự, reason là MAINTENANCE/THIRD_PARTY để dừng hoặc null để tiếp tục. Phải đang IN_PROGRESS và có hạn giải quyết. | Ghi SLA_PAUSED hoặc SLA_RESUMED, tăng version. Nếu thao tác lặp trái với trạng thái đồng hồ thì trả 409. |
| POST …/feedback | helpful bắt buộc, rating tùy chọn từ 1 đến 5, note tối đa 500 ký tự. | Backend khóa ticket, kiểm tra CLOSED và chưa có sự kiện đánh giá; đánh giá lần nữa trả 409. |
| GET …/reports/summary | Khoảng ngày start–end tính theo ngày tạo phiếu; có thể chọn ngày trong khoảng và so sánh với kỳ trước cùng độ dài. | Trả rows, groups, total, previous. Nhóm theo danh mục, phòng của người gửi, kỹ thuật viên và SLA. Tỷ lệ hoàn thành = số hoàn thành trước cuối kỳ / số tiếp nhận × 100. Thời lượng là trung bình số mili giây của phiếu hoàn thành có thời lượng hợp lệ. Tỷ lệ SLA dùng mẫu số là các phiếu đủ điều kiện đánh giá. Mẫu số rỗng trả null. |

### Những điều kiện thay đổi kết quả dù cùng gọi một endpoint

- **Phạm vi phiếu.** Trong tổ chức, scope PERSONAL xét người gửi hoặc người phụ trách. DEPARTMENT thêm phiếu có đơn vị xử lý trùng đơn vị thành viên. Với vai trò mặc định, điều phối viên xem các trạng thái đang hoạt động (gồm RESOLVED) hoặc phiếu mình gửi. Người dùng thông thường xem phiếu mình gửi. Hàng chờ kỹ thuật viên xét phiếu chưa giao ở NEW/IN_PROGRESS/PENDING_CUSTOMER, đơn vị đích, cờ định tuyến thủ công và điều kiện chuyên môn. Chuyên môn có xét các danh mục con.
- **Chia sẻ kiến thức.** Khi người đóng góp sửa bài đã đăng, hệ thống có thể tạo bản đề xuất chứa source_article_id và source_updated_at. Lúc duyệt bản sửa, backend chỉ cập nhật bài nguồn nếu vẫn đang đăng, chưa lưu trữ và thời điểm cập nhật còn khớp. Khi chia sẻ hướng dẫn vào ticket, bài INTERNAL được đưa vào trao đổi nội bộ.
- **Chat nội bộ.** Cần ticket:view và tư cách nhân sự hỗ trợ phù hợp. Directory lọc trong cùng tổ chức, tài khoản hoạt động và đã có mật khẩu. Admin có thể thấy các kênh đơn vị đang hoạt động của tổ chức, nhân sự khác bị giới hạn theo đơn vị. Gửi tin dùng kind direct/unit và ID đích. Dấu đã đọc lưu theo vị trí messageId.
- **Chuyển chat thành ticket.** Điều phối viên đang phụ trách cung cấp title, categoryId và tùy chọn định tuyến. Nếu chỉ định người/đơn vị thì cần thêm ticket:assign. Trong cùng transaction, backend khóa phiên, kiểm tra người phụ trách, lấy tối đa bốn tin đầu của người gửi/điều phối viên theo ID để ghép mô tả; thiếu nội dung dùng title. Tạo ticket với người yêu cầu là chủ phiên, định tuyến nếu có, lưu ticket_id vào phiên rồi đóng với lý do CONVERTED. Gọi lại với phiên đã liên kết trả ID cũ. Transcript đầy đủ vẫn thuộc phiên chat.
- **Vai trò của phòng ban trong báo cáo.** Với bộ nhóm department, truy vấn dùng requesterUnitId. Khi vẽ hoặc đặt tên biểu đồ, dùng “đơn vị của người gửi”. handlingUnitId có ý nghĩa “đơn vị xử lý” trong nghiệp vụ định tuyến.

### Sơ đồ ca sử dụng rút gọn

~~~mermaid
flowchart LR
  U[Người gửi] --> C([Tạo yêu cầu])
  U --> S([Bổ sung thông tin])
  U --> V([Xác nhận hoặc mở lại])
  D[Điều phối viên] --> R([Phân công và chuyển tuyến])
  D --> H([Nhận chat và chuyển thành ticket])
  T[Kỹ thuật viên được giao] --> P([Xử lý yêu cầu])
  T --> K([Đề xuất bài hướng dẫn])
  A[Quản trị viên] --> Q([Duyệt nội dung])
  A --> B([Xem báo cáo và phục hồi dữ liệu])
  O[Chủ tổ chức] --> N([Cấu hình quy tắc số ticket])
~~~

### Sequence duyệt bản sửa một bài đã xuất bản

~~~mermaid
sequenceDiagram
  actor T as Người đóng góp
  actor A as Quản trị viên
  participant API as Knowledge API
  participant DB as MySQL
  T->>API: Gửi nội dung sửa cho bài đã đăng
  API->>DB: Lưu đề xuất cùng ID và thời điểm cập nhật bài gốc
  A->>API: Duyệt đề xuất PENDING_REVIEW
  API->>DB: Kiểm tra đề xuất trong giao dịch
  alt Trả về để chỉnh sửa
    API->>DB: Chuyển đề xuất sang DRAFT
  else Chấp thuận và bản nguồn còn khớp
    API->>DB: Cập nhật bài nguồn
  else Bản nguồn đã thay đổi
    API-->>A: Báo xung đột
  end
~~~

## 9. Khóa ngoại trong script khởi tạo MySQL

Bảng này đọc từ cả CREATE TABLE và ALTER TABLE trong tram-ho-tro-schema.sql. Dùng để kiểm tra tên cột nối, khóa ghép và hành vi xóa khi vẽ ERD vật lý cho cách triển khai bằng script SQL. Nếu triển khai bằng migration, trạng thái cuối của database còn phụ thuộc các migration đã áp dụng.

| Bảng con | Khóa ngoại | Bảng cha | Cột đích | ON DELETE |
|---|---|---|---|---|
| organization_units | organization_id | organizations | id | Mặc định |
| organization_units | organization_id, parent_id | organization_units | organization_id, id | Mặc định |
| organization_members | user_id | users | id | Mặc định |
| organization_members | organization_id | organizations | id | Mặc định |
| organization_members | organization_id, unit_id | organization_units | organization_id, id | Mặc định |
| user_roles | user_id | users | id | RESTRICT |
| user_roles | role_id | roles | id | RESTRICT |
| auth_sessions | user_id | users | id | RESTRICT |
| categories | parent_id | categories | id | SET NULL |
| sla_settings | organization_id | organizations | id | RESTRICT |
| technician_categories | user_id | users | id | RESTRICT |
| technician_categories | category_id | categories | id | RESTRICT |
| content_types | organization_id | organizations | id | Mặc định |
| knowledge_articles | organization_id | organizations | id | Mặc định |
| knowledge_articles | author_id | users | id | Mặc định |
| knowledge_articles | category_id | categories | id | Mặc định |
| knowledge_article_activity | article_id | knowledge_articles | id | CASCADE |
| knowledge_article_activity | user_id | users | id | Mặc định |
| tickets | requester_id | users | id | RESTRICT |
| tickets | assignee_id | users | id | RESTRICT |
| tickets | category_id | categories | id | RESTRICT |
| ticket_comments | ticket_id | tickets | id | RESTRICT |
| ticket_comments | author_id | users | id | RESTRICT |
| ticket_attachments | comment_id | ticket_comments | id | RESTRICT |
| ticket_attachments | ticket_id | tickets | id | RESTRICT |
| ticket_attachments | uploader_id | users | id | RESTRICT |
| ticket_events | ticket_id | tickets | id | RESTRICT |
| ticket_events | actor_id | users | id | RESTRICT |
| notifications | user_id | users | id | RESTRICT |
| notifications | ticket_id | tickets | id | RESTRICT |
| user_profiles | user_id | users | id | Mặc định |
| task_items | assignee_id | users | id | Mặc định |
| task_items | created_by | users | id | Mặc định |
| task_ticket_links | task_id | task_items | id | CASCADE |
| task_ticket_links | ticket_id | tickets | id | CASCADE |
| live_support_sessions | organization_id | organizations | id | Mặc định |
| live_support_sessions | requester_id | users | id | Mặc định |
| live_support_sessions | dispatcher_id | users | id | Mặc định |
| live_support_sessions | ticket_id | tickets | id | SET NULL |
| live_support_messages | session_id | live_support_sessions | id | CASCADE |
| access_roles | organization_id | organizations | id | Mặc định |
| organization_members | organization_id, access_role_id | access_roles | organization_id, id | Mặc định |
| tickets | handling_unit_id | organization_units | id | Mặc định |
| default_access_roles | organization_id | organizations | id | Mặc định |
| knowledge_articles | content_type_id | content_types | id | Mặc định |

### Dữ liệu kho tri thức khởi tạo

Docker nhập 60 bài vào MySQL từ [dataset FAQ](../../../../src/backend/data/it-helpdesk-faq.json). Bộ Tin tức & Hướng dẫn nhập thêm 30 bài, giữ ngày xuất bản, tác giả, từ khóa, nguồn và ghim bài khẩn cấp. Hai bộ giữ mã bài gốc làm khóa nhập lại. Help Center tìm theo mã lỗi và từ khóa. Bot dùng cùng chỉ mục để gợi ý bài đã xuất bản. Tìm hiểu thêm về [cấu trúc dữ liệu](database-design.md).


## 10. Ghi chú cập nhật so với bản mô tả cũ

- Vai trò thành viên hiện gồm ADMIN, DISPATCHER, TECHNICIAN và USER. Quy tắc đánh số phiếu do Quản trị viên cấu hình qua `requireAdmin`.
- Chế độ MySQL hiện tại là đường chạy của máy chủ. `demo` chỉ được chấp nhận khi chạy test.
- Nghiệp vụ ticket có endpoint riêng cho phân công, chuyển tuyến, triage, phân loại, chuyển trạng thái, tạm dừng SLA và phản hồi. PATCH tổng quát ticket bị chặn ở chế độ MySQL.
- Task, live support, chat nội bộ, vai trò truy cập tùy chỉnh, loại nội dung tri thức, báo cáo và job phân công tự động đều có mã backend và giao diện riêng trong snapshot hiện tại.
- Cập nhật đến 12/12/2026: bổ sung cấu hình SMTP & quy tắc/hàng đợi gửi email theo sự kiện (`smtp_settings`, `email_notification_rules`, `email_outbox`, `email_logs`), giám sát API/runtime & `containerLogs` qua SSE (`/api/v1/system-monitor/stream`), mật khẩu tạm thời (`mustChangePassword`), vòng đời thành viên tổ chức (`organization_membership_periods`), `published_at` & metadata FAQ cho kho tri thức, `conversion-draft` cho live support, index `idx_tickets_live_created` tối ưu lọc ngày báo cáo, kiểm tra khóa ngoại khi phục hồi MySQL (`restore-foreign-keys.js`) và cài đặt giao diện cá nhân (`/api/v1/profile/theme`).
- Các màn hình, API và mô hình DB trong tài liệu này phản ánh mã nguồn trên đĩa. Cần áp dụng migration tương ứng trên môi trường triển khai trước khi dùng làm sơ đồ mô tả một database cụ thể.

## Phục hồi toàn hệ thống

Người vận hành dùng `setup/disaster-recovery.mjs` để lưu toàn bộ schema MySQL, tài khoản, phiên, cấu hình Compose và các volume tệp vào gói mã hóa. Luồng phục hồi kiểm tra tất cả khóa ngoại trên schema thử trước khi ghi vào schema ứng dụng trống. Gói ZIP trên web vẫn dùng cho dữ liệu nghiệp vụ tại chỗ.
