# Meet Team – lớp học trực tuyến theo nhóm

Trang web quản lý nhóm lớp, họp trực tuyến có camera, giao bài, chấm bài và kiểm tra, chạy ngay trên trình duyệt.

**Dùng tại: https://meetteam.pages.dev/**

Mọi người dùng chung một link và đăng nhập bằng Gmail. Web tự hiện đúng phần của từng người.

| Vai trò | Làm được gì |
|---|---|
| **Quản trị viên** | Xem số liệu của web, cấp và thu hồi quyền giáo viên, đọc góp ý, gửi thông báo cho giáo viên |
| **Giáo viên** | Tạo nhóm lớp, thêm học sinh, mở cuộc họp, giao bài, chấm bài, cho làm bài kiểm tra |
| **Học sinh** | Thấy nhóm lớp có mình, tham gia cuộc họp, nộp bài, làm bài kiểm tra, xem điểm của mình |

## Hướng dẫn sử dụng

Nên dùng **Chrome** hoặc **Edge** trên máy tính.

### 1. Đăng nhập
1. Mở https://meetteam.pages.dev/
2. Bấm **Đăng nhập là học sinh** hoặc **Đăng nhập là giáo viên**, rồi chọn Gmail của bạn. Google có thể ghi "tiếp tục đến …supabase.co", đó là nơi lưu dữ liệu của web.
3. Muốn đổi tài khoản thì bấm **Thoát** ở góc dưới bên trái rồi đăng nhập lại.

### 2. Dành cho quản trị viên
Tài khoản quản trị có trang riêng gồm 6 mục và không có nhóm lớp. Muốn dạy học thì dùng một Gmail khác có quyền giáo viên. Đang dùng bản cũ thì chạy file `supabase/cap-nhat-quan-tri.sql` trong **SQL Editor** trước.

| Mục | Dùng để |
|---|---|
| **Tổng quan** | Xem việc cần xử lý, số giáo viên, học sinh đang dùng và số lớp đang học lúc này kèm biểu đồ chạy theo thời gian thực, tổng số người, nhóm lớp và dung lượng Supabase. Nút **Reset database** xóa đề kiểm tra (và bài tập về nhà nếu bạn chọn) của mọi giáo viên, giữ nguyên tài khoản, ảnh đại diện, nhóm lớp; cần chạy file `supabase/cap-nhat-reset.sql` trước. Đang dùng bản cũ thì chạy file `supabase/cap-nhat-bieu-do.sql` trước |
| **Giáo viên** | Duyệt yêu cầu, cấp và thu hồi quyền, xem số lớp, số học sinh và lần dùng gần nhất của từng giáo viên |
| **Góp ý** | Đọc ý kiến, đánh dấu **Đã xử lý** hoặc xóa |
| **Pro và ủng hộ** | Xem ai đã đăng ký Pro, đổi mã QR và số tài khoản nhận ủng hộ |
| **Doanh thu** | Tổng tiền gói Pro từng tháng. Chỉ hoạt động khi bạn bấm **Mở đăng ký Pro**. Web không nối ngân hàng, bạn tự ghi khoản đã nhận. Đang dùng bản cũ thì chạy file `supabase/cap-nhat-doanh-thu.sql` trước |
| **Thông báo** | Gửi một tin cho mọi giáo viên, chọn hiện trong bao lâu |

Quản trị viên chỉ thấy số lượng, trang này không có bài làm hay điểm của học sinh.

**Duyệt yêu cầu làm giáo viên** (đang dùng bản cũ thì chạy file `supabase/cap-nhat-ho-so-gv.sql` trong **SQL Editor** trước)
1. Khi có người đăng nhập là giáo viên lần đầu, mục **Giáo viên** ở cột trái hiện số yêu cầu đang chờ.
2. Bấm vào đó, xem họ tên, Gmail, số điện thoại, môn dạy và ảnh bằng cấp nếu có, rồi bấm **Duyệt** hoặc **Từ chối**. Người bị từ chối gửi lại được sau 24 giờ, số điện thoại và bằng cấp đã gửi bị xóa.
3. Cần xem bằng cấp mà người đó chưa gửi thì bấm **Yêu cầu bằng cấp**. Người đó sẽ thấy trang gửi ảnh, gửi xong thì yêu cầu hiện lại.
4. Gmail đã đăng ký là học sinh (đã nhập họ tên học sinh hoặc đã xin vào lớp) thì không đăng ký giáo viên được. Nếu giáo viên bấm nhầm, bạn vẫn cấp quyền được bằng cách nhập Gmail như bên dưới. Đang dùng bản cũ thì chạy thêm file `supabase/cap-nhat-hoc-sinh.sql`.
5. Muốn máy hiện thông báo khi có yêu cầu mới thì bấm **Bật thông báo trên máy này** và giữ trang này mở.

