# Instructions

- Following Playwright test failed.
- Explain why, be concise, respect Playwright best practices.
- Provide a snippet of code with the fix, if possible.

# Test info

- Name: validation.spec.mjs >> TC_VAL_11 | Form giải thích tại chỗ khi email sai định dạng
- Location: validation.spec.mjs:23:3

# Error details

```
Error: Sau khi rời ô email, form cần giải thích định dạng sai ngay tại trường

expect(received).toBe(expected) // Object.is equality

Expected: true
Received: false
```

# Page snapshot

```yaml
- generic [ref=e2]:
  - link "Đến nội dung" [ref=e3] [cursor=pointer]:
    - /url: "#main-content"
  - main [ref=e5]:
    - region "Đăng ký tài khoản" [ref=e11]:
      - generic [ref=e12]:
        - generic [aria-hidden] [ref=e14]: 
        - strong [ref=e15]: Trạm Hỗ Trợ
      - generic [ref=e16]:
        - heading "Đăng ký tài khoản" [level=1] [ref=e17]
        - paragraph [ref=e18]: Tạo tài khoản Trạm Hỗ Trợ để quản trị viên có thể thêm bạn vào tổ chức.
      - generic [ref=e19]:
        - generic [ref=e20]:
          - generic [ref=e21]: Họ và tên
          - textbox "Họ và tên" [ref=e22]: Kiểm tra thông báo tại chỗ
        - generic [ref=e23]:
          - generic [ref=e24]: Email
          - textbox "Email" [ref=e25]: khong-co-ten-mien
        - generic [ref=e26]:
          - generic [ref=e27]: Mật khẩu
          - generic [ref=e28]:
            - textbox "Mật khẩu" [ref=e29]: Qa8!onlyForValidation
            - button "Hiện Mật khẩu" [ref=e30] [cursor=pointer]:
              - generic [aria-hidden] [ref=e31]: 
          - generic [ref=e32]: Dùng ít nhất 8 ký tự. Mật khẩu có dấu hoặc emoji có thể có giới hạn ngắn hơn.
        - generic [ref=e33]:
          - text: Nhập lại mật khẩu
          - generic [ref=e34]:
            - textbox "Nhập lại mật khẩu Hiện Nhập lại mật khẩu" [active] [ref=e35]: Qa8!onlyForValidation
            - button "Hiện Nhập lại mật khẩu" [ref=e36] [cursor=pointer]:
              - generic [aria-hidden] [ref=e37]: 
        - button "Đăng ký tài khoản" [disabled] [ref=e38]
      - link "Đăng nhập" [ref=e39] [cursor=pointer]:
        - /url: /login
```

# Test source

