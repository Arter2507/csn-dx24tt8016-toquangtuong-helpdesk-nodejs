# Báo cáo nghiệm thu kiểm thử · Trạm Hỗ Trợ


## 1. Thông tin phiên kiểm thử


Ứng dụng Trạm Hỗ Trợ v1.3.0, mã nguồn dự án. Phiên trình duyệt chạy ngày 5 tháng 12, 2026 (múi giờ Việt Nam). Frontend Angular và API Express chạy qua Docker Compose, dữ liệu nghiệp vụ nằm trong bản sao MySQL 8.4 riêng. Các vai trò Admin, Điều phối, Kỹ thuật và Nhân viên đều dùng tài khoản đã tồn tại trong bản sao. Máy chủ SMTP loopback không chuyển tiếp thư ra Internet.

Môi trường quan sát được gồm Edge 158.0.4370.61, Docker Engine 29.10.1, MySQL 8.4.13 và Node v26.13.1. Máy chủ QA chạy tại http://127.0.0.1:4301. Bộ kết quả này phản ánh phiên kiểm thử ngày 05/12/2026 trên bản dựng Docker QA riêng. Kết quả mô tả đúng phiên chạy đó; chưa chạy lại bộ kiểm thử cho các thay đổi được ghi nhận ngày 06/12/2026. [Thông tin môi trường](evidence/integration/runtime.json).

| Vai trò | Tài khoản đại diện | Ca đăng nhập | Kết quả |
| --- | --- | --- | --- |
| ADMIN | Tài khoản QA riêng | TC_UI_AUTH_04 | Pass |
| DISPATCHER | Tài khoản QA riêng | TC_UI_AUTH_05 | Pass |
| TECHNICIAN | Tài khoản QA riêng | TC_UI_AUTH_06 | Pass |
| USER | Tài khoản QA riêng | TC_UI_AUTH_07 | Pass |

Phương pháp và điều kiện tái lập xem tại [hướng dẫn chạy](README.md). Đối chiếu từng ca tại [Test Cases](TEST_CASES.md) hoặc [CSV](test_cases.csv).


## 2. Kết quả thực thi


Tỷ lệ đạt = Pass / (Pass + Fail). Blocked là ca thiếu điều kiện hoặc chưa thực thi. Lỗi xác thực và validation dự kiến được tính Pass khi hệ thống từ chối đúng.

| Nhóm | Tổng ca | Pass | Fail | Blocked | Tỷ lệ đạt |
| --- | --- | --- | --- | --- | --- |
| UI E2E | 39 | 38 | 1 | 0 | 97.4% |
| UAT | 2 | 0 | 0 | 2 | — |
| UI/API bổ sung | 11 | 10 | 1 | 0 | 90.9% |
| API Newman | 103 | 103 | 0 | 0 | 100.0% |
| Tổng | 155 | 151 | 2 | 2 | 98.7% |

**Các ca Fail** TC_UI_SPEC_01 đối chiếu quyền xem phiếu với SRS, TC_VAL_11 kiểm tra thông báo email sai trên form đăng ký. Xem mục 6 để đọc kết quả và ảnh khoanh vùng.

[Bảng kiểm thử bổ sung về đăng ký, email, mật khẩu, dữ liệu nhập và SMTP](VALIDATION_SUPPLEMENT.md).


### Theo phân hệ


| Nhóm | Tổng ca | Pass | Fail | Blocked | Tỷ lệ đạt |
| --- | --- | --- | --- | --- | --- |
| Xác thực & hồ sơ | 33 | 33 | 0 | 0 | 100.0% |
| Phân quyền | 13 | 13 | 0 | 0 | 100.0% |
| Giao diện phân hệ | 13 | 13 | 0 | 0 | 100.0% |
| Kho tri thức | 14 | 14 | 0 | 0 | 100.0% |
| Phiếu yêu cầu | 13 | 13 | 0 | 0 | 100.0% |
| Nhiệm vụ | 8 | 8 | 0 | 0 | 100.0% |
| Chat Help Center | 1 | 1 | 0 | 0 | 100.0% |
| Thiết bị di động | 2 | 2 | 0 | 0 | 100.0% |
| Nhân sự | 5 | 5 | 0 | 0 | 100.0% |
| SMTP | 5 | 5 | 0 | 0 | 100.0% |
| Vòng đời phiếu | 1 | 1 | 0 | 0 | 100.0% |
| UAT mở rộng | 2 | 0 | 0 | 2 | — |
| Đối chiếu đặc tả | 1 | 0 | 1 | 0 | 0.0% |
| TC_VAL_01 | 1 | 1 | 0 | 0 | 100.0% |
| TC_VAL_02 | 1 | 1 | 0 | 0 | 100.0% |
| TC_VAL_03 | 1 | 1 | 0 | 0 | 100.0% |
| TC_VAL_04 | 1 | 1 | 0 | 0 | 100.0% |
| TC_VAL_05 | 1 | 1 | 0 | 0 | 100.0% |
| TC_VAL_06 | 1 | 1 | 0 | 0 | 100.0% |
| TC_VAL_07 | 1 | 1 | 0 | 0 | 100.0% |
| TC_VAL_08 | 1 | 1 | 0 | 0 | 100.0% |
| TC_VAL_09 | 1 | 1 | 0 | 0 | 100.0% |
| TC_VAL_10 | 1 | 1 | 0 | 0 | 100.0% |
| TC_VAL_11 | 1 | 0 | 1 | 0 | 0.0% |
| Thông báo | 1 | 1 | 0 | 0 | 100.0% |
| Điều phối | 1 | 1 | 0 | 0 | 100.0% |
| Cơ cấu tổ chức | 6 | 6 | 0 | 0 | 100.0% |
| Vai trò | 1 | 1 | 0 | 0 | 100.0% |
| Đánh số & SLA | 5 | 5 | 0 | 0 | 100.0% |
| Chatbot | 8 | 8 | 0 | 0 | 100.0% |
| Báo cáo | 3 | 3 | 0 | 0 | 100.0% |
| Sao lưu | 2 | 2 | 0 | 0 | 100.0% |
| Danh mục loại phiếu | 6 | 6 | 0 | 0 | 100.0% |