**Cấp quyền trước, không cần chờ yêu cầu:** cũng trong mục **Giáo viên**, nhập Gmail của giáo viên rồi bấm **Cấp quyền**.

**Thu hồi quyền:** cũng trong mục **Giáo viên**, bấm **Thu hồi quyền** cạnh tên giáo viên. Người này không vào được các nhóm đã tạo nữa, nhưng dữ liệu vẫn còn. Cấp lại quyền là dùng tiếp được.

**Bot Telegram báo dung lượng Supabase mỗi ngày** (không bắt buộc, không cần máy chạy liên tục)
1. Trên Telegram, mở **@BotFather**, gửi `/newbot` rồi đặt tên. BotFather trả về một mã bí mật, không gửi mã này cho ai.
2. Trong Supabase, vào **Integrations → Vault**, thêm mục tên `telegram_bot` và dán mã bí mật vào.
3. Vào **SQL Editor**, dán toàn bộ file `supabase/bot-telegram.sql` rồi bấm **Run**. Phần kết quả hiện một số kết nối.
4. Gửi số đó cho bot của bạn. Khoảng 2 phút sau bot trả lời là xong.

Bot gửi báo cáo dung lượng lúc 8 giờ sáng mỗi ngày, và cảnh báo khi dùng tới 70%, 85%, 95%. Hôm nào không thấy tin thì vào Supabase xem dự án có bị tạm dừng không.

**Trạm chuyển tiếp cho phòng họp** (không bắt buộc)

Một số mạng 4G, wifi trường hoặc công ty chặn các máy nối thẳng với nhau, nên học sinh dùng mạng đó không vào phòng họp được. Trạm của Cloudflare chuyển hình và tiếng giúp các em này. Cloudflare miễn phí 1.000 GB mỗi tháng, vượt thì tính 0,05 USD mỗi GB. Web tự ngắt trạm khi dùng tới **950 GB** trong 31 ngày gần nhất.
1. Vào **dash.cloudflare.com** → **Realtime** → **TURN Server**, tạo một khóa. Chép lại **ID** và **phần bí mật** (phần bí mật chỉ hiện một lần).
2. Bấm ảnh tài khoản → **My Profile** → **API Tokens** → **Create Token** → **Create Custom Token**. Chọn quyền **Account**, **Account Analytics**, **Read** rồi tạo. Token này chỉ xem được số liệu.
3. Trong Supabase, vào **Integrations → Vault**, thêm 4 mục:

| Tên mục | Dán gì vào |
|---|---|
| `cf_tai_khoan` | Mã tài khoản Cloudflare (Account ID, dãy 32 ký tự ngay sau `dash.cloudflare.com/` trên thanh địa chỉ) |
| `cf_so_lieu` | Token vừa tạo ở bước 2 |
| `tram_id` | ID của khóa ở bước 1 |
| `tram_khoa` | Phần bí mật của khóa ở bước 1 |

4. Vào **SQL Editor**, dán toàn bộ file `supabase/tram-chuyen-tiep.sql` rồi bấm **Run**. Đợi 5 phút rồi chạy lại, hiện **ĐÃ XONG** là trạm đang chạy. Nếu còn thiếu gì, dòng kết quả ghi rõ cần sửa mục nào.

Xem số GB đã dùng và đổi mức tự ngắt ở mục **Tổng quan**. Đặt mức 0 là tắt trạm. Không gửi các mã này cho ai.

**Bot Telegram nhận góp ý** (không bắt buộc, làm sau khi bot dung lượng đã kết nối)
1. Tạo thêm một bot bằng **@BotFather**, rồi mở bot đó và bấm **Start**.
2. Trong **Integrations → Vault**, thêm mục tên `telegram_gop_y` và dán mã bí mật của bot mới vào.
3. Vào **SQL Editor**, dán toàn bộ file `supabase/cap-nhat-gop-y.sql` rồi bấm **Run**. Bot nhắn một tin thử là xong.

