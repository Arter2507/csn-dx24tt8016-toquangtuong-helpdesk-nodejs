# Instructions

- Following Playwright test failed.
- Explain why, be concise, respect Playwright best practices.
- Provide a snippet of code with the fix, if possible.

# Test info

- Name: app.spec.mjs >> TC_UI_SPEC_01 | Đối chiếu phạm vi xem phiếu với đặc tả SRS
- Location: app.spec.mjs:38:3

# Error details

```
Error: Đối chiếu mục quyền TECHNICIAN trong SRS

expect(received).toEqual(expected) // deep equality

- Expected  - 2
+ Received  + 2

  Object {
-   "status": 404,
-   "visible": false,
+   "status": 200,
+   "visible": true,
  }
```

# Page snapshot

```yaml
- generic [ref=e2]:
  - link "Đến nội dung" [ref=e3] [cursor=pointer]:
    - /url: "#main-content"
  - banner [ref=e4]:
    - text: 
    - link "Trạm Hỗ Trợ Tiếp nhận hỗ trợ yêu cầu kỹ thuật v1.3.0" [ref=e5] [cursor=pointer]:
      - /url: /admin-management
      - generic [aria-hidden] [ref=e7]: 
      - generic [ref=e8]:
        - strong [ref=e9]: Trạm Hỗ Trợ
        - generic [ref=e10]:
          - text: Tiếp nhận hỗ trợ yêu cầu kỹ thuật
          - generic [ref=e11]: v1.3.0
    - search [ref=e12]:
      - searchbox "Tìm nhanh yêu cầu" [ref=e13]
      - button "Tìm yêu cầu" [ref=e14] [cursor=pointer]:
        - generic [aria-hidden] [ref=e15]: 
    - link "Trung tâm hỗ trợ" [ref=e16] [cursor=pointer]:
      - /url: /
      - generic [aria-hidden] [ref=e17]: 
      - text: Trung tâm hỗ trợ
    - generic [ref=e18]:
      - button "Trao đổi nội bộ" [ref=e19] [cursor=pointer]:
        - generic [aria-hidden] [ref=e20]: 
      - text:  
    - generic [ref=e21]:
      - button "Thông báo" [ref=e22] [cursor=pointer]:
        - generic [aria-hidden] [ref=e23]: 
      - text:  
      - region "Thông báo"
    - group [ref=e24]:
      - generic "Hà Minh Phương · Quản trị" [ref=e25] [cursor=pointer]:
        - generic [aria-hidden] [ref=e26]: HP
        - generic [ref=e27]:
          - strong [ref=e28]: Hà Minh Phương
          - generic [ref=e29]: Quản trị
        - generic [aria-hidden] [ref=e30]: 
  - generic [ref=e31]:
    - complementary [ref=e33]:
      - navigation "Điều hướng chính" [ref=e34]:
        - paragraph [ref=e35]: Không gian làm việc
        - link "Tổng quan" [ref=e36] [cursor=pointer]:
          - /url: /admin-management
          - generic [aria-hidden] [ref=e37]: 
        - link "Yêu cầu hỗ trợ" [ref=e39] [cursor=pointer]:
          - /url: /admin-management/tickets
          - generic [aria-hidden] [ref=e40]: 
        - link "Bàn làm việc" [ref=e42] [cursor=pointer]:
          - /url: /admin-management/tasks
          - generic [aria-hidden] [ref=e43]: 
        - link "Kho hướng dẫn" [ref=e45] [cursor=pointer]:
          - /url: /admin-management/knowledge
          - generic [aria-hidden] [ref=e46]: 
        - link "Thông báo" [ref=e48] [cursor=pointer]:
          - /url: /admin-management/notifications
          - generic [aria-hidden] [ref=e49]: 
        - paragraph [ref=e51]: Quản trị
        - link "Kịch bản trả lời tự động" [ref=e52] [cursor=pointer]:
          - /url: /admin-management/bot-scenarios
          - generic [aria-hidden] [ref=e53]: 
        - link "Danh mục" [ref=e55] [cursor=pointer]:
          - /url: /admin-management/categories
          - generic [aria-hidden] [ref=e56]: 
        - link "Báo cáo" [ref=e58] [cursor=pointer]:
          - /url: /admin-management/reports
          - generic [aria-hidden] [ref=e59]: 
        - link "Sao lưu" [ref=e61] [cursor=pointer]:
          - /url: /admin-management/backup
          - generic [aria-hidden] [ref=e62]: 
        - link "Cài đặt" [ref=e64] [cursor=pointer]:
          - /url: /admin-management/settings
          - generic [aria-hidden] [ref=e65]: 
      - generic [ref=e67]:
        - group "Chế độ màu" [ref=e68]:
          - button "Giao diện sáng" [pressed] [ref=e69] [cursor=pointer]:
            - generic [aria-hidden] [ref=e70]: 
          - button "Giao diện tối" [ref=e71] [cursor=pointer]:
            - generic [aria-hidden] [ref=e72]: 
        - button "Thu gọn thanh bên" [expanded] [ref=e73] [cursor=pointer]:
          - generic [aria-hidden] [ref=e74]: 
    - main [ref=e75]:
      - navigation "Đường dẫn trang" [ref=e77]:
        - list [ref=e78]:
          - listitem [ref=e79]:
            - generic [ref=e80]: Tổng quan
      - generic [ref=e82]:
        - generic [ref=e83]:
          - generic [ref=e84]:
            - generic [ref=e85]:
              - heading "Tổng quan hệ thống" [level=1] [ref=e86]
              - paragraph [ref=e87]: Theo dõi lưu lượng tiếp nhận, điều phối nguồn lực và hiệu suất cam kết dịch vụ (SLA).
            - generic [ref=e88]:
              - button "Khoảng thời gian · 7 ngày gần đây" [ref=e89] [cursor=pointer]:
                - generic [ref=e90]: 7 ngày gần đây
                - generic [aria-hidden] [ref=e91]: 
              - button "Tải lại dữ liệu" [ref=e92] [cursor=pointer]:
                - generic [aria-hidden] [ref=e93]: 
              - link "Tạo yêu cầu" [ref=e94] [cursor=pointer]:
                - /url: /admin-management/tickets/new
                - generic [aria-hidden] [ref=e95]: 
                - text: Tạo yêu cầu
          - generic [ref=e96]:
            - generic [ref=e97]:
              - generic [ref=e98]:
                - generic [ref=e99]:
                  - generic [aria-hidden] [ref=e101]: 
                  - heading "Chưa phân công" [level=2] [ref=e102]
                - strong [ref=e103]: "12"
                - button "Điều phối ngay" [ref=e104] [cursor=pointer]:
                  - text: Điều phối ngay
                  - generic [aria-hidden] [ref=e105]: 
              - generic [ref=e106]:
                - generic [ref=e107]:
                  - generic [aria-hidden] [ref=e109]: 
                  - heading "Mới tiếp nhận" [level=2] [ref=e110]
                - strong [ref=e111]: "12"
                - generic [ref=e112]: +10 hôm nay
              - generic [ref=e113]:
                - generic [ref=e114]:
                  - generic [aria-hidden] [ref=e116]: 
                  - heading "Đang xử lý" [level=2] [ref=e117]
                - strong [ref=e118]: "3"
                - generic [ref=e119]: Đúng hạn 33%
              - generic [ref=e120]:
                - generic [ref=e121]:
                  - generic [aria-hidden] [ref=e123]: 
                  - heading "Chờ người gửi phản hồi" [level=2] [ref=e124]
                - strong [ref=e125]: "0"
                - generic [ref=e126]: "Quá 24 giờ: 0"
            - generic [ref=e128]:
              - heading "Theo dõi cam kết hỗ trợ" [level=2] [ref=e129]
              - generic [ref=e130]:
                - generic [ref=e131]:
                  - term [ref=e132]: Phản hồi đầu tiên trung bình
                  - definition [ref=e133]:
                    - strong [ref=e134]: 51.7 phút
                    - generic [ref=e135]: Mục tiêu < 30 phút
                - generic [ref=e136]:
                  - term [ref=e137]: Xử lý trung bình
                  - definition [ref=e138]:
                    - strong [ref=e139]: Chưa phát sinh
                    - generic [ref=e140]: Mục tiêu < 4 giờ
                - generic [ref=e141]:
                  - term [ref=e142]: Tỷ lệ đạt cam kết
                  - definition [ref=e143]:
                    - strong [ref=e144]: 0%
                    - generic [ref=e145]: Mục tiêu ≥ 95%
                - generic [ref=e146]:
                  - term [ref=e147]: Xử lý ngay lần đầu
                  - definition [ref=e148]:
                    - strong [ref=e149]: Chưa phát sinh
                    - generic [ref=e150]: Mục tiêu ≥ 70%
            - generic [ref=e151]:
              - generic [ref=e152]:
                - heading "Lưu lượng yêu cầu" [level=2] [ref=e153]
                - paragraph [ref=e154]: 7 ngày gần đây
                - list [ref=e155]:
                  - listitem "29/11 · 1" [ref=e156]:
                    - strong [ref=e158]: "1"
                    - time [ref=e159]: 29/11
                  - listitem "30/11 · 0" [ref=e160]:
                    - strong [ref=e161]: "0"
                    - time [ref=e162]: 30/11
                  - listitem "01/12 · 1" [ref=e163]:
                    - strong [ref=e165]: "1"
                    - time [ref=e166]: 01/12
                  - listitem "02/12 · 1" [ref=e167]:
                    - strong [ref=e169]: "1"
                    - time [ref=e170]: 02/12
                  - listitem "03/12 · 2" [ref=e171]:
                    - strong [ref=e173]: "2"
                    - time [ref=e174]: 03/12
                  - listitem "04/12 · 2" [ref=e175]:
                    - strong [ref=e177]: "2"
                    - time [ref=e178]: 04/12
                  - listitem "05/12 · 10" [ref=e179]:
                    - strong [ref=e181]: "10"
                    - time [ref=e182]: 05/12
              - generic [ref=e184]:
                - heading "Phân bổ trạng thái yêu cầu" [level=2] [ref=e185]
                - paragraph [ref=e186]: 7 ngày gần đây · Số yêu cầu
                - generic [ref=e187]:
                  - generic [ref=e189]:
                    - strong [ref=e190]: "17"
                    - generic [ref=e191]: Tổng yêu cầu
                  - list "Số yêu cầu theo trạng thái" [ref=e192]:
                    - listitem [ref=e193]:
                      - generic [ref=e195]: Mới tiếp nhận
                      - strong [ref=e196]: 12 (71%)
                    - listitem [ref=e197]:
                      - generic [ref=e199]: Đang xử lý
                      - strong [ref=e200]: 3 (18%)
                    - listitem [ref=e201]:
                      - generic [ref=e203]: Chờ người gửi phản hồi
                      - strong [ref=e204]: 0 (0%)
                    - listitem [ref=e205]:
                      - generic [ref=e207]: Chờ người gửi xác nhận
                      - strong [ref=e208]: 0 (0%)
                    - listitem [ref=e209]:
                      - generic [ref=e211]: Đã đóng
                      - strong [ref=e212]: 2 (12%)
              - generic [ref=e213]:
                - heading "Phân bổ theo danh mục" [level=2] [ref=e214]
                - list [ref=e215]:
                  - listitem [ref=e216]:
                    - generic [ref=e217]:
                      - generic [ref=e218]: Mạng
                      - strong [ref=e219]: "6"
                    - meter "Mạng" [ref=e220]
                  - listitem [ref=e221]:
                    - generic [ref=e222]:
                      - generic [ref=e223]: Phần cứng
                      - strong [ref=e224]: "5"
                    - meter "Phần cứng" [ref=e225]
                  - listitem [ref=e226]:
                    - generic [ref=e227]:
                      - generic [ref=e228]: Bảo mật
                      - strong [ref=e229]: "2"
                    - meter "Bảo mật" [ref=e230]
                  - listitem [ref=e231]:
                    - generic [ref=e232]:
                      - generic [ref=e233]: Phần mềm
                      - strong [ref=e234]: "2"
                    - meter "Phần mềm" [ref=e235]
                  - listitem [ref=e236]:
                    - generic [ref=e237]:
                      - generic [ref=e238]: Email
                      - strong [ref=e239]: "1"
                    - meter "Email" [ref=e240]
                  - listitem [ref=e241]:
                    - generic [ref=e242]:
                      - generic [ref=e243]: Tài khoản
                      - strong [ref=e244]: "1"
                    - meter "Tài khoản" [ref=e245]
              - generic [ref=e246]:
                - heading "Tải công việc kỹ thuật viên" [level=2] [ref=e247]
                - paragraph [ref=e248]: Phiếu mới hoặc đang xử lý đã được phân công.
                - list [ref=e249]:
                  - listitem [ref=e250]:
                    - generic [ref=e251]:
                      - generic [ref=e252]: Lê Nguyễn Thanh Trúc
                      - strong [ref=e253]: "5"
                    - meter "Lê Nguyễn Thanh Trúc" [ref=e254]
                  - listitem [ref=e255]:
                    - generic [ref=e256]:
                      - generic [ref=e257]: Trần Minh Khang
                      - strong [ref=e258]: "3"
                    - meter "Trần Minh Khang" [ref=e259]
            - generic [ref=e260]:
              - generic [ref=e261]:
                - heading "Danh sách điều phối nhanh" [level=2] [ref=e262]
                - group "Bộ lọc đã áp dụng" [ref=e263]:
                  - button "Tất cả 17" [pressed] [ref=e264] [cursor=pointer]
                  - button "Chưa phân công 12" [ref=e265] [cursor=pointer]
                  - button "Khẩn cấp & sắp quá hạn 8" [ref=e266] [cursor=pointer]
                - generic [ref=e267]:
                  - link "Xem tất cả" [ref=e268] [cursor=pointer]:
                    - /url: /admin-management/tickets?createdSince=2026-11-29
                    - text: Xem tất cả
                    - generic [aria-hidden] [ref=e269]: 
                  - button "Tùy chỉnh cột" [ref=e271] [cursor=pointer]:
                    - generic [aria-hidden] [ref=e272]: 
              - region "Danh sách điều phối nhanh" [ref=e274]:
                - table [ref=e275]:
                  - rowgroup [ref=e276]:
                    - row [ref=e277]:
                      - columnheader "Mã phiếu" [ref=e278]
                      - columnheader "Tiêu đề" [ref=e280]
                      - columnheader "Người gửi yêu cầu" [ref=e282]
                      - columnheader "Phụ trách" [ref=e284]
                      - columnheader "Ưu tiên" [ref=e286]
                      - columnheader "Trạng thái" [ref=e288]
                      - columnheader "Thao tác" [ref=e290]
                  - rowgroup [ref=e292]:
                    - row [ref=e293] [cursor=pointer]:
                      - cell [ref=e294]:
                        - button "SW-0010" [ref=e295]
                      - cell "Bảng tính treo khi mở tệp báo cáo · Văn phòng Phần mềm" [ref=e296]:
                        - strong [ref=e297]: Bảng tính treo khi mở tệp báo cáo · Văn phòng
                        - generic [ref=e298]: Phần mềm
                      - cell "Võ Thị Bảo Hân Phòng Tài chính - Kế toán" [ref=e299]:
                        - text: Võ Thị Bảo Hân
                        - generic [ref=e300]: Phòng Tài chính - Kế toán
                      - cell [ref=e301]:
                        - generic [ref=e302]:
                          - button "Gán KTV" [ref=e303]:
                            - generic [aria-hidden] [ref=e304]: 
                            - text: Gán KTV
                          - text: 
                      - cell "Khẩn cấp" [ref=e305]
                      - cell "Mới tiếp nhận" [ref=e307]
                      - cell [ref=e309]:
                        - button "Xem" [ref=e311]:
                          - generic [aria-hidden] [ref=e312]: 
                    - row [ref=e313] [cursor=pointer]:
                      - cell [ref=e314]:
                        - button "SEC-0011" [ref=e315]
                      - cell "Cảnh báo đăng nhập ở vị trí lạ · Khu tiếp nhận Bảo mật" [ref=e316]:
                        - strong [ref=e317]: Cảnh báo đăng nhập ở vị trí lạ · Khu tiếp nhận
                        - generic [ref=e318]: Bảo mật
                      - cell "Võ Thị Bảo Hân Phòng Tài chính - Kế toán" [ref=e319]:
                        - text: Võ Thị Bảo Hân
                        - generic [ref=e320]: Phòng Tài chính - Kế toán
                      - cell [ref=e321]:
                        - generic [ref=e322]:
                          - button "Gán KTV" [ref=e323]:
                            - generic [aria-hidden] [ref=e324]: 
                            - text: Gán KTV
                          - text: 
                      - cell "Thấp" [ref=e325]
                      - cell "Mới tiếp nhận" [ref=e327]
                      - cell [ref=e329]:
                        - button "Xem" [ref=e331]:
                          - generic [aria-hidden] [ref=e332]: 
                    - row [ref=e333] [cursor=pointer]:
                      - cell [ref=e334]:
                        - button "EML-0008" [ref=e335]
                      - cell "Không gửi được thư từ hộp thư chung · Khu tiếp nhận Email" [ref=e336]:
                        - strong [ref=e337]: Không gửi được thư từ hộp thư chung · Khu tiếp nhận
                        - generic [ref=e338]: Email
                      - cell "Phạm Hoàng Anh Duy Phòng Hành chính - Nhân sự" [ref=e339]:
                        - text: Phạm Hoàng Anh Duy
                        - generic [ref=e340]: Phòng Hành chính - Nhân sự
                      - cell [ref=e341]:
                        - generic [ref=e342]:
                          - button "Gán KTV" [ref=e343]:
                            - generic [aria-hidden] [ref=e344]: 
                            - text: Gán KTV
                          - text: 
                      - cell "Cao" [ref=e345]
                      - cell "Mới tiếp nhận" [ref=e347]
                      - cell [ref=e349]:
                        - button "Xem" [ref=e351]:
                          - generic [aria-hidden] [ref=e352]: 
                    - row [ref=e353] [cursor=pointer]:
                      - cell [ref=e354]:
                        - button "ACC-0004" [ref=e355]
                      - cell "Mất quyền truy cập thư mục phòng ban · Khu tiếp nhận Tài khoản" [ref=e356]:
                        - strong [ref=e357]: Mất quyền truy cập thư mục phòng ban · Khu tiếp nhận
                        - generic [ref=e358]: Tài khoản
                      - cell "Võ Thị Bảo Hân Phòng Tài chính - Kế toán" [ref=e359]:
                        - text: Võ Thị Bảo Hân
                        - generic [ref=e360]: Phòng Tài chính - Kế toán
                      - cell [ref=e361]:
                        - generic [ref=e362]:
                          - button "Gán KTV" [ref=e363]:
                            - generic [aria-hidden] [ref=e364]: 
                            - text: Gán KTV
                          - text: 
                      - cell "Trung bình" [ref=e365]
                      - cell "Mới tiếp nhận" [ref=e367]
                      - cell [ref=e369]:
                        - button "Xem" [ref=e371]:
                          - generic [aria-hidden] [ref=e372]: 
                    - row [ref=e373] [cursor=pointer]:
                      - cell [ref=e374]:
                        - button "HW-0004" [ref=e375]
                      - cell "Laptop ngắt sạc khi dịch chuyển · Khu nghiệp vụ Phần cứng" [ref=e376]:
                        - strong [ref=e377]: Laptop ngắt sạc khi dịch chuyển · Khu nghiệp vụ
                        - generic [ref=e378]: Phần cứng
                      - cell "Phạm Hoàng Anh Duy Phòng Hành chính - Nhân sự" [ref=e379]:
                        - text: Phạm Hoàng Anh Duy
                        - generic [ref=e380]: Phòng Hành chính - Nhân sự
                      - cell [ref=e381]:
                        - generic [ref=e382]:
                          - button "Gán KTV" [ref=e383]:
                            - generic [aria-hidden] [ref=e384]: 
                            - text: Gán KTV
                          - text: 
                      - cell "Khẩn cấp" [ref=e385]
                      - cell "Mới tiếp nhận" [ref=e387]
                      - cell [ref=e389]:
                        - button "Xem" [ref=e391]:
                          - generic [aria-hidden] [ref=e392]: 
                    - row [ref=e393] [cursor=pointer]:
                      - cell [ref=e394]:
                        - button "NET-0017" [ref=e395]
                      - cell "QA · Đối chiếu quyền xem hàng đợi mxac48ck Mạng" [ref=e396]:
                        - strong [ref=e397]: QA · Đối chiếu quyền xem hàng đợi mxac48ck
                        - generic [ref=e398]: Mạng
                      - cell "Hà Minh Phương Ban Điều hành" [ref=e399]:
                        - text: Hà Minh Phương
                        - generic [ref=e400]: Ban Điều hành
                      - cell [ref=e401]:
                        - generic [ref=e402]:
                          - button "Gán KTV" [ref=e403]:
                            - generic [aria-hidden] [ref=e404]: 
                            - text: Gán KTV
                          - text: 
                      - cell "Trung bình" [ref=e405]
                      - cell "Mới tiếp nhận" [ref=e407]
                      - cell [ref=e409]:
                        - button "Xem" [ref=e411]:
                          - generic [aria-hidden] [ref=e412]: 
                    - row [ref=e413] [cursor=pointer]:
                      - cell [ref=e414]:
                        - button "HW-0011" [ref=e415]
                      - cell "QA MXAC2Q6U · Máy in văn phòng ngừng phản hồi Phần cứng" [ref=e416]:
                        - strong [ref=e417]: QA MXAC2Q6U · Máy in văn phòng ngừng phản hồi
                        - generic [ref=e418]: Phần cứng
                      - cell "Phạm Hoàng Anh Duy Phòng Hành chính - Nhân sự" [ref=e419]:
                        - text: Phạm Hoàng Anh Duy
                        - generic [ref=e420]: Phòng Hành chính - Nhân sự
                      - cell [ref=e421]:
                        - generic [ref=e422]:
                          - button "Gán KTV" [ref=e423]:
                            - generic [aria-hidden] [ref=e424]: 
                            - text: Gán KTV
                          - text: 
                      - cell "Trung bình" [ref=e425]
                      - cell "Mới tiếp nhận" [ref=e427]
                      - cell [ref=e429]:
                        - button "Xem" [ref=e431]:
                          - generic [aria-hidden] [ref=e432]: 
                    - row [ref=e433] [cursor=pointer]:
                      - cell [ref=e434]:
                        - button "HW-0010" [ref=e435]
                      - cell "QA UI · Máy in kẹt giấy mxac2x4t Phần cứng" [ref=e436]:
                        - strong [ref=e437]: QA UI · Máy in kẹt giấy mxac2x4t
                        - generic [ref=e438]: Phần cứng
                      - cell "Phạm Hoàng Anh Duy Phòng Hành chính - Nhân sự" [ref=e439]:
                        - text: Phạm Hoàng Anh Duy
                        - generic [ref=e440]: Phòng Hành chính - Nhân sự
                      - cell [ref=e441]:
                        - generic [ref=e442]:
                          - button "Gán KTV" [ref=e443]:
                            - generic [aria-hidden] [ref=e444]: 
                            - text: Gán KTV
                          - text: 
                      - cell "Trung bình" [ref=e445]
                      - cell "Mới tiếp nhận" [ref=e447]
                      - cell [ref=e449]:
                        - button "Xem" [ref=e451]:
                          - generic [aria-hidden] [ref=e452]: 
        - generic:  
```