Bộ test sẵn có chạy độc lập, ngoài các ca ở bảng trên. Node runner ghi nhận **28/28** bài backend, gồm nhóm MySQL tích hợp cùng các test đơn vị và legacy. Angular/Vitest ghi nhận **—/—** bài frontend. [Log backend](evidence/integration/backend-tests.txt) · [Log frontend](evidence/integration/frontend-tests.txt).


## 3. Ma trận truy xuất yêu cầu


| Yêu cầu | Nội dung | Tham chiếu ca | Phạm vi quan sát được |
| --- | --- | --- | --- |
| RQ-01 | Xác thực và phân quyền | TC_UI_AUTH, TC_UI_RBAC, TC_API_AUTH, TC_API_RBAC, TC_UI_SPEC_01 | Xác thực 4 phiên thật, kiểm tra role, cookie, validation và một lần kích hoạt. |
| RQ-02 | Help Center, tìm kiếm, FAQ và bài hướng dẫn | TC_UI_KB, TC_UI_MOBILE, TC_API_KB | Gợi ý trước Enter, lazy load, phân trang, CRUD nội dung và bảo đảm công khai sau đăng nhập. |
| RQ-03 | Phiếu, mã phiếu, phân công và nghiệm thu | TC_UI_TKT, TC_UI_Flow, TC_API_TKT, TC_API_DISP, TC_UI_VIEW_13 | Tạo, tìm, tra cứu, phân công, xử lý, đóng, đánh giá và lưu trữ. Bộ tích hợp bao phủ chuyển tuyến, batch và SLA. |
| RQ-04 | Nhiệm vụ, chat và thông báo | TC_UI_TASK, TC_API_TASK, TC_UI_HELP, TC_API_NOTIFY | CRUD nhiệm vụ, xung đột phiên bản, inbox; bộ tích hợp kiểm tra SSE, chuyển chat thành phiếu và giới hạn cửa sổ chat. |
| RQ-05 | Quản trị và báo cáo | TC_UI_VIEW, TC_UI_MEMBER, TC_API_MEMBER, TC_API_DEPT, TC_API_ROLE, TC_API_CONFIG, TC_API_MAIL, TC_API_REPORT, TC_API_BACKUP | Nhân sự, phòng ban, vai trò, SLA, đánh số, SMTP, báo cáo; bộ tích hợp xác nhận sao lưu và khôi phục. |
| RQ-06 | Chatbot và thư kích hoạt | TC_API_BOT, TC_API_AUTH_20–22, TC_UI_SMTP_01 | Mô phỏng ý định bằng bộ máy thật; SMTP loopback dùng TCP; hộp thư bên ngoài là UAT mở rộng. |


## 4. Bằng chứng API Newman


Newman thực thi 103 yêu cầu và 470 điều kiện xác nhận. Trung vị 24 ms, P95 291 ms và cao nhất 462 ms trong lượt chạy tuần tự cục bộ. Các số liệu phản ánh phiên kiểm thử này.

[Bảng HTML đầy đủ](evidence/postman/postman_report.html) · [JSON kết quả và mã truy vết](evidence/postman/postman_results.json).

![Kết quả kiểm thử REST API chạy bằng Newman](evidence/postman/postman_status_overview.png)

