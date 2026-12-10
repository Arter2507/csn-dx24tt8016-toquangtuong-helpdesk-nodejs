import { pathToFileURL } from 'node:url';
import { pool } from '../src/database/pool.js';
import { deadlinesForPolicy, defaultPolicy, readPolicy } from '../src/modules/sla/policy.js';
import { ticketsMysql } from '../src/modules/tickets/mysql.repository.js';
import { allocateMysqlCode } from '../src/modules/tickets/numbering.js';
import { seedTicketNumberRules } from './seed-ticket-number-rules.js';

const scenarios = [
  ['SOFTWARE', 'Phần mềm kế toán không kết nối máy chủ', 'Báo mất kết nối khi mở số liệu cuối kỳ.', 'Kiểm tra kết nối tới máy chủ và xác nhận truy cập được phần mềm.', 'NETWORK', 'Ứng dụng mở được tại máy khác nhưng máy gặp lỗi không truy cập được mạng máy chủ.'],
  ['NETWORK', 'Wi-Fi văn phòng hay ngắt', 'Máy vẫn thấy tên mạng nhưng cứ vài phút lại mất kết nối.', 'Kiểm tra vùng phủ và cấu hình mạng rồi thử kết nối lại.', 'HARDWARE', 'Các thiết bị cùng phòng kết nối ổn. Máy này có bộ thu Wi-Fi chập chờn.'],
  ['ACCOUNT', 'Quên mật khẩu tài khoản Domain', 'Tài khoản báo đăng nhập không thành công trên máy làm việc.', 'Xác minh người gửi, hỗ trợ khôi phục và thử đăng nhập tại máy làm việc.'],
  ['HARDWARE', 'Máy in kẹt giấy giữa khay nạp', 'Đèn báo lỗi sáng sau khi in hai trang.', 'Lấy giấy kẹt, vệ sinh khay và in thử hai mặt.'],
  ['EMAIL', 'Outlook ngừng đồng bộ hộp thư', 'Thư mới có ở webmail, máy tính vẫn giữ thư cũ.', 'Kiểm tra trạng thái đồng bộ, tạo lại hồ sơ Outlook và gửi thử nội bộ.', 'NETWORK', 'Webmail và Outlook đều chập chờn khi máy đi qua một điểm phát Wi-Fi cụ thể.'],
  ['SECURITY', 'Email đáng ngờ giả danh bộ phận nhân sự', 'Người dùng nhận thư lạ yêu cầu xác nhận thông tin tài khoản.', 'Xác minh thư đáng ngờ, hướng dẫn báo cáo và kiểm tra phiên đăng nhập.', 'EMAIL', 'Kết quả kiểm tra cho thấy cần đối chiếu quy tắc lọc của hộp thư.'],
  ['SOFTWARE', 'Cài ứng dụng họp cho máy mới', 'Nhân viên cần dùng chức năng chia sẻ màn hình trong cuộc họp.', 'Cài phiên bản được duyệt, kiểm tra quyền micro và gọi thử.'],
  ['NETWORK', 'VPN không truy cập được thư mục nội bộ', 'Kết nối VPN thành công nhưng thư mục dùng chung không mở.', 'Đối chiếu đường dẫn và thử truy cập bằng tài khoản người gửi.', 'ACCOUNT', 'Đường truyền ổn định. Quyền truy cập thư mục cần được đối chiếu theo nhóm tài khoản.'],
  ['HARDWARE', 'Laptop ngắt sạc khi dịch chuyển', 'Đèn sạc lúc sáng lúc tắt, pin không tăng.', 'Thử bộ sạc tương thích và theo dõi độ ổn định ở cổng sạc.'],
  ['ACCOUNT', 'Mất quyền truy cập thư mục phòng ban', 'Một nhóm người dùng khác vẫn mở được thư mục.', 'Đối chiếu phê duyệt, cập nhật nhóm truy cập và thử mở lại.'],
  ['EMAIL', 'Không gửi được thư từ hộp thư chung', 'Outlook báo thiếu quyền gửi thay mặt bộ phận.', 'Xác nhận quyền hộp thư chung, cập nhật quyền gửi và kiểm tra thư thử.'],
  ['SECURITY', 'Cảnh báo đăng nhập ở vị trí lạ', 'Người gửi nhận thông báo xác thực ngoài thời gian làm việc.', 'Đối chiếu thông báo, xác minh với người gửi và hướng dẫn bảo vệ tài khoản.', 'ACCOUNT', 'Cần đối chiếu phiên đăng nhập và xác nhận các phương thức xác thực của tài khoản.'],
  ['HARDWARE', 'Bàn phím laptop gõ lặp', 'Một số phím bị nhập hai lần trong ứng dụng soạn thảo.', 'Thử bàn phím ngoài và kiểm tra phím vật lý, vệ sinh rồi nghiệm thu.'],
  ['SOFTWARE', 'Bảng tính treo khi mở tệp báo cáo', 'Ứng dụng dừng phản hồi lúc mở tệp có dữ liệu liên kết.', 'Kiểm tra liên kết nguồn và mở lại tệp trên cùng phiên bản ứng dụng.', 'NETWORK', 'Việc mở tệp đứng lúc đọc dữ liệu trên ổ mạng. Vui lòng kiểm tra đường truyền đến ổ này.'],
  ['NETWORK', 'Máy bàn không nhận địa chỉ mạng', 'Máy đổi vị trí làm việc rồi mất kết nối qua cáp.', 'Đối chiếu cổng mạng, cáp và cấu hình địa chỉ rồi thử lại.'],
  ['EMAIL', 'Thư nội bộ đến trễ', 'Các thư cùng chuỗi đến lệch thời gian so với đồng nghiệp.', 'Đối chiếu thời điểm gửi nhận và xác nhận tốc độ đồng bộ sau xử lý.'],
  ['SOFTWARE', 'Máy khách VPN yêu cầu cài lại', 'Ứng dụng không mở được sau khi cập nhật hệ điều hành.', 'Cài lại bản được hỗ trợ và thử kết nối với cấu hình công việc.'],
  ['SECURITY', 'Yêu cầu kiểm tra tệp đính kèm bất thường', 'Tệp từ đối tác có tên khác với nội dung thư.', 'Xác minh nguồn gửi và hướng dẫn dùng kênh chia sẻ tệp đã duyệt.'],
];
const locations = ['Văn phòng', 'Phòng họp', 'Khu nghiệp vụ', 'Khu tiếp nhận'];
const priorities = ['MEDIUM', 'HIGH', 'LOW', 'MEDIUM', 'URGENT'];
const cohort = 'operations-2026';
const minute = 60_000;
const after = (date, minutes) => new Date(+date + minutes * minute);

