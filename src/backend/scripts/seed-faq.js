const articles = [
  ['NETWORK', 'Kiểm tra khi máy tính mất kết nối Wi-Fi', 'Kiểm tra chế độ máy bay và thử kết nối lại Wi-Fi. Nếu nhiều thiết bị cùng mất kết nối, hãy ghi tên mạng, khu vực và thời điểm sự cố vào phiếu hỗ trợ.', 'PUBLIC', 'FAQ'],
  ['ACCOUNT', 'Cần làm gì khi không đăng nhập được email?', 'Kiểm tra địa chỉ email và bộ gõ rồi thử lại. Nếu vẫn không được, gửi ảnh lỗi đã che thông tin cá nhân. Không đính kèm mật khẩu hoặc mã xác minh.', 'PUBLIC', 'FAQ'],
  ['HARDWARE', 'Thông tin cần thu thập khi máy in kẹt giấy', 'Ghi mã thiết bị, loại giấy và vị trí kẹt. Kiểm tra theo hướng dẫn của nhà sản xuất. Ghi kết quả in thử vào phiếu trước khi hoàn tất xử lý.', 'INTERNAL', 'FAQ'],
  ['ACCOUNT', 'Cách cập nhật thông tin tài khoản', 'Mở hồ sơ cá nhân từ menu tài khoản. Cập nhật các thông tin liên hệ được phép chỉnh sửa, sau đó lưu và kiểm tra lại trên trang Hồ sơ.', 'PUBLIC', 'GUIDE'],
  ['NETWORK', 'Quy trình gửi yêu cầu khi mất kết nối mạng', 'Xác định khu vực và số thiết bị bị ảnh hưởng. Gửi yêu cầu kèm thời điểm phát sinh và ảnh trạng thái kết nối, sau đó theo dõi phản hồi trong Cổng hỗ trợ.', 'PUBLIC', 'PROCEDURE'],
  ['SOFTWARE', 'Theo dõi thông báo bảo trì hệ thống', 'Thông báo bảo trì được đăng ở Cổng hỗ trợ. Xem phạm vi, thời gian dự kiến và hướng dẫn sử dụng dịch vụ trong thời gian bảo trì trước khi bắt đầu công việc.', 'PUBLIC', 'ANNOUNCEMENT'],
];

export async function seedSampleFaq(conn) {
  const [[organization]] = await conn.query('SELECT id FROM organizations ORDER BY id LIMIT 1');
  if (!organization) return 0;
  const [existing] = await conn.execute('SELECT DISTINCT content_type FROM knowledge_articles WHERE organization_id=?', [organization.id]);
  const types = new Set(existing.map(article => article.content_type));
  const [categories] = await conn.query('SELECT id, code FROM categories WHERE is_active = 1');
  const ids = new Map(categories.map(row => [row.code, row.id]));
  const rows = articles
    .filter(([code, , , , type]) => ids.has(code) && !types.has(type))
    .map(([code, ...article]) => [organization.id, ids.get(code), ...article]);
  if (!rows.length) return 0;

  const [result] = await conn.query(
    'INSERT INTO knowledge_articles (organization_id, category_id, title, body, visibility, content_type) VALUES ?',
    [rows],
  );
  return result.affectedRows;
}
