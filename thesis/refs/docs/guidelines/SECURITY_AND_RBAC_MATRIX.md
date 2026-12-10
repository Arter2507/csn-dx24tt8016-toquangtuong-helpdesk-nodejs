# Ma trận Phân quyền & Bảo mật (Security & RBAC Matrix) — Trạm Hỗ Trợ

> **Nguồn đối chiếu thực tế:** `local/src/backend/src/modules/organizations/permissions.js`, `local/src/backend/src/modules/tickets/ticket-access.js`, `local/src/backend/src/app.js`, `local/src/frontend/src/app/app.routes.ts`, `local/src/frontend/src/app/core/auth/session.ts`.

---

## 1. Hệ thống Vai trò & Trạng thái Tài khoản

Vai trò Nhân viên dùng mã USER trong API/MySQL. ADMIN là cấp quản trị tổ chức và cấu hình hệ thống, bao gồm quy tắc đánh số phiếu.

| Trạng thái / Vai trò | Điều kiện xác định trong CSDL (`auth.repository.js`) | Ý nghĩa |
| :--- | :--- | :--- |
| **Guest** | Chưa có cookie hợp lệ | Chỉ truy cập đăng nhập, đăng ký, khôi phục mật khẩu và kích hoạt |
| **`UNASSIGNED`** | `users.is_active = 1`, chưa có dòng trong `organization_members` | Đã đăng ký nhưng chờ `ADMIN` cấp quyền vào tổ chức |
| **`USER`** | `organization_members.role = 'USER'` (rank 3) | Người dùng cuối gửi và theo dõi yêu cầu của chính mình |
| **`TECHNICIAN`** | `organization_members.role = 'TECHNICIAN'` (rank 2) | Chuyên viên xử lý phiếu được gán, xem KB nội bộ và nhiệm vụ nhóm |
| **`DISPATCHER`** | `organization_members.role = 'DISPATCHER'` (rank 1) | Tổng đài viên tiếp nhận chat, chuyển thành phiếu và điều phối chuyên viên |
| **`ADMIN`** | `organization_members.role = 'ADMIN'` (rank 0) | Quản trị viên giám sát phiếu, quản lý nhân sự cấp dưới, danh mục, SLA, KB, báo cáo và sao lưu |

---

## 2. Ma trận Phân quyền Theo Tài nguyên & API (`DATA_SOURCE=mysql`)

Ký hiệu: **✅** Được phép · **🔒** Giới hạn theo sở hữu/phụ trách (Row-level) · **❌** Bị từ chối (`403 FORBIDDEN` / `401`)

