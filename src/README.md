# Hướng dẫn chạy Trạm Mèo

## Yêu cầu môi trường

- PowerShell 7, Node.js tương thích Angular CLI (22.22.3+, 24.15.0+ hoặc 26+).
- pnpm theo trường `packageManager` trong từng [gói backend](backend/package.json) và [gói frontend](frontend/package.json).
- MySQL 8 cho chế độ lưu dữ liệu trong cơ sở dữ liệu.

## Cài và chạy chế độ demo

Mở hai cửa sổ PowerShell tại thư mục gốc repository.

```powershell
# Terminal 1 - API
Set-Location .\src\backend
pnpm install --frozen-lockfile
$env:DATA_SOURCE = 'demo'
$env:PORT = '3000'
pnpm dev
```

```powershell
# Terminal 2 - giao diện
Set-Location .\src\frontend
pnpm install --frozen-lockfile
Remove-Item Env:PORT -ErrorAction SilentlyContinue
pnpm dev
```

Mở [http://127.0.0.1:4200/](http://127.0.0.1:4200/). Proxy Angular chuyển các yêu cầu `/api` đến API tại `127.0.0.1:3000`. Dữ liệu ở chế độ demo được lưu trong bộ nhớ và trở về dữ liệu khởi tạo khi khởi động lại API.

Quyền chạy build script của dependency được khai báo trong [cấu hình pnpm frontend](frontend/pnpm-workspace.yaml) và [cấu hình pnpm backend](backend/pnpm-workspace.yaml).

## Chạy với MySQL

Tạo database trống trên MySQL. Tại `src/backend`, sao chép `.env.example` thành `.env` nếu tệp chưa tồn tại. Điền `DATA_SOURCE=mysql`, các biến `DB_*` và `DATABASE_URL` trỏ tới cùng database. Mã hóa URL các ký tự đặc biệt trong mật khẩu khi đưa vào `DATABASE_URL`. Sau đó chạy:

```powershell
pnpm exec prisma migrate deploy
pnpm db:sample
$env:DATA_SOURCE = 'mysql'
$env:PORT = '3000'
pnpm dev
```

Khởi động frontend như chế độ demo. Tệp [dữ liệu mẫu](backend/sql/helpdesk-sample-data.sql) dùng để nạp bộ dữ liệu thử sau khi đã có schema. Giữ thông tin kết nối và tệp `.env` trên máy cục bộ.

## Kiểm tra mã nguồn

| Thư mục | Lệnh | Mục đích |
| --- | --- | --- |
| `src/frontend` | `pnpm build` | Đóng gói ứng dụng Angular |
| `src/frontend` | `pnpm test --watch=false` | Chạy kiểm thử Angular một lần |
| `src/backend` | `pnpm build` | Kiểm tra cú pháp mã backend |
| `src/backend` | `$env:DATA_SOURCE = 'demo'; pnpm test` | Kiểm thử API với bộ nhớ |

Xem [bản đồ frontend](frontend/readme.map) và [bản đồ backend](backend/readme.map) để tra cứu mã nguồn.
