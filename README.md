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

## Nhóm lớp, cuộc họp và bài tập (`/lop/`)
- **Đăng nhập bằng Gmail.** Giáo viên tạo nhóm lớp và thêm học sinh bằng Gmail; học sinh chỉ thấy nhóm có mình.
- **Cuộc họp theo nhóm:** giáo viên bấm **Tạo cuộc họp** trong nhóm, học sinh của nhóm đó thấy nút **Tham gia**.
- **Bài tập:** giao bài kèm file và hạn nộp, học sinh nộp ngay trên web, giáo viên chấm điểm hoặc trả bài để sửa.
- **Chống chép bài:** học sinh chỉ đọc được bài nộp của chính mình. Quy tắc nằm trong database (`supabase/schema.sql`),
  không phải chỉ ẩn trên giao diện.

### Cài đặt Supabase (làm một lần)
1. **SQL Editor:** dán toàn bộ `supabase/schema.sql` rồi bấm Run.
2. **SQL Editor:** dán `supabase/cap-quyen-giao-vien.sql`, thay bằng Gmail của giáo viên rồi bấm Run.
3. **Google Cloud Console:** tạo OAuth Client loại *Web application*, Authorized redirect URI là
   `https://ghpeiitejdvjqmsicacb.supabase.co/auth/v1/callback`. Ở mục Audience chọn *External* và bấm *Publish app*.
4. **Supabase → Authentication → Sign In / Providers → Google:** bật lên, dán Client ID và Client Secret. Tắt *Email*.
5. **Supabase → Authentication → URL Configuration:** đặt Site URL và thêm Redirect URL
   `https://anhphan120.github.io/hoc-online/lop/`.

### Môi trường thử nghiệm trên máy
```
cd thu-nghiem
npm install
npm start      # mở http://localhost:5180/lop/ , tài khoản giả, không đụng dữ liệu thật
npm test       # kiểm thử quy tắc bảo mật
```