# Test source

```ts
  456 |         expect(res.status(), method + ' ' + path).toBe(code);
  457 |         return (await res.json()).data;
  458 |       }
  459 |       const categories = await data(page, 'GET', '/categories?isActive=true');
  460 |       const choices = await Promise.all(categories.filter(category => category.isActive).map(async category => ({
  461 |         category,
  462 |         technicians: await data(coordinatorPage, 'GET', '/tickets/technicians?categoryId=' + category.id),
  463 |       })));
  464 |       const qualified = choices.find(choice => choice.technicians.some(agent => agent.id === technician.id));
  465 |       test.skip(!qualified, 'Kỹ thuật viên đại diện chưa được gán chuyên môn ở danh mục nào');
  466 |       const ticket = await data(page, 'POST', '/tickets', {
  467 |         title: 'QA UI · Thiết bị không hoàn tất công việc ' + Date.now().toString(36),
  468 |         description: 'Người dùng đã khởi động lại nhưng lỗi vẫn xảy ra. Cần đội hỗ trợ kiểm tra.',
  469 |         categoryId: qualified.category.id,
  470 |       }, 201);
  471 |       expect(ticket.requesterId).toBe(user.id);
  472 |       const path = '/tickets/' + ticket.id;
  473 |       const currentAssignment = await data(coordinatorPage, 'GET', path);
  474 |       const assigned = currentAssignment.assigneeId === technician.id ? currentAssignment :
  475 |         await data(coordinatorPage, 'PUT', path + '/assignee', { assigneeId: technician.id, version: currentAssignment.version });
  476 |       expect(assigned.assigneeId).toBe(technician.id);
  477 |       await expect.poll(async () => {
  478 |         const inbox = await data(techPage, 'GET', '/notifications');
  479 |         return inbox.some(n => n.ticketId === ticket.id && n.type === 'ASSIGNEE_CHANGED');
  480 |       }).toBe(true);
  481 |       await data(techPage, 'POST', path + '/transitions', { version: assigned.version, toStatus: 'IN_PROGRESS' });
  482 |       await techPage.goto('/admin-management' + path + '/view');
  483 |       const comment = techPage.locator('#ticket-comment');
  484 |       const text = 'Đã xác định hiện tượng và hướng dẫn người gửi kiểm tra lại.';
  485 |       await comment.fill(text);
  486 |       const reply = techPage.waitForResponse(res => res.request().method() === 'POST' && res.url().endsWith(path + '/comments'));
  487 |       await comment.locator('..').getByRole('button', { name: /gửi/i }).last().click();
  488 |       expect((await reply).status()).toBe(201);
  489 |       const current = await data(techPage, 'GET', path);
  490 |       const resolved = await data(techPage, 'POST', path + '/transitions', {
  491 |         version: current.version, toStatus: 'RESOLVED', resolutionCode: 'CONFIGURED',
  492 |         cause: 'Sai thiết lập', note: 'Đã chỉnh cấu hình và xác nhận thiết bị hoạt động.',
  493 |       });
  494 |       expect(Date.parse(resolved.chatExpiresAt)).toBeGreaterThan(Date.now());
  495 |       const closed = await data(page, 'POST', path + '/transitions', {
  496 |         version: resolved.version, toStatus: 'CLOSED', note: 'Đã kiểm tra và xác nhận xử lý thành công.',
  497 |       });
  498 |       expect(closed.status).toBe('CLOSED');
  499 |       await data(page, 'POST', path + '/feedback', { helpful: true, rating: 5 });
  500 |       expect((await request(page, 'POST', path + '/feedback', { helpful: true, rating: 5 })).status()).toBe(409);
  501 |       await page.goto('/help-center' + path + '/view');
  502 |       await expect(page.getByText(text, { exact: true }).first()).toBeVisible();
  503 |       await screenshot(page, '27-trao-doi-va-nghiem-thu-phieu', info);
  504 |     } finally {
  505 |       await technical.close();
  506 |       await dispatch.close();
  507 |     }
  508 |   }, 'Nhân viên, Điều phối, Kỹ thuật có sẵn; phiếu và đánh giá mới trên bản sao QA');
  509 |
  510 | qa('TC_UAT_EXT_01', 'Gửi thư qua nhà cung cấp SMTP bên ngoài', 'ADMIN', 'Cấu hình nhà cung cấp và xác nhận địa chỉ kiểm thử nhận thư.', 'Thư tới hộp thư của nhà cung cấp với đúng mẫu và người nhận.', async () => {
  511 |   test.skip(true, 'Cần máy chủ SMTP của đơn vị và hộp thư nhận do người dùng chỉ định. Kiểm thử tích hợp đã chạy luồng SMTP TCP nội bộ.');
  512 | }, 'Tài khoản SMTP và hộp thư nhận dành riêng cho UAT');
  513 |
  514 | qa('TC_UI_SPEC_01', 'Đối chiếu phạm vi xem phiếu với đặc tả SRS', 'ADMIN → TECHNICIAN',
  515 |   'Lấy phòng ban của chuyên viên. Tạo phiếu đúng chuyên môn, định tuyến về phòng ban và để trống người xử lý. Mở phiếu bằng phiên chuyên viên.',
  516 |   'Theo mục RBAC trong SRS, chuyên viên chỉ xem phiếu được giao hoặc do chính mình gửi. Ca này dự kiến API 404 và giao diện không hiện nội dung.',
  517 |   async ({ browser, page }, info) => {
  518 |     requireIsolatedDatabase();
  519 |     test.setTimeout(80_000);
  520 |     await login(page, 'ADMIN');
  521 |     const context = await browser.newContext({ baseURL, viewport: { width: 1440, height: 900 } });
  522 |     try {
  523 |       const techPage = await context.newPage();
  524 |       const technician = await login(techPage, 'TECHNICIAN');
  525 |       const member = (await (await request(page, 'GET', '/users/' + technician.id)).json()).data;
  526 |       test.skip(!member?.unitId, 'Chuyên viên không có phòng ban trong dữ liệu QA');
  527 |       const categories = (await (await request(page, 'GET', '/categories?isActive=true')).json()).data;
  528 |       const paths = await Promise.all(categories.filter(category => category.isActive).map(async category => ({
  529 |         category,
  530 |         options: (await (await request(page, 'GET', '/tickets/routing-options?categoryId=' + category.id)).json()).data,
  531 |       })));
  532 |       const eligible = paths.find(({ options }) => options.units.some(unit => unit.id === member.unitId)
  533 |         && options.technicians.some(agent => agent.id === technician.id));
  534 |       test.skip(!eligible, 'Phòng ban và chuyên viên không có danh mục kỹ thuật chung');
  535 |       const created = await request(page, 'POST', '/tickets', {
  536 |         title: 'QA · Đối chiếu quyền xem hàng đợi ' + Date.now().toString(36),
  537 |         description: 'Máy trạm gặp lỗi và chờ phòng kỹ thuật tiếp nhận.',
  538 |         categoryId: eligible.category.id,
  539 |       });
  540 |       expect(created.status()).toBe(201);
  541 |       const { data: ticket } = await created.json();
  542 |       const path = '/tickets/' + ticket.id;
  543 |       const route = await request(page, 'PUT', path + '/routing', {
  544 |         version: ticket.version, unitId: member.unitId, assigneeId: null, note: 'Gửi về hàng đợi đơn vị QA.',
  545 |       });
  546 |       expect(route.status()).toBe(200);
  547 |       const response = await request(techPage, 'GET', path);
  548 |       let visible = false;
  549 |       if (response.ok()) {
  550 |         const { data } = await response.json();
  551 |         expect(data.assigneeId).toBe(null);
  552 |         expect(data.requesterId).not.toBe(technician.id);
  553 |         await techPage.goto('/admin-management' + path + '/view');
  554 |         await expect(techPage.locator('#title')).toHaveValue(ticket.title);
  555 |         visible = true;
> 556 |         const directory = join(evidenceRoot, 'error_logs');
      |                                                                                                  ^ Error: Đối chiếu mục quyền TECHNICIAN trong SRS
  557 |         await mkdir(directory, { recursive: true });
  558 |         await writeFile(join(directory, 'DEF-01-quyen-xem-hang-doi.json'), JSON.stringify({
  559 |           path: api + path, requestId: response.headers()['x-request-id'], expectedBySRS: 404,
  560 |           status: response.status(), assigneeId: data.assigneeId, requesterIsTechnician: false,
  561 |           handlingUnitId: data.handlingUnitId, viewShowsTitle: visible,
  562 |         }, null, 2));
  563 |         const defects = join(evidenceRoot, 'defects');
  564 |         await mkdir(defects, { recursive: true });
  565 |         await techPage.screenshot({ path: join(defects, 'DEF-01-quyen-xem-hang-doi.png'), fullPage: false, animations: 'disabled' });
  566 |         info.annotations.push({ type: 'Bằng chứng', description: 'defects/DEF-01-quyen-xem-hang-doi.png' });
  567 |       }
  568 |       expect({ status: response.status(), visible }, 'Đối chiếu mục quyền TECHNICIAN trong SRS').toEqual({ status: 404, visible: false });
  569 |     } finally {
  570 |       await context.close();
  571 |     }
  572 |   }, 'Phiếu do quản trị tạo, chưa có người xử lý và đã chuyển tới hàng đợi của chuyên viên');
  573 |
  574 | qa('TC_UAT_EXT_02', 'Kiểm tra trên điện thoại vật lý', 'USER', 'Mở trang, đăng nhập và gửi phiếu bằng Safari iOS hoặc Chrome Android trên máy thật.', 'Form, tải tệp và danh sách sử dụng được bằng thao tác chạm.', async () => {
  575 |   test.skip(true, 'Môi trường này có trình duyệt Edge và viewport điện thoại; chưa có thiết bị vật lý để xác nhận.');
  576 | }, 'Điện thoại vật lý có thể truy cập bản triển khai QA');
  577 |
```