| Ca | Phương thức | Endpoint | HTTP dự kiến | HTTP thực tế | ms | Kết quả |
| --- | --- | --- | --- | --- | --- | --- |
| TC_API_AUTH_01 | GET | /api/v1/auth/mode | 200 | 200 | 42 | Pass |
| TC_API_AUTH_02 | GET | /api/v1/tickets | 401 | 401 | 14 | Pass |
| TC_API_AUTH_03 | GET | /api/v1/knowledge?type=FAQ&publicOnly=true | 401 | 401 | 18 | Pass |
| TC_API_AUTH_04 | POST | /api/v1/auth/login | 401 | 401 | 337 | Pass |
| TC_API_AUTH_05 | POST | /api/v1/auth/login | 422 | 422 | 21 | Pass |
| TC_API_AUTH_06 | POST | /api/v1/auth/activate | 422 | 422 | 18 | Pass |
| TC_API_AUTH_07 | POST | /api/v1/auth/register | 422 | 422 | 13 | Pass |
| TC_API_AUTH_08 | POST | /api/v1/auth/login | 400 | 400 | 20 | Pass |
| TC_API_AUTH_09 | POST | /api/v1/auth/login | 200 | 200 | 287 | Pass |
| TC_API_AUTH_10 | GET | /api/v1/auth/me | 200 | 200 | 24 | Pass |
| TC_API_AUTH_11 | POST | /api/v1/auth/refresh | 200 | 200 | 25 | Pass |
| TC_API_RBAC_01 | GET | /api/v1/users | 403 | 403 | 11 | Pass |
| TC_API_RBAC_02 | GET | /api/v1/organizations/units | 403 | 403 | 16 | Pass |
| TC_API_RBAC_03 | GET | /api/v1/settings/email | 403 | 403 | 13 | Pass |
| TC_API_RBAC_04 | GET | /api/v1/reports/filters | 403 | 403 | 13 | Pass |
| TC_API_RBAC_05 | GET | /api/v1/backups | 403 | 403 | 15 | Pass |
| TC_API_RBAC_06 | GET | /api/v1/tasks | 403 | 403 | 22 | Pass |
| TC_API_RBAC_07 | GET | /api/v1/bot-scenarios | 403 | 403 | 30 | Pass |
| TC_API_RBAC_08 | PUT | /api/v1/settings/ticket-number-rules/0 | 403 | 403 | 12 | Pass |
| TC_API_KB_01 | GET | /api/v1/knowledge?type=FAQ&publicOnly=true&page=1&limit=8&page_size=25&batch_offset=0 | 200 | 200 | 54 | Pass |
| TC_API_KB_02 | GET | /api/v1/knowledge?type=FAQ&publicOnly=true&page=1&limit=8&page_size=25&batch_offset=8 | 200 | 200 | 29 | Pass |
| TC_API_KB_03 | GET | /api/v1/knowledge?type=BLOG&publicOnly=true&page=1&limit=6&page_size=25 | 200 | 200 | 27 | Pass |
| TC_API_KB_04 | GET | /api/v1/knowledge?type=BLOG&page=1&limit=101 | 422 | 422 | 35 | Pass |
| TC_API_KB_05 | GET | /api/v1/knowledge?type=FAQ&publicOnly=true&q=Wi-Fi | 200 | 200 | 33 | Pass |
| TC_API_TKT_01 | GET | /api/v1/categories?isActive=true | 200 | 200 | 20 | Pass |
| TC_API_TKT_02 | GET | /api/v1/tickets/number-preview?categoryId={{categoryId}} | 200 | 200 | 21 | Pass |
| TC_API_TKT_03 | POST | /api/v1/tickets | 422 | 422 | 14 | Pass |
| TC_API_TKT_04 | POST | /api/v1/tickets | 201 | 201 | 66 | Pass |
| TC_API_TKT_05 | GET | /api/v1/tickets?search={{ticketCode}} | 200 | 200 | 47 | Pass |
| TC_API_TKT_06 | PATCH | /api/v1/tickets/{{ticketId}} | 403 | 403 | 19 | Pass |
| TC_API_TKT_07 | POST | /api/v1/tickets/archive | 403 | 403 | 13 | Pass |
| TC_API_AUTH_12 | POST | /api/v1/auth/logout | 204 | 204 | 22 | Pass |
| TC_API_AUTH_13 | GET | /api/v1/auth/me | 401 | 401 | 9 | Pass |
| TC_API_AUTH_14 | POST | /api/v1/auth/login | 200 | 200 | 319 | Pass |
| TC_API_TKT_08 | GET | /api/v1/tickets/{{ticketId}} | 200 | 200 | 36 | Pass |
| TC_API_TKT_09 | GET | /api/v1/tickets/{{ticketId}}/assignee | 200 | 200 | 28 | Pass |
| TC_API_NOTIFY_01 | GET | /api/v1/notifications | 200 | 200 | 33 | Pass |
| TC_API_DISP_01 | GET | /api/v1/tickets/dispatch-overview | 200 | 200 | 11 | Pass |
| TC_API_RBAC_09 | GET | /api/v1/settings/email | 403 | 403 | 8 | Pass |
| TC_API_AUTH_15 | POST | /api/v1/auth/logout | 204 | 204 | 24 | Pass |
| TC_API_AUTH_16 | POST | /api/v1/auth/login | 200 | 200 | 292 | Pass |
| TC_API_RBAC_10 | PUT | /api/v1/tickets/{{ticketId}}/assignee | 403 | 403 | 57 | Pass |
| TC_API_RBAC_11 | GET | /api/v1/tickets/{{ticketId}} | 404 | 404 | 17 | Pass |
| TC_API_TASK_01 | GET | /api/v1/tasks | 200 | 200 | 22 | Pass |
| TC_API_TASK_02 | POST | /api/v1/tasks | 422 | 422 | 12 | Pass |
| TC_API_TASK_03 | POST | /api/v1/tasks | 201 | 201 | 38 | Pass |
| TC_API_TASK_04 | PATCH | /api/v1/tasks/{{taskId}} | 200 | 200 | 39 | Pass |
| TC_API_TASK_05 | PATCH | /api/v1/tasks/{{taskId}} | 409 | 409 | 22 | Pass |
| TC_API_TASK_06 | DELETE | /api/v1/tasks/{{taskId}} | 204 | 204 | 22 | Pass |
| TC_API_TASK_07 | GET | /api/v1/tasks | 200 | 200 | 27 | Pass |
| TC_API_AUTH_17 | POST | /api/v1/auth/logout | 204 | 204 | 36 | Pass |
| TC_API_AUTH_18 | POST | /api/v1/auth/login | 200 | 200 | 305 | Pass |
| TC_API_MEMBER_01 | GET | /api/v1/users?limit=20 | 200 | 200 | 26 | Pass |
| TC_API_MEMBER_02 | POST | /api/v1/users | 201 | 201 | 52 | Pass |
| TC_API_MEMBER_03 | POST | /api/v1/users | 422 | 422 | 26 | Pass |
| TC_API_MEMBER_04 | PATCH | /api/v1/users/{{memberId}} | 200 | 200 | 44 | Pass |
| TC_API_DEPT_01 | GET | /api/v1/organizations/units | 200 | 200 | 25 | Pass |
| TC_API_DEPT_02 | POST | /api/v1/organizations/units | 201 | 201 | 31 | Pass |
| TC_API_DEPT_03 | PUT | /api/v1/organizations/units/{{unitId}} | 422 | 422 | 26 | Pass |
| TC_API_DEPT_04 | PUT | /api/v1/organizations/units/{{unitId}} | 200 | 200 | 51 | Pass |
| TC_API_DEPT_05 | DELETE | /api/v1/organizations/units/{{unitId}} | 204 | 204 | 39 | Pass |
| TC_API_DEPT_06 | GET | /api/v1/organizations/units | 200 | 200 | 40 | Pass |
| TC_API_ROLE_01 | GET | /api/v1/organizations/roles | 200 | 200 | 10 | Pass |
| TC_API_CONFIG_01 | GET | /api/v1/settings/ticket-number-rules | 200 | 200 | 9 | Pass |
| TC_API_CONFIG_02 | PUT | /api/v1/settings/ticket-number-rules/{{categoryId}} | 422 | 422 | 14 | Pass |
| TC_API_CONFIG_03 | GET | /api/v1/settings/sla | 200 | 200 | 11 | Pass |
| TC_API_MAIL_01 | GET | /api/v1/settings/email | 200 | 200 | 24 | Pass |
| TC_API_MAIL_02 | PUT | /api/v1/settings/email | 422 | 422 | 29 | Pass |
| TC_API_MAIL_03 | GET | /api/v1/settings/email/rules | 200 | 200 | 16 | Pass |
| TC_API_MAIL_04 | GET | /api/v1/settings/email/logs?page=1 | 200 | 200 | 17 | Pass |
| TC_API_KB_06 | POST | /api/v1/knowledge | 201 | 201 | 26 | Pass |
| TC_API_KB_07 | PUT | /api/v1/knowledge/{{articleId}} | 200 | 200 | 36 | Pass |
| TC_API_KB_08 | GET | /api/v1/knowledge/{{articleId}} | 200 | 200 | 25 | Pass |
| TC_API_KB_09 | DELETE | /api/v1/knowledge/{{articleId}} | 204 | 204 | 18 | Pass |
| TC_API_KB_10 | GET | /api/v1/knowledge/{{articleId}} | 404 | 404 | 11 | Pass |
| TC_API_BOT_01 | GET | /api/v1/bot-scenarios | 200 | 200 | 19 | Pass |
| TC_API_BOT_02 | POST | /api/v1/bot-scenarios/simulate | 200 | 200 | 30 | Pass |
| TC_API_BOT_03 | POST | /api/v1/bot-scenarios | 422 | 422 | 16 | Pass |
| TC_API_REPORT_01 | GET | /api/v1/reports/filters | 200 | 200 | 17 | Pass |
| TC_API_REPORT_02 | GET | /api/v1/reports/summary?start=2026-01-01&end=2026-12-05 | 200 | 200 | 75 | Pass |
| TC_API_BACKUP_01 | GET | /api/v1/backups | 200 | 200 | 23 | Pass |
| TC_API_CAT_01 | POST | /api/v1/categories | 201 | 201 | 36 | Pass |
| TC_API_CAT_02 | POST | /api/v1/categories | 409 | 409 | 42 | Pass |
| TC_API_CAT_03 | PATCH | /api/v1/categories/{{newCategoryId}} | 200 | 200 | 18 | Pass |
| TC_API_CONFIG_04 | PUT | /api/v1/settings/ticket-number-rules/{{newCategoryId}} | 204 | 204 | 39 | Pass |
| TC_API_CONFIG_05 | GET | /api/v1/tickets/number-preview?categoryId={{newCategoryId}} | 200 | 200 | 19 | Pass |
| TC_API_CAT_04 | PATCH | /api/v1/categories/{{newCategoryId}} | 200 | 200 | 30 | Pass |
| TC_API_CAT_05 | GET | /api/v1/categories/{{newCategoryId}} | 200 | 200 | 17 | Pass |
| TC_API_CAT_06 | GET | /api/v1/tickets/number-preview?categoryId={{newCategoryId}} | 422 | 422 | 11 | Pass |
| TC_API_BOT_04 | POST | /api/v1/bot-scenarios | 201 | 201 | 18 | Pass |
| TC_API_BOT_05 | PUT | /api/v1/bot-scenarios/{{newScenario}} | 204 | 204 | 22 | Pass |
| TC_API_BOT_06 | PATCH | /api/v1/bot-scenarios/{{newScenario}}/state | 204 | 204 | 27 | Pass |
| TC_API_BOT_07 | PATCH | /api/v1/bot-scenarios/{{newScenario}}/state | 204 | 204 | 25 | Pass |
| TC_API_BOT_08 | GET | /api/v1/bot-scenarios | 200 | 200 | 14 | Pass |
| TC_API_BACKUP_02 | PUT | /api/v1/backups/schedule | 422 | 422 | 12 | Pass |
| TC_API_REPORT_03 | GET | /api/v1/reports/summary?start=2026-13-01&end=2026-12-05 | 422 | 422 | 13 | Pass |
| TC_API_TKT_10 | POST | /api/v1/tickets/archive | 200 | 200 | 30 | Pass |
| TC_API_TKT_11 | GET | /api/v1/tickets/{{ticketId}} | 404 | 404 | 16 | Pass |
| TC_API_AUTH_19 | POST | /api/v1/auth/logout | 204 | 204 | 27 | Pass |
| TC_API_AUTH_20 | POST | /api/v1/auth/activate | 204 | 204 | 462 | Pass |
| TC_API_AUTH_21 | POST | /api/v1/auth/activate | 422 | 422 | 247 | Pass |
| TC_API_AUTH_22 | POST | /api/v1/auth/login | 200 | 200 | 291 | Pass |
| TC_API_AUTH_23 | POST | /api/v1/auth/logout | 204 | 204 | 44 | Pass |


