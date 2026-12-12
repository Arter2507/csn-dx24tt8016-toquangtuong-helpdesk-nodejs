import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { join, relative, resolve } from 'node:path';
import { evidenceRoot } from './environment.mjs';

const testedVersion = process.env.QA_APP_VERSION || JSON.parse(
  readFileSync(new URL('../../../../../package.json', import.meta.url), 'utf8'),
).version;
const reportDir = resolve(evidenceRoot, '..');
const read = path => readFileSync(join(reportDir, path), 'utf8');
const postman = JSON.parse(read('evidence/postman/postman_results.json'));
const collection = JSON.parse(read('postman/IT_Helpdesk_API.postman_collection.json'));
const playwright = JSON.parse(read('evidence/ui-results.json'));
const backendOutput = read('evidence/integration/backend-tests.txt');
const frontendOutput = read('evidence/integration/frontend-tests.txt');
const runtimePath = 'evidence/integration/runtime.json';
const runtime = existsSync(join(reportDir, runtimePath)) ? JSON.parse(read(runtimePath)) : null;
const defectLog = 'evidence/error_logs/DEF-01-quyen-xem-hang-doi.json';
const defectImage = 'evidence/defects/DEF-01-quyen-xem-hang-doi.png';
const label = {
  AUTH: 'Xác thực & hồ sơ', RBAC: 'Phân quyền', TKT: 'Phiếu yêu cầu',
  Flow: 'Vòng đời phiếu', KB: 'Kho tri thức', VIEW: 'Giao diện phân hệ',
  DEPT: 'Cơ cấu tổ chức', MEMBER: 'Nhân sự', ROLE: 'Vai trò', CAT: 'Danh mục loại phiếu',
  CONFIG: 'Đánh số & SLA', MAIL: 'SMTP', SMTP: 'SMTP',
  HELP: 'Chat Help Center', BOT: 'Chatbot', TASK: 'Nhiệm vụ',
  BACKUP: 'Sao lưu', REPORT: 'Báo cáo', NOTIFY: 'Thông báo',
  DISP: 'Điều phối', MOBILE: 'Thiết bị di động', EXT: 'UAT mở rộng',
  SPEC: 'Đối chiếu đặc tả', VAL: 'Kiểm tra dữ liệu nhập',
};
const sectionOf = id => label[id.split('_')[2]] ?? id;
const cell = value => String(value ?? '—').replaceAll('|', '\\|').replace(/[\r\n]+/g, ' ').trim();
const row = values => '| ' + values.map(cell).join(' | ') + ' |';
const table = (headers, lines) => [row(headers), row(headers.map(() => '---')), ...lines.map(row)].join('\n');
const csvQuote = input => '"' + String(input ?? '').replaceAll('"', '""') + '"';
const csvTable = (headers, lines) => '\uFEFF' + [headers, ...lines].map(values => values.map(csvQuote).join(',')).join('\r\n') + '\r\n';
const fileLink = filename => '[' + filename.split('/').at(-1) + '](' + filename.split('/').map(encodeURIComponent).join('/') + ')';
const relEvidence = path => relative(reportDir, path).replaceAll('\\', '/');

const specs = suite => [...(suite.specs ?? []), ...(suite.suites ?? []).flatMap(specs)];
const browserCases = report => report.suites.flatMap(specs).map(spec => {
  const [id, title] = spec.title.split(' | ');
  const test = spec.tests[0];
  const run = test.results.at(-1);
  const annotations = Object.fromEntries(test.annotations.map(a => [a.type, a.description]));
  const screenshots = test.annotations.filter(a => a.type === 'Ảnh giao diện' || a.type === 'Bằng chứng').map(a => 'evidence/' + a.description)
    .concat(test.annotations.filter(a => a.type === 'Ảnh').map(a => a.description));
  const attachments = (run?.attachments ?? []).filter(attachment => attachment.path)
    .map(attachment => relEvidence(attachment.path));
  return {
    id, title, annotations, screenshots, attachments,
    status: run?.status === 'passed' ? 'Pass' : !run || run.status === 'skipped' || run.status === 'interrupted' ? 'Blocked' : 'Fail',
    message: annotations.skip ?? run?.error?.message?.split('\n').slice(0, 4).join(' '),
  };
});
const ui = browserCases(playwright);
const retestPath = 'evidence/retest/results.json';
const retest = existsSync(join(reportDir, retestPath)) ? browserCases(JSON.parse(read(retestPath))) : [];
const membershipPath = 'evidence/membership/results.json';
const membership = existsSync(join(reportDir, membershipPath))
  ? browserCases(JSON.parse(read(membershipPath))).sort((a, b) => a.id.localeCompare(b.id)) : [];
