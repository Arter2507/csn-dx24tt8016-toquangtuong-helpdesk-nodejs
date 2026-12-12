# Báo cáo đo hiệu năng Trạm Hỗ Trợ

## Phạm vi và phương pháp

Đo ngày **07/12/2026** trên Docker Desktop chạy Linux containers, với 12 CPU khả dụng và khoảng 3,82 GiB RAM cấp cho Docker. Môi trường QA dùng Node.js 26, MySQL 8.4.13 và bản Angular thực tế của dự án. Bộ dữ liệu giữ nguyên giữa hai lượt đo, gồm 74 phiếu trong MySQL, 70 phiếu đang hiển thị trong danh sách quản trị, 95 bài kho tri thức, 43 tài khoản và 87 bản ghi thông báo. Báo cáo và dashboard được đo trên khoảng 09/09–07/12/2026 để bao quát dữ liệu QA.

- **Khởi động:** Lấy mốc `StartedAt` của từng container và đối chiếu với dòng sẵn sàng trong `docker compose logs --timestamps`. Bản đo dùng image đã có và volume MySQL, cache Angular đã tồn tại. Thời gian build image, cài thư viện và khởi tạo volume trống nằm ngoài bảng.
- **HMR:** Playwright với Microsoft Edge đang mở trang Giám sát. Thêm tạm một biến CSS rồi đo đến lúc giá trị mới xuất hiện trong kiểu đã tính của trình duyệt. Kiểm tra `performance.timeOrigin` để phát hiện tải lại toàn trang. Biến kiểm thử được gỡ sau mỗi lượt.
- **API:** Mỗi API đọc có một lần làm nóng rồi 15 lần đo tuần tự. Đăng nhập đo 5 phiên, thu hồi từng phiên sau khi lấy mẫu. Thời gian tính từ lúc gửi HTTP tới lúc đọc và giải mã xong JSON, riêng SSE tính tới bản tin dữ liệu đầu tiên. P95 dùng phương pháp hạng gần nhất. Các ngưỡng trong bảng áp dụng cho P95. Kích thước là số byte trung bình của phản hồi đo được, chưa tính header.
- **Route:** Prefix của các API là `/api/v1`. Kho tri thức phục vụ FAQ, hướng dẫn và tin tức qua `/knowledge?type=…`. Dashboard quản trị tải nhiều API đang dùng trong giao diện, gồm danh sách phiếu, danh mục và tải công việc chuyên viên. Vì vậy benchmark đo cả API tải công việc và tổng thời gian của nhóm request dashboard.

## Khởi động và cập nhật giao diện

| Mốc đo | Trước | Sau | Mục tiêu | Đánh giá |
| --- | ---: | ---: | ---: | --- |
| MySQL lắng nghe cổng 3306 | 2,91 s | 7,10 s | < 10 s | Đạt ở cả hai lần |
| Backend bắt đầu nhận HTTP | 12,76 s | **3,86 s** | < 5 s | Đạt sau tối ưu |
| Bundle Angular ban đầu | 20,06 s | 20,69 s | < 20 s | Chưa đạt |
| Frontend mở địa chỉ truy cập | 24,41 s | 26,02 s | < 20 s | Chưa đạt |
| Lưu CSS đến khi Edge nhận HMR | 22,09 s | 19,55 s lần đầu, **6,39 s** khi trình biên dịch đã chạy ổn định | < 2 s | Tự cập nhật trang, chưa đạt ngưỡng |

Backend giảm khoảng **70%** thời gian sẵn sàng nhờ kiểm tra tên, checksum và trạng thái hoàn tất của các migration trước khi quyết định khởi chạy Prisma CLI. Đã quan sát cả hai nhánh trên QA. Lần đầu có migration mới, Prisma áp dụng thành công chỉ mục mới. Lần khởi động lại cùng dữ liệu, API dùng đường kiểm tra nhanh. MySQL và frontend có biến động giữa các lượt, nên bảng giữ nguyên các mốc đo được.