## 5. Ảnh giao diện tiêu biểu


Bộ ảnh giữ kích thước viewport và có thể dùng trực tiếp trong báo cáo. [Danh mục đầy đủ 46 ảnh](UI_SCREENSHOT_INDEX.md).

### Màn hình đăng nhập và điều hướng người chưa có phiên

![Màn hình đăng nhập và điều hướng người chưa có phiên](evidence/ui_passed/01-dang-nhap.png)

Ca TC_UI_AUTH_01 · 1440×900. [01-dang-nhap.png](evidence/ui_passed/01-dang-nhap.png)

### Dashboard quản trị và các chỉ số tổng quan

![Dashboard quản trị và các chỉ số tổng quan](evidence/ui_passed/02-dashboard-quan-tri.png)

Ca TC_UI_AUTH_04 · 1440×900. [02-dashboard-quan-tri.png](evidence/ui_passed/02-dashboard-quan-tri.png)

### Danh sách yêu cầu và mã phiếu theo loại

![Danh sách yêu cầu và mã phiếu theo loại](evidence/ui_passed/06-danh-sach-phieu.png)

Ca TC_UI_VIEW_01 · 1440×900. [06-danh-sach-phieu.png](evidence/ui_passed/06-danh-sach-phieu.png)

### Chi tiết phiếu, SLA và các mốc chuyển tuyến

