ALTER TABLE email_notification_rules
  ADD subject_template JSON NULL,
  ADD body_template JSON NULL;

INSERT INTO email_notification_rules (organization_id,event_type,subject_template,body_template)
SELECT id,'ACTIVATION',JSON_OBJECT('vi', 'Kích hoạt tài khoản Trạm Hỗ Trợ', 'en', 'Activate your Support Station account'),
       JSON_OBJECT('vi', 'Chào {name},

Thiết lập mật khẩu và kích hoạt tài khoản tại:
{url}

Liên kết dùng một lần trong 24 giờ.', 'en', 'Hi {name},

Set your password and activate your account at:
{url}

This single-use link expires in 24 hours.')
FROM organizations ON DUPLICATE KEY UPDATE subject_template=VALUES(subject_template),body_template=VALUES(body_template);

INSERT INTO email_notification_rules (organization_id,event_type,subject_template,body_template)
SELECT id,'PASSWORD',JSON_OBJECT('vi', 'Thông báo mật khẩu Trạm Hỗ Trợ', 'en', 'Support Station password notification'),
       JSON_OBJECT('vi', '{message}
{url}', 'en', '{message}
{url}')
FROM organizations ON DUPLICATE KEY UPDATE subject_template=VALUES(subject_template),body_template=VALUES(body_template);

INSERT INTO email_notification_rules (organization_id,event_type,subject_template,body_template)
SELECT id,'TICKET_ASSIGNMENT',JSON_OBJECT('vi', 'Phiếu hỗ trợ được giao: {title}', 'en', 'Support ticket assigned: {title}'),
       JSON_OBJECT('vi', 'Bạn được giao hoặc chuyển tuyến phiếu này:
{title}

{url}', 'en', 'A ticket was assigned or routed to you:
{title}

{url}')
FROM organizations ON DUPLICATE KEY UPDATE subject_template=VALUES(subject_template),body_template=VALUES(body_template);

INSERT INTO email_notification_rules (organization_id,event_type,subject_template,body_template)
SELECT id,'TICKET_UPDATE',JSON_OBJECT('vi', 'Cập nhật phiếu {code}: {title}', 'en', 'Ticket {code} updated: {title}'),
       JSON_OBJECT('vi', 'Phiếu {code} có cập nhật hoặc cần xác nhận hoàn thành.
Trạng thái: {status}
{url}', 'en', 'Ticket {code} has an update or is waiting for your confirmation.
Status: {status}
{url}')
FROM organizations ON DUPLICATE KEY UPDATE subject_template=VALUES(subject_template),body_template=VALUES(body_template);

INSERT INTO email_notification_rules (organization_id,event_type,subject_template,body_template)
SELECT id,'TASK_SLA',JSON_OBJECT('vi', 'Công việc cần chú ý: {title}', 'en', 'Work requires your attention: {title}'),
       JSON_OBJECT('vi', 'Bạn có nhiệm vụ mới hoặc phiếu sắp đến hạn.
{title}

{url}', 'en', 'You have a new assignment or a ticket is approaching its deadline.
{title}

{url}')
FROM organizations ON DUPLICATE KEY UPDATE subject_template=VALUES(subject_template),body_template=VALUES(body_template);