Trong lượt HMR 6,39 giây, Angular báo biên dịch lại trong 4,90 giây. Phần thời gian còn lại gồm phát hiện và đồng bộ tệp rồi chuyển bản cập nhật tới trình duyệt.

## Tài nguyên khi chạy

Số liệu dưới đây là đỉnh trong các mẫu `docker stats --no-stream` lấy mỗi 4 giây lúc kiểm tra HMR. CPU 100% tương ứng khoảng một lõi. Giá trị RAM là bộ nhớ Docker báo cáo so với giới hạn container.

| Container | RAM trước | RAM sau | CPU trước | CPU sau |
| --- | ---: | ---: | ---: | ---: |
| Frontend | 1,189 GiB / 1,5 GiB (79,27%) | 1,078 GiB / 2 GiB (53,91%) | 198,29% | 329,69% |
| Backend | 162,1 MiB / 512 MiB (31,65%) | 68,54 MiB / 512 MiB (13,39%) | 100,52% | 38,58% |
| MySQL | 258,1 MiB / 768 MiB (33,61%) | 215,3 MiB / 768 MiB (28,04%) | 47,99% | 13,74% |

Tất cả mẫu RAM quan sát được nằm dưới 80%. Cgroup frontend báo swap 0 và `oom_kill=0` sau thử nghiệm đầu tiên trên cấu hình mới. Cấu hình dev cấp tối đa 3 CPU, 2 GiB RAM và 1 GiB heap. Angular biên dịch TypeScript trong cùng tiến trình và vẫn kiểm tra kiểu. Phép đo HMR cho thấy frontend có thể dùng hết hạn mức CPU trong lúc build, dù còn dư RAM. Số liệu trên chỉ phản ánh các cửa sổ lấy mẫu, chưa đo tải nhiều người dùng hay theo dõi dài hạn.

## Độ trễ API

| API hoặc nhóm API | Ngưỡng P95 (ms) | Trước TB / P95 (ms) | Sau TB / P95 (ms) | Byte trước → sau | Đánh giá sau |
| --- | ---: | ---: | ---: | ---: | --- |
| `POST /auth/login` | — | 318,99 / 387,07 | 318,39 / 361,68 | 1.124 → 1.124 | Trên 250 ms, xem phân tích |
| `GET /auth/mode` | 50 | 3,21 / 4,34 | 4,78 / 8,44 | 43 → 43 | Đạt |
| `GET /auth/me` | 50 | 7,71 / 36,41 | 8,00 / 11,39 | 1.124 → 1.124 | Đạt |
| `GET /settings/sla` | 50 | 9,59 / 30,72 | 11,15 / 15,93 | 707 → 707 | Đạt |
| `GET /notifications` | 50 | 7,97 / 13,72 | 7,13 / 14,26 | 1.050 → 1.050 | Đạt |
| `GET /tickets?pageSize=20&sortOrder=desc` | 150 | 12,79 / 22,26 | 10,95 / 21,38 | 21.994 → 21.994 | Đạt |
| `GET /tickets/:id` (ID 74) | 150 | 11,25 / 19,63 | 9,42 / 13,08 | 1.076 → 1.076 | Đạt |
| `GET /knowledge?type=FAQ&page=1&page_size=20` | 150 | 9,96 / 14,31 | 24,38 / 71,37 | 24.288 → 24.288 | Đạt |
| `GET /knowledge?type=GUIDE&page=1&page_size=20&sort_by=newest` | 150 | 9,06 / 11,86 | 15,74 / 47,31 | 24.311 → 24.311 | Đạt |
| `GET /knowledge?type=BLOG&page=1&page_size=20&sort_by=newest` | 150 | 11,44 / 18,23 | 11,87 / 19,34 | 27.243 → 27.243 | Đạt |
| `GET /users?pageSize=20` | 150 | 11,31 / 16,62 | 10,52 / 15,12 | 15.264 → 15.264 | Đạt |
| `GET /tickets/overview-workload` | 300 | 8,13 / 11,55 | 6,60 / 11,23 | 136 → 136 | Đạt |
| `GET /reports/summary?start=2026-09-09&end=2026-12-07` | 300 | 27,67 / 98,58 | 12,85 / 17,63 | 25.784 → 25.784 | Đạt |
| `GET /system-monitor/stream` | 50 | 12,33 / 38,12 | 12,53 / 18,03 | 26.225 → 29.705 | Đạt |
| Dashboard, luồng tải dữ liệu | 300 | 15,49 / 21,24 | 21,34 / 39,93 | 67.165 → 47.190 | Đạt |