![Chi tiết phiếu, SLA và các mốc chuyển tuyến](evidence/ui_passed/08-chi-tiet-phieu-chuyen-tuyen.png)

Ca TC_UI_VIEW_13 · 1440×900. [08-chi-tiet-phieu-chuyen-tuyen.png](evidence/ui_passed/08-chi-tiet-phieu-chuyen-tuyen.png)

### Lưới tin tức và hướng dẫn trên Help Center

![Lưới tin tức và hướng dẫn trên Help Center](evidence/ui_passed/09-tin-tuc-va-huong-dan.png)

Ca TC_UI_KB_01 · 1440×900. [09-tin-tuc-va-huong-dan.png](evidence/ui_passed/09-tin-tuc-va-huong-dan.png)

### Danh sách FAQ và các chủ đề liên quan

![Danh sách FAQ và các chủ đề liên quan](evidence/ui_passed/10-cau-hoi-thuong-gap.png)

Ca TC_UI_KB_02 · 1440×900. [10-cau-hoi-thuong-gap.png](evidence/ui_passed/10-cau-hoi-thuong-gap.png)

### Danh sách và bộ lọc nhân sự

![Danh sách và bộ lọc nhân sự](evidence/ui_passed/15-quan-ly-nhan-su.png)

Ca TC_UI_VIEW_04 · 1440×900. [15-quan-ly-nhan-su.png](evidence/ui_passed/15-quan-ly-nhan-su.png)

