# Chỉ mục đặc tả yêu cầu chức năng

Bộ SRS mô tả các phân hệ nghiệp vụ theo chức năng đã triển khai. Các đặc tả hiện hành được nhóm theo các mục IAM/RBAC, nhân sự và kích hoạt, xử lý phiếu, hỗ trợ trực tiếp, kho tri thức và các phân hệ hỗ trợ.

| Phân hệ | Đặc tả SRS | Thiết kế SDS |
| --- | --- | --- |
| Tài khoản, đăng ký và kích hoạt | [SRS_ACCOUNT_ACTIVATION.md](SRS_ACCOUNT_ACTIVATION.md) | [SDS_ACCOUNT_ACTIVATION.md](../system-design/SDS_ACCOUNT_ACTIVATION.md) |
| Vòng đời thành viên tổ chức | [SRS_ORGANIZATION_MEMBERSHIP.md](SRS_ORGANIZATION_MEMBERSHIP.md) | [SDS_ORGANIZATION_MEMBERSHIP.md](../system-design/SDS_ORGANIZATION_MEMBERSHIP.md) |
| Email và SMTP | [SRS_EMAIL_OPERATIONS.md](SRS_EMAIL_OPERATIONS.md) | [SDS_EMAIL_OPERATIONS.md](../system-design/SDS_EMAIL_OPERATIONS.md) |
| Giám sát hệ thống | [SRS_SYSTEM_MONITORING.md](SRS_SYSTEM_MONITORING.md) | [SDS_SYSTEM_MONITORING.md](../system-design/SDS_SYSTEM_MONITORING.md) |
| Kịch bản chatbot | [SRS_BOT_SCENARIOS.md](SRS_BOT_SCENARIOS.md) | [SDS_BOT_SCENARIOS.md](../system-design/SDS_BOT_SCENARIOS.md) |
| Quản trị truy cập | [SRS_FUNCTIONAL_SPECS.md](SRS_FUNCTIONAL_SPECS.md) | [SDS_ACCESS_GOVERNANCE.md](../system-design/SDS_ACCESS_GOVERNANCE.md) |
| Dashboard và báo cáo | [SRS_FUNCTIONAL_SPECS.md](SRS_FUNCTIONAL_SPECS.md) | [SDS_DASHBOARD_REPORTS.md](../system-design/SDS_DASHBOARD_REPORTS.md) |
| Không gian xử lý phiếu | [SRS_FUNCTIONAL_SPECS.md](SRS_FUNCTIONAL_SPECS.md) | [SDS_SUPPORT_WORKSPACE.md](../system-design/SDS_SUPPORT_WORKSPACE.md) |
| Quản lý tác vụ | [SRS_FUNCTIONAL_SPECS.md](SRS_FUNCTIONAL_SPECS.md) | [SDS_TASK_MANAGEMENT.md](../system-design/SDS_TASK_MANAGEMENT.md) |
| Kho tri thức | [SRS_FUNCTIONAL_SPECS.md](SRS_FUNCTIONAL_SPECS.md) | [SDS_KNOWLEDGE_BASE.md](../system-design/SDS_KNOWLEDGE_BASE.md) |
| Hỗ trợ trực tiếp | [SRS_FUNCTIONAL_SPECS.md](SRS_FUNCTIONAL_SPECS.md) | [SDS_LIVE_SUPPORT.md](../system-design/SDS_LIVE_SUPPORT.md) |
| Trò chuyện nội bộ | [SRS_FUNCTIONAL_SPECS.md](SRS_FUNCTIONAL_SPECS.md) | [SDS_TEAM_CHAT.md](../system-design/SDS_TEAM_CHAT.md) |
| Sao lưu và phục hồi | [SRS_FUNCTIONAL_SPECS.md](SRS_FUNCTIONAL_SPECS.md) | [SDS_BACKUP_RESTORE.md](../system-design/SDS_BACKUP_RESTORE.md) |

[Luồng người dùng](USER_FLOWS.md) tổng hợp điểm vào và kết quả giữa các phân hệ. [Đặc tả hệ thống theo mã nguồn](../system-design/HE-THONG-THUC-TE.md) cung cấp danh mục API, mô hình dữ liệu và ánh xạ file ở mức toàn hệ thống.
