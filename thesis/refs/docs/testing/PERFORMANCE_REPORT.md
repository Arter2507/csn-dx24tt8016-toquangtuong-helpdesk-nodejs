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