### Cấu hình email và các nhóm thiết lập SMTP

![Cấu hình email và các nhóm thiết lập SMTP](evidence/ui_passed/19-cau-hinh-smtp.png)

Ca TC_UI_VIEW_08 · 1440×900. [19-cau-hinh-smtp.png](evidence/ui_passed/19-cau-hinh-smtp.png)

### Báo cáo tổng hợp và biểu đồ theo kỳ

![Báo cáo tổng hợp và biểu đồ theo kỳ](evidence/ui_passed/21-bao-cao-va-thong-ke.png)

Ca TC_UI_VIEW_10 · 1440×900. [21-bao-cao-va-thong-ke.png](evidence/ui_passed/21-bao-cao-va-thong-ke.png)


## 6. Sai lệch, lỗi và giới hạn


| Ca | Nghiệp vụ | Trạng thái | Quan sát | Bằng chứng |
| --- | --- | --- | --- | --- |
| TC_UAT_EXT_01 | Gửi thư qua nhà cung cấp SMTP bên ngoài | Blocked | Cần máy chủ SMTP của đơn vị và hộp thư nhận do người dùng chỉ định. Kiểm thử tích hợp đã chạy luồng SMTP TCP nội bộ. | — |
| TC_UI_SPEC_01 | Đối chiếu phạm vi xem phiếu với đặc tả SRS | Fail | Error: Đối chiếu mục quyền TECHNICIAN trong SRS  expect(received).toEqual(expected) // deep equality | [DEF-01-quyen-xem-hang-doi.png](evidence/defects/DEF-01-quyen-xem-hang-doi.png) [test-failed-1.png](evidence/ui_errors/app-TC-UI-SPEC-01-%C4%90%E1%BB%91i-chi%E1%BA%BFu-ph%E1%BA%A1m-vi-xem-phi%E1%BA%BFu-v%E1%BB%9Bi-%C4%91%E1%BA%B7c-t%E1%BA%A3-SRS/test-failed-1.png) [Nhật-ký-console-và-network-f3f992d8e452506231dd1577cc8c794cfcf67a22.json](evidence/ui_errors/app-TC-UI-SPEC-01-%C4%90%E1%BB%91i-chi%E1%BA%BFu-ph%E1%BA%A1m-vi-xem-phi%E1%BA%BFu-v%E1%BB%9Bi-%C4%91%E1%BA%B7c-t%E1%BA%A3-SRS/attachments/Nh%E1%BA%ADt-k%C3%BD-console-v%C3%A0-network-f3f992d8e452506231dd1577cc8c794cfcf67a22.json) [test-failed-2.png](evidence/ui_errors/app-TC-UI-SPEC-01-%C4%90%E1%BB%91i-chi%E1%BA%BFu-ph%E1%BA%A1m-vi-xem-phi%E1%BA%BFu-v%E1%BB%9Bi-%C4%91%E1%BA%B7c-t%E1%BA%A3-SRS/test-failed-2.png) [error-context.md](evidence/ui_errors/app-TC-UI-SPEC-01-%C4%90%E1%BB%91i-chi%E1%BA%BFu-ph%E1%BA%A1m-vi-xem-phi%E1%BA%BFu-v%E1%BB%9Bi-%C4%91%E1%BA%B7c-t%E1%BA%A3-SRS/error-context.md) |
| TC_UAT_EXT_02 | Kiểm tra trên điện thoại vật lý | Blocked | Môi trường này có trình duyệt Edge và viewport điện thoại; chưa có thiết bị vật lý để xác nhận. | — |
| TC_VAL_11 | Form giải thích tại chỗ khi email sai định dạng | Fail | Email sai định dạng; nút gửi khóa; thông báo cạnh trường: không | [DEF-02-email-sai-khong-giai-thich.png](evidence/validation/DEF-02-email-sai-khong-giai-thich.png) [test-failed-1.png](evidence/supplementary_errors/validation-TC-VAL-11-Form--1e2c5-ch%E1%BB%97-khi-email-sai-%C4%91%E1%BB%8Bnh-d%E1%BA%A1ng/test-failed-1.png) [error-context.md](evidence/supplementary_errors/validation-TC-VAL-11-Form--1e2c5-ch%E1%BB%97-khi-email-sai-%C4%91%E1%BB%8Bnh-d%E1%BA%A1ng/error-context.md) |

### DEF-01 · Phạm vi xem phiếu trong SRS lệch với hàng đợi hiện hành