const resolutions = {
  TC_UI_SPEC_01: 'DEF-01. Điều kiện SQL dùng chung giữa hàng đợi và chi tiết làm lộ phiếu chưa được giao. unit-scope.js, mysql.repository.js và actions.js tách quyền mở chi tiết khỏi quyền tự nhận. Danh sách chỉ trả tóm tắt và dispatch-board.html chỉ mở chi tiết khi vai trò có quyền.',
  TC_VAL_11: 'DEF-02. Angular khóa nút gửi nhưng mẫu đăng ký thiếu nội dung lỗi. onboarding.html hiển thị lỗi email sau khi rời ô nhập và nối lỗi với trường qua aria-describedby.',
};
const retestById = new Map(retest.map(item => [item.id, item]));
const retestState = id => {
  const result = retestById.get(id)?.status;
  return result === 'Pass' ? 'Fail (Đã sửa - Re-test: Pass)' : result ? 'Fail (Re-test: ' + result + ')' : 'Fail';
};
const retestEvidence = item => [...item.screenshots, ...item.attachments].map(fileLink).join(' ') || fileLink(retestPath);
const extraPath = 'evidence/validation-results.json';
const extra = existsSync(join(reportDir, extraPath))
  ? browserCases(JSON.parse(read(extraPath))).map(item => {
    const log = 'evidence/validation/' + item.id + '.json';
    const observations = existsSync(join(reportDir, log)) ? JSON.parse(read(log)) : [];
    const actual = observations.map(event => event.status
      ? [event.method, event.path, event.status, event.code].filter(Boolean).join(' ')
      : event.invalidEmail ? 'Email sai định dạng; nút gửi khóa; thông báo cạnh trường: ' + (event.fieldErrorVisible ? 'có' : 'không')
        : '').filter(Boolean).join(' · ');
    return { ...item, observations, actual, log };
  }) : [];