- **Đăng nhập:** Truy vấn tài khoản theo username dùng khóa duy nhất và mất khoảng 0,51 ms trong `EXPLAIN ANALYZE`. Kiểm tra bcrypt cost 12 bằng dữ liệu tạm trong cùng container mất 281–398 ms qua 5 mẫu. Kết quả chỉ ra phần lớn độ trễ nằm ở kiểm tra mật khẩu. Giữ nguyên chi phí băm.
- **Phiếu yêu cầu:** Các chỉ mục theo trạng thái, danh mục và người phụ trách đã có. Bổ sung `idx_tickets_live_created (archived_at, created_at, id)`. Điều kiện lọc ngày, tháng, năm so sánh trực tiếp `created_at` với khoảng UTC tính theo lịch Việt Nam. Với truy vấn mẫu ngày 07/12, chạy trên cùng dữ liệu đã có chỉ mục mới, dạng cũ duyệt 70 phiếu còn dạng mới dùng *covering index range scan* và duyệt 2 dòng. Thời gian phía MySQL trong lượt đó là 5,32 → 0,49 ms.
- **Dashboard và báo cáo:** Chế độ `view=summary` bỏ mô tả, tệp đính kèm, lịch sử phân công và danh sách sự kiện khỏi phản hồi dashboard. Backend vẫn trả SLA, thống kê giải quyết lần đầu và thời điểm bắt đầu chờ người gửi. Trang chi tiết tiếp tục tải đủ dữ liệu. Tổng dữ liệu dashboard giảm **29,7%**. P95 tăng trong lượt đo này và vẫn thấp hơn 300 ms. Truy vấn báo cáo tránh đọc cột mô tả.
- **Kho tri thức:** FAQ và bài hướng dẫn nằm chung trong `knowledge_articles`. Bảng đã có chỉ mục danh mục, quy trình xuất bản và tìm kiếm toàn văn. Plan mẫu của danh sách sắp theo ngày và mức nổi bật quét 95 dòng, còn P95 thực tế của cả ba API sau thay đổi đều dưới 150 ms. Việc thêm chỉ mục riêng cho thứ tự sắp xếp chưa có đủ bằng chứng từ bộ dữ liệu này. API danh sách đã trả đoạn trích và thời gian đọc, còn API chi tiết trả nội dung bài. SQL đang đọc nội dung để tạo đoạn trích khi bài chưa có tóm tắt.
- **Polling:** Hộp thông báo ưu tiên SSE và dùng lịch 30 giây khi luồng đóng. Hỗ trợ trực tuyến nhận SSE rồi dùng lịch dự phòng 30 giây thay cho 7 giây và làm mới khi quay lại tab. Trang chi tiết phiếu cập nhật bình luận theo sự kiện phiếu và lịch dự phòng sẵn có. Đồng hồ trên giao diện giữ bộ đếm riêng. Sao lưu hỏi trạng thái mỗi 2 giây khi đang có tác vụ, mỗi 30 giây khi rảnh. Màn hình giám sát vẫn phát bản tin SSE theo giây.

## Kiểm tra chức năng trên trình duyệt

