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

## Một link cho tất cả
**https://anhphan120.github.io/hoc-online/** – mọi người đăng nhập bằng Gmail, web tự hiện đúng phần của từng người:
- **Quản trị viên:** cấp và thu hồi quyền giáo viên (nút **Quản lý giáo viên**).
- **Giáo viên:** tạo nhóm lớp, thêm học sinh, mở cuộc họp, giao và chấm bài.
- **Học sinh:** thấy nhóm lớp của mình, bấm **Tham gia** cuộc họp, làm và nộp bài.

## Cách dùng phòng họp
1. Mở trang bằng Chrome hoặc Edge trên máy tính.
2. Giáo viên vào nhóm lớp → **Tạo cuộc họp** → **Tạo phòng**.
3. Học sinh trong nhóm bấm **Tham gia** → **Vào phòng** → cho phép camera.
4. Khi chia sẻ, chọn **Thẻ (Tab)** hoặc **Toàn màn hình** và bật **"Chia sẻ âm thanh"**.

Phòng phù hợp khoảng 10–15 học viên (giới hạn bởi tốc độ tải lên của chủ phòng).

## Nhóm lớp, cuộc họp và bài tập
- **Đăng nhập bằng Gmail.** Giáo viên tạo nhóm lớp và thêm học sinh bằng Gmail; học sinh chỉ thấy nhóm có mình.
- **Cuộc họp theo nhóm:** giáo viên bấm **Tạo cuộc họp** trong nhóm, học sinh của nhóm đó thấy nút **Tham gia**.
- **Bài tập:** giao bài kèm file và hạn nộp, học sinh nộp ngay trên web, giáo viên chấm điểm hoặc trả bài để sửa.
- **Chống chép bài:** học sinh chỉ đọc được bài nộp của chính mình. Quy tắc nằm trong database (`supabase/schema.sql`),
  không phải chỉ ẩn trên giao diện.

### Cài đặt Supabase (làm một lần)
1. **SQL Editor:** dán toàn bộ `supabase/schema.sql` rồi bấm Run.
2. **SQL Editor:** dán `supabase/quan-tri-vien.sql`, thay bằng Gmail của quản trị viên rồi bấm Run.
3. **Google Cloud Console:** tạo OAuth Client loại *Web application*, Authorized redirect URI là
   `https://ghpeiitejdvjqmsicacb.supabase.co/auth/v1/callback`. Ở mục Audience chọn *External* và bấm *Publish app*.
4. **Supabase → Authentication → Sign In / Providers → Google:** bật lên, dán Client ID và Client Secret. Tắt *Email*.
5. **Supabase → Authentication → URL Configuration:** đặt Site URL và thêm Redirect URL
   `https://anhphan120.github.io/hoc-online/`.

### Môi trường thử nghiệm trên máy
```
cd thu-nghiem
npm install
npm start      # mở http://localhost:5180/ , tài khoản giả, không đụng dữ liệu thật
npm test       # kiểm thử quy tắc bảo mật
```