Không có bot thì góp ý vẫn được lưu. Bạn xem ở mục **Góp ý**.

**Mã QR và tài khoản nhận ủng hộ**
1. Vào mục **Pro và ủng hộ**, bấm **Chọn ảnh QR** rồi dùng điện thoại quét thử.
2. Nhập **Ngân hàng**, **Tên tài khoản** và **Số tài khoản**, xem lại cho đúng rồi bấm **Lưu**.
3. Muốn gỡ thì bấm **Xóa mã QR**, xóa chữ trong các ô rồi **Lưu**. Danh sách Pro vẫn giữ nguyên.

**Gửi thông báo cho giáo viên:** vào mục **Thông báo**, viết nội dung, chọn thời gian hiện rồi bấm **Gửi cho giáo viên**. Mỗi lúc chỉ có một tin, tin mới thay tin cũ. Học sinh không thấy.

### 3. Dành cho giáo viên
**Xin quyền giáo viên (chỉ lần đầu)**
1. Bấm **Đăng nhập là giáo viên** rồi chọn Gmail của bạn.
2. Điền các thông tin dưới đây rồi bấm **Gửi đăng ký**.
3. Web báo **Đăng ký hoàn tất**, vui lòng chờ admin phê duyệt. Nếu đang mở trang, phần giáo viên tự hiện ra khi được duyệt.

| Thông tin | Bắt buộc | Mục đích |
|---|---|---|
| Gmail đã được Google xác minh | Có | Xác minh danh tính và liên hệ |
| Họ và tên thật | Có | Xác định người giảng dạy |
| Số điện thoại | Có | Liên hệ và xác minh thêm |
| Môn dạy | Có | Biết giáo viên dạy môn gì |
| Ảnh bằng cấp | Không bắt buộc, chỉ cần khi quản trị viên yêu cầu | Đảm bảo trình độ chuyên môn |

Giáo viên đã có quyền từ trước vẫn dùng bình thường và được nhắc bổ sung thông tin ở đầu trang.

**Tạo nhóm lớp và cho học sinh vào**
1. Bấm **+ Tạo nhóm**, đặt tên nhóm (ví dụ: Nhóm lớp 1). Mỗi nhóm có một **mã lớp học** 7 ký tự, hiện dưới tên nhóm.
2. Bấm **Sao chép** cạnh mã rồi gửi cho học sinh.
3. Khi có em xin vào, tab **Học sinh** hiện số yêu cầu. Xem tên và Gmail, rồi bấm **Đồng ý** hoặc **Từ chối**. Có nhiều em thì bấm **Đồng ý tất cả**.

Cũng có thể thêm thẳng, không cần mã: ở tab **Học sinh**, nhập Gmail của các em, mỗi dòng một người, rồi bấm **Thêm vào nhóm**.

**Tải bảng điểm ra Excel:** ở tab **Bài tập** hoặc **Kiểm tra**, bấm **Tải bảng điểm (Excel)**. File gồm trang **Tổng hợp** (mỗi em một dòng, mỗi bài một cột) và các trang chi tiết có ngày nộp, nhận xét. Nên tải về trước khi xóa bài cũ.

**Điểm được reset mỗi tháng**
- Ngày 1 mỗi tháng, web tự xóa các bài đã quá 30 ngày kể từ hạn nộp, lần nộp hoặc lần chấm cuối, gồm cả điểm, nhận xét, file nộp và đề. **Đã xóa thì không lấy lại được.**
- Trước đó 5 ngày, nhóm lớp hiện thông báo kèm tên các bài sắp xóa và nút tải bảng điểm. Mở web trễ thì bạn vẫn có đủ 3 ngày kể từ lúc thấy thông báo.
- Bài chưa chấm xong, bài kiểm tra chưa công bố điểm và đề chưa dùng thì không bị xóa. Tài khoản, nhóm lớp và danh sách học sinh luôn được giữ.
- Muốn dùng lại đề thì giữ file Word hoặc PDF gốc.