const requests = new Map(collection.item.flatMap(group => group.item.map(item => [item.name.split(' | ')[0], item])));
const api = [...requests].map(([id, definition]) => {
  const execution = postman.requests.find(request => request.id === id);
  const [, title] = definition.name.split(' | ');
  const actor = /^Vai trò: (.*?)\. Điều kiện/.exec(definition.request.description)[1];
  return { id, title, actor, request: definition.request, execution, status: execution?.result ?? 'Blocked' };
});
const checks = [
  ...ui.map(item => ({ id: item.id, method: item.id.startsWith('TC_UAT') ? 'UAT' : 'UI E2E', status: item.status })),
  ...extra.map(item => ({ id: item.id, method: 'UI/API bổ sung', status: item.status })),
  ...api.map(item => ({ id: item.id, method: 'API Newman', status: item.status })),
];
const totals = list => ['Pass', 'Fail', 'Blocked'].map(state => list.filter(check => check.status === state).length);
const output = (name, content) => writeFileSync(join(reportDir, name), content.trimEnd() + '\n');
const headers = ['Mã ca', 'Phân hệ', 'Kịch bản', 'Vai trò', 'Tiền điều kiện', 'Các bước', 'Đầu vào', 'Kết quả mong đợi', 'Loại', 'Kết quả thực tế', 'Bằng chứng', 'Ghi chú khắc phục'];
const cases = [
  ...ui.map(item => [
    item.id, sectionOf(item.id), item.title, item.annotations['Vai trò'],
    item.id.startsWith('TC_UAT') ? 'Có thiết bị / dịch vụ được cấp cho UAT' : 'Bản sao MySQL QA, dữ liệu đã nạp và Edge hoạt động.',
    item.annotations['Bước thực hiện'], item.annotations['Dữ liệu'], item.annotations['Kết quả mong đợi'],
    item.id.startsWith('TC_UAT') ? 'UAT' : 'UI E2E', item.status + (item.message ? ' · ' + item.message.slice(0, 220) : ''),
    [...item.screenshots, ...item.attachments].map(fileLink).join(' '),
  ]),
  ...api.map(item => [
    item.id, sectionOf(item.id), item.title, item.actor,
    'Bản sao MySQL QA đang chạy, thực hiện đúng thứ tự collection và đúng phiên.',
    item.request.method + ' ' + item.request.url.raw.replace('{{baseUrl}}', ''),
    item.request.body?.raw?.replace(/\s+/g, ' ') ?? 'Tham số trên đường dẫn và cookie phiên khi yêu cầu.',
    'HTTP ' + (item.execution?.expected ?? /HTTP (\d+)/.exec(item.request.description)?.[1]) + ' và các điều kiện trong pm.test.',
    'API Newman', item.status + (item.execution ? ' · HTTP ' + item.execution.status + ' · ' + item.execution.durationMs + ' ms' : ' · chưa chạy'),
    '[Newman](evidence/postman/postman_results.json)',
  ]),
  ...extra.map(item => [
    item.id, sectionOf(item.id), item.title, item.annotations['Vai trò'], 'Docker QA dùng MySQL riêng.',
    item.title + '. Đối chiếu giao diện hoặc phản hồi API.', item.annotations['Đầu vào'],
    item.annotations['Kỳ vọng'], 'UI/API bổ sung', item.status + ' · ' + (item.actual || item.message || 'Giao diện khớp kỳ vọng.'),
    [...item.screenshots, item.log].map(fileLink).join(' '),
  ]),
];
for (const testCase of cases) {
  const [id] = testCase;
  const result = retestById.get(id);
  if (resolutions[id] && result && testCase[9].startsWith('Fail')) {
    testCase[9] = testCase[9].replace(/^Fail/, retestState(id));
    testCase[10] += ' · ' + retestEvidence(result);
    testCase[11] = resolutions[id] + ' Kiểm thử lại: ' + result.status + '.';
  } else testCase[11] = '';
}
for (const item of [...retest.filter(item => !resolutions[item.id]), ...membership]) {
  cases.push([
    item.id, item.id.startsWith('TC_IAM') ? 'Vòng đời nhân sự' : item.id.startsWith('TC_AUTH') ? 'Xác thực' : item.id.startsWith('TC_MON') ? 'Giám sát' : 'Giao diện',
    item.title, item.annotations['Vai trò'], 'Bản sao MySQL QA đang chạy.',
    item.annotations['Bước thực hiện'], item.annotations['Dữ liệu'], item.annotations['Kết quả mong đợi'],
    item.annotations['Phương thức kiểm thử'] ?? 'UI/API bổ sung',
    item.status + (item.status === 'Pass' ? ' · ' + (item.annotations['Kết quả quan sát'] ?? item.annotations['Kết quả mong đợi']) : ''),
    [...item.screenshots, ...item.attachments].map(fileLink).join(' ') || fileLink(item.id.startsWith('TC_IAM') ? membershipPath : retestPath), '',
  ]);
}
output('test-cases.md', '# Bộ ca kiểm thử nghiệm thu\n\n'
  + 'Các biến Postman trong cột đầu vào nhận giá trị khi chạy. Tài khoản đăng nhập và thông tin phiên lấy từ môi trường của người chạy.\n\n'
  + table(headers, cases));
writeFileSync(join(reportDir, 'test_cases.csv'), csvTable(headers, cases));

