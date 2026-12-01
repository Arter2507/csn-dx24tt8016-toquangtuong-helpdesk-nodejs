# Đặc tả và hướng dẫn vận hành SLA nội bộ

## 1. Đồng hồ cam kết trên Trạm Hỗ Trợ

SLA nội bộ đặt hai cam kết cho mỗi phiếu. **FRT** là hạn phản hồi đầu tiên của con người. **RT** là hạn xử lý. Chủ sở hữu hoặc quản trị viên vào **Cài đặt → Thời hạn hỗ trợ (SLA)** để chọn lịch, ngày nghỉ và thời lượng cho mỗi mức ưu tiên. Có thể đặt bộ mục tiêu riêng cho nhóm Ưu tiên phục vụ. Bật SLA sau khi đơn vị đã bố trí được ca trực tương ứng. Cấu hình đã lưu được giữ nguyên khi nâng cấp. Các mục tiêu trong phần 2 là bộ mặc định cho tổ chức chưa có cấu hình.

| Tình huống | Cách tính | Hiển thị |
| --- | --- | --- |
| Phiếu vừa được tạo | Cả hai đồng hồ bắt đầu từ thời điểm tiếp nhận, theo lịch của mức ưu tiên. Hệ thống lưu lịch áp dụng cùng phiếu mới. | Hạn cụ thể và số giờ, phút, giây làm việc còn lại. |
| Dưới ngưỡng rủi ro | Còn hơn 25% thời lượng cam kết. Ngoài giờ hỗ trợ, thời gian còn lại giữ nguyên. | Xanh lá khi trong hạn. |
| Gần hạn hoặc quá hạn | Cảnh báo khi đã dùng từ 75% thời lượng. Quá hạn khi mốc cam kết đã qua mà tiêu chí vẫn chưa hoàn thành. | Vàng khi sắp tới hạn, đỏ khi đã vi phạm. |
| Chuyên viên gửi phản hồi đầu tiên | Dừng FRT khi chuyên viên gửi bình luận công khai hoặc gửi câu hỏi bổ sung do mình soạn. | Đạt hoặc trễ theo thời điểm phản hồi. Tin tự động, phân công và ghi chú nội bộ không chốt FRT. |
| Chờ người gửi | Dừng RT khi chuyên viên yêu cầu bổ sung. Gửi biểu mẫu bổ sung tự chuyển phiếu về Đang xử lý và tiếp tục phần thời gian còn lại. | Trạng thái tạm dừng và số thời gian còn lại. |
| Bảo trì đã báo hoặc chờ bên thứ ba | Chuyên viên phụ trách hoặc quản trị viên ghi nhận lý do và mốc tạm dừng ngay trên phiếu đang xử lý. Khi điều kiện kết thúc, bấm tiếp tục và ghi chú vào nhật ký. | Lý do, thời điểm và người thao tác được ghi lại. Công cụ lập lịch tự kích hoạt khoảng bảo trì chưa được cấu hình trong bản này. |
| Đã xử lý hoặc mở lại | Mốc Đã xử lý dừng RT. Khi người gửi mở lại, phiếu trở về cùng mốc cam kết. Hạn đã vi phạm trước khi tạm dừng vẫn giữ nguyên. | Đạt, trễ hoặc trạng thái đang chạy khi mở lại. |