**Mở cuộc họp**
1. Mở nhóm lớp, vào tab **Cuộc họp**, đặt tên buổi học (không bắt buộc) rồi bấm **Tạo cuộc họp**.
2. Phòng họp được tạo và mở luôn trong tab đang dùng. Lần đầu, hãy cho phép dùng camera và micro khi trình duyệt hỏi.
3. Học sinh trong nhóm sẽ thấy nút **Tham gia**. Trong buổi học đừng rời trang này. Muốn xem bài tập thì mở thêm một tab khác.
4. Học xong bấm **Kết thúc**, rồi bấm **Về nhóm lớp**. Nếu lỡ đóng tab mà lớp vẫn báo đang họp, vào lại tab **Cuộc họp** và bấm **Đánh dấu kết thúc**.
5. Muốn biết ai đã học thì ở mục **Các buổi trước**, bấm **Học sinh tham gia** cạnh buổi đó. Danh sách ghi giờ vào, thời gian có mặt của từng em và những em vắng.

**Trong phòng họp**

Ai đang nói thì khung của người đó sáng viền xanh lá. Có tin nhắn mới thì máy kêu một tiếng ngắn.

Trong giờ học, em nào rời tab phòng họp quá 1 giây thì máy bạn kêu và hiện tên em đó. Em quay lại thì hiện đã đi bao lâu, tổng số lần xem ở tab **Người tham gia**. Báo này chỉ gửi cho máy bạn. Nếu bạn chia sẻ **Toàn màn hình** mà mở phòng họp ra thì cả lớp cũng nhìn thấy, nên hãy chia sẻ **Thẻ (Tab)**.

| Muốn làm | Cách làm |
|---|---|
| Chia sẻ màn hình kèm tiếng | Bấm **Chia sẻ màn hình**, chọn **Thẻ (Tab)** hoặc **Toàn màn hình**, bật **Chia sẻ âm thanh** |
| Tắt hoặc bật mic một người | Bấm **Tắt mic** hoặc **Bật mic** trên ô camera của người đó, hoặc trong tab **Người tham gia**. Khi bạn bật mic, máy em đó hiện thông báo và em tự tắt lại được |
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

**Cho lớp làm bài kiểm tra**
1. Vào tab **Kiểm tra**, bấm **+ Soạn đề**. Nhập tên bài, số phút, rồi thêm câu trắc nghiệm hoặc tự luận. Câu trắc nghiệm nhớ chọn chấm tròn ở đáp án đúng. Bấm **Lưu đề**. Có sẵn đề thì dùng **Tải đề từ file hoặc ảnh bằng AI**, xem phần dưới. Đề có nhiều phần hoặc có phần nghe thì xem **Chia phần và phần nghe**.
2. Tới giờ, mở cuộc họp, bấm nút vàng **Kiểm tra** ở thanh dưới, rồi bấm **Bắt đầu** ở đề cần dùng. Đề hiện ngay trên máy các em trong phòng.
3. Trong lúc làm, cột bên phải cho biết ai đã nộp và ai cần xem lại. Bấm **+ 5 phút** để thêm giờ cho cả lớp, hoặc **Thu bài ngay**. Hết giờ thì bài tự nộp.
4. Trong giờ kiểm tra chỉ bạn nhắn được để thông báo cho cả lớp. Em nào cần hỏi thì bật mic.
5. Thu bài xong, trắc nghiệm đã được chấm sẵn. Vào lại tab **Kiểm tra**, mở bài đó, bấm **Chấm** ở từng em để chấm tự luận, rồi bấm **Công bố điểm**. Trước lúc đó học sinh chưa thấy điểm.

**Soạn tay:** mỗi câu hỏi và mỗi đáp án có nút **Ảnh** và nút **Công thức**.
- **Ảnh**: chọn ảnh JPG hoặc PNG, hoặc chụp màn hình rồi bấm Ctrl+V vào ô câu hỏi, ô đáp án.
- **Công thức**: bấm nút để thêm phân số, căn, số mũ, hệ phương trình… rồi bấm **Chèn**. Trong ô sẽ thấy đoạn mã nằm giữa `\(` và `\)`, học sinh thì thấy công thức như ở dòng xem trước ngay bên dưới. Bấm vào công thức ở dòng xem trước để sửa.
- Câu tự luận chỉ gồm câu hỏi và ô để học sinh gõ câu trả lời. Bạn chấm điểm từng câu sau khi học sinh nộp bài.

