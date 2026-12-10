# Cơ sở dữ liệu Trạm Hỗ Trợ

Backend dùng MySQL 8.4 và áp dụng Prisma migration khi khởi động. Schema và migration trong mã nguồn là cơ sở đối chiếu cho các bảng, khóa ngoại và chỉ mục hiện hành.

- [Thiết kế cơ sở dữ liệu](../docs/system-design/DATABASE_DESIGN.md)
- [Schema Prisma](../../../src/backend/prisma/schema.prisma)
- [Thiết kế phục hồi hệ thống](../docs/system-design/SDS_BACKUP_RESTORE.md)