API /api/v1/tickets/61 trả HTTP 200 cho chuyên viên. Phiếu chưa có người xử lý và do người khác tạo. Giao diện đã hiển thị tiêu đề phiếu. SRS ghi chỉ xem phiếu được giao hoặc do chính mình gửi, trong khi README.md mô tả hàng đợi hợp lệ theo đơn vị và chuyên môn. Đây là sai lệch ghi nhận trong lần chạy đầu. [SRS](../specs/SRS_FUNCTIONAL_SPECS.md) · [Log](evidence/error_logs/DEF-01-quyen-xem-hang-doi.json)

![Sai lệch đặc tả quyền xem phiếu trong hàng đợi](evidence/annotated/DEF-01-quyen-xem-hang-doi.png)

### DEF-02 · Form đăng ký thiếu phản hồi khi email sai định dạng

Sau khi rời ô email sai, nút đăng ký bị khóa nhưng biểu mẫu không giải thích lỗi bên cạnh trường. Kiểm tra chặn email sai ở API vẫn đạt, trả 422 trong lần chạy đầu. [Log](evidence/validation/TC_VAL_11.json)

![Email sai và nút đăng ký bị khóa](evidence/annotated/DEF-02-email-sai-khong-giai-thich.png)

### Kiểm thử lại và ca bổ sung

Số liệu lần chạy đầu ở trên giữ nguyên. Bảng sau ghi nhận lần chạy bổ sung trên bản sao MySQL, qua Edge và SMTP nội bộ. [Kết quả Playwright](evidence/retest/results.json) · [Kết quả tích hợp MySQL](evidence/retest/backend-final.txt)

| Mã ca | Kết quả | Ghi chú khắc phục hoặc nội dung xác nhận | Bằng chứng |
| --- | --- | --- | --- |
| TC_VAL_11 | Fail (Đã sửa - Re-test: Pass) | DEF-02. Angular khóa nút gửi nhưng mẫu đăng ký thiếu nội dung lỗi. onboarding.html hiển thị lỗi email sau khi rời ô nhập và nối lỗi với trường qua aria-describedby. | [DEF-02-email-sai-co-giai-thich.png](evidence/retest/DEF-02-email-sai-co-giai-thich.png) |
| TC_UI_SPEC_01 | Fail (Đã sửa - Re-test: Pass) | DEF-01. Điều kiện SQL dùng chung giữa hàng đợi và chi tiết làm lộ phiếu chưa được giao. unit-scope.js, mysql.repository.js và actions.js tách quyền mở chi tiết khỏi quyền tự nhận. Danh sách chỉ trả tóm tắt và dispatch-board.html chỉ mở chi tiết khi vai trò có quyền. | [DEF-01-chan-mo-phieu-khi-chua-nhan.png](evidence/retest/DEF-01-chan-mo-phieu-khi-chua-nhan.png) |
| TC_AUTH_ACT_01 | Pass | Token dùng một lần. Mật khẩu tạm chỉ mở form bắt buộc và hết dùng sau khi đổi. | [ACT-01-xac-nhan-kich-hoat.png](evidence/retest/ACT-01-xac-nhan-kich-hoat.png) [ACT-02-thiet-lap-mat-khau-lan-dau.png](evidence/retest/ACT-02-thiet-lap-mat-khau-lan-dau.png) |
| TC_AUTH_PWD_01 | Pass | Mật khẩu cũ bị thu hồi, quyền nghiệp vụ bị khóa cho tới khi chọn mật khẩu mới. | [PWD-01-gui-yeu-cau-khoi-phuc.png](evidence/retest/PWD-01-gui-yeu-cau-khoi-phuc.png) [PWD-02-bat-buoc-dat-lai-mat-khau.png](evidence/retest/PWD-02-bat-buoc-dat-lai-mat-khau.png) |
| TC_MON_01 | Pass | Chuyên viên nhận 403. Admin thấy dữ liệu trực tiếp và terminal đổi màu theo chế độ. | [MON-01-giam-sat-navy-sang.png](evidence/retest/MON-01-giam-sat-navy-sang.png) [MON-03-terminal-che-do-sang.png](evidence/retest/MON-03-terminal-che-do-sang.png) [MON-02-terminal-che-do-toi.png](evidence/retest/MON-02-terminal-che-do-toi.png) |
| TC_THEME_01 | Pass | Màu Navy có mã #1E3A8A, hai tệp icon tải được. | [results.json](evidence/retest/results.json) |

### Kiểm thử vòng đời nhân sự

Thực thi trên bản sao MySQL riêng và Microsoft Edge. Dữ liệu dùng cho kiểm thử có tên và tài khoản tạo riêng cho đợt chạy. 8 ca gồm 8 Pass, 0 Fail, 0 Blocked. [Kết quả Playwright](evidence/membership/results.json) · [Kết quả tích hợp MySQL](evidence/membership/backend.txt)