**Tải đề từ file hoặc ảnh bằng AI:** trong trang soạn đề, bấm **Tải đề từ file hoặc ảnh bằng AI**, chọn file Word (.docx), PDF hoặc ảnh. Máy tự tách từng câu, bạn xem lại rồi bấm **Lưu đề**.
- Mỗi câu bắt đầu bằng **Câu 1**, **Câu 2**… (hoặc **1.**, **2.**…), các đáp án bắt đầu bằng **A.** **B.** **C.** **D.**
- Đề chia thành nhiều phần (I, II, Part 1, Exercise 1…): số câu chạy liền thì máy lấy cả đề, mỗi phần đếm lại từ 1 thì máy hỏi bạn muốn lấy phần nào. Mỗi bài kiểm tra tối đa 100 câu.
- Nếu máy tách thiếu câu, trang soạn đề báo file có khoảng bao nhiêu câu để bạn thêm phần còn thiếu.
- Đáp án đúng nhận ra được khi cuối đề có bảng đáp án (Đáp án, Answer key), hoặc khi file Word có gạch chân, tô màu, in đậm riêng đáp án đó. Câu tự luận có đáp án in đậm trong chỗ trống hay sau mũi tên → thì máy thay phần đó bằng chỗ trống, học sinh không thấy đáp án. Câu nào chưa rõ, máy để trống cho bạn chọn.
- Hình trong Word và PDF được đưa vào đúng câu. Hình vẽ bằng công cụ Shapes của Word thì máy chưa lấy được, câu đó sẽ có lời nhắc: lưu file thành PDF rồi tải lại.
- Tên phần, lời dẫn và bài đọc nằm trong khung riêng phía trên các câu dùng chung, không dính vào câu hỏi.
- Ảnh: chọn được nhiều ảnh một lần. Bảng có hình và số thứ tự ở từng ô thì mỗi ô thành một câu tự luận. Ảnh cần chụp thẳng và rõ; chữ đọc từ ảnh dễ sai dấu nên phải đọc lại từng câu.
- File Word cũ (.doc) thì mở bằng Word rồi lưu lại dạng .docx.

**Hẹn giờ mở đề**
- Trong trang soạn đề, chọn ngày giờ ở ô **Giờ mở đề**, đặt trước bao lâu cũng được, và nhập số phút làm bài. Học sinh thấy lịch ở tab **Kiểm tra**, không thấy đề.
- Bạn mở phòng họp trước giờ hẹn, tới giờ đề tự mở. Nếu bạn vào phòng sau giờ hẹn thì bấm **Bắt đầu**.
- Đề chưa mở thì sửa lại giờ được: mở đề, đổi giờ rồi bấm **Lưu đề**.

**Mã mở đề**
- Khi đề mở, tab **Kiểm tra** trong phòng họp hiện mã 6 số, chỉ bạn thấy và tự đổi mỗi 2 phút. Đọc mã cho học sinh để các em nhập rồi vào làm.
- Em đã vào làm mà lỡ tải lại trang thì không cần nhập mã nữa.
- Đang chia sẻ cả màn hình thì mã cũng hiện trên đó.

**Chia phần và phần nghe**
- Mỗi phần (Part 1, Part 2…) có một khung ghi tên phần, lời dẫn hoặc bài đọc. Đề tải từ file thì máy tạo sẵn khung. Tự soạn thì bấm **+ Phần mới**. Các khung cùng tên nằm chung một tab trên máy học sinh.
- Phần nghe: trong khung của phần đó, bấm **Tải âm thanh lên**, chọn file MP3, M4A, WAV, OGG hoặc AAC (tối đa 20 MB), rồi chọn **Mỗi học sinh được nghe** mấy lần. Câu hỏi của phần nghe luôn giữ đúng thứ tự trong đề, kể cả khi bạn bật trộn câu.
- Mỗi em tự bấm nghe trên máy mình và có số lượt riêng. Tải lại trang hay đổi sang máy khác thì số lượt vẫn tính tiếp.

**Giám sát khi kiểm tra** (bật hoặc tắt lúc soạn đề). Máy của học sinh tự phân tích camera và chỉ gửi cảnh báo cho bạn, không gửi hay lưu thêm hình nào. Bạn được báo khi một em:
- Rời tab làm bài hoặc bấm sang cửa sổ khác, kèm đã đi bao lâu. Em chưa quay lại thì số giây tăng dần. Chuyển giữa các phần trong đề không tính. Trình duyệt không cho biết em mở trang gì.
- Không có ai hoặc có nhiều người trước camera, quay mặt đi lâu, hay nhìn xuống, tắt camera, rời phòng họp.
- Có thể đang cầm điện thoại. Phần này chỉ bắt được khi điện thoại lọt vào khung hình và hay bỏ sót.
- Làm quá nhanh, làm liên tục nhiều câu trong thời gian ngắn, hoặc dán cả đoạn dài vào bài tự luận.