| Tài nguyên / Thao tác | Guest | `UNASSIGNED` | `USER` | `TECHNICIAN` | `DISPATCHER` | `ADMIN` |
| :--- | :---: | :---: | :---: | :---: | :---: | :---: |
| **Xác thực & Hồ sơ cá nhân** | | | | | | |
| Đăng ký / Kích hoạt / Đăng nhập (`/auth/*`) | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ |
| Yêu cầu email và đặt lại mật khẩu | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ |
| Xem/Sửa tên & đổi mật khẩu (`/auth/me*`) | ❌ | ✅ | ✅ | ✅ | ✅ | ✅ |
| Xem/Sửa hồ sơ & Avatar của mình (`/profile*`) | ❌ | ✅ | ✅ | ✅ | ✅ | ✅ |
| Xem lịch sử công tác của mình (`GET /auth/my-organizations`) | ❌ | ✅ | ✅ | ✅ | ✅ | ✅ |
| **Tổ chức & Nhân sự** | | | | | | |
| Xem thông tin tổ chức & đơn vị (`GET /organizations*`) | ❌ | ❌ | ❌ | ❌ | ❌ | ✅ |
| Sửa thông tin tổ chức | ❌ | ❌ | ❌ | ❌ | ❌ | ✅ |
| Thêm/Sửa/Xóa mềm phòng ban (`/organizations/units`) | ❌ | ❌ | ❌ | ❌ | ❌ | ✅ |
| Xem/Thêm/Sửa/Mời lại nhân sự (`/users*`) | ❌ | ❌ | ❌ | ❌ | ❌ | Xem nhân sự, mời và cấp lại liên kết, sửa thông tin công tác cấp dưới. |
| Xác nhận liên kết, gỡ, khóa hoặc khôi phục quyền tại tổ chức | ❌ | ❌ | ❌ | ❌ | ❌ | ✅ Với nhân sự có quyền quản lý |
| Xem nhật ký giám sát qua SSE (`GET /system-monitor/stream`) | ❌ | ❌ | ❌ | ❌ | ❌ | ✅ |
| Gán chuyên môn KTV (`PUT /users/:id/categories`) | ❌ | ❌ | ❌ | ❌ | ❌ | ✅ |
| Xem danh bạ thu gọn (`GET /directory`) | ❌ | ❌ | 🔒 *(Liên quan ticket)* | 🔒 *(Liên quan ticket)* | ✅ | ✅ |
| **Danh mục, Quy tắc & SLA** | | | | | | |
| Xem danh mục (`GET /categories`) | ❌ | ❌ | ✅ | ✅ | ✅ | ✅ |
| Tạo/Sửa/Bật-tắt danh mục (`/categories*`) | ❌ | ❌ | ❌ | ❌ | ❌ | ✅ |
| Cấu hình quy tắc đánh số (`/settings/ticket-number-rules*`) | ❌ | ❌ | ❌ | ❌ | ❌ | ✅ |
| Xem/Sửa cấu hình SLA (`/settings/sla`) | ❌ | ❌ | ❌ | ❌ | ❌ | ✅ |
| **Yêu cầu Hỗ trợ (Tickets)** | | | | | | |
| Tạo phiếu (`POST /tickets`) & Xem trước mã | ❌ | ❌ | ✅ | ✅ | ✅ | ✅ |
| Xem danh sách phiếu (`GET /tickets`) | ❌ | ❌ | 🔒 *(Của mình)* | 🔒 *(Của mình, được giao hoặc tóm tắt phiếu chờ nhận đúng phòng ban và chuyên môn)* | ✅ | ✅ |
| Xem chi tiết, lịch sử và tệp của phiếu (`GET /tickets/:id*`) | ❌ | ❌ | 🔒 *(Của mình)* | 🔒 *(Của mình hoặc được giao)* | 🔒 *(Theo phạm vi điều phối)* | ✅ |
| Xem thư mục phiếu (`GET /tickets/folders`) | ❌ | ❌ | ❌ | 🔒 *(Của mình, đang được giao hoặc chờ nhận đúng phòng ban và chuyên môn)* | ✅ | ✅ |
| Sửa nội dung và tệp gốc của phiếu đã gửi | ❌ | ❌ | ❌ | ❌ | ❌ | ❌ |
| Sửa `priority` (dành cho Dispatcher) | ❌ | ❌ | ❌ | ❌ | ✅ | ❌ |
| Phân công / chuyển phiếu (`assignee`) | ❌ | ❌ | ❌ | ❌ | ✅ | ✅ |
| Đổi loại phiếu đang mở (`classification`) | ❌ | ❌ | ❌ | ❌ | ❌ | ✅ |
| Đổi danh mục phiếu đã gửi | ❌ | ❌ | ❌ | ❌ | ❌ | ❌ |
| Gộp nhiều phiếu | ❌ | ❌ | ❌ | ❌ | ❌ | ✅ |
| Xóa mềm phiếu (`POST /tickets/archive`) | ❌ | ❌ | ❌ | ❌ | ❌ | ✅ |
| Chuyển `NEW → IN_PROGRESS → PENDING_CUSTOMER → RESOLVED` | ❌ | ❌ | ❌ | 🔒 *(Được gán)* | ❌ | ❌ |
| Chuyển `RESOLVED → CLOSED` hoặc mở lại `IN_PROGRESS` | ❌ | ❌ | 🔒 *(Người gửi)* | 🔒 *(Nếu là người gửi)* | 🔒 *(Nếu là người gửi)* | 🔒 *(Nếu là người gửi)* |
| Bổ sung thông tin khi được yêu cầu hoặc đánh giá sau khi đóng | ❌ | ❌ | 🔒 *(Người gửi)* | 🔒 *(Nếu là người gửi)* | 🔒 *(Nếu là người gửi)* | 🔒 *(Nếu là người gửi)* |
| Xem bình luận công khai | ❌ | ❌ | 🔒 *(Của mình)* | 🔒 *(Của mình, đang được giao hoặc chờ nhận đúng phòng ban và chuyên môn)* | ✅ | ✅ |
| Gửi bình luận công khai | ❌ | ❌ | 🔒 *(Người gửi)* | 🔒 *(Người gửi / Được gán)* | 🔒 *(Nếu là người gửi)* | 🔒 *(Nếu là người gửi)* |
| Xem ghi chú nội bộ | ❌ | ❌ | ❌ | 🔒 *(Được gán)* | ✅ | ✅ |
| Gửi ghi chú nội bộ | ❌ | ❌ | ❌ | 🔒 *(Được gán)* | ❌ | ❌ |
| **Cơ sở tri thức, Nhiệm vụ, Thông báo & Sao lưu** | | | | | | |
| Xem bài viết KB `PUBLIC` (`/knowledge*`) | ❌ | ❌ | ✅ | ✅ | ✅ | ✅ |
| Xem bài viết KB `INTERNAL` (`/knowledge*`) | ❌ | ❌ | ❌ | ✅ | ❌ | ✅ |
| Tạo/Sửa/Xóa bài viết KB (`/knowledge*`) | ❌ | ❌ | ❌ | ❌ | ❌ | ✅ |
| Xem và tạo nhiệm vụ nhóm (`/tasks*`) | ❌ | ❌ | ❌ | ✅ | ❌ | ✅ |
| Sửa nhiệm vụ trong Bàn làm việc (`PATCH /tasks/:id`) | ❌ | ❌ | ❌ | 🔒 *(Người tạo / Được gán)* | 🔒 *(Người tạo / Được gán)* | ✅ |
| Xem/Đọc thông báo & SSE (`/notifications*`) | ❌ | ❌ | 🔒 *(Của mình)* | 🔒 *(Của mình)* | 🔒 *(Của mình)* | 🔒 *(Của mình)* |
| Báo cáo toàn tổ chức (`/admin-management/reports`) | ❌ | ❌ | ❌ | ❌ | ❌ | ✅ |
| Sao lưu, Lập lịch & Khôi phục (`/backups*`) | ❌ | ❌ | ❌ | ❌ | ❌ | ✅ |