function calendar() {
  const rows = [];
  const at = (month, day, hour = 9) => new Date(Date.UTC(2026, month - 1, day, hour - 7));
  for (let month = 1; month <= 10; month++) {
    const days = [1, 3, 6, 9].includes(month) ? [4, 11, 18, 25] : [5, 14, 23];
    for (const day of days) {
      rows.push({ created: at(month, day), status: rows.length % 6 === 2 ? 'PENDING_CUSTOMER' : 'CLOSED' });
    }
  }
  for (const day of [12, 18]) rows.push({ created: at(11, day), status: 'CLOSED' });
  for (const day of [24, 25, 26, 27, 28, 29]) rows.push({ created: at(11, day), status: 'IN_PROGRESS' });
  for (const day of [1, 2]) rows.push({ created: at(12, day), status: 'IN_PROGRESS' });
  for (const day of [3, 4, 5]) {
    for (const hour of [8, 9]) rows.push({ created: at(12, day, hour), status: 'NEW' });
  }
  return rows;
}

async function addEvent(conn, ticketId, actorId, eventType, at, next, previous = null, note = null) {
  await conn.query('INSERT INTO ticket_events SET ?', {
    ticket_id: ticketId,
    actor_id: actorId,
    event_type: eventType,
    created_at: at,
    old_value: previous && JSON.stringify(previous),
    new_value: next && JSON.stringify(next),
    note,
  });
}