> Cảnh báo có thể sai: em nhìn xuống có khi đang nháp bài. Hãy hỏi lại học sinh trước khi kết luận. Máy không tự trừ điểm.

> Xóa nhóm, bài tập hoặc bài kiểm tra sẽ mất luôn bài làm và điểm, không khôi phục được.

### 4. Dành cho học sinh
**Vào lớp**
1. Bấm **Đăng nhập là học sinh**. Lần đầu, nhập họ tên thật của bạn. Tên chỉ nhập một lần và không tự đổi được.
2. Nhập **mã lớp học** giáo viên gửi rồi bấm **Xin vào lớp**.
3. Chờ giáo viên đồng ý, lớp sẽ tự hiện ở cột trái. Muốn vào thêm lớp khác thì bấm **+ Vào lớp**.
4. Khi có cuộc họp, bấm **Tham gia** ở tab **Cuộc họp** là vào phòng luôn. Lần đầu, hãy cho phép dùng camera và micro khi trình duyệt hỏi.
5. Trong giờ học, bấm **Tắt camera** hoặc **Bật camera** lúc nào cũng được. Tắt camera vẫn xem và nghe bài giảng bình thường.

**Nộp bài**
1. Vào tab **Bài tập**, bấm vào bài cần làm.
2. Viết bài vào ô **Bài làm** hoặc thêm file (tối đa 10 file; mỗi ảnh 10 MB, file khác 20 MB), rồi bấm **Nộp bài**. Ảnh chụp được tự nén cho nhẹ, chữ vẫn đọc rõ.
3. Bạn sửa và bấm **Nộp lại** được cho tới khi giáo viên chấm. Nộp sau hạn sẽ ghi "Nộp trễ".
4. Chấm xong, điểm và nhận xét hiện ngay trong bài đó. Chỉ bạn và giáo viên xem được bài của bạn.

**Làm bài kiểm tra**
1. Vào phòng họp như bình thường. Khi đề mở, camera tự bật và không tắt được cho tới khi nộp bài. Nếu trình duyệt chặn camera, đề bị che tới khi bạn cho phép và bấm **Bật camera**. Nhập mã 6 số giáo viên cấp rồi bấm **Làm bài**.
2. Đề có nhiều phần thì mỗi phần là một tab ở phía trên. Trả lời từng câu, bài tự lưu. Câu chưa chắc thì bấm **Xem lại sau**, ô số của câu đó có chấm cam.
3. Phần nghe: đeo tai nghe rồi bấm **Nghe**. Số lượt còn lại hiện ngay cạnh nút. Bấm **Tạm dừng** rồi **Nghe tiếp** không mất thêm lượt.
4. Làm xong, ở câu hoặc phần cuối bấm **Nộp bài**. Hết giờ mà chưa bấm thì bài tự nộp.
5. Lỡ mất mạng hoặc đóng trang thì vào lại tab **Kiểm tra**, bấm **Vào làm tiếp**. Câu đã trả lời vẫn còn, đồng hồ vẫn chạy.
6. Khi giáo viên công bố, điểm và đáp án hiện ở tab **Kiểm tra**.

