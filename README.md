# Lớp học trực tuyến P2P

App học online chạy hoàn toàn trên trình duyệt, không cần máy chủ riêng.
Hình ảnh và âm thanh truyền trực tiếp giữa các máy (WebRTC). Thư viện PeerJS chỉ dùng
máy chủ "mai mối" miễn phí của PeerJS để các máy tìm thấy nhau lúc mới vào phòng.

## Tính năng
- **Chủ phòng:** chia sẻ màn hình kèm âm thanh web / video đang phát, bật/tắt mic và camera,
  tắt mic từng người (ngay trên ô camera hoặc tab “Người tham gia”) hoặc cả lớp, mời học viên ra,
  khóa chat, kết thúc buổi học.
- **Học viên:** chỉ xem bài giảng, chat và bật/tắt mic của mình.
  **Bắt buộc bật camera:** tắt camera thì màn hình bài giảng bị che và tắt tiếng.
- Mọi người nghe được nhau khi bật mic. Có khung chat (chủ phòng khóa được chat).
- **Ghi hình buổi học (chủ phòng):** bấm Ghi hình → chọn nơi lưu video → Bắt đầu ghi. Video có màn hình
  đang chia sẻ (hoặc camera cả lớp) kèm toàn bộ âm thanh. Học viên thấy nhãn “Đang ghi hình”.
- Học viên bắt buộc nhập họ tên; mở bằng link mời thì vào thẳng màn hình “Tham gia lớp học”.
- **Phông nền camera (chủ phòng và học viên):** mặc định chưa bật, mỗi người tự bật bằng nút “Phông nền”.
  Có thể chọn làm mờ, mờ nhẹ, nền màu có sẵn hoặc ảnh của bạn. Phần tách người khỏi nền (MediaPipe) chạy ngay trên máy, không gửi hình đi đâu.
- Bố cục: chưa share thì camera chia lưới; khi share thì màn hình share ở khung lớn bên trái,
  camera xếp cột dọc bên phải.

## Hai link
- **Người chủ trì:** https://anhphan120.github.io/hoc-online/chu-tri/ – chỉ có phần **Tạo lớp học**.
- **Người tham gia:** https://anhphan120.github.io/hoc-online/ – chỉ có phần **Vào lớp học**.

Hai link dùng chung một hệ thống: phòng tạo ở link chủ trì thì vào được bằng link người tham gia.

## Cách dùng
1. Mở trang bằng Chrome hoặc Edge trên máy tính.
2. Chủ phòng mở **link chủ trì**, nhập tên → **Tạo phòng**. Bấm **Link học viên** (link đã kèm mã phòng)
   hoặc biểu tượng sao chép cạnh mã phòng (chỉ chép mã) → gửi cho học viên.
3. Học viên mở **link người tham gia** (hoặc link học viên đã kèm mã), nhập tên và mã phòng → **Vào phòng** → cho phép camera.
4. Khi chia sẻ, chọn **Thẻ (Tab)** hoặc **Toàn màn hình** và bật **"Chia sẻ âm thanh"**.

Phòng phù hợp khoảng 10–15 học viên (giới hạn bởi tốc độ tải lên của chủ phòng).
