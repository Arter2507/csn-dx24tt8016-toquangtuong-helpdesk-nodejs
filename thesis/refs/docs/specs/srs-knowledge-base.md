# Đặc tả chức năng: Kho tri thức

## Phạm vi

Kho tri thức phục vụ tra cứu và tái sử dụng hướng dẫn xử lý. Frontend nằm tại `src/frontend/src/app/features/knowledge/` và gợi ý bài viết trong Help Center; API nằm tại `src/backend/src/modules/knowledge/`.

## Chức năng

- Tra cứu bài viết theo truy vấn và trạng thái hiển thị; Help Center chỉ nhận nội dung công khai.
- Nhân viên được cấp quyền tạo, sửa, phân loại và quản lý trạng thái bài viết trong cổng quản lý.
- Bài viết có loại FAQ, GUIDE, PROCEDURE hoặc ANNOUNCEMENT; danh sách công khai hỗ trợ duyệt chủ đề và gợi ý theo nội dung yêu cầu.
- Người đọc có thể gửi phản hồi hữu ích/chưa hữu ích và lý do; phản hồi được lưu theo cặp bài viết và tài khoản.
- Từ phiếu đã giải quyết hoặc đóng, nhân viên đủ quyền có thể mở luồng tạo hướng dẫn gắn với phiếu nguồn.
- Quy trình nội dung lưu trạng thái và dữ liệu liên quan theo schema/migration; API kiểm tra quyền và phạm vi hiển thị trước khi trả dữ liệu.

## Thành phần mã nguồn

- `src/frontend/src/app/features/knowledge/`
- `src/frontend/src/app/features/help-center/help-articles.ts`
- `src/backend/src/modules/knowledge/`
- Migration `knowledge_workflow` trong `src/backend/prisma/migrations/`