Giờ hiển thị theo Việt Nam. Hạn được lưu theo UTC. Phiếu tồn tại trước khi có bản chụp lịch giữ nguyên hạn đã lưu. Với phiếu cũ thiếu lịch đo, số phút thống kê được tính theo thời gian đồng hồ. Quy tắc bắt đầu, tạm dừng và kết thúc được tham khảo từ tài liệu vận hành của Atlassian. [Điều kiện SLA trong Jira Service Management](https://support.atlassian.com/jira-service-management-cloud/docs/set-up-sla-conditions/)

## 2. Ma trận tác động, khẩn cấp và mục tiêu hỗ trợ

Điều phối viên xem xét phạm vi bị ảnh hưởng và khả năng tiếp tục làm việc. Phạm vi gồm toàn tổ chức, phòng ban hoặc nhóm lớn trên 5 người, nhóm nhỏ 1–5 người và cá nhân. Mức khẩn cấp phân biệt ngừng hoàn toàn, có giải pháp tạm thời, vẫn làm việc được và hiện tượng chập chờn. Đánh giá theo ảnh hưởng thực tế đến nghiệp vụ. Ví dụ, lỗi chập chờn làm gián đoạn một giao dịch thiết yếu có thể cao hơn lỗi ổn định chỉ gây bất tiện.

| Cấp độ | Tiêu chí phân loại | Phản hồi đầu tiên (FRT) | Xử lý (RT) | Khung giờ hỗ trợ |
| --- | --- | --- | --- | --- |
| P1 · Khẩn cấp (`URGENT`) | Hệ thống hoặc quy trình cốt lõi dừng trên diện rộng, chưa có phương án thay thế. | 15–30 phút. Mặc định 30 phút. | 4 giờ. | 24/7, kể cả ngày nghỉ. |
| P2 · Cao (`HIGH`) | Phòng ban hoặc nhóm lớn bị ảnh hưởng nghiêm trọng. Giải pháp tạm thời có giới hạn. | 30–60 phút. Mặc định 60 phút. | 8 giờ hỗ trợ. | 08:00–22:00 hằng ngày. Có thể chọn 24/7 nếu có ca trực. |
| P3 · Trung bình (`MEDIUM`) | Sự cố cục bộ 1–5 người. Công việc bị chậm và vẫn có thể tiếp tục. | 2–4 giờ làm việc. Mặc định 4 giờ. | 1–3 ngày làm việc. Mặc định 16 giờ làm việc. | Theo lịch hành chính, trừ giờ nghỉ, cuối tuần và ngày lễ đã cấu hình. |
| P4 · Thấp (`LOW`) | Cá nhân cần hướng dẫn hoặc gặp lỗi nhỏ, ít ảnh hưởng vận hành. | 4–8 giờ làm việc. Mặc định 8 giờ. | 3–5 ngày làm việc. Mặc định 40 giờ làm việc. | Theo lịch hành chính. |

Quy đổi ngày minh họa dựa trên ngày làm việc 8 giờ. Hệ thống lưu mục tiêu bằng phút để dùng được với lịch làm việc thực tế. Các ngưỡng trong bảng là lựa chọn nội bộ đề xuất. Bộ phân loại hiện tại gợi ý từ nội dung phiếu. Điều phối viên xác nhận mức ưu tiên theo ma trận và có quyền sửa, với nhật ký giữ lại mức cũ và mới. Một phản hồi đã hoàn thành hoặc hạn đã vi phạm giữ kết quả khi đổi mức ưu tiên.

## 3. Chỉ số theo dõi và nguồn dữ liệu

| Chỉ số | Định nghĩa và nguồn dữ liệu | Trạng thái trong hệ thống |
| --- | --- | --- |
| FRT | Thời gian trong lịch hỗ trợ từ lúc tạo phiếu đến phản hồi hợp lệ đầu tiên. | Hiện giá trị trung bình của phiếu có phản hồi hợp lệ. |
| RT / ART | RT là thời gian làm việc đến mốc Đã xử lý sau khi trừ khoảng tạm dừng hợp lệ. ART là trung bình RT trên các phiếu có kết quả xử lý. | Hiện giá trị trung bình ở Tổng quan và Báo cáo. |
| FCR | Tỷ lệ phiếu giải quyết ở lần trao đổi đầu tiên. Chuyên viên chọn kết quả khi đánh dấu Đã xử lý. Phiếu mở lại rồi xử lý thêm lần nữa được tính là không đạt. | Báo cáo tính tỷ lệ trên phiếu có kết quả xác định. Phiếu cũ chưa có đánh dấu và chưa có lần mở lại được loại khỏi mẫu số. |
| Tỷ lệ đạt SLA | Phiếu đạt nếu cả hai cam kết đều đạt. Phiếu đã vi phạm bất kỳ cam kết nào được tính vào nhóm không đạt. | Hiện tỷ lệ trên số phiếu SLA đã xác định kết quả. Phiếu đang chạy trong hạn hoặc không có SLA được theo dõi riêng. |
| Giờ hoạt động | Tỷ lệ thời gian dịch vụ khả dụng trong kỳ. Cần số liệu từ công cụ giám sát, có quy tắc về loại trừ bảo trì. | Số liệu ngoài hệ thống phiếu. |
| MTBF và MTTR | MTBF là thời gian vận hành trung bình giữa hai sự cố. MTTR là thời gian khôi phục trung bình theo các mốc phát hiện và phục hồi đã thống nhất. | Cần nhật ký sự cố và hệ thống giám sát. |
| RTO và RPO | RTO là thời gian phục hồi mục tiêu. RPO là mốc dữ liệu phải khôi phục được, qua đó xác định mức mất dữ liệu có thể chấp nhận. | Đặt trong kế hoạch khôi phục và kiểm tra bằng diễn tập. |
| CSAT | Tỷ lệ phản hồi hữu ích trong số đánh giá nhị phân đã gửi khi đóng phiếu. | Hiện số liệu khảo sát. Phiếu bỏ qua không vào mẫu số. |

$$
\mathrm{Tỷ\ lệ\ đạt\ SLA} =
\frac{\mathrm{Số\ phiếu\ đạt\ cả\ hai\ cam\ kết}}
{\mathrm{Số\ phiếu\ có\ SLA\ đã\ xác\ định\ kết\ quả}}
\times 100\%
$$

$$
\mathrm{Availability} =
\frac{\mathrm{Thời\ gian\ khả\ dụng}}
{\mathrm{Tổng\ thời\ gian\ đo\ hợp\ lệ}}
\times 100\%
$$

Ví dụ kỳ 30 ngày, mức khả dụng 99,9% cho phép 43,2 phút gián đoạn nếu đo theo thời gian và chưa loại trừ bảo trì. [Bảng khả dụng của Google SRE](https://sre.google/sre-book/availability-table/)

Các mục tiêu RTO và RPO cần được đơn vị phê duyệt trước khi dùng để đánh giá một lần diễn tập hoặc sự cố thật. [NIST về RTO](https://csrc.nist.gov/glossary/term/recovery_time_objective) · [NIST về RPO](https://csrc.nist.gov/glossary/term/recovery_point_objective)

## 4. Cảnh báo, tăng cấp và xử lý vi phạm

1. **Cảnh báo gần hạn.** Khi còn 25% thời lượng, hệ thống gửi thông báo trong ứng dụng tới chuyên viên phụ trách. Với P1/P2, Owner và Admin cùng nhận để điều phối nguồn lực. Mỗi hạn chỉ sinh một cảnh báo cùng loại.
2. **Tăng cấp chức năng và quản lý.** P1 chưa tiến triển sau 30 phút hoặc P2 sau 60 phút cần được điều phối viên xem lại và bàn giao đội chuyên môn cấp cao hơn. Hệ thống tự cảnh báo Owner, Admin và chuyên viên khi quá hạn. Việc tự chuyển Tier 2/Tier 3 cần tổ chức cấu hình đội trực và quyền nhận phiếu trước khi bật tự động.
3. **Xác minh ngoại lệ.** Đối soát lịch hỗ trợ, ngày nghỉ và nhật ký tạm dừng. Kiểm tra lý do, thời điểm bắt đầu, kết thúc và người ghi nhận. Giữ nguyên vi phạm đã xảy ra trước mốc tạm dừng.
4. **Phân tích nguyên nhân gốc.** Với vi phạm P1/P2, tập hợp dòng thời gian, ảnh hưởng, biện pháp khôi phục và nguyên nhân bằng 5-Whys. Hoàn tất RCA trong 24 giờ với P1 và 48 giờ với P2. Chỉ định người phụ trách và ngày kiểm tra hiệu lực của từng biện pháp.
5. **Biện pháp khắc phục.** Với SLA nội bộ, lập biên bản, đánh giá KPI theo quy định nhân sự sau xác minh và cân nhắc sửa quy trình, đào tạo hoặc bổ sung hạ tầng. Với hợp đồng bên ngoài, tín dụng dịch vụ, giờ hỗ trợ bổ sung hoặc quyền chấm dứt chỉ áp dụng theo điều khoản đã ký. Trạm Hỗ Trợ dùng các bước tăng cấp chức năng và RCA như quy trình vận hành có người chịu trách nhiệm.

| Lớp | Điểm tích hợp |
| --- | --- |
| Cấu hình | `GET/PUT /api/v1/settings/sla` quản lý mục tiêu và lịch của tổ chức. Các bộ quy tắc cũ vẫn dùng lịch hành chính đến khi người quản trị chọn lịch khác. |
| Phiếu | DTO `sla` trả về tình trạng, hạn, thời gian còn lại, thời gian đã tính và khung giờ đang hoặc sắp hoạt động. |
| Tạm dừng ngoại lệ | `PUT /api/v1/tickets/:id/sla-hold` nhận `version`, `reason` và `note`. Giá trị `reason` bằng `null` để tiếp tục. |
| Dữ liệu | Migration bổ sung lịch áp dụng, mốc tạm dừng, tổng thời gian được loại trừ và dấu chống trùng cảnh báo. Các hạn có sẵn được giữ lại. |
