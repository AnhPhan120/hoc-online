# Học Online – lớp học trực tuyến theo nhóm

Trang web quản lý nhóm lớp, họp trực tuyến có camera, giao bài và chấm bài, chạy ngay trên trình duyệt.

**Dùng tại: https://anhphan120.github.io/hoc-online/**

Mọi người dùng chung một link và đăng nhập bằng Gmail. Web tự hiện đúng phần của từng người.

| Vai trò | Làm được gì |
|---|---|
| **Quản trị viên** | Cấp và thu hồi quyền giáo viên, và mọi việc của giáo viên |
| **Giáo viên** | Tạo nhóm lớp, thêm học sinh, mở cuộc họp, giao bài và chấm bài |
| **Học sinh** | Thấy nhóm lớp có mình, tham gia cuộc họp, nộp bài, xem điểm của mình |

## Cách dùng

### Quản trị viên
Bấm **Quản lý giáo viên**, nhập Gmail của giáo viên rồi bấm **Cấp quyền**. Nút **Thu hồi quyền** cũng ở đó:
người bị thu hồi không vào được các nhóm đã tạo nữa, nhưng dữ liệu vẫn còn.

### Giáo viên
1. Bấm **+ Tạo nhóm** để tạo nhóm lớp.
2. Vào tab **Học sinh**, nhập Gmail của từng em rồi bấm **Thêm vào nhóm**.
3. Vào tab **Cuộc họp**, bấm **Tạo cuộc họp**. Phòng họp mở ở tab mới, tạo phòng xong là học sinh trong nhóm thấy nút **Tham gia**.
4. Vào tab **Bài tập** để giao bài (kèm file và hạn nộp), xem bài nộp, chấm điểm hoặc trả bài cho học sinh sửa.

### Học sinh
1. Đăng nhập bằng đúng Gmail đã đưa cho giáo viên.
2. Mở nhóm lớp, bấm **Tham gia** khi có cuộc họp, rồi cho phép dùng camera và micro.
3. Vào tab **Bài tập** để làm và nộp bài. Mỗi file tối đa 20 MB, mỗi bài tối đa 10 file.

## Phòng họp
- **Camera:** học sinh bắt buộc bật. Tắt camera thì bài giảng bị che và tắt tiếng.
- **Micro:** ai cũng tự bật, tắt được. Giáo viên tắt được mic từng người hoặc cả lớp.
- **Chia sẻ màn hình:** giáo viên chia sẻ kèm âm thanh. Hãy chọn **Thẻ (Tab)** hoặc **Toàn màn hình** và bật **Chia sẻ âm thanh**.
- **Trò chuyện:** cả lớp nhắn tin được, giáo viên khóa được khi cần.
- **Ghi hình:** giáo viên chọn nơi lưu trên máy mình trước khi ghi. Học sinh thấy nhãn báo đang ghi.
- **Phông nền:** mặc định tắt, mỗi người tự bật. Có làm mờ, nền có sẵn hoặc ảnh riêng, xử lý ngay trên máy.

Nên dùng Chrome hoặc Edge trên máy tính. Một phòng phù hợp khoảng 10–15 học sinh, tùy tốc độ tải lên của máy giáo viên.

## Bảo mật và quyền riêng tư
- Học sinh chỉ đọc được bài nộp, điểm và nhận xét **của chính mình**, nên không xem bài nhau để chép được.
- Quy tắc nằm trong cơ sở dữ liệu (`supabase/schema.sql`), không phải chỉ ẩn trên giao diện.
- Hình ảnh, âm thanh và tin nhắn trong phòng họp truyền giữa các máy, web không lưu lại.
- Xem thêm: [Chính sách quyền riêng tư](https://anhphan120.github.io/hoc-online/quyen-rieng-tu/).

## Dành cho người phát triển

### Công nghệ
HTML và JavaScript thuần, không cần bước build. GitHub Pages phục vụ nhánh `main`.
Supabase lo đăng nhập, cơ sở dữ liệu và lưu file. Phòng họp dùng WebRTC qua PeerJS, phông nền dùng MediaPipe.

| Thư mục | Nội dung |
|---|---|
| `index.html`, `lop/` | Trang nhóm lớp, cuộc họp, bài tập và quản lý giáo viên |
| `phong/` | Phòng họp |
| `quyen-rieng-tu/` | Chính sách quyền riêng tư |
| `chu-tri/` | Chuyển link chủ trì cũ về trang chính |
| `supabase/` | Bảng, quy tắc bảo mật và lệnh đặt quản trị viên |
| `thu-nghiem/` | Môi trường thử nghiệm trên máy |

### Chạy thử trên máy
Cần Node.js. Dùng tài khoản và dữ liệu giả, không đụng tới dữ liệu thật.

```
cd thu-nghiem
npm install
npm start
```

Mở http://localhost:5180/ để dùng thử. Chạy `npm test` để kiểm tra các quy tắc bảo mật.

### Cài đặt cho một dự án Supabase mới
Thay `<mã-dự-án>` bằng mã dự án Supabase và `<địa-chỉ-web>` bằng địa chỉ trang web của bạn.

1. **Khóa công khai:** điền URL và khóa *publishable* của dự án vào `lop/config.js`.
2. **Tạo bảng:** trong SQL Editor, dán toàn bộ `supabase/schema.sql` rồi bấm **Run**. Chạy lại nhiều lần không mất dữ liệu.
3. **Đặt quản trị viên:** dán `supabase/quan-tri-vien.sql` vào SQL Editor, thay bằng Gmail thật ngay tại đó rồi bấm **Run**.
4. **Địa chỉ web:** ở Authentication → URL Configuration, đặt Site URL và thêm Redirect URL là `<địa-chỉ-web>`.
5. **Google Cloud → Google Auth Platform:**
   - Chọn đối tượng **External** và điền trang **Branding**, gồm link trang chủ và link chính sách quyền riêng tư.
   - Tạo Client loại **Web application**, Authorized redirect URI là `https://<mã-dự-án>.supabase.co/auth/v1/callback`.
   - Vào **Audience**, bấm **Publish app**. Nếu còn ở chế độ Testing thì chỉ người trong danh sách thử nghiệm đăng nhập được.
6. **Bật đăng nhập Google:** ở Authentication → Sign In / Providers → **Google**, dán Client ID và Client Secret rồi bấm **Save**. Nên tắt **Email**, vì web chỉ dùng Google.

> **Không đưa lên GitHub:** Client Secret của Google, khóa *secret* / *service_role*, mật khẩu cơ sở dữ liệu của Supabase và Gmail thật của quản trị viên.