Bài kiểm tra có thể có giám sát qua camera, khi đó trang ghi rõ trước lúc bạn bắt đầu. Xem [chính sách quyền riêng tư](https://meetteam.pages.dev/quyen-rieng-tu/).

**Đổi ảnh đại diện** (giáo viên cũng làm như vậy): bấm vào ảnh tròn cạnh tên bạn ở góc dưới bên trái, bấm **Chọn ảnh** rồi **Lưu**. Đổi lại lúc nào cũng được, trong phòng họp thì ảnh mới hiện ở lần vào sau.

**Đổi tên** (chỉ giáo viên): bấm vào tên của bạn ở góc dưới bên trái, nhập tên mới rồi bấm **Lưu**.

**Ủng hộ nhà phát triển** (chỉ giáo viên): bấm nút này ở cột trái để xem mã QR, bấm **Sao chép** để lấy số tài khoản, đăng ký hoặc hủy gói Pro. Hiện chưa thu tiền, đăng ký hay không thì các chức năng vẫn như nhau.

**Đóng góp ý kiến:** bấm nút ở góc dưới bên trái, viết ý kiến rồi bấm **Gửi**. Mỗi người gửi được 5 ý kiến một ngày.

**Độ nét camera** tự chỉnh theo mạng của từng người: mạng khỏe thì nét dần lên, mạng yếu thì giảm xuống để hình và tiếng không bị giật.

### 5. Khi gặp trục trặc

| Hiện tượng | Cách xử lý |
|---|---|
| Nghe lại tiếng của chính mình | Giáo viên đeo tai nghe hoặc vặn nhỏ loa. Khi chia sẻ cả màn hình kèm âm thanh, dùng Chrome hoặc Edge bản mới |
| Đăng nhập xong không thấy nhóm lớp | Nhập mã lớp học và chờ giáo viên đồng ý. Kiểm tra đúng Gmail đang hiện ở góc dưới bên trái |
| Nhập mã báo sai | Mã lớp học gồm **7 ký tự**. Mã 6 ký tự là mã phòng họp |
| Giáo viên lỡ bấm từ chối | Học sinh gửi lại được sau 24 giờ, hoặc giáo viên thêm thẳng bằng Gmail |
| Giáo viên không thấy nút **+ Tạo nhóm** | Yêu cầu chưa được duyệt. Nhờ quản trị viên xem mục **Giáo viên** |
| Không thấy nút **Tham gia** | Chờ khoảng 10 giây để trang tự cập nhật, hoặc tải lại trang |
| Không mở được camera hoặc micro | Bấm biểu tượng bên trái thanh địa chỉ, cho phép Camera và Micro, rồi tải lại trang |
| Học sinh không nghe tiếng video được chia sẻ | Giáo viên chia sẻ lại và nhớ bật **Chia sẻ âm thanh** |
| Phòng họp không có nút **Kiểm tra** | Mở phòng từ tab **Cuộc họp** của nhóm lớp, rồi soạn đề trước ở tab **Kiểm tra** |
| Báo **Mạng bạn đang dùng chặn kết nối** | Đổi mạng: đang dùng wifi thì chuyển sang 4G hoặc ngược lại, rồi bấm **Vào phòng**. Nhiều em bị thì quản trị viên nên cài trạm chuyển tiếp |
| Hình bị giật | Giảm số người trong phòng (phù hợp khoảng 10–15 học sinh) hoặc dùng mạng mạnh hơn |

## Bảo mật và quyền riêng tư
- Học sinh chỉ đọc được bài nộp, điểm và nhận xét **của chính mình**, nên không xem bài nhau để chép được.
- Đáp án của bài kiểm tra không gửi tới máy học sinh trước khi giáo viên công bố điểm.
- Quy tắc nằm trong cơ sở dữ liệu (`supabase/schema.sql`), không phải chỉ ẩn trên giao diện.
- Hình ảnh, âm thanh và tin nhắn trong phòng họp truyền giữa các máy, web không lưu lại. Khi phải đi qua trạm chuyển tiếp thì vẫn được mã hóa, trạm không xem được.
- Xem thêm: [Chính sách quyền riêng tư](https://meetteam.pages.dev/quyen-rieng-tu/).

## Công nghệ
HTML và JavaScript thuần, không cần bước build. Cloudflare Pages phục vụ nhánh `main`, link cũ trên GitHub Pages tự chuyển sang link mới.
Supabase lo đăng nhập, cơ sở dữ liệu và lưu file. Phòng họp dùng WebRTC qua PeerJS, phông nền và giám sát kiểm tra dùng MediaPipe, chạy ngay trên máy người dùng. Đọc đề PDF và ảnh dùng pdf.js và Tesseract.js, cũng chạy trên máy giáo viên. Công thức toán dùng KaTeX và MathLive.

| Thư mục | Nội dung |
|---|---|
| `index.html`, `lop/` | Trang nhóm lớp, cuộc họp, bài tập, kiểm tra và quản lý giáo viên |
| `phong/` | Phòng họp, làm bài kiểm tra và giám sát |
| `quyen-rieng-tu/` | Chính sách quyền riêng tư |
| `chu-tri/` | Chuyển link chủ trì cũ về trang chính |
| `supabase/` | Bảng, quy tắc bảo mật và lệnh đặt quản trị viên |
| `thu-nghiem/` | Môi trường thử nghiệm trên máy |

---

Được phát triển bởi **Anh Phan**