const descriptions = {
  '01': 'Màn hình đăng nhập và điều hướng người chưa có phiên',
  '02': 'Dashboard quản trị và các chỉ số tổng quan',
  '03': 'Dashboard điều phối và hàng đợi xử lý',
  '04': 'Dashboard chuyên viên với lịch tuần và danh sách ưu tiên',
  '05': 'Trang chủ Help Center sau khi đăng nhập',
  '06': 'Danh sách yêu cầu và mã phiếu theo loại',
  '07': 'Thư mục phiếu theo nhóm phân loại',
  '08': 'Chi tiết phiếu, SLA và các mốc chuyển tuyến',
  '09': 'Lưới tin tức và hướng dẫn trên Help Center',
  '10': 'Danh sách FAQ và các chủ đề liên quan',
  '11': 'Biểu mẫu gửi phiếu yêu cầu hỗ trợ',
  '12': 'Bàn làm việc và bảng điều phối',
  '13': 'Nhiệm vụ nhóm dưới dạng bảng',
  '14': 'Lịch công việc của chuyên viên',
  '15': 'Danh sách và bộ lọc nhân sự',
  '16': 'Thông tin và cơ cấu tổ chức',
  '17': 'Danh mục loại phiếu',
  '18': 'Vai trò và quyền của các nhóm người dùng',
  '19': 'Cấu hình email và các nhóm thiết lập SMTP',
  '20': 'Cấu hình chính sách và lịch SLA',
  '21': 'Báo cáo tổng hợp và biểu đồ theo kỳ',
  '22': 'Quản lý sao lưu và khôi phục dữ liệu',
  '23': 'Danh sách kịch bản chatbot',
  '24': 'Màn hình hội thoại hỗ trợ',
  '25': 'Help Center trên viewport 390×844',
  '26': 'Gợi ý bài viết trong khi nhập từ khóa',
  '27': 'Trao đổi trong quá trình nghiệm thu phiếu',
  '28': 'SMTP xác thực và gửi thư thử qua loopback',
};
const images = ui.filter(c => c.status === 'Pass')
  .flatMap(c => c.screenshots.filter(path => path.startsWith('evidence/ui_passed/')).map(path => ({
    id: c.id, path, caption: descriptions[path.split('/').at(-1).slice(0, 2)],
  }))).filter(item => existsSync(join(reportDir, item.path))).sort((a, b) => a.path.localeCompare(b.path));
const supplementalCaptions = {
  'DEF-01-chan-mo-phieu-khi-chua-nhan.png': 'Từ chối mở chi tiết phiếu khi chuyên viên chưa nhận',
  'DEF-02-email-sai-co-giai-thich.png': 'Thông báo ngay cạnh ô email sai định dạng',
  'ACT-01-xac-nhan-kich-hoat.png': 'Xác nhận kích hoạt tài khoản qua liên kết',
  'ACT-02-thiet-lap-mat-khau-lan-dau.png': 'Màn hình thiết lập mật khẩu lần đầu',
  'PWD-01-gui-yeu-cau-khoi-phuc.png': 'Xác nhận yêu cầu khôi phục mật khẩu',
  'PWD-02-bat-buoc-dat-lai-mat-khau.png': 'Màn hình bắt buộc chọn mật khẩu mới',
  'MON-01-giam-sat-navy-sang.png': 'Tổng quan giám sát API',
  'MON-02-terminal-che-do-toi.png': 'Terminal trong giao diện tối',
  'MON-03-terminal-che-do-sang.png': 'Terminal trong giao diện sáng',
  '01-xac-nhan-lien-ket.png': 'Xác nhận liên kết tài khoản cá nhân với hồ sơ nhân sự',
  '02-ngung-va-go-don-vi.png': 'Nhập lý do khi gỡ khỏi đơn vị',
  '03-lich-su-da-roi.png': 'Lịch sử của tài khoản đã rời tổ chức',
  '04-xac-nhan-quay-lai.png': 'Xác nhận tái tuyển dụng với chức vụ trước đây',
  '05-dot-moi-va-lich-su.png': 'Đợt công tác hiện hành và lịch sử tham gia',
  '06-khoa-co-ly-do.png': 'Nhập lý do khóa quyền tại tổ chức',
  '07-lich-su-bi-khoa.png': 'Lịch sử hiển thị trạng thái và lý do khóa',
  '08-canh-bao-mo-khoa.png': 'Xác nhận mở khóa và cấp lại quyền tại đơn vị',
  '09-cho-cap-quyen-truy-cap.png': 'Màn hình chờ cấp quyền truy cập',
};
const guideImages = list => list.filter(item => item.status === 'Pass').flatMap(item =>
  item.screenshots.filter(path => existsSync(join(reportDir, path))).map(path => ({
    id: item.id, path, caption: supplementalCaptions[path.split('/').at(-1)] ?? item.title,
  })));
const releaseImages = guideImages(retest);
const membershipImages = guideImages(membership);
const imageContent = list => list.map(item => '### ' + item.caption
  + '\n\n![' + item.caption + '](' + item.path + ')'
  + '\n\nCa ' + item.id + ' · ' + (item.path.includes('25-') ? '390×844' : '1440×900') + '. ' + fileLink(item.path)).join('\n\n');
