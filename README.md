# Học Online – lớp học trực tuyến theo nhóm

Trang web quản lý nhóm lớp, họp trực tuyến có camera, giao bài và chấm bài, chạy ngay trên trình duyệt.

**Dùng tại: https://anhphan120.github.io/hoc-online/**

Mọi người dùng chung một link và đăng nhập bằng Gmail. Web tự hiện đúng phần của từng người.

| Vai trò | Làm được gì |
|---|---|
| **Quản trị viên** | Cấp và thu hồi quyền giáo viên, và mọi việc của giáo viên |
| **Giáo viên** | Tạo nhóm lớp, thêm học sinh, mở cuộc họp, giao bài và chấm bài |
| **Học sinh** | Thấy nhóm lớp có mình, tham gia cuộc họp, nộp bài, xem điểm của mình |

## Hướng dẫn sử dụng

Nên dùng **Chrome** hoặc **Edge** trên máy tính.

### 1. Đăng nhập
1. Mở https://anhphan120.github.io/hoc-online/
2. Bấm **Đăng nhập bằng Google** và chọn Gmail của bạn. Google có thể ghi "tiếp tục đến …supabase.co", đó là nơi lưu dữ liệu của web.
3. Muốn đổi tài khoản thì bấm **Thoát** ở góc dưới bên trái rồi đăng nhập lại.

### 2. Dành cho quản trị viên
**Cấp quyền giáo viên**
1. Bấm **Quản lý giáo viên** ở cột trái.
2. Nhập Gmail của giáo viên, bấm **Cấp quyền**.
3. Nhờ giáo viên đăng nhập, hoặc tải lại trang nếu đang mở sẵn.

**Thu hồi quyền:** cũng trong bảng đó, bấm **Thu hồi quyền** cạnh tên giáo viên. Người này không vào được các nhóm đã tạo nữa, nhưng dữ liệu vẫn còn. Cấp lại quyền là dùng tiếp được.

### 3. Dành cho giáo viên
**Tạo nhóm lớp và thêm học sinh**
1. Bấm **+ Tạo nhóm**, đặt tên nhóm (ví dụ: Nhóm lớp 1).
2. Ở tab **Học sinh**, nhập Gmail của các em, mỗi dòng một người. Có thể dán cả danh sách.
3. Bấm **Thêm vào nhóm**. Em nào chưa vào web lần nào sẽ có dòng "Chưa đăng nhập lần nào".

**Mở cuộc họp**
1. Mở nhóm lớp, vào tab **Cuộc họp**, đặt tên buổi học (không bắt buộc) rồi bấm **Tạo cuộc họp**.
2. Phòng họp mở ở tab mới. Kiểm tra họ tên, bấm **Tạo phòng**, rồi cho phép dùng camera và micro.
3. Học sinh trong nhóm sẽ thấy nút **Tham gia**. Hãy giữ tab phòng họp mở trong suốt buổi học.
4. Học xong bấm **Kết thúc**. Nếu lỡ đóng tab, vào lại tab **Cuộc họp** và bấm **Đánh dấu kết thúc**.

**Trong phòng họp**

| Muốn làm | Cách làm |
|---|---|
| Chia sẻ màn hình kèm tiếng | Bấm **Chia sẻ màn hình**, chọn **Thẻ (Tab)** hoặc **Toàn màn hình**, bật **Chia sẻ âm thanh** |
| Tắt mic một người | Bấm nút mic trên ô camera của người đó, hoặc trong tab **Người tham gia** |
| Tắt mic tất cả | Bấm **Tắt mic cả lớp** |
| Mời một người ra | Vào tab **Người tham gia**, bấm nút mời ra cạnh tên |
| Không cho học sinh nhắn tin | Ở khung **Trò chuyện**, bấm **Khóa chat** |
| Ghi hình buổi học | Bấm **Ghi hình** → **Chọn nơi lưu…** → **Bắt đầu ghi**. Xong thì bấm **Dừng ghi** |
| Đổi phông nền camera | Bấm **Phông nền**, chọn làm mờ, nền có sẵn hoặc ảnh của bạn |

**Giao bài và chấm bài**
1. Vào tab **Bài tập**, bấm **+ Giao bài tập**.
2. Điền tên bài, nội dung, hạn nộp và thêm file đề nếu có, rồi bấm **Giao bài**.
3. Bấm vào bài tập để xem ai đã nộp, rồi bấm tên học sinh để mở bài làm.
4. Nhập điểm từ 0 đến 10 và nhận xét, bấm **Lưu điểm**. Nếu cần làm lại, ghi điều cần sửa vào ô **Nhận xét** rồi bấm **Trả bài để sửa lại**.

> Xóa nhóm hoặc xóa bài tập sẽ mất luôn bài nộp và điểm, không khôi phục được.

### 4. Dành cho học sinh
**Vào lớp**
1. Đăng nhập bằng **đúng Gmail đã đưa cho giáo viên**, nhóm lớp sẽ hiện ở cột trái.
2. Khi có cuộc họp, bấm **Tham gia** ở tab **Cuộc họp**.
3. Kiểm tra họ tên, bấm **Vào phòng**, rồi cho phép dùng camera và micro.
4. Giữ camera bật trong suốt buổi học. Nếu tắt, bài giảng bị che và tắt tiếng cho tới khi bạn bấm **Bật lại camera**.

**Nộp bài**
1. Vào tab **Bài tập**, bấm vào bài cần làm.
2. Viết bài vào ô **Bài làm** hoặc thêm file (tối đa 10 file, mỗi file 20 MB), rồi bấm **Nộp bài**.
3. Bạn sửa và bấm **Nộp lại** được cho tới khi giáo viên chấm. Nộp sau hạn sẽ ghi "Nộp trễ".
4. Chấm xong, điểm và nhận xét hiện ngay trong bài đó. Chỉ bạn và giáo viên xem được bài của bạn.

### 5. Khi gặp trục trặc

| Hiện tượng | Cách xử lý |
|---|---|
| Đăng nhập xong không thấy nhóm lớp | Gửi giáo viên đúng Gmail đang hiện ở góc dưới bên trái để được thêm vào nhóm |
| Giáo viên không thấy nút **+ Tạo nhóm** | Nhờ quản trị viên cấp quyền cho Gmail đó, rồi tải lại trang |
| Không thấy nút **Tham gia** | Chờ khoảng 10 giây để trang tự cập nhật, hoặc tải lại trang |
| Không mở được camera hoặc micro | Bấm biểu tượng bên trái thanh địa chỉ, cho phép Camera và Micro, rồi tải lại trang |
| Học sinh không nghe tiếng video được chia sẻ | Giáo viên chia sẻ lại và nhớ bật **Chia sẻ âm thanh** |
| Hình bị giật | Giảm số người trong phòng (phù hợp khoảng 10–15 học sinh) hoặc dùng mạng mạnh hơn |

## Bảo mật và quyền riêng tư
- Học sinh chỉ đọc được bài nộp, điểm và nhận xét **của chính mình**, nên không xem bài nhau để chép được.
- Quy tắc nằm trong cơ sở dữ liệu (`supabase/schema.sql`), không phải chỉ ẩn trên giao diện.
- Hình ảnh, âm thanh và tin nhắn trong phòng họp truyền giữa các máy, web không lưu lại.
- Xem thêm: [Chính sách quyền riêng tư](https://anhphan120.github.io/hoc-online/quyen-rieng-tu/).

## Công nghệ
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