| Mã ca | Kịch bản | Kết quả | Nội dung xác nhận | Bằng chứng |
| --- | --- | --- | --- | --- |
| TC_IAM_01 | Liên kết tài khoản cá nhân, gỡ khỏi đơn vị và tái tuyển dụng | Pass | Giữ định danh và ảnh đại diện. Chặn phiếu, nhiệm vụ, FAQ và tin nội bộ khi rời tổ chức. Trang lịch sử giữ đợt cũ, dòng mới hiện đầu. | [01-xac-nhan-lien-ket.png](evidence/membership/01-xac-nhan-lien-ket.png) [02-ngung-va-go-don-vi.png](evidence/membership/02-ngung-va-go-don-vi.png) [09-cho-cap-quyen-truy-cap.png](evidence/membership/09-cho-cap-quyen-truy-cap.png) [03-lich-su-da-roi.png](evidence/membership/03-lich-su-da-roi.png) [04-xac-nhan-quay-lai.png](evidence/membership/04-xac-nhan-quay-lai.png) [05-dot-moi-va-lich-su.png](evidence/membership/05-dot-moi-va-lich-su.png) |
| TC_IAM_02 | Khóa thành viên kèm lý do và khôi phục quyền | Pass | Khóa yêu cầu lý do. Tài khoản cá nhân đăng nhập được, lịch sử hiện lý do, API nội bộ trả 403. Mở khóa qua xác nhận khôi phục quyền. | [06-khoa-co-ly-do.png](evidence/membership/06-khoa-co-ly-do.png) [07-lich-su-bi-khoa.png](evidence/membership/07-lich-su-bi-khoa.png) [08-canh-bao-mo-khoa.png](evidence/membership/08-canh-bao-mo-khoa.png) |
| TC_IAM_03 | Quyền tra cứu email nhân sự | Pass | Quan sát HTTP 401, 403, 422 theo thứ tự. Admin tra cứu email mới nhận HTTP 200 và kind=NEW. | [results.json](evidence/membership/results.json) |
| TC_IAM_04 | Kiểm tra xác nhận, phòng ban và email trùng khi liên kết | Pass | Quan sát 409, 409, 422 với dữ liệu sai. Lần lưu đúng trả 201 và dùng cùng userId. Lưu lại trả 409 MEMBER_DUPLICATE. | [results.json](evidence/membership/results.json) |
| TC_IAM_05 | Xác thực dữ liệu thu hồi quyền và bảo vệ hồ sơ cá nhân | Pass | Ba bộ dữ liệu sai nhận 422. Tự khóa và đổi email bị chặn 403. Hồ sơ vẫn ACTIVE, email giữ giá trị ban đầu. | [results.json](evidence/membership/results.json) |
| TC_IAM_06 | Thu hồi quyền đồng thời chỉ ghi một đợt kết thúc | Pass | Hai yêu cầu nhận một HTTP 200 và một HTTP 409. Lịch sử có đúng một đợt đã kết thúc. Phiên cá nhân gọi phiếu nhận 403. | [results.json](evidence/membership/results.json) |
| TC_IAM_07 | Khôi phục yêu cầu xác nhận đúng trạng thái hiện tại | Pass | Xác nhận cũ bị chặn với 409. Yêu cầu đúng trả 201. Cùng tài khoản đăng nhập được và thấy hai đợt với chức danh, lý do đúng theo từng đợt. | [results.json](evidence/membership/results.json) |
| TC_IAM_08 | Phân trang và quyền riêng tư lịch sử tổ chức | Pass | Lịch sử trả 2 mục qua 2 trang. Trang 3 rỗng. Phiên khác nhận 422 khi truyền userId và không thấy đợt công tác của tài khoản kiểm thử. | [results.json](evidence/membership/results.json) |

### OBS-01 · Cảnh báo Angular/Vitest

Ca tải danh mục đạt nhưng log ghi ResizeObserver is not defined trong môi trường DOM của test runner. Trình duyệt Edge tải danh mục thành công ở TC_UI_VIEW_06. Cảnh báo để mở vì làm giảm độ tin cậy của test thành phần chạy ngoài trình duyệt. [Log frontend](evidence/integration/frontend-tests.txt).

### Bằng chứng validation đúng dự kiến

Đăng nhập sai mật khẩu trả HTTP 401 và giữ màn hình đăng nhập. Đây là kết quả đạt của ca TC_UI_AUTH_02.

![Thông báo xác thực từ chối mật khẩu sai](evidence/annotated/TC_UI_AUTH_02-mat-khau-sai.png)


## 7. Kết luận nghiệm thu


Kết quả đủ để trình diễn các luồng nghiệp vụ đã đạt trên Docker và MySQL local. Các ca Failed và Blocked trong bảng cần được làm rõ trước khi ký nghiệm thu toàn bộ. Quyết định nghiệm thu và vận hành chính thức thuộc người phụ trách UAT.

Phạm vi xác nhận gồm các ca đã liệt kê. Kiểm thử trên thiết bị vật lý, gửi thư tới nhà cung cấp bên ngoài, tải đồng thời, và mọi tổ hợp dữ liệu hoặc quyền chưa có ca riêng vẫn nằm ngoài kết luận.