Edge đã tải danh sách rút gọn trên dashboard và lấy được mô tả đầy đủ khi mở phiếu. Khi trang Sao lưu đang rảnh, trình duyệt gửi đúng một lần GET trong 8 giây. Hàng đợi Hỗ trợ trực tuyến gửi đúng một lần GET trong 15 giây khi không có hội thoại thay đổi.

Bộ tích hợp MySQL đạt **19/19**, gồm các kiểm tra lọc theo mốc nửa đêm Việt Nam, phản hồi tóm tắt và quyền truy cập phiếu. `pnpm -C src/frontend build` thành công. Bundle ban đầu là 835,06 kB và vượt ngưỡng cảnh báo 500 kB. Một số stylesheet thành phần cũng vượt ngưỡng cảnh báo của Angular.

## Chạy lại benchmark

Dùng môi trường MySQL QA riêng đã nạp tài khoản quản trị và phiếu. Script đọc tài khoản từ cấu hình QA đang dùng hoặc `README.accounts.local.md`. Giá trị đăng nhập không được xuất trong báo cáo.

```powershell
$env:QA_ALLOW_WRITES = '1'
$env:QA_BASE_URL = 'http://127.0.0.1:3301'
$env:PERF_ORIGIN = 'http://127.0.0.1:4301'
$env:PERF_FROM = '2026-09-09'
$env:PERF_TO = '2026-12-07'
$env:PERF_COMPACT = '1'
pnpm test:performance
```

Dùng `PERF_COMPACT=0` để đo lại dashboard với phản hồi đầy đủ. Lấy timestamp bằng `docker compose -p tram-ho-tro-qa --env-file docker/.env -f docker/compose.yaml logs --timestamps db backend frontend` và tài nguyên bằng `docker stats --no-stream`.

[Mã benchmark](automation/performance.mjs) · [Cấu hình Docker](../../../../docker/README.md)
## Nghiệm thu cấu hình production ngày 10–11/12/2026

Phép đo dưới đây dùng bản production của Angular, Nginx, Express và MySQL trong Docker Desktop. Môi trường có tên dự án riêng, chứng chỉ tự ký cho localhost và người dùng QA. Các số liệu ngày 07/12 ở trên thuộc một đợt đo khác.

### Bundle Angular

Dùng `ng build --configuration production --stats-json` cho cả hai lần đo. Phân tích `browser-stats.json` theo các gói JS/CSS mà Angular đánh dấu là tải ban đầu. Con số truyền ước tính do Angular in trong log, không gồm ảnh, phông chữ và các gói tải theo route.

| Chỉ số | Trước | Sau |
| --- | ---: | ---: |
| Tổng initial, chưa nén | 838,23 kB | 487,98 kB |
| Tổng initial, truyền ước tính | 197,79 kB | 126,70 kB |
| main.js, chưa nén | 136,10 kB | 40,48 kB |
| Phông icon WOFF2 | 134.012 byte | 12.392 byte |

Tổng initial giảm **41,78%**. Trong lần đo trước, các phần lớn gồm từ điển giao diện 190,63 kB, CSS Bootstrap Icons 84,76 kB và Angular Forms 60,91 kB. Các route chức năng dùng `loadComponent`. Từ điển đầy đủ, stylesheet của portal, chuông thông báo và chat tải khi vào chức năng tương ứng. Phông icon chỉ giữ các ký tự dự án sử dụng. Cấu hình hiện giới hạn kích thước initial ở 500 kB và giữ trần cứng 8 kB cho CSS thành phần.

Build production hoàn tất với **0 cảnh báo, 0 lỗi**. Bộ kiểm thử frontend **32/32** đạt. [Số liệu phân tích bundle](evidence/integration/angular-production-bundles-2026-12-10.json)

Có thể chạy lại phép đo với các lệnh sau.

```powershell
pnpm -C src/frontend exec ng build --configuration production --stats-json --output-path ../../.tmp/bundle-after
node scripts/analyze-angular-bundle.mjs .tmp/bundle-before .tmp/bundle-after
```