Phiên chat trực tiếp chỉ mở cho thành viên. Người gửi xem phiên của mình. Quản trị viên và điều phối viên có quyền phù hợp được xem hàng đợi và nhận phiên trong tổ chức. Chỉ người đã tiếp nhận được mở bản nháp hoặc tạo phiếu từ phiên đang xử lý. Lịch sử phiên đã chuyển thành phiếu sử dụng cùng quyền đọc với phiếu.

---

## 3. Cơ chế Bảo vệ Route & Kiểm soát Truy cập Dữ liệu

### 3.1. Bảo vệ Route ở Frontend (`app.routes.ts` + `session.ts`)

Cổng quản lý mở tại `/admin-management`. Admin gán vai trò trong Nhân sự và xem mô tả quyền ngay dưới trường Vai trò. Trang quản trị vai trò mở tại `/admin-management/categories/roles`. Kỹ thuật viên theo dõi số liệu cá nhân ở dashboard kỹ thuật và đọc kho kiến thức nội bộ theo vai trò hiện hành.

* Guard `requireSession` được gắn cho toàn bộ Help Center, cổng quản lý và `/pending-assignment`:
  1. Gọi `session.initialize()` để xác định `mode` (`mysql`) và tải `/api/v1/auth/me` (tự động `refresh()` nếu gặp `401`).
  2. Nếu chưa đăng nhập → chuyển hướng `/login`.
  3. Nếu `mustChangePassword` là `true`, chuyển tới `/complete-password-change`.
  4. Nếu phiên thiếu tư cách thành viên hoạt động, chuyển từ trang nội bộ về `/pending-assignment`. Người dùng có thể mở `/my-organizations` và `/personal-profile`.
  5. Với phiên nội bộ, kiểm tra quyền theo route, vai trò và phạm vi dữ liệu.

### 3.2. Bảo vệ Route & Dữ liệu ở Backend (`app.js` + Repositories)
1. **Chuỗi Middleware Toàn cục (Chế độ `mysql`):**
   * API nội bộ kiểm tra `sameOrigin`, `requireAccount` và `requireMember`. Nếu tư cách thành viên ngừng hoạt động, API trả `403 ACCESS_PENDING_ASSIGNMENT`. Phiên bắt buộc đổi mật khẩu nhận `403 PASSWORD_CHANGE_REQUIRED` trước bước kiểm tra thành viên.
   * API hồ sơ và lịch sử công tác cá nhân kiểm tra phiên và yêu cầu đổi mật khẩu. Lịch sử luôn truy vấn theo tài khoản đang đăng nhập. Email-to-Ticket dùng Bearer token riêng.
   * Kho hướng dẫn áp dụng cùng kiểm tra phiên và thành viên ngay tại router. Nhãn `PUBLIC` chỉ các bài dành cho mọi thành viên của hệ thống.
   * Các router đặc quyền gắn thêm `requireAdmin`.