output('ui-screenshot-index.md', '# Ảnh giao diện phục vụ báo cáo đồ án\n\n'
  + 'Các ảnh được chụp từ ứng dụng Trạm Hỗ Trợ v' + testedVersion + ' khi đang kết nối tới MySQL. Mã ca bên dưới mỗi ảnh dẫn chiếu sang bộ kiểm thử.\n\n'
  + '## Bộ ảnh nghiệm thu ban đầu\n\n' + imageContent(images)
  + (releaseImages.length ? '\n\n## Xác thực, phân quyền phiếu và giám sát\n\n' + imageContent(releaseImages) : '')
  + (membershipImages.length ? '\n\n## Vòng đời nhân sự\n\n' + imageContent(membershipImages) : ''));

const grouped = Map.groupBy(checks, check => sectionOf(check.id));
const modes = Map.groupBy(checks, check => check.method);
const resultRow = (name, entries) => {
  const [pass, fail, blocked] = totals(entries);
  const rate = pass + fail > 0 ? (100 * pass / (pass + fail)).toFixed(1) + '%' : '—';
  return [name, entries.length, pass, fail, blocked, rate];
};
const resultsHeaders = ['Nhóm', 'Tổng ca', 'Pass', 'Fail', 'Blocked', 'Tỷ lệ đạt'];
const findings = [...ui, ...extra].filter(item => item.status !== 'Pass').map(item =>
  [item.id, item.title, item.status, item.actual || item.message?.replace(/\u001b\[[0-9;]*m/g, '').slice(0, 300) || 'Xem log của Playwright.',
    item.screenshots.concat(item.attachments).map(fileLink).join(' ') || '—']);
const defect = existsSync(join(reportDir, defectLog)) && ui.some(item => item.id === 'TC_UI_SPEC_01' && item.status === 'Fail')
  ? JSON.parse(read(defectLog)) : null;
const date = new Intl.DateTimeFormat('vi-VN', { dateStyle: 'long', timeZone: 'Asia/Ho_Chi_Minh' })
  .format(new Date(playwright.stats.startTime));
const backendCount = /tests\s+(\d+)/.exec(backendOutput)?.[1];
const backendPass = /pass\s+(\d+)/.exec(backendOutput)?.[1];
const frontendCounts = /Tests\s+(\d+) passed \((\d+)\)/.exec(frontendOutput);
const rtm = [
  ['RQ-01', 'Xác thực và phân quyền', 'TC_UI_AUTH, TC_UI_RBAC, TC_API_AUTH, TC_API_RBAC, TC_UI_SPEC_01', 'Xác thực 4 phiên thật, kiểm tra role, cookie, validation và một lần kích hoạt.'],
  ['RQ-02', 'Help Center, tìm kiếm, FAQ và bài hướng dẫn', 'TC_UI_KB, TC_UI_MOBILE, TC_API_KB', 'Gợi ý trước Enter, lazy load, phân trang, CRUD nội dung và bảo đảm công khai sau đăng nhập.'],
  ['RQ-03', 'Phiếu, mã phiếu, phân công và nghiệm thu', 'TC_UI_TKT, TC_UI_Flow, TC_API_TKT, TC_API_DISP, TC_UI_VIEW_13', 'Tạo, tìm, tra cứu, phân công, xử lý, đóng, đánh giá và lưu trữ. Bộ tích hợp bao phủ chuyển tuyến, batch và SLA.'],
  ['RQ-04', 'Nhiệm vụ, chat và thông báo', 'TC_UI_TASK, TC_API_TASK, TC_UI_HELP, TC_API_NOTIFY', 'CRUD nhiệm vụ, xung đột phiên bản, inbox; bộ tích hợp kiểm tra SSE, chuyển chat thành phiếu và giới hạn cửa sổ chat.'],
  ['RQ-05', 'Quản trị và báo cáo', 'TC_UI_VIEW, TC_UI_MEMBER, TC_API_MEMBER, TC_API_DEPT, TC_API_ROLE, TC_API_CONFIG, TC_API_MAIL, TC_API_REPORT, TC_API_BACKUP', 'Nhân sự, phòng ban, vai trò, SLA, đánh số, SMTP, báo cáo; bộ tích hợp xác nhận sao lưu và khôi phục.'],
  ['RQ-06', 'Chatbot và thư kích hoạt', 'TC_API_BOT, TC_API_AUTH_20–22, TC_UI_SMTP_01', 'Mô phỏng ý định bằng bộ máy thật; SMTP loopback dùng TCP; hộp thư bên ngoài là UAT mở rộng.'],
];
const durations = postman.requests.map(item => item.durationMs).filter(Number.isFinite).sort((a,b) => a-b);
const benchmark = durations.length ? 'Trung vị ' + durations[Math.floor(durations.length / 2)] + ' ms, P95 '
  + durations[Math.ceil(durations.length * 0.95) - 1] + ' ms và cao nhất ' + durations.at(-1)
  + ' ms trong lượt chạy tuần tự cục bộ. Các số liệu phản ánh phiên kiểm thử này.' : 'Không có dữ liệu thời gian.';
const testedAccounts = ui.filter(c => /TC_UI_AUTH_0[4-7]$/.test(c.id))
  .map(c => {
    const role = c.annotations['Vai trò'];
    const name = c.annotations['Tài khoản'] ?? runtime?.participants.find(account => account.role === role)?.fullName;
    return [role, name ?? 'Tài khoản theo vai trò', c.id, c.status];
  });
const annotatedDefect = path => existsSync(join(reportDir, path.replace('/defects/', '/annotated/')))
  ? path.replace('/defects/', '/annotated/') : path;
const emailFeedback = extra.find(item => item.id === 'TC_VAL_11' && item.status === 'Fail');
const emailDefect = 'evidence/annotated/DEF-02-email-sai-khong-giai-thich.png';
if (extra.length) output('validation-supplement.md', [
  '# Kiểm thử bổ sung đăng ký, mật khẩu và dữ liệu nhập',
  'Các ca chạy trên bản sao MySQL, với cùng phiên bản Trạm Hỗ Trợ dùng cho báo cáo nghiệm thu. SMTP dùng máy nhận TCP loopback.',
  table(['Ca', 'Nghiệp vụ', 'Đầu vào', 'Mong đợi', 'Quan sát thực tế', 'Trạng thái', 'Bằng chứng'], extra.map(item => [
    item.id, item.title, item.annotations['Đầu vào'], item.annotations['Kỳ vọng'],
    item.actual || item.message || 'Giao diện khớp kỳ vọng.', item.status,
    [...item.screenshots, item.log].map(fileLink).join(' '),
  ])),
  emailFeedback && existsSync(join(reportDir, emailDefect))
    ? '## DEF-02 · Thiếu phản hồi tại trường email\n\n![Vùng lỗi email đã khoanh và chú thích](' + emailDefect + ')' : '',
].filter(Boolean).join('\n\n'));
const note = [
  '# Báo cáo nghiệm thu kiểm thử · Trạm Hỗ Trợ',
  '\n## 1. Thông tin phiên kiểm thử\n',
  'Ứng dụng Trạm Hỗ Trợ v' + testedVersion + '. Phiên trình duyệt chạy ngày ' + date
    + ' (múi giờ Việt Nam). Frontend Angular và API Express chạy qua Docker Compose, dữ liệu nghiệp vụ nằm trong bản sao MySQL 8.4 riêng. '
    + 'Các vai trò Admin, Điều phối, Kỹ thuật và Nhân viên đều dùng tài khoản đã tồn tại trong bản sao. Máy chủ SMTP loopback không chuyển tiếp thư ra Internet.',
  runtime ? 'Môi trường quan sát được gồm Edge ' + runtime.edge + ', Docker Engine ' + runtime.docker
    + ', MySQL ' + runtime.mysql + ' và Node ' + runtime.node + '. Máy chủ QA chạy tại ' + runtime.baseURL
    + '. Bản kiểm thử được dựng từ working tree local trên commit nền ' + runtime.sourceHead
    + ' cùng các thay đổi đang có trong workspace. [Thông tin môi trường](' + runtimePath + ').' : '',
  table(['Vai trò', 'Tài khoản đại diện', 'Ca đăng nhập', 'Kết quả'], testedAccounts),
  'Phương pháp và điều kiện tái lập xem tại [hướng dẫn chạy](README.md). Đối chiếu từng ca tại [Test Cases](test-cases.md) hoặc [CSV](test_cases.csv).',
  '\n## 2. Kết quả thực thi\n',
  'Tỷ lệ đạt = Pass / (Pass + Fail). Blocked là ca thiếu điều kiện hoặc chưa thực thi. Lỗi xác thực và validation dự kiến được tính Pass khi hệ thống từ chối đúng.',
  table(resultsHeaders, [...modes].map(([key, entries]) => resultRow(key, entries)).concat([resultRow('Tổng', checks)])),
  defect || emailFeedback ? '**Các ca Fail** ' + [
    defect ? 'TC_UI_SPEC_01 đối chiếu quyền xem phiếu với SRS' : '',
    emailFeedback ? 'TC_VAL_11 kiểm tra thông báo email sai trên form đăng ký' : '',
  ].filter(Boolean).join(', ') + '. Xem mục 6 để đọc kết quả và ảnh khoanh vùng.' : '',
  extra.length ? '[Bảng kiểm thử bổ sung về đăng ký, email, mật khẩu, dữ liệu nhập và SMTP](validation-supplement.md).' : '',
  '\n### Theo phân hệ\n',
  table(resultsHeaders, [...grouped].map(([key, entries]) => resultRow(key, entries))),
  '\nBộ test sẵn có chạy độc lập, ngoài các ca ở bảng trên. Node runner ghi nhận **' + backendPass + '/' + backendCount
    + '** bài backend, gồm nhóm MySQL tích hợp cùng các test đơn vị và legacy. Angular/Vitest ghi nhận **'
    + (frontendCounts?.[1] ?? '—') + '/' + (frontendCounts?.[2] ?? '—')
    + '** bài frontend. [Log backend](evidence/integration/backend-tests.txt) · [Log frontend](evidence/integration/frontend-tests.txt).',
  '\n## 3. Ma trận truy xuất yêu cầu\n',
  table(['Yêu cầu', 'Nội dung', 'Tham chiếu ca', 'Phạm vi quan sát được'], rtm),
  '\n## 4. Bằng chứng API Newman\n',
  'Newman thực thi ' + postman.requests.length + ' yêu cầu và ' + postman.assertions + ' điều kiện xác nhận. ' + benchmark,
  '[Bảng HTML đầy đủ](evidence/postman/postman_report.html) · [JSON kết quả và mã truy vết](evidence/postman/postman_results.json).',
  '![Kết quả kiểm thử REST API chạy bằng Newman](evidence/postman/postman_status_overview.png)',
  table(['Ca', 'Phương thức', 'Endpoint', 'HTTP dự kiến', 'HTTP thực tế', 'ms', 'Kết quả'],
    postman.requests.map(item => [item.id, item.method, item.url, item.expected, item.status, item.durationMs, item.result])),
  '\n## 5. Ảnh giao diện tiêu biểu\n',
  'Bộ ảnh giữ kích thước viewport và có thể dùng trực tiếp trong báo cáo. [Danh mục đầy đủ ' + (images.length + releaseImages.length + membershipImages.length) + ' ảnh](ui-screenshot-index.md).',
  imageContent(images.filter(image => /\/(?:01|02|06|08|09|10|15|19|21)-/.test(image.path))),
  '\n## 6. Sai lệch, lỗi và giới hạn\n',
  table(['Ca', 'Nghiệp vụ', 'Trạng thái', 'Quan sát', 'Bằng chứng'], findings),
  defect ? '### DEF-01 · Phạm vi xem phiếu trong SRS lệch với hàng đợi hiện hành\n\n'
    + 'API ' + defect.path + ' trả HTTP ' + defect.status + ' cho chuyên viên. Phiếu chưa có người xử lý và do người khác tạo. '
    + 'Giao diện đã hiển thị tiêu đề phiếu. SRS ghi chỉ xem phiếu được giao hoặc do chính mình gửi, trong khi README.local.md mô tả hàng đợi hợp lệ theo đơn vị và chuyên môn. '
    + 'Đây là sai lệch ghi nhận trong lần chạy đầu. '
    + '[SRS](../specs/srs-functional-specs.md) · [Log](' + defectLog + ')\n\n'
    + '![Sai lệch đặc tả quyền xem phiếu trong hàng đợi](' + annotatedDefect(defectImage) + ')' : '',
  emailFeedback ? '### DEF-02 · Form đăng ký thiếu phản hồi khi email sai định dạng\n\n'
    + 'Sau khi rời ô email sai, nút đăng ký bị khóa nhưng biểu mẫu không giải thích lỗi bên cạnh trường. '
    + 'Kiểm tra chặn email sai ở API vẫn đạt, trả 422 trong lần chạy đầu. '
    + '[Log](' + emailFeedback.log + ')\n\n'
    + '![Email sai và nút đăng ký bị khóa](' + (existsSync(join(reportDir, emailDefect)) ? emailDefect : emailFeedback.screenshots[0]) + ')' : '',
  retest.length ? '### Kiểm thử lại và ca bổ sung\n\n'
    + 'Số liệu lần chạy đầu ở trên giữ nguyên. Bảng sau ghi nhận lần chạy bổ sung trên bản sao MySQL, qua Edge và SMTP nội bộ. '
    + '[Kết quả Playwright](' + retestPath + ')'
    + (existsSync(join(reportDir, 'evidence/retest/backend-final.txt')) ? ' · [Kết quả tích hợp MySQL](evidence/retest/backend-final.txt)' : '') + '\n\n'
    + table(['Mã ca', 'Kết quả', 'Ghi chú khắc phục hoặc nội dung xác nhận', 'Bằng chứng'], retest.map(item => [
      item.id, resolutions[item.id] ? retestState(item.id) : item.status,
      resolutions[item.id] ?? (item.status === 'Pass' ? item.annotations['Kết quả mong đợi'] : item.message),
      retestEvidence(item),
    ])) : '',
  membership.length ? '### Kiểm thử vòng đời nhân sự\n\n'
    + 'Thực thi trên bản sao MySQL riêng và Microsoft Edge. Dữ liệu dùng cho kiểm thử có tên và tài khoản tạo riêng cho đợt chạy. '
    + membership.length + ' ca gồm ' + totals(membership).map((count, i) => count + ' ' + ['Pass', 'Fail', 'Blocked'][i]).join(', ') + '. '
    + '[Kết quả Playwright](' + membershipPath + ')'
    + (existsSync(join(reportDir, 'evidence/membership/backend.txt')) ? ' · [Kết quả tích hợp MySQL](evidence/membership/backend.txt)' : '') + '\n\n'
    + table(['Mã ca', 'Kịch bản', 'Kết quả', 'Nội dung xác nhận', 'Bằng chứng'], membership.map(item => [
      item.id, item.title, item.status, item.status === 'Pass'
        ? (item.annotations['Kết quả quan sát'] ?? item.annotations['Kết quả mong đợi']) : item.message,
      [...item.screenshots, ...item.attachments].map(fileLink).join(' ') || fileLink(membershipPath),
    ])) : '',
  '### OBS-01 · Cảnh báo Angular/Vitest\n\n'
    + 'Ca tải danh mục đạt nhưng log ghi ResizeObserver is not defined trong môi trường DOM của test runner. Trình duyệt Edge tải danh mục thành công ở TC_UI_VIEW_06. '
    + 'Cảnh báo để mở vì làm giảm độ tin cậy của test thành phần chạy ngoài trình duyệt. [Log frontend](evidence/integration/frontend-tests.txt).',
  '### Bằng chứng validation đúng dự kiến\n\n'
    + 'Đăng nhập sai mật khẩu trả HTTP 401 và giữ màn hình đăng nhập. Đây là kết quả đạt của ca TC_UI_AUTH_02.\n\n'
    + '![Thông báo xác thực từ chối mật khẩu sai]('
    + (existsSync(join(reportDir, 'evidence/annotated/TC_UI_AUTH_02-mat-khau-sai.png'))
      ? 'evidence/annotated/TC_UI_AUTH_02-mat-khau-sai.png' : 'evidence/validation/tu-choi-mat-khau-sai.png') + ')',
  '\n## 7. Kết luận nghiệm thu\n',
  'Kết quả đủ để trình diễn các luồng nghiệp vụ đã đạt trên Docker và MySQL local. '
    + 'Các ca Failed và Blocked trong bảng cần được làm rõ trước khi ký nghiệm thu toàn bộ. Quyết định nghiệm thu và vận hành chính thức thuộc người phụ trách UAT.',
  'Phạm vi xác nhận gồm các ca đã liệt kê. Kiểm thử trên thiết bị vật lý, gửi thư tới nhà cung cấp bên ngoài, tải đồng thời, và mọi tổ hợp dữ liệu hoặc quyền chưa có ca riêng vẫn nằm ngoài kết luận.',
];
output('test-acceptance-report.md', note.filter(Boolean).join('\n\n'));
console.log(JSON.stringify({ ui: totals(checks.filter(c => c.method === 'UI E2E')), api: totals(api), validation: totals(extra), images: images.length, total: checks.length }));