```ts
  191 |       expect(response.status()).toBe(204);
  192 |       await expect(page).toHaveURL(/\/login/);
  193 |       expect((await call(oldContext.request, trace, 'GET', '/auth/me')).status).toBe(401);
  194 |       expect((await signIn(page.request, trace, { login: address, password: previous })).status).toBe(401);
  195 |       expect((await signIn(page.request, trace, { login: address, password: next })).status).toBe(200);
  196 |       await page.goto('/help-center/profile');
  197 |       await page.getByRole('tab', { name: 'Bảo mật & mật khẩu' }).click();
  198 |       await expect(page.locator('#profile-password-current')).toBeVisible();
  199 |       await snap(page, info, 'ho-so-doi-mat-khau');
  200 |     } finally {
  201 |       await oldContext.close();
  202 |       await actorContext.close();
  203 |     }
  204 |   });
  205 |
  206 | qa('TC_VAL_08', 'Kiểm tra giá trị sai kiểu trong phiếu và mã trang', 'Nhân viên',
  207 |   'Tiêu đề trống, categoryId là chữ, trường dư và page ngoài kiểu số.',
  208 |   'API trả 422 với VALIDATION_ERROR cho từng yêu cầu sai.',
  209 |   async ({ page, trace }) => {
  210 |     expect((await signIn(page.request, trace, actors.USER)).status).toBe(200);
  211 |     for (const body of [
  212 |       { title: '  ', categoryId: 1, description: 'Kiểm thử' },
  213 |       { title: 'Phiếu QA', categoryId: 'abc', description: 'Kiểm thử' },
  214 |       { title: 'Phiếu QA', categoryId: 1, description: 'Kiểm thử', unknownField: 'nhập bừa' },
  215 |     ]) expect(await call(page.request, trace, 'POST', '/tickets', body)).toMatchObject({
  216 |       status: 422, error: { code: 'VALIDATION_ERROR' },
  217 |     });
  218 |     expect((await call(page.request, trace, 'GET', '/tickets?page=abc')).status).toBe(422);
  219 |   });
  220 |
  221 | qa('TC_VAL_09', 'Giữ thẻ định dạng vô hại và dấu nháy dưới dạng văn bản', 'Nhân viên',
  222 |   'Tiêu đề chứa một thẻ định dạng mark vô hại dưới dạng văn bản, mô tả có nháy đơn, nháy kép và ký tự Unicode.',
  223 |   'Tạo 201, đọc lại nguyên văn, tìm lại đúng phiếu và giao diện không sinh thẻ mark từ tiêu đề.',
  224 |   async ({ page, trace }, info) => {
  225 |     expect((await signIn(page.request, trace, actors.USER)).status).toBe(200);
  226 |     const categories = await call(page.request, trace, 'GET', '/categories?isActive=true');
  227 |     expect(categories.status).toBe(200);
  228 |     const categoryId = categories.data.find(row => row.isActive).id;
  229 |     const key = 'QA-markup-' + randomBytes(4).toString('hex');
  230 |     const title = '<mark>' + key + '</mark>';
  231 |     const description = 'O’Neil nói: "Máy B bị lỗi" và ghi lại O\'Neil.';
  232 |     const result = await call(page.request, trace, 'POST', '/tickets', { title, description, categoryId });
  233 |     expect(result.status).toBe(201);
  234 |     const path = '/tickets/' + result.data.id;
  235 |     const reread = await call(page.request, trace, 'GET', path);
  236 |     expect(reread.data).toMatchObject({ title, description });
  237 |     const search = await call(page.request, trace, 'GET', '/tickets?search=' + key);
  238 |     expect(search.data.some(row => row.id === result.data.id)).toBe(true);
  239 |     await page.goto('/help-center' + path + '/view');
  240 |     await expect(page.locator('#title')).toHaveValue(title);
  241 |     await expect(page.locator('#description')).toHaveValue(description);
  242 |     await expect(page.locator('mark').filter({ hasText: key })).toHaveCount(0);
  243 |     await snap(page, info, 'van-ban-chua-dau-nhay-va-the-mark');
  244 |   });
  245 |
  246 | qa('TC_VAL_10', 'SMTP kiểm tra cấu hình, thông tin sai và gửi thử đúng', 'Quản trị',
  247 |   'Cổng 0, email người nhận sai, mật khẩu SMTP sai rồi gửi thử bằng cấu hình loopback hợp lệ.',
  248 |   'Cổng và email lỗi trả 422. Sai xác thực SMTP trả 502. Kiểm tra và gửi hợp lệ trả 204, có nhật ký TEST/SENT.',
  249 |   async ({ page, trace }, info) => {
  250 |     test.skip(process.env.QA_SMTP_LOOPBACK !== '1', 'Cần SMTP loopback chạy trong container QA');
  251 |     test.setTimeout(45000);
  252 |     expect((await signIn(page.request, trace, actors.ADMIN)).status).toBe(200);
  253 |     const form = {
  254 |       provider: 'CUSTOM', host: '127.0.0.1', port: 2525, secureType: 'NONE',
  255 |       username: 'qa-smtp', password: 'qa-loopback-only', fromEmail: 'support@example.test', fromName: 'Trạm Hỗ Trợ QA',
  256 |     };
  257 |     expect((await call(page.request, trace, 'PUT', '/settings/email', { ...form, port: 0 })).status).toBe(422);
  258 |     expect((await call(page.request, trace, 'POST', '/settings/email/test', { settings: form, recipient: 'khong-phai-email' })).status).toBe(422);
  259 |     expect(await call(page.request, trace, 'POST', '/settings/email/verify', {
  260 |       settings: { ...form, password: 'sai-mat-khau-loopback' },
  261 |     })).toMatchObject({ status: 502, error: { code: 'SMTP_CONNECTION_FAILED' } });
  262 |     expect((await call(page.request, trace, 'POST', '/settings/email/verify', { settings: form })).status).toBe(204);
  263 |     expect((await call(page.request, trace, 'POST', '/settings/email/test', {
  264 |       settings: form, recipient: 'qa-smtp-check@example.test',
  265 |     })).status).toBe(204);
  266 |     const logs = await call(page.request, trace, 'GET', '/settings/email/logs?page=1');
  267 |     expect(logs.data.rows.some(row => row.recipient === 'qa-smtp-check@example.test' && row.event === 'TEST'
  268 |       && row.status === 'SENT')).toBe(true);
  269 |     await page.goto('/admin-management/settings/email');
  270 |     await page.getByRole('button', { name: 'Nhật ký gửi mail' }).click();
  271 |     await expect(page.getByText('qa-smtp-check@example.test', { exact: true }).first()).toBeVisible();
  272 |     await snap(page, info, 'nhat-ky-smtp-gui-thu');
  273 |   });
  274 |
  275 | qa('TC_VAL_11', 'Form giải thích tại chỗ khi email sai định dạng', 'Khách',
  276 |   'Điền email thiếu tên miền, điền các trường khác hợp lệ rồi rời ô email.',
  277 |   'Nút gửi bị khóa và form hiển thị lời giải thích cạnh trường email.',
  278 |   async ({ page, trace }, info) => {
  279 |     await fillRegistration(page, 'Kiểm tra thông báo tại chỗ', 'khong-co-ten-mien', 'Qa8!onlyForValidation');
  280 |     const input = page.locator('#register-email');
  281 |     const visibleHint = input.locator('..').getByText(/không hợp lệ|đúng định dạng|nhập.*email/i);
  282 |     await expect(input).toHaveClass(/ng-invalid/);
  283 |     const canSubmit = await page.locator('form button[type=submit]').isEnabled();
  284 |     expect(canSubmit).toBe(false);
  285 |     const hasHint = (await visibleHint.count()) > 0 && await visibleHint.first().isVisible();
  286 |     trace.push({
  287 |       path: '/register', invalidEmail: true, canSubmit, fieldErrorVisible: hasHint,
  288 |       associatedError: await input.getAttribute('aria-describedby'),
  289 |     });
  290 |     if (!hasHint) await snap(page, info, 'DEF-02-email-sai-khong-giai-thich');
> 291 |     expect(hasHint, 'Sau khi rời ô email, form cần giải thích định dạng sai ngay tại trường').toBe(true);
      |                                                                                               ^ Error: Sau khi rời ô email, form cần giải thích định dạng sai ngay tại trường
  292 |   });
  293 |
```