2. **Kiểm soát Truy cập Cấp Dòng (Row-Level Security):**
   * **Tickets (`mysql.repository.js`):** `list` và `find` áp dụng phạm vi tổ chức và vai trò. Với vai trò kỹ thuật mặc định, truy cập chi tiết chỉ dành cho phiếu tự gửi hoặc được giao. Hàng đợi trả tóm tắt và kiểm tra lại phạm vi phòng ban, chuyên môn khi tự nhận.
   * **Comments (`comments.js`):** Người gửi (`USER`) bị lọc `c.is_internal = FALSE` khi đọc và bị từ chối `403` nếu gửi `internal: true`.
   * **Members (`members.repository.js`):** Mọi thao tác trên nhân sự đều đi qua `manageOrganization()` (khóa dòng `organizations FOR UPDATE` + kiểm tra lại quyền actor trong cùng transaction) và `manageableMember()` (kiểm tra `canManage(actor, member.role)`).
   * **Tasks (`task.routes.js`):** `TECHNICIAN` và `DISPATCHER` xem nhiệm vụ trong tổ chức và chỉ sửa nhiệm vụ do mình tạo (`createdBy`) hoặc được giao (`assigneeId`). Chỉ tìm, gắn và xem mã phiếu mà tài khoản có quyền đọc.

## Vai trò tùy chỉnh

Vai trò tùy chỉnh lưu theo tổ chức. Mỗi hồ sơ có tối đa một vai trò tùy chỉnh. Quyền của vai trò này thay thế quyền có sẵn của vai trò cơ sở. Máy chủ kiểm tra bộ quyền từ phiên xác thực và giới hạn dữ liệu theo tổ chức. Vai trò mới lưu một trong ba phạm vi độc lập với quyền thao tác. Quản trị viên quản lý cấu hình và gán vai trò. Vai trò đang được gán cần được gỡ khỏi hồ sơ trước khi lưu trữ.

- **Người dùng** xem các phiếu của mình khi được cấp quyền xem. **Chuyên viên** cũng có thể xem và xử lý các phiếu trong phạm vi được giao. **Điều phối** có thể được cấp quyền xem và thao tác trên hàng đợi tổ chức.
- Quyền tạo nhân sự được ủy quyền cho phép tiếp nhận người dùng nội bộ thông thường. Quyền sửa nhân sự được ủy quyền không cấp quyền đổi email, đổi vai trò, sửa tài khoản của chính mình, sửa quản trị viên hoặc sửa hồ sơ đang giữ vai trò tùy chỉnh.
- Các quyền theo tác vụ gồm nghiệp vụ phiếu, chat, nhân sự, phòng ban, loại yêu cầu, báo cáo, SLA và đánh số mã nhân viên. Một số tác vụ yêu cầu kèm quyền xem hồ sơ. Cấu hình tổ chức, sao lưu/khôi phục và nhiệm vụ nhóm theo vai trò có sẵn.

### Phạm vi điều phối và quyền lõi

Bộ lọc ở máy chủ áp dụng theo tổ chức với mọi danh sách, thư mục, chi tiết và trao đổi. Kỹ thuật viên thấy phiếu mình gửi, phiếu đang được giao và tóm tắt phiếu chưa nhận của đơn vị phù hợp chuyên môn. Quyền xử lý kiểm tra bổ sung tuyến được phân và chuyên môn hiện hành. Tổng đài viên theo dõi phiếu còn mở của tổ chức, còn Admin có thể tra cứu lịch sử toàn tổ chức. Bàn làm việc lọc phiếu đã đóng tại API.

Quản trị vai trò giới hạn ở Admin. Phạm vi cá nhân cho phép thấy phiếu hoặc nhiệm vụ do mình tạo hay được giao. Phạm vi phòng ban bổ sung phiếu do đơn vị phụ trách và nhiệm vụ nhóm liên quan đến thành viên cùng đơn vị. Phạm vi tổ chức cho phép tra cứu toàn bộ phiếu và nhiệm vụ chung trong tổ chức. Nhắc việc cá nhân chỉ hiện với người tạo. Các vai trò tạo trước migration tiếp tục dùng phạm vi của vai trò cơ sở. Vai trò mặc định có quyền lõi bất biến. Khi ngưng sử dụng một vai trò có nhân sự, API kiểm tra đích thay thế theo cấp quyền, chuyển nhân sự, thu hồi phiên và cập nhật trạng thái trong cùng giao dịch.
