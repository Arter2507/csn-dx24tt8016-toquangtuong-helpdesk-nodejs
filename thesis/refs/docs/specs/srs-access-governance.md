# Đặc tả chức năng: Vai trò, quyền và phạm vi dữ liệu

## Phạm vi

Module quản trị vai trò cấu hình bộ quyền theo tổ chức, vai trò mặc định và vai trò truy cập tùy chỉnh. Backend kiểm tra quyền trên từng API; Angular hiển thị menu và thao tác phù hợp với phiên.

## Chức năng

- Danh mục quyền bao gồm phiếu, chat, tác vụ, tri thức, thành viên, phòng ban, báo cáo, cài đặt, danh mục và quản lý vai trò.
- Quản trị viên quản lý vai trò mặc định; vai trò tùy chỉnh khai báo tên, mô tả, vai trò nền, quyền được phép và phạm vi dữ liệu.
- Phạm vi dữ liệu gồm cá nhân, đơn vị và toàn tổ chức. Phạm vi tác vụ được cấu hình riêng với phạm vi phiếu.
- API lọc quyền đã cấu hình qua danh mục quyền hợp lệ và kiểm tra quan hệ giữa vai trò của tác nhân với vai trò mục tiêu.
- Vai trò mặc định có thể được cấu hình thêm quyền và trạng thái hoạt động ở cấp tổ chức.
- Route của tác vụ, ticket, báo cáo và chat yêu cầu quyền tương ứng. Phạm vi dữ liệu tiếp tục được kiểm tra trong repository khi truy vấn hoặc ghi.

## Thành phần mã nguồn

- `src/backend/src/modules/organizations/access-roles.routes.js`, `permissions.js`
- `src/frontend/src/app/features/directory/access-roles.ts`
- `src/frontend/src/app/core/auth/session.ts`, `src/frontend/src/app/shared/data/iam.ts`
- Migration `access_roles` và các migration mở rộng data/task scope.

