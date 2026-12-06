import { chromium } from '@playwright/test';
import { mkdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { evidenceRoot } from './environment.mjs';

const output = join(evidenceRoot, 'annotated');
mkdirSync(output, { recursive: true });

const escape = value => value.replace(/[&<>"]/g, char => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[char]);
const cards = [
  {
    source: 'defects/DEF-01-quyen-xem-hang-doi.png', filename: 'DEF-01-quyen-xem-hang-doi.png',
    title: 'FAIL · DEF-01 / TC_UI_SPEC_01 · Phạm vi xem phiếu lệch SRS',
    details: ['SRS chỉ nêu phiếu đã giao hoặc tự gửi. Dự kiến theo SRS là HTTP 404.',
      'Quan sát được HTTP 200. Chuyên viên mở chi tiết phiếu trong hàng đợi và thấy nút Nhận xử lý.'],
    color: '#b91c1c',
    indicators: [
      { oval: [307, 232, 70, 47], badge: [424, 209], label: '1  Phiếu mới có thể tự nhận' },
      { oval: [1322, 28, 111, 25], badge: [1026, 80], label: '2  Phiên chuyên viên kỹ thuật' },
      { box: [244, 396, 371, 48], badge: [839, 419], label: '3  Đã xem được tiêu đề phiếu' },
    ],
  },
  {
    source: 'validation/tu-choi-mat-khau-sai.png', filename: 'TC_UI_AUTH_02-mat-khau-sai.png',
    title: 'PASS · TC_UI_AUTH_02 · Đăng nhập sai mật khẩu',
    details: ['API trả HTTP 401. Màn hình giữ form và hiển thị thông báo lỗi.',
      'Ca đạt vì hệ thống từ chối đăng nhập đúng theo yêu cầu.'],
    color: '#1e3a8a', indicators: [
      { box: [751, 354, 368, 64], badge: [1100, 347], label: 'Thông báo từ chối đúng dự kiến', origin: [1100, 359] },
    ],
  },
  {
    source: 'validation/DEF-02-email-sai-khong-giai-thich.png', filename: 'DEF-02-email-sai-khong-giai-thich.png',
    title: 'FAIL · DEF-02 / TC_VAL_11 · Form thiếu thông báo cho email sai',
    details: ['Nhập email sai định dạng rồi rời trường. Form đã khóa nút đăng ký.',
      'Bên dưới ô email chưa hiện lý do hoặc cách sửa. Người dùng chỉ thấy nút không bấm được.'],
    color: '#b91c1c', indicators: [
      { box: [750, 400, 370, 63], badge: [313, 422], label: '1  Email sai, thiếu giải thích' },
      { oval: [935, 670, 187, 32], badge: [440, 654], label: '2  Nút đăng ký bị khóa' },
    ],
  },
];

const browser = await chromium.launch({ channel: process.env.QA_BROWSER ?? 'msedge' });
try {
  const page = await browser.newPage({ viewport: { width: 1440, height: 1054 } });
  for (const card of cards) {
    const data = readFileSync(join(evidenceRoot, card.source));
    const restrict = value => Math.max(0, value);
    const indicators = card.indicators.map(item => {
      const [x, y] = item.badge;
      const width = Math.max(250, item.label.length * 13 + 22);
      const badgeX = Math.min(x, 1428 - width);
      const [ox, oy, rx, ry] = item.oval ?? [item.box[0] + item.box[2] / 2, item.box[1] + item.box[3] / 2, item.box[2] / 2, item.box[3] / 2];
      const dx = badgeX + width / 2 - ox, dy = y + 18 - oy;
      const factor = Math.sqrt((dx / rx) ** 2 + (dy / ry) ** 2);
      const edge = item.origin ?? [ox + dx / factor, oy + dy / factor];
      const tip = [Math.max(badgeX, Math.min(badgeX + width, edge[0])), Math.max(y, Math.min(y + 39, edge[1]))];
      const shape = item.oval
        ? '<ellipse cx="' + ox + '" cy="' + oy + '" rx="' + rx + '" ry="' + ry + '"/>'
        : '<rect x="' + item.box[0] + '" y="' + item.box[1] + '" width="' + item.box[2] + '" height="' + item.box[3] + '" rx="9"/>';
      return '<g stroke="' + card.color + '" stroke-width="5" fill="none">' + shape + '<path d="M '
        + edge.join(' ') + ' L ' + tip.map(restrict).join(' ') + '"/></g>'
        + '<rect x="' + badgeX + '" y="' + y + '" width="' + width + '" height="39" rx="5" fill="' + card.color + '"/>'
        + '<text x="' + (badgeX + 11) + '" y="' + (y + 27) + '" fill="white" font-size="23" font-weight="700">'
        + escape(item.label) + '</text>';
    }).join('');
    await page.setContent('<!doctype html><html lang="vi"><meta charset="utf-8"><style>'
      + '*{box-sizing:border-box}body{margin:0;font:24px system-ui;color:#172236;background:#fff} header{height:154px;padding:14px 28px;border-bottom:3px solid '
      + card.color + '} h1{margin:0 0 8px;font-size:29px;color:' + card.color + '} p{margin:3px 0}'
      + 'main{position:relative;width:1440px;height:900px}img,svg{position:absolute;inset:0;width:1440px;height:900px}'
      + '</style><header><h1>' + escape(card.title) + '</h1>' + card.details.map(line => '<p>' + escape(line) + '</p>').join('')
      + '</header><main><img src="data:image/png;base64,' + data.toString('base64') + '">'
      + '<svg viewBox="0 0 1440 900" aria-hidden="true">' + indicators + '</svg></main></html>');
    await page.locator('img').evaluate(img => img.decode());
    await page.screenshot({ path: join(output, card.filename), fullPage: false });
  }
} finally {
  await browser.close();
}
