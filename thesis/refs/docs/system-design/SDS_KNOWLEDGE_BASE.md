# Thiết kế hệ thống: Kho tri thức

## Thành phần

Frontend `KnowledgePage` cung cấp duyệt, tìm kiếm và thao tác bài viết. `KnowledgeLinks` được dùng trong Help Center và quy trình phiếu để đề xuất hoặc chọn nội dung. Backend `knowledge` cung cấp endpoint truy vấn và quản lý nội dung.

## Phân quyền và hiển thị

Backend giới hạn bài viết theo quyền và visibility trước khi trả kết quả. Tìm kiếm công khai chỉ trả nội dung PUBLIC. Các thao tác biên tập và chuyển trạng thái yêu cầu quyền quản lý tương ứng. Migration `knowledge_workflow` bổ sung cấu trúc cho quy trình nội dung.

## Tích hợp

Drawer phiếu truyền mã phiếu nguồn khi chuyển sang luồng tạo hướng dẫn. Frontend giữ liên kết nguồn trong điều hướng; backend xác thực quyền trước khi ghi dữ liệu.

## Thành phần

`src/frontend/src/app/features/knowledge/`, `src/frontend/src/app/features/help-center/`, `src/backend/src/modules/knowledge/`, migration `knowledge_workflow`.