async function addComment(conn, ticketId, authorId, body, createdAt, kind = 'COMMENT') {
  await conn.execute('INSERT INTO ticket_comments (ticket_id, author_id, body, kind, is_internal, created_at) VALUES (?, ?, ?, ?, ?, ?)',
    [ticketId, authorId, body, kind, kind === 'WORKLOG', createdAt]);
}

async function seedTicket(conn, row) {
  const { index, created, status, scenario, category, destination, first, assignee, requester, dispatcher, admin, policy } = row;
  const [, , issue, fix] = scenario;
  const location = locations[Math.floor(index / 3) % locations.length];
  const title = scenario[1] + ' · ' + location;
  const priority = priorities[index % priorities.length];
  const assignedAt = status === 'NEW' ? null : after(created, 7 + index % 4);
  const responseAt = assignedAt && after(created, index % 7 === 0 ? 95 : 18 + index % 15);
  const holdAt = status === 'PENDING_CUSTOMER' ? after(responseAt, 45) : null;
  const resolvedAt = status === 'CLOSED' ? after(responseAt, index % 5 === 0 ? 3 * 1440 + 120 : 75 + index * 3) : null;
  const closedAt = resolvedAt && after(resolvedAt, 24);
  const deadlines = deadlinesForPolicy(policy, requester.customer_tier, priority, created);
  const code = await allocateMysqlCode(conn, category.id);
  const [insert] = await conn.query('INSERT INTO tickets SET ?', {
    display_code: code,
    category_id: destination.id,
    requester_id: requester.id,
    assignee_id: assignedAt ? assignee.id : null,
    handling_unit_id: assignedAt ? assignee.unitId : null,
    manual_routing: true,
    title,
    description: issue + ' Phạm vi ghi nhận: ' + location + '. Cần kiểm tra trong ca làm việc.',
    priority,
    status,
    created_at: created,
    updated_at: closedAt ?? holdAt ?? responseAt ?? created,
    resolved_at: resolvedAt,
    closed_at: closedAt,
    first_response_at: responseAt,
    sla_plan: JSON.stringify(deadlines.plan),
    sla_hold_at: holdAt,
    sla_hold_reason: holdAt ? 'CUSTOMER' : null,
    response_due_at: deadlines.responseDueAt,
    resolution_due_at: deadlines.resolutionDueAt,
    response_risk_at: deadlines.responseRiskAt,
    resolution_risk_at: deadlines.resolutionRiskAt,
    // Historical seed records should never replay SLA or assignment notifications.
    response_warning_due_at: deadlines.responseDueAt,
    resolution_warning_due_at: deadlines.resolutionDueAt,
    response_breached_due_at: deadlines.responseDueAt,
    resolution_breached_due_at: deadlines.resolutionDueAt,
    assignment_warning_at: created,
  });
  const id = insert.insertId;
  await addEvent(conn, id, requester.id, 'CREATED', created, { status: 'NEW', seed: cohort, position: index }, null, issue);
  await addComment(conn, id, requester.id, issue + ' Vui lòng hỗ trợ trong ca hiện tại.', created);
  if (!assignedAt) {
    await addComment(conn, id, dispatcher.id, 'Đã ghi nhận. Phiếu đang chờ điều phối theo chuyên môn.', after(created, 2));
    return;
  }
  const assignment = person => ({ assigneeId: person.id, assignee: { id: person.id, name: person.fullName, position: person.position } });
  await addEvent(conn, id, dispatcher.id, 'ASSIGNEE_CHANGED', assignedAt, { ...assignment(first), source: 'DISPATCHER' }, { assigneeId: null });
  await addEvent(conn, id, first.id, 'STATUS_CHANGED', after(assignedAt, 2), { status: 'IN_PROGRESS' }, { status: 'NEW' }, 'Bắt đầu kiểm tra theo mô tả của người gửi.');
  if (first.id !== assignee.id) {
    const transferAt = after(assignedAt, 4);
    await addComment(conn, id, first.id, scenario[5], transferAt, 'WORKLOG');
    await addEvent(conn, id, admin.id, 'CATEGORY_CHANGED', transferAt, { categoryId: destination.id }, { categoryId: category.id }, scenario[5]);
    await addEvent(conn, id, first.id, 'ROUTING_CHANGED', transferAt, { unitId: assignee.unitId, assigneeId: assignee.id, action: 'transfer' }, { unitId: first.unitId, assigneeId: first.id }, scenario[5]);
    await addEvent(conn, id, dispatcher.id, 'ASSIGNEE_CHANGED', transferAt, { ...assignment(assignee), source: 'TRANSFER' }, assignment(first), scenario[5]);
  }
  await addComment(conn, id, assignee.id, 'Đã khoanh vùng theo mô tả. ' + fix, responseAt);
  if (holdAt) {
    const note = 'Bạn vui lòng thử lại và gửi thời điểm hoặc ảnh lỗi nếu sự cố còn xuất hiện.';
    await addComment(conn, id, assignee.id, note, holdAt);
    await addEvent(conn, id, assignee.id, 'STATUS_CHANGED', holdAt, { status }, { status: 'IN_PROGRESS' }, note);
  }
  if (resolvedAt) {
    await addComment(conn, id, assignee.id, fix + ' Kết quả kiểm tra cuối đã đạt.', resolvedAt, 'RESOLUTION');
    await addEvent(conn, id, assignee.id, 'STATUS_CHANGED', resolvedAt, { status: 'RESOLVED' }, { status: 'IN_PROGRESS' }, fix);
    await addEvent(conn, id, requester.id, 'STATUS_CHANGED', closedAt, { status: 'CLOSED' }, { status: 'RESOLVED' }, 'Đã kiểm tra lại và xác nhận hoạt động.');
    await addEvent(conn, id, requester.id, 'FEEDBACK_GIVEN', after(closedAt, 1), { helpful: true, rating: index % 3 === 0 ? 4 : 5 }, null, 'Thao tác đã ổn định sau khi xử lý.');
  }
  if (status === 'IN_PROGRESS' || (status === 'CLOSED' && index < 12 && index % 6 !== 2)) {
    const [task] = await conn.query('INSERT INTO task_items SET ?', {
      title: 'Kiểm tra sau xử lý ' + code,
      description: fix,
      status: status === 'CLOSED' ? 'DONE' : index % 2 ? 'DOING' : 'TODO',
      priority,
      assignee_id: assignee.id,
      created_by: admin.id,
      due_date: after(closedAt ?? created, 1440).toISOString().slice(0, 10),
    });
    await conn.execute('INSERT INTO task_ticket_links (task_id, ticket_id) VALUES (?, ?)', [task.insertId, id]);
  }
}