### HTTPS, cookie và realtime

Nginx chuyển HTTP sang HTTPS bằng mã 308 và trả HTTP 200 khi mở URL SPA trực tiếp. Script Node kiểm chứng chứng chỉ localhost, hai cookie có `Secure`, `HttpOnly`, `SameSite=Strict` và request ghi mang origin khác trả HTTP 403. Giám sát trả ba bản tin SSE trong khoảng hai giây, yêu cầu không có phiên trả 401. Luồng thông báo phát bản tin `refresh` qua HTTPS.

Kiểm thử Edge đăng nhập ở cả tiếng Việt và tiếng Anh, tải stylesheet portal sau đăng nhập, thấy trạng thái SSE đang kết nối và chuông thông báo. Ghi nhận 0 request HTTP/WS từ trang HTTPS và 0 lỗi trình duyệt trong luồng này.

[Mã cấu hình và lệnh kiểm chứng](../../../../docker/production.md)
Edge đối chiếu Dashboard, Quản lý phiếu, Nhân sự và Yêu cầu của tôi với bản trước tối ưu ở chiều rộng 390 px, 1.440 px và 1.920 px. Kích thước chữ gốc, chiều rộng trang, khung bảng và màu nền nút khi hover khớp trong các ca đo. Phần cuộn ngang thuộc khung bảng. Lỗi bố cục phát sinh khi CSS tải theo route đổi thứ tự ưu tiên với các quy tắc dùng chung. Sau khi khôi phục thứ tự, bộ kiểm thử trình duyệt xác nhận stylesheet portal nằm đúng giữa hai phần CSS dùng chung.

Nginx đã chuyển tiếp WSS trên đường dẫn `/socket.io/` với upstream kiểm thử, bắt tay và nhận đúng bản tin. Trạm Hỗ Trợ dùng SSE cho realtime trong các luồng nghiệp vụ hiện hành.

### SMTP

Script xác minh kết nối SMTP, gọi API kiểm tra cấu hình, gửi lời mời kích hoạt và yêu cầu khôi phục mật khẩu. Bằng chứng hộp thư đối chiếu loại thư, người nhận, thời gian gửi và tiêu đề. Hai mật khẩu tạm được dùng để xác minh phiên bắt buộc đổi mật khẩu.

| Môi trường | Kết nối | Kết quả |
| --- | --- | --- |
| Mailpit QA trong Docker | STARTTLS 587 và xác thực SMTP | 3/3 được chấp nhận, 3/3 thư nhận được. Kích hoạt và khôi phục hoạt động. |
| Mailpit QA trong Docker | TLS 465 và xác thực SMTP | 3/3 được chấp nhận, 3/3 thư nhận được. Kích hoạt và khôi phục hoạt động. |
| Gmail hoặc nhà cung cấp SMTP bên ngoài | Tài khoản SMTP và hộp thư kiểm thử | Đã xác thực qua STARTTLS 587 với Gmail. Ba luồng gửi nhận đến hộp thư Gmail kiểm thử chờ xác nhận địa chỉ nhận. |

