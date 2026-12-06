# SDS — Vòng đời thành viên tổ chức

## Thành phần

- Backend: `modules/organizations/members.repository.js`, `membership-history.js`, `organization.routes.js` và `activation.js`.
- Frontend: `features/organization/members.*` và `features/auth/my-organizations.ts`.
- CSDL: `organization_members`, `organization_membership_periods`, `users`, `organization_units`, `auth_sessions`.

## Trạng thái và giao dịch

`organization_members.status` lưu trạng thái hiện hành. Khi kết thúc công tác hoặc khóa thành viên, API ghi snapshot có vai trò, đơn vị, chức vụ, thời gian, lý do, người cấp quyền và người kết thúc vào `organization_membership_periods`, sau đó cập nhật hồ sơ hiện hành. Các thao tác dùng `manageOrganization()` để khóa bản ghi tổ chức và kiểm tra lại vai trò actor trong cùng transaction.

Liên kết hoặc khôi phục tài khoản kiểm tra kết quả tra cứu email trong transaction. Hồ sơ quay lại dùng cùng `user_id`, cập nhật vai trò và đơn vị, xóa trạng thái kết thúc và cấp thời điểm bắt đầu mới. Lịch sử đợt cũ được giữ nguyên.

## Truy vấn và phân quyền

Danh sách nhân sự được giới hạn bởi `organization_id`; thao tác mục tiêu kiểm tra `manageableMember`. `membershipHistory()` hợp nhất trạng thái hiện tại với các đợt đã kết thúc và phân trang theo tài khoản. Middleware `requireMember` cấp quyền workspace khi thành viên hiện hành ở trạng thái `ACTIVE`.