export async function seedOperations2026(org = 1) {
  if (process.env.NODE_ENV === 'production') throw new Error('Chỉ nạp dữ liệu vận hành giả lập trong môi trường phát triển.');
  if (!Number.isSafeInteger(org) || org < 1) throw new Error('Mã tổ chức không hợp lệ.');
  const conn = await pool.getConnection();
  try {
    await conn.beginTransaction();
    const [[workspace]] = await conn.execute('SELECT id FROM organizations WHERE id = ? FOR UPDATE', [org]);
    if (!workspace) throw new Error('Không tìm thấy tổ chức.');
    const rulesAdded = await seedTicketNumberRules(conn);
    const [markers] = await conn.execute(
      "SELECT JSON_VALUE(e.new_value, '$.position' RETURNING UNSIGNED) AS position " +
      'FROM ticket_events e JOIN tickets t ON t.id=e.ticket_id JOIN organization_members m ON m.user_id=t.requester_id ' +
      "WHERE m.organization_id=? AND e.event_type='CREATED' AND JSON_UNQUOTE(JSON_EXTRACT(e.new_value, '$.seed'))=?",
      [org, cohort],
    );
    const seen = new Set(markers.map(row => Number(row.position)));
    const missing = calendar().map((item, index) => ({ ...item, index })).filter(({ index }) => !seen.has(index));
    if (!missing.length) {
      await conn.commit();
      return { inserted: 0, skipped: 50, rulesAdded };
    }
    const [members] = await conn.execute(
      'SELECT u.id,m.role,m.customer_tier FROM users u JOIN organization_members m ON m.user_id=u.id ' +
      'WHERE m.organization_id=? AND u.is_active=1 AND u.password_hash IS NOT NULL ORDER BY u.id', [org],
    );
    const admins = members.filter(person => person.role === 'ADMIN');
    const requesters = members.filter(person => person.role === 'USER');
    const dispatchers = members.filter(person => person.role === 'DISPATCHER');
    const technicalIds = new Set(members.filter(person => person.role === 'TECHNICIAN').map(person => Number(person.id)));
    if (!admins.length || !requesters.length || !dispatchers.length || technicalIds.size < 2) {
      throw new Error('Cần quản trị viên, nhân viên, điều phối viên và ít nhất hai kỹ thuật viên đang hoạt động trong tổ chức.');
    }
    const [categories] = await conn.query('SELECT id, code FROM categories WHERE is_active = 1');
    const catalog = new Map();
    for (const category of categories) {
      if (!scenarios.some(scenario => scenario[0] === category.code || scenario[4] === category.code)) continue;
      const people = (await ticketsMysql.technicians(Number(category.id), org, conn)).filter(person => technicalIds.has(person.id));
      if (people.length) catalog.set(category.code, { ...category, people });
    }
    const available = scenarios.filter(scenario => catalog.has(scenario[0]));
    const transfers = available.flatMap(scenario => {
      const from = catalog.get(scenario[0]);
      const to = catalog.get(scenario[4]);
      if (!to) return [];
      return from.people.flatMap(first => to.people.filter(next => next.id !== first.id)
        .map(assignee => ({ scenario, category: from, destination: to, first, assignee })));
    });
    if (!available.length || !transfers.length) throw new Error('Chưa có dữ liệu chuyên môn phù hợp để dựng kịch bản chuyển tuyến.');
    const configuredPolicy = await readPolicy(conn, org);
    const policy = configuredPolicy.week.some(day => day.length) ? configuredPolicy : defaultPolicy;
    for (const row of missing) {
      const { index } = row;
      const scenario = available[index % available.length];
      const category = catalog.get(scenario[0]);
      const assignee = category.people[index % category.people.length];
      const route = index < 36 && index % 3 === 0
        ? transfers[Math.floor(index / 3) % transfers.length]
        : { scenario, category, destination: category, first: assignee, assignee };
      await seedTicket(conn, {
        ...row,
        ...route,
        requester: requesters[index % requesters.length],
        dispatcher: dispatchers[index % dispatchers.length],
        admin: admins[index % admins.length],
        policy,
      });
    }
    await conn.commit();
    return { inserted: missing.length, skipped: 50 - missing.length, rulesAdded };
  } catch (error) {
    await conn.rollback();
    throw error;
  } finally {
    conn.release();
  }
}

if (process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url) {
  try {
    console.log(await seedOperations2026(Number(process.argv[2] ?? 1)));
  } finally {
    await pool.end();
  }
}