[Bằng chứng STARTTLS 587](evidence/integration/smtp-qa-starttls-2026-12-10.json) · [Bằng chứng TLS 465](evidence/integration/smtp-qa-tls-2026-12-10.json) · [Xác thực Gmail 11/12](evidence/integration/smtp-gmail-auth-2026-12-11.json) · [Cấu hình gửi SMTP](../../../../docker/production.md#smtp-bên-ngoài)

### Soak test 15 phút

Các lượt dùng 8 tài khoản QA, cùng nhịp gọi API và cùng giới hạn RAM. Tải gồm tạo, liệt kê và đọc phiếu, tìm FAQ và tin tức. Một phiên quản trị nhận SSE giám sát và nối lại luồng sau khi gia hạn phiên ở phút 12. Lượt sau chạy trên bản đã khôi phục bố cục với các stack phụ đã dừng.

| Lượt | CPU backend / MySQL | Thành công | Lỗi | Tỷ lệ lỗi | Bản tin SSE | Khoảng cách SSE lớn nhất |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| Lần đầu | 1 / 1 | 16.217 | 12 | 0,074% | 859 | 8,41 s |
| Đo lại 11/12 | 2 / 2 | 18.773 | 9 | 0,048% | 904 | 1,05 s |
| Xác nhận 11/12 | 2 / 2 | 18.081 | 2 | 0,011% | 896 | 7,16 s |

Một lần đo lại ngày 10/12 bị gián đoạn kết nối Docker ở khoảng phút 6. Dữ liệu lần này chỉ có số liệu CPU/RAM đến phút 5. [JSON lượt bị gián đoạn](evidence/integration/soak-qa-interrupted-2026-12-10.json)

Lượt đầu ghi 11 timeout và một lỗi kết nối. Giữ kết quả này trong hồ sơ để đối chiếu ngưỡng 0% lỗi.

Bảng dưới đây lấy mẫu theo phút ở lượt đo lại. Mỗi ô ghi CPU và RAM do Docker CLI báo cáo. CPU 100% tương ứng một lõi logic. [Phương pháp đo của Docker](https://docs.docker.com/reference/cli/docker/container/stats/)

| Phút | Frontend CPU / RAM | Backend CPU / RAM | MySQL CPU / RAM |
| ---: | ---: | ---: | ---: |
| 0 | 1,00% · 15,23MiB | 7,38% · 66,58MiB | 43,49% · 288,9MiB |
| 1 | 1,67% · 15,22MiB | 5,85% · 77,25MiB | 14,57% · 302,2MiB |
| 2 | 0,06% · 15,69MiB | 11,27% · 80,32MiB | 26,71% · 310,3MiB |
| 3 | 0,89% · 16,29MiB | 7,75% · 80,24MiB | 11,76% · 316,4MiB |
| 4 | 5,66% · 17,89MiB | 15,61% · 82,27MiB | 15,95% · 317,2MiB |
| 5 | 1,41% · 17,88MiB | 1,83% · 82,48MiB | 14,16% · 318,6MiB |
| 6 | 1,56% · 18,46MiB | 6,81% · 78,64MiB | 6,93% · 318,1MiB |
| 7 | 5,11% · 18,39MiB | 12,09% · 78,16MiB | 15,41% · 319,2MiB |
| 8 | 2,32% · 19,36MiB | 5,23% · 78,63MiB | 10,84% · 319,6MiB |
| 9 | 1,97% · 18,77MiB | 10,55% · 81,75MiB | 5,45% · 319,8MiB |
| 10 | 2,39% · 18,52MiB | 27,34% · 82,36MiB | 17,82% · 320,1MiB |
| 11 | 1,53% · 19,59MiB | 1,01% · 82,58MiB | 3,87% · 319,8MiB |
| 12 | 1,15% · 18,99MiB | 15,20% · 81,83MiB | 29,17% · 320,6MiB |
| 13 | 1,41% · 19,31MiB | 10,84% · 92,69MiB | 19,26% · 320,7MiB |
| 14 | 2,24% · 18,65MiB | 2,81% · 82,95MiB | 21,32% · 320,8MiB |
| 15 | 0,01% · 19,18MiB | 0,36% · 82,76MiB | 2,43% · 320,7MiB |

Số lần OOM và restart đều bằng 0. RAM đỉnh theo hạn mức là 15,31% ở Frontend, 18,10% ở Backend và 41,77% ở MySQL. Các kết quả áp dụng trong cửa sổ đo 15 phút.

Lượt chạy lại nhận 904 bản tin SSE với khoảng cách tối đa 1,05 giây và 0 lần OOM hoặc restart. Tất cả 9 lỗi phía máy kiểm thử là timeout được ghi ở giây 60, trên các API đọc. Access log Nginx trong cùng khoảng đo chỉ ghi mã HTTP 200, 201 và 204, kể cả hai kết nối SSE. Lượt này chưa đạt tiêu chí 0% lỗi từ phía máy kiểm thử.

Sau lượt 15 phút, một phép đo chẩn đoán 90 giây qua cùng mốc lấy mẫu phút 1 ghi nhận 1.908 API thành công, 0 lỗi, 94 bản tin SSE và khoảng cách lớn nhất 1,02 giây. Lỗi timeout ở giây 60 chưa xuất hiện lại trong lượt ngắn này. [JSON lượt chẩn đoán](evidence/integration/soak-qa-diagnostic-2026-12-11.json)

[JSON lượt đầu](evidence/integration/soak-qa-first-2026-12-10.json) · [JSON lượt đo lại](evidence/integration/soak-qa-layout-final-2026-12-11.json)

### Lượt xác nhận 15 phút ngày 11/12

Lượt xác nhận chưa đạt toàn bộ tiêu chí nghiệm thu.
Đo qua HTTPS với 8 tài khoản, hai luồng SSE liên tiếp và 16 mẫu tài nguyên.
RAM đỉnh theo hạn mức là 17,36% ở Frontend, 15,96% ở Backend và 43,04% ở MySQL.
Ghi nhận 0 lần OOM và 0 lần khởi động lại trong cửa sổ đo. [JSON lượt xác nhận](evidence/integration/soak-qa-confirmation-2026-12-11.json)

| Phút | Frontend CPU / RAM | Backend CPU / RAM | MySQL CPU / RAM |
| ---: | ---: | ---: | ---: |
| 0 | 3,68% · 18,84MiB | 74,84% · 64,76MiB | 56,82% · 322,1MiB |
| 1 | 0,38% · 19,49MiB | 126,63% · 77,8MiB | 18,22% · 322,4MiB |
| 2 | 34,12% · 18,78MiB | 6,42% · 80,92MiB | 15,43% · 323,9MiB |
| 3 | 1,37% · 18,49MiB | 4,81% · 80,96MiB | 48,41% · 325,3MiB |
| 4 | 2,97% · 18,59MiB | 0,14% · 78MiB | 1,36% · 326MiB |
| 5 | 0,77% · 19,28MiB | 13,35% · 80,36MiB | 30,77% · 326,6MiB |
| 6 | 2,39% · 18,99MiB | 6,68% · 81,18MiB | 19,55% · 326,3MiB |
| 7 | 1,95% · 22,14MiB | 8,67% · 79,81MiB | 5,15% · 330,5MiB |
| 8 | 1,22% · 21,71MiB | 18,19% · 81,31MiB | 22,04% · 327,3MiB |
| 9 | 2,55% · 22,22MiB | 8,14% · 81,43MiB | 24,48% · 326,6MiB |
| 10 | 0,06% · 22,09MiB | 24,30% · 81,7MiB | 1,56% · 327,2MiB |
| 11 | 4,31% · 22,17MiB | 10,28% · 78,27MiB | 8,11% · 327,8MiB |
| 12 | 3,47% · 21,4MiB | 19,94% · 79,15MiB | 24,10% · 328MiB |
| 13 | 0,65% · 21,34MiB | 18,40% · 79,54MiB | 15,52% · 327,5MiB |
| 14 | 2,72% · 21,43MiB | 3,16% · 81,58MiB | 25,92% · 328MiB |
| 15 | 0,01% · 21,63MiB | 0,12% · 81,62MiB | 1,37% · 327,5MiB |

Ở giây 764, máy kiểm thử ghi hai timeout khoảng 15 giây khi liệt kê và xem chi tiết phiếu. Access log Nginx trong khoảng đo ghi 17.709 phản hồi 200, 374 phản hồi 201 và 9 phản hồi 204. Khoảng cách SSE lớn nhất là 7,16 giây, vượt ngưỡng 6 giây của script. Dữ liệu hiện có chưa xác định được nguyên nhân timeout.
