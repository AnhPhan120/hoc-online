// Kiểm thử quy tắc bảo mật trực tiếp trên database: đóng vai kẻ gian, bỏ qua giao diện web.
import { taoDb, voiQuyen, TAI_KHOAN } from './csdl.js';
const db = await taoDb();
const [qt, lan, minh, an, binh, chi] = TAI_KHOAN.map(u => u.id);
let dat = 0, hong = 0;
const check = (ok, t) => { ok ? dat++ : hong++; console.log((ok ? 'ĐẠT  ' : 'HỎNG ') + t); };
const q = (uid, sql, p) => voiQuyen(db, uid, tx => tx.query(sql, p)).then(r => r.rows);
const n = async (uid, sql, p) => (await voiQuyen(db, uid, tx => tx.query(sql, p))).affectedRows;
// "bị chặn" = báo lỗi, hoặc chạy được nhưng không tác động tới dòng nào
const chan = async (t, uid, sql, p) => {
  try { const r = await voiQuyen(db, uid, tx => tx.query(sql, p)); check(!r.affectedRows && !r.rows.length, t); }
  catch (e) { check(/permission denied|row-level security|không có quyền|không hợp lệ|đăng nhập/.test(e.message), t + '  [' + e.message.slice(0, 70) + ']'); }
};

for (const u of TAI_KHOAN) await q(u.id, 'select public.vao_he_thong()');
const vai = async uid => (await q(uid, 'select public.vao_he_thong() j'))[0].j.is_teacher;
check(await vai(lan) && !(await vai(an)), 'Cô Lan là giáo viên, An là học sinh');

// ---- Dữ liệu mẫu: Lớp 1 (An, Bình), Lớp 2 (Chi) của cô Lan ----
const [l1] = await q(lan, `insert into classes (name) values ('Nhóm lớp 1') returning *`);
const [l2] = await q(lan, `insert into classes (name) values ('Nhóm lớp 2') returning *`);
check(l1.teacher_name === 'Cô Lan', 'Tạo nhóm lớp, tự ghi tên giáo viên');
await q(lan, `insert into class_members (class_id,email) values ($1,'An.Nguyen@gmail.com'),($1,'binhtran@gmail.com'),($2,'chi.le@gmail.com')`, [l1.id, l2.id]);
const [bt] = await q(lan, `insert into assignments (class_id,title) values ($1,'Bài 1') returning *`, [l1.id]);
const [bt2] = await q(lan, `insert into assignments (class_id,title) values ($1,'Bài lớp 2') returning *`, [l2.id]);
await q(lan, `insert into meetings (class_id,code) values ($1,'ABC123')`, [l1.id]);

// ---- Theo nhóm lớp ----
check((await q(an, 'select name from classes')).map(r => r.name).join() === 'Nhóm lớp 1', 'An chỉ thấy Nhóm lớp 1');
check((await q(chi, 'select name from classes')).map(r => r.name).join() === 'Nhóm lớp 2', 'Chi chỉ thấy Nhóm lớp 2');
check((await q(binh, 'select 1 from classes')).length === 1, 'Gmail có/không có dấu chấm vẫn khớp (Bình)');
check((await q(an, 'select title from assignments')).map(r => r.title).join() === 'Bài 1', 'An chỉ thấy bài tập của lớp mình');
check((await q(an, 'select code from meetings')).length === 1 && !(await q(chi, 'select code from meetings')).length, 'Cuộc họp lớp 1: An thấy, Chi (lớp 2) không thấy');
check((await q(an, 'select email from class_members')).length === 1, 'Học sinh không xem được danh sách email cả lớp');
check((await q(minh, 'select 1 from classes')).length === 0, 'Giáo viên khác không thấy lớp của cô Lan');

// ---- Nộp bài ----
const nop = (uid, a, note) => q(uid, `insert into submissions (assignment_id,note,files) values ($1,$2,$3) returning *`,
  [a, note, JSON.stringify([{ name: 'bài.docx', path: `${a}/${uid}/x.docx` }])]);
const [sAn] = await nop(an, bt.id, 'Bài của An');
const [sBinh] = await nop(binh, bt.id, 'Bài của Bình');
check((await q(an, 'select note from submissions')).map(r => r.note).join() === 'Bài của An', 'An CHỈ thấy bài của An, không thấy bài của Bình');
check((await q(an, 'select 1 from submissions where id=$1', [sBinh.id])).length === 0, 'An biết mã bài của Bình cũng không mở được');
check((await q(lan, 'select 1 from submissions')).length === 2, 'Cô Lan thấy đủ 2 bài');
check((await q(minh, 'select 1 from submissions')).length === 0, 'Thầy Minh (không dạy lớp này) không thấy bài nào');
await chan('An sửa bài của Bình', an, `update submissions set note='x' where id=$1`, [sBinh.id]);
await chan('An nộp bài đứng tên Bình', an, `insert into submissions (assignment_id,student_id,note) values ($1,$2,'x')`, [bt.id, binh]);
await chan('Chi nộp vào bài của lớp khác', chi, `insert into submissions (assignment_id,note) values ($1,'x')`, [bt.id]);
await chan('An tự cho điểm lúc sửa bài', an, `update submissions set grade=10 where id=$1`, [sAn.id]);
await chan('An tự cho điểm qua hàm chấm bài', an, `select cham_bai($1,10,'',true)`, [sAn.id]);
await chan('An sửa giờ nộp', an, `update submissions set submitted_at='2020-01-01' where id=$1`, [sAn.id]);
await chan('An gắn file của Bình vào bài mình', an, `update submissions set files=$2 where id=$1`, [sAn.id, JSON.stringify([{ path: `${bt.id}/${binh}/x.docx` }])]);
await chan('An xóa bài đã nộp', an, `delete from submissions where id=$1`, [sAn.id]);
check(await n(an, `update submissions set note='Bài An sửa' where id=$1`, [sAn.id]) === 1, 'An sửa được bài của mình khi chưa chấm');

// ---- File ----
const them = (uid, b, name) => q(uid, `insert into storage.objects (bucket_id,name) values ($1,$2) returning name`, [b, name]);
await them(binh, 'bai-nop', `${bt.id}/${binh}/bai.docx`);
check((await q(binh, 'select 1 from storage.objects')).length === 1, 'Bình tải lên và thấy file của mình');
check((await q(an, 'select 1 from storage.objects')).length === 0, 'An KHÔNG thấy file bài làm của Bình');
check((await q(lan, 'select 1 from storage.objects')).length === 1, 'Cô Lan mở được file của Bình');
await chan('An tải file vào thư mục của Bình', an, `insert into storage.objects (bucket_id,name) values ('bai-nop',$1)`, [`${bt.id}/${binh}/gia.docx`]);
await chan('An xóa file của Bình', an, `delete from storage.objects where bucket_id='bai-nop'`);
await them(lan, 'de-bai', `${l1.id}/de.pdf`);
check((await q(an, `select 1 from storage.objects where bucket_id='de-bai'`)).length === 1 && !(await q(chi, `select 1 from storage.objects`)).length, 'File đề lớp 1: An xem được, Chi thì không');
await chan('An tải file vào kho đề bài', an, `insert into storage.objects (bucket_id,name) values ('de-bai',$1)`, [`${l1.id}/gia.pdf`]);

// ---- Chấm bài ----
await q(lan, `select cham_bai($1,8.5,'Tốt',true)`, [sAn.id]);
const [c] = await q(an, 'select grade,feedback from submissions');
check(Number(c.grade) === 8.5 && c.feedback === 'Tốt', 'Cô Lan chấm 8.5, An xem được điểm và nhận xét');
await chan('An sửa bài sau khi đã chấm', an, `update submissions set note='x' where id=$1`, [sAn.id]);
await chan('Thầy Minh chấm bài lớp cô Lan', minh, `select cham_bai($1,1,'',true)`, [sBinh.id]);
await q(lan, `select cham_bai($1,null,'Làm lại câu 2',false)`, [sAn.id]);
check(await n(an, `update submissions set note='Đã sửa' where id=$1`, [sAn.id]) === 1, 'Cô Lan trả bài về thì An sửa lại được');

// ---- Leo quyền ----
await chan('An tạo nhóm lớp', an, `insert into classes (name) values ('Lớp giả')`);
await chan('An tự thêm mình vào lớp 2', an, `insert into class_members (class_id,email) values ($1,'an.nguyen@gmail.com')`, [l2.id]);
await chan('An tự cấp quyền giáo viên', an, `insert into private.teachers (email_key) values ('annguyen@gmail.com')`);
await chan('An đọc danh sách giáo viên', an, `select * from private.teachers`);
for (const [ai, uid] of [['An', an], ['Cô Lan (giáo viên)', lan], ['Chưa đăng nhập', null]]) {
  await chan(ai + ' cấp quyền giáo viên', uid, `select cap_giao_vien('an.nguyen@gmail.com')`);
  await chan(ai + ' thu hồi quyền giáo viên', uid, `select thu_hoi_giao_vien('thay.minh@gmail.com')`);
  await chan(ai + ' xem danh sách giáo viên', uid, `select * from ds_giao_vien()`);
}
await chan('Cô Lan tự làm quản trị viên', lan, `insert into private.admins values ('colan@gmail.com')`);
await chan('An sửa tên lớp', an, `update classes set name='x'`);
await chan('An tạo cuộc họp giả', an, `insert into meetings (class_id,code) values ($1,'ZZZ999')`, [l1.id]);
await chan('An giao bài tập', an, `insert into assignments (class_id,title) values ($1,'x')`, [l1.id]);
await chan('Thầy Minh thêm học sinh vào lớp cô Lan', minh, `insert into class_members (class_id,email) values ($1,'x@gmail.com')`, [l1.id]);
check((await q(an, 'select full_name from profiles')).length === 1, 'Học sinh chỉ thấy hồ sơ của mình');
check((await q(lan, 'select 1 from profiles')).length === 4, 'Giáo viên thấy hồ sơ mình và 3 học sinh của mình');
for (const t of ['profiles', 'classes', 'class_members', 'meetings', 'assignments', 'submissions'])
  await chan('Chưa đăng nhập đọc bảng ' + t, null, `select * from ${t}`);
await chan('Chưa đăng nhập gọi hàm vao_he_thong', null, `select vao_he_thong()`);

// ---- Quản trị viên ----
check((await q(qt, 'select * from ds_giao_vien()')).length === 2, 'Quản trị viên thấy danh sách 2 giáo viên');
await q(qt, `select cap_giao_vien('Chi.Le@gmail.com')`);
check(await vai(chi), 'Quản trị viên cấp quyền thì Chi thành giáo viên');
await q(qt, `select thu_hoi_giao_vien('chile@gmail.com')`);
check(!await vai(chi), 'Quản trị viên thu hồi thì Chi hết quyền');
await q(qt, `select thu_hoi_giao_vien('co.lan@gmail.com')`);
check(!(await q(lan, 'select 1 from classes')).length && !(await q(lan, 'select 1 from submissions')).length, 'Bị thu hồi quyền thì cô Lan không còn xem được lớp và bài nộp');
await chan('Cô Lan xóa lớp sau khi bị thu hồi quyền', lan, 'delete from classes');
check((await q(an, 'select 1 from classes')).length === 1, 'Học sinh của lớp đó vẫn thấy lớp');
await q(qt, `select cap_giao_vien('co.lan@gmail.com')`);
check((await q(lan, 'select 1 from classes')).length === 2, 'Cấp lại quyền thì cô Lan có lại đủ lớp');
check((await q(qt, 'select 1 from submissions')).length === 0, 'Quản trị viên không xem bài nộp của lớp người khác');

// ---- Tài khoản không phải Google mạo danh email ----
const gia = '00000000-0000-4000-8000-0000000000ff';
await db.query(`insert into auth.users values ($1,'an.nguyen@gmail.com')`, [gia]);
await db.query(`insert into auth.identities values ($1,'email','{"email":"an.nguyen@gmail.com"}')`, [gia]);
check((await q(gia, 'select 1 from classes')).length === 0, 'Tài khoản tự khai email của An (không qua Google) không vào được lớp');
await chan('Tài khoản mạo danh đăng nhập hệ thống', gia, 'select vao_he_thong()');

// ---- Rời lớp, cuộc họp mới ----
await q(lan, `insert into meetings (class_id,code) values ($1,'DEF456')`, [l1.id]);
check((await q(an, 'select code from meetings where ended_at is null')).map(r => r.code).join() === 'DEF456', 'Mở cuộc họp mới thì cuộc họp cũ tự kết thúc');
await q(lan, `delete from class_members where class_id=$1 and email_key='annguyen@gmail.com'`, [l1.id]);
check((await q(an, 'select 1 from classes')).length === 0, 'Bị đưa khỏi lớp thì An không còn thấy lớp');
await chan('An nộp bài sau khi rời lớp', an, `update submissions set note='x' where id=$1`, [sAn.id]);

// ---- Xin làm giáo viên: chỉ quản trị viên duyệt được ----
const trangThai = async uid => (await q(uid, 'select public.vao_he_thong() j'))[0].j.yeu_cau_gv;
const loiCua = (uid, sql) => q(uid, sql).then(() => '', e => e.message);
await chan('Chưa đăng nhập xin làm giáo viên', null, 'select xin_lam_giao_vien()');
check(await trangThai(chi) === null, 'Chưa xin thì không có yêu cầu');
const hs = (uid, ...p) => q(uid, 'select gui_ho_so_gv($1,$2,$3,$4) r', p).then(r => r[0].r, e => 'LỖI ' + e.message), ANHB = 'data:image/jpeg;base64,/9j/4AAQ', hsTot = uid => hs(uid, 'Lê  Mai Chi', '+84 912.345.678', ['Toán', ' Toán ', 'Vật lý'], []);
check(/điền thông tin/.test(await loiCua(chi, 'select xin_lam_giao_vien()')) && await trangThai(chi) === null, 'Chưa có hồ sơ thì không gửi được yêu cầu');
let hsSai = []; for (const p of [['Chi', '0912345678', ['Toán'], []], ['', '0912345678', ['Toán'], []], ['Lê Chi 2', '0912345678', ['Toán'], []], ['Lê Chi', '', ['Toán'], []], ['Lê Chi', '091234567', ['Toán'], []], ['Lê Chi', '0112345678', ['Toán'], []], ['Lê Chi', '0912345678', [], []], ['Lê Chi', '0912345678', [' '], []], ['Lê Chi', '0912345678', null, null],
  ['Lê Chi', '0912345678', ['Toán'], ['https://vi-du.com/a.jpg']], ['Lê Chi', '0912345678', ['Toán'], [ANHB, ANHB, ANHB]], ['Lê Chi', '0912345678', ['Toán'], ['data:image/svg+xml;base64,PHN2Zz4=']], ['Lê Chi', '0912345678', ['Toán'], ['data:image/png;base64,' + 'A'.repeat(500000)]]]) { const r = await hs(chi, ...p); if (!r.startsWith('LỖI')) hsSai.push(p); }
check(!hsSai.length && await trangThai(chi) === null, 'Thiếu hoặc sai họ tên, số điện thoại, môn dạy, ảnh lạ: đều bị từ chối, không tạo yêu cầu', hsSai);
await chan('Chưa đăng nhập gửi hồ sơ', null, "select gui_ho_so_gv('Lê Chi','0912345678',array['Toán'],'{}')");
check(await hsTot(chi) === 'cho' && /đã gửi/.test(await hsTot(chi)), 'Hồ sơ đủ thì tạo yêu cầu, gửi 2 lần bị chặn');
const hsChi = (await q(qt, 'select * from qt_ho_so()')).find(x => x.email === 'chi.le@gmail.com'); check(hsChi.ho_ten === 'Lê Mai Chi' && hsChi.sdt === '0912345678' && hsChi.mon.length === 2 && hsChi.so_anh === 0 && hsChi.trang_thai === 'cho', 'Quản trị viên thấy hồ sơ, số điện thoại đã chuẩn hóa', hsChi);
for (const [t, u] of [['Chi', chi], ['Cô Lan', lan], ['Người chưa đăng nhập', null]]) for (const [v, s] of [['xem hồ sơ', 'select * from qt_ho_so()'], ['xem bằng cấp', "select qt_bang_cap('chi.le@gmail.com')"], ['xóa bằng cấp', "select qt_xoa_bang_cap('chi.le@gmail.com')"], ['yêu cầu bằng cấp', "select qt_xin_bang_cap('chi.le@gmail.com')"], ['đọc thẳng bảng hồ sơ', 'select * from private.ho_so_gv'], ['sửa thẳng hồ sơ', "update private.ho_so_gv set sdt='0'"]]) await chan(t + ' ' + v, u, s);
check((await q(chi, 'select ho_so_cua_toi() r'))[0].r.sdt === '0912345678' && (await q(lan, 'select ho_so_cua_toi() r'))[0].r === null, 'Mỗi người chỉ xem được hồ sơ của mình');
check(await trangThai(chi) === 'cho' && !(await vai(chi)), 'Chi xin làm giáo viên: chờ duyệt, chưa có quyền gì');
await chan('Chi đang chờ duyệt mà tạo nhóm lớp', chi, `insert into classes (name) values ('Lớp lậu')`);
await chan('Chi tự duyệt yêu cầu của mình', chi, `select tra_loi_yeu_cau('chi.le@gmail.com', true)`);
await chan('Chi xem danh sách yêu cầu', chi, 'select * from ds_yeu_cau_giao_vien()');
await chan('Cô Lan (giáo viên) duyệt yêu cầu', lan, `select tra_loi_yeu_cau('chi.le@gmail.com', true)`);
await chan('Cô Lan xem danh sách yêu cầu', lan, 'select * from ds_yeu_cau_giao_vien()');
await chan('Chi đọc thẳng bảng yêu cầu', chi, 'select * from private.teacher_requests');
await chan('Chi ghi thẳng bảng yêu cầu', chi, `insert into private.teacher_requests (email_key,email,full_name) values ('x@gmail.com','x@gmail.com','X')`);
const yc = await q(qt, 'select * from ds_yeu_cau_giao_vien()');
check(yc.length === 1 && yc[0].email === 'chi.le@gmail.com' && yc[0].full_name === 'Lê Mai Chi', 'Quản trị viên thấy đúng 1 yêu cầu, gửi 2 lần không bị trùng');
await q(qt, `select tra_loi_yeu_cau('chi.le@gmail.com', false)`);
check(await trangThai(chi) === 'tu_choi' && !(await vai(chi)), 'Bị từ chối: vẫn là học sinh');
check(/24 giờ/.test(await loiCua(chi, 'select xin_lam_giao_vien()')), 'Vừa bị từ chối thì chưa gửi lại được');
check(/không còn nữa/.test(await loiCua(qt, `select tra_loi_yeu_cau('chi.le@gmail.com', true)`)), 'Yêu cầu đã trả lời thì không duyệt lại được');
check((await db.query('select 1 from private.ho_so_gv')).rows.length === 0 && (await q(chi, 'select vao_he_thong() j'))[0].j.xin_lai_luc, 'Bị từ chối: số điện thoại và bằng cấp bị xóa, có báo giờ gửi lại');
check(/24 giờ/.test(await hsTot(chi)) && (await db.query('select 1 from private.ho_so_gv')).rows.length === 0, 'Chưa đủ 24 giờ: gửi hồ sơ cũng bị từ chối và không lưu');
await db.query(`update private.teacher_requests set decided_at = now() - interval '25 hours'`);
await hsTot(chi); await q(qt, "select qt_xin_bang_cap('chi.le@gmail.com')");
check(await trangThai(chi) === 'bo_sung' && !(await vai(chi)) && !(await q(qt, 'select * from ds_yeu_cau_giao_vien()')).length, 'Yêu cầu bổ sung bằng cấp: rời danh sách chờ');
check(/cần xem bằng cấp/.test(await hsTot(chi)), 'Đang cần bằng cấp mà không gửi ảnh: bị từ chối');
await hs(chi, 'Lê Mai Chi', '0912345678', ['Toán'], [ANHB]); check((await q(qt, "select qt_bang_cap('Chi.Le@gmail.com') r"))[0].r[0] === ANHB, 'Gửi ảnh xong: quản trị viên xem được bằng cấp');
check(await trangThai(chi) === 'cho', 'Sau 24 giờ thì gửi lại được');
await q(qt, `select tra_loi_yeu_cau('Chi.Le@gmail.com', true)`);
check(await vai(chi) && await trangThai(chi) === null, 'Được duyệt: Chi thành giáo viên');
check((await q(qt, 'select * from qt_ho_so()')).find(x => x.email === 'chi.le@gmail.com').xac_minh_luc && /đã gửi/.test(await hsTot(chi)), 'Duyệt khi có ảnh thì ghi đã xem bằng cấp; giáo viên không tự đổi hồ sơ');
await q(qt, "select qt_xoa_bang_cap('chi.le@gmail.com')"); check((await q(qt, 'select * from qt_ho_so()')).find(x => x.email === 'chi.le@gmail.com').so_anh === 0, 'Quản trị viên xóa được ảnh bằng cấp');
check(await hs(lan, 'Trần Thị Lan', '0987654321', ['Tiếng Anh'], []) === 'da_co' && await vai(lan) && await trangThai(lan) === null, 'Giáo viên cũ bổ sung hồ sơ: vẫn giữ quyền, không phải duyệt lại');
await db.query("insert into private.teacher_requests (email_key,email,full_name) values (private.email_key('binh.tran@gmail.com'),'binh.tran@gmail.com','Bình')");
check(/chưa gửi thông tin/.test(await loiCua(qt, "select tra_loi_yeu_cau('binh.tran@gmail.com', true)")) && !(await vai(binh)), 'Yêu cầu cũ chưa có hồ sơ: không duyệt được'); await db.query("delete from private.teacher_requests where email='binh.tran@gmail.com'");
check((await q(qt, 'select * from ds_yeu_cau_giao_vien()')).length === 0, 'Duyệt xong thì yêu cầu biến mất');
check((await q(lan, 'select xin_lam_giao_vien() r'))[0].r === 'da_co', 'Giáo viên bấm xin lần nữa thì không tạo yêu cầu');
await hs(an, 'Nguyễn Văn An', '0912345679', ['Toán'], []);
await q(qt, `select cap_giao_vien('annguyen@gmail.com')`);
check(await vai(an) && (await q(qt, 'select * from ds_yeu_cau_giao_vien()')).length === 0, 'Cấp quyền bằng cách nhập Gmail cũng đóng yêu cầu đang chờ');

// ---- Vào lớp bằng mã lớp học: giáo viên của lớp đồng ý mới được vào ----
await q(qt, `select thu_hoi_giao_vien('chi.le@gmail.com'), thu_hoi_giao_vien('an.nguyen@gmail.com')`);
const [lm] = await q(lan, `insert into classes (name) values ('Lớp có mã') returning *`);
const [lk] = await q(minh, `insert into classes (name) values ('Lớp thầy Minh') returning *`);
check(/^[A-HJKMNP-Z2-9]{7}$/.test(lm.code) && lm.code !== lk.code, 'Tạo lớp là có mã 7 ký tự, mỗi lớp một mã');
await chan('Cô Lan tự đặt mã lớp', lan, `insert into classes (name, code) values ('X', 'AAAAAAA')`);
await chan('Cô Lan sửa mã lớp', lan, `update classes set code = 'AAAAAAA' where id = $1`, [lm.id]);
const thayLop = async uid => (await q(uid, 'select 1 from classes where id = $1', [lm.id])).length === 1;
const choVao = async uid => (await q(uid, 'select * from yeu_cau_cua_toi()')).map(r => r.class_name + ':' + r.status).join();
await chan('Chưa đăng nhập xin vào lớp', null, 'select xin_vao_lop($1)', [lm.code]);
check(/Không có lớp nào/.test(await loiCua(chi, `select xin_vao_lop('ZZZZZZZ')`)), 'Mã sai thì báo không có lớp');
await q(chi, 'select xin_vao_lop($1)', [' ' + lm.code.toLowerCase() + ' ']);
await q(chi, 'select xin_vao_lop($1)', [lm.code]);
check(await choVao(chi) === 'Lớp có mã:cho' && !(await thayLop(chi)), 'Chi nhập mã (chữ thường cũng được): chờ duyệt, chưa thấy lớp');
await chan('Chi tự đồng ý cho mình vào lớp', chi, `select tra_loi_vao_lop($1, 'chi.le@gmail.com', true)`, [lm.id]);
await chan('Chi tự thêm mình vào lớp', chi, `insert into class_members (class_id, email) values ($1, 'chi.le@gmail.com')`, [lm.id]);
await chan('Thầy Minh đồng ý hộ lớp của cô Lan', minh, `select tra_loi_vao_lop($1, 'chi.le@gmail.com', true)`, [lm.id]);
await chan('Thầy Minh xem yêu cầu vào lớp cô Lan', minh, 'select * from ds_xin_vao_lop()');
await chan('Chi xem danh sách xin vào lớp', chi, 'select * from ds_xin_vao_lop()');
await chan('Bình xem yêu cầu của Chi', binh, 'select * from yeu_cau_cua_toi()');
await chan('Chi đọc thẳng bảng xin vào lớp', chi, 'select * from private.join_requests');
const xin = await q(lan, 'select * from ds_xin_vao_lop()');
check(xin.length === 1 && xin[0].class_id === lm.id && xin[0].email === 'chi.le@gmail.com' && xin[0].full_name === 'Lê Mai Chi', 'Cô Lan thấy đúng 1 yêu cầu');
await q(lan, `select tra_loi_vao_lop($1, 'chi.le@gmail.com', false)`, [lm.id]);
check(await choVao(chi) === 'Lớp có mã:tu_choi' && !(await thayLop(chi)), 'Bị từ chối: vẫn không thấy lớp');
check(/24 giờ/.test(await q(chi, 'select xin_vao_lop($1)', [lm.code]).then(() => '', e => e.message)), 'Vừa bị từ chối thì chưa xin lại được');
await db.query(`update private.join_requests set decided_at = now() - interval '25 hours'`);
await q(chi, 'select xin_vao_lop($1)', [lm.code]);
await q(lan, `select tra_loi_vao_lop($1, 'Chi.Le@gmail.com', true)`, [lm.id]);
check(await thayLop(chi) && await choVao(chi) === '', 'Cô Lan đồng ý: Chi vào được lớp, yêu cầu đóng lại');
check((await q(chi, 'select xin_vao_lop($1) j', [lm.code]))[0].j.trang_thai === 'da_vao', 'Đã ở trong lớp mà nhập lại mã thì không tạo yêu cầu');
await q(an, 'select xin_vao_lop($1)', [lm.code]);
await q(lan, `insert into class_members (class_id, email) values ($1, 'annguyen@gmail.com')`, [lm.id]);
await q(lan, `delete from class_members where class_id = $1`, [lm.id]);
check(!(await thayLop(an)) && (await q(lan, 'select * from ds_xin_vao_lop()')).length === 0, 'Thêm bằng Gmail cũng đóng yêu cầu; đưa ra khỏi lớp thì yêu cầu cũ không hiện lại');
check(/lớp của bạn/.test(await q(lan, 'select xin_vao_lop($1)', [lm.code]).then(() => '', e => e.message)), 'Giáo viên không xin vào lớp của chính mình');
await q(an, 'select xin_vao_lop($1)', [lm.code]);
await q(qt, `select thu_hoi_giao_vien('co.lan@gmail.com')`);
await chan('Cô Lan bị thu hồi quyền: xem yêu cầu vào lớp', lan, 'select * from ds_xin_vao_lop()');
await chan('Cô Lan bị thu hồi quyền: cho học sinh vào lớp', lan, `select tra_loi_vao_lop($1, 'an.nguyen@gmail.com', true)`, [lm.id]);

// ---- Họ tên học sinh: chỉ nhập một lần ----
const toi = async uid => (await q(uid, 'select public.vao_he_thong() j'))[0].j;
const datTen = (uid, t) => q(uid, 'select dat_ten($1) t', [t]).then(r => r[0].t, e => 'LỖI ' + e.message);
await chan('Chưa đăng nhập đặt tên', null, `select dat_ten('Ai Đó')`);
await chan('Tài khoản mạo danh đặt tên', gia, `select dat_ten('Ai Đó')`);
check((await toi(binh)).da_dat_ten === false && (await toi(binh)).full_name === 'Trần Thị Bình', 'Chưa nhập tên: tạm dùng tên Google');
let sai = 0;
for (const t of ['', ' ', 'A', '12345', '...', '\u200b\u200b\u200b', 'x'.repeat(51), null]) sai += /^LỖI Họ tên cần/.test(await datTen(binh, t));
check(sai === 8, 'Tên trống, quá ngắn, quá dài, không có chữ cái, toàn ký tự ẩn: đều bị từ chối');
check(await datTen(binh, '  Trần \t Thị\u00a0Bình\u202e  B ') === 'Trần Thị Bình B', 'Tên được gộp khoảng trắng và bỏ ký tự ẩn');
check((await toi(binh)).full_name === 'Trần Thị Bình B' && (await toi(binh)).da_dat_ten === true, 'Đăng nhập lại: giữ tên đã nhập, không lấy lại tên Google');
check(/đã nhập họ tên rồi/.test(await datTen(binh, 'Tên Khác')) && (await toi(binh)).full_name === 'Trần Thị Bình B', 'Không đổi được tên lần thứ hai');
await chan('Bình sửa thẳng tên trong bảng', binh, `update profiles set full_name = 'Tên Khác', name_set = false where id = $1`, [binh]);
check(/đã nhập họ tên rồi/.test(await datTen(chi, 'Tên Khác')), 'Tên đã khai trong hồ sơ giáo viên: hết quyền giáo viên cũng không tự đổi được'); await db.query('update public.profiles set name_set = false where id=$1', [chi]);
check(await datTen(chi, 'Ý Ê') === 'Ý Ê' && (await toi(minh)).da_dat_ten === false, 'Tên chỉ có chữ có dấu vẫn hợp lệ; đặt tên không ảnh hưởng người khác');
const lopMinh = (await q(minh, `insert into classes (name) values ('Lớp đổi tên') returning id`))[0].id, tenGV = async () => (await db.query('select teacher_name t from classes where id = $1', [lopMinh])).rows[0].t;
check(await datTen(minh, 'Thầy Minh Toán') === 'Thầy Minh Toán' && await datTen(minh, 'Thầy Minh') === 'Thầy Minh' && await datTen(minh, 'Thầy  Minh Lý') === 'Thầy Minh Lý' && (await toi(minh)).full_name === 'Thầy Minh Lý' && await tenGV() === 'Thầy Minh Lý', 'Giáo viên đổi tên nhiều lần, tên trong nhóm lớp đổi theo');
check(/^LỖI Họ tên cần/.test(await datTen(minh, '12')) && (await db.query(`select count(*)::int n from classes where teacher_name = 'Thầy Minh Lý' and teacher_id <> $1`, [minh])).rows[0].n === 0, 'Giáo viên đặt tên sai bị từ chối, nhóm của người khác không đổi');
await datTen(minh, 'Thầy Minh'); await db.query('delete from classes where id = $1', [lopMinh]);

// ---- Đóng góp ý kiến ----
const gopY = (uid, t) => q(uid, 'select gui_gop_y($1)', [t]).then(() => 'ok', e => 'LỖI ' + e.message);
await chan('Chưa đăng nhập gửi góp ý', null, `select gui_gop_y('Xin chào mọi người')`); await chan('Tài khoản mạo danh gửi góp ý', gia, `select gui_gop_y('Xin chào mọi người')`);
check(await gopY(an, '  Em muốn\u202e xem lại đề\n\n\n\n ạ  ') === 'ok' && await gopY(minh, 'Thêm chế độ sáng') === 'ok', 'Học sinh và giáo viên gửi được góp ý');
check(/5 đến 1500/.test(await gopY(an, ' ab ')) && /5 đến 1500/.test(await gopY(an, 'x'.repeat(1501))) && /5 đến 1500/.test(await gopY(an, null)), 'Góp ý trống, quá ngắn, quá dài: bị từ chối');
for (let i = 0; i < 4; i++) await gopY(an, 'Ý kiến số ' + i); check(/đã gửi 5 ý kiến/.test(await gopY(an, 'Ý kiến thứ sáu')) && await gopY(binh, 'Bình góp ý') === 'ok', 'Mỗi người tối đa 5 ý kiến một ngày, không ảnh hưởng người khác');
for (const [t, u] of [['Học sinh', an], ['Giáo viên', minh], ['Người chưa đăng nhập', null]]) { await chan(t + ' xem góp ý', u, 'select * from ds_gop_y()'); await chan(t + ' đọc thẳng bảng góp ý', u, 'select * from private.gop_y'); await chan(t + ' xóa góp ý', u, 'select xoa_gop_y(1)'); }
const gy = await q(qt, 'select * from ds_gop_y()'); check(gy.length === 7 && gy.at(-1).noi_dung === 'Em muốn xem lại đề\n\n ạ' && gy.at(-1).vai === 'Học sinh' && gy.at(-2).vai === 'Giáo viên', 'Quản trị viên đọc được, chữ đã bỏ ký tự ẩn', gy.at(-1));
await q(qt, 'select xoa_gop_y($1)', [gy[0].id]); check((await q(qt, 'select * from ds_gop_y()')).length === 6, 'Quản trị viên xóa được góp ý');

// ---- Gói Pro và ủng hộ bằng mã QR ----
const QR = 'data:image/png;base64,iVBORw0KGgo=', kq1 = (uid, s, p) => q(uid, s, p).then(() => 'ok', e => 'LỖI ' + e.message), maQR = async uid => (await q(uid, 'select ma_qr() as r'))[0].r, goi = async uid => (await q(uid, 'select goi_cua_toi() as r'))[0].r;
for (const [t, u] of [['Học sinh', an], ['Giáo viên', minh], ['Tài khoản mạo danh', gia], ['Người chưa đăng nhập', null]]) {
  await chan(t + ' đổi mã QR', u, `select dat_ma_qr('${QR}', 'Tài khoản của kẻ xấu')`); await chan(t + ' xem danh sách Pro', u, 'select * from ds_pro()'); await chan(t + ' đọc thẳng bảng mã QR', u, 'select * from private.ung_ho');
  await chan(t + ' sửa thẳng bảng mã QR', u, `update private.ung_ho set qr = '${QR}'`); await chan(t + ' đọc thẳng bảng đăng ký Pro', u, 'select * from private.dang_ky_pro');
  if (u !== minh) { await chan(t + ' đăng ký Pro', u, 'select dang_ky_pro(true)'); await chan(t + ' xem mã QR', u, 'select ma_qr()'); }
}
check((await goi(minh)).ung_ho === false && (await goi(minh)).pro === null && (await maQR(minh)).qr === null, 'Chưa có mã QR và chưa đăng ký: trả về trống');
check(await kq1(qt, 'select dat_ma_qr($1, $2)', [QR, '  Ngân hàng\u202e  A\n Nguyễn B ']) === 'ok' && (await goi(minh)).ung_ho && (await maQR(minh)).qr === QR && (await maQR(minh)).ghi_chu === 'Ngân hàng A Nguyễn B', 'Quản trị viên tải mã QR, giáo viên thấy ngay, chữ đã bỏ ký tự ẩn', await maQR(minh));
let qrSai = 0; for (const a of ['https://vi-du.com/qr.png', 'javascript:alert(1)', 'data:image/svg+xml;base64,PHN2Zz4=', QR + '" onerror="x', 'data:image/png;base64,' + 'A'.repeat(300000)]) qrSai += /^LỖI Ảnh không hợp lệ/.test(await kq1(qt, 'select dat_ma_qr($1, null)', [a]));
check(qrSai === 5 && /120 ký tự/.test(await kq1(qt, 'select dat_ma_qr($1, $2)', [QR, 'x'.repeat(121)])) && (await maQR(minh)).qr === QR, 'Mã QR là link ngoài, mã độc, SVG, quá lớn, ghi chú quá dài: bị từ chối, mã cũ giữ nguyên');
await q(qt, `select cap_giao_vien('co.lan@gmail.com')`); await q(minh, 'select dang_ky_pro(true)'); const luc1 = (await goi(minh)).pro; await q(minh, 'select dang_ky_pro(true)'); await q(lan, 'select dang_ky_pro(true)'); let pro = await q(qt, 'select * from ds_pro()');
check(luc1 && (await goi(minh)).pro === luc1 && pro.length === 2 && pro.some(p => p.email === 'thay.minh@gmail.com' && p.ten === 'Thầy Minh'), 'Giáo viên đăng ký Pro: bấm nhiều lần vẫn một dòng, quản trị viên thấy tên và Gmail', pro);
await q(minh, 'select dang_ky_pro(false)'); pro = await q(qt, 'select * from ds_pro()'); check(pro.length === 1 && pro[0].email === 'co.lan@gmail.com' && (await goi(minh)).pro === null, 'Hủy Pro chỉ hủy của mình'); check(/đăng ký hoặc hủy/.test(await kq1(minh, 'select dang_ky_pro(null)')), 'Đăng ký Pro thiếu lựa chọn: bị từ chối');
await q(qt, `select dat_ma_qr('', '')`); check(!(await goi(minh)).ung_ho && (await maQR(minh)).qr === null && (await q(qt, 'select * from ds_pro()')).length === 1, 'Xóa mã QR: phần ủng hộ tắt, danh sách Pro vẫn còn'); await q(qt, `select thu_hoi_giao_vien('co.lan@gmail.com')`);

// ---- Ảnh đại diện ----
const ANH = 'data:image/jpeg;base64,/9j/4AAQSkZJRg==';
const datAnh = (uid, a) => q(uid, 'select dat_anh($1)', [a]).then(() => 'ok', e => 'LỖI ' + e.message);
await chan('Chưa đăng nhập đổi ảnh', null, `select dat_anh('${ANH}')`);
await chan('Tài khoản mạo danh đổi ảnh', gia, `select dat_anh('${ANH}')`);
check((await toi(an)).anh === null && await datAnh(an, ANH) === 'ok' && (await toi(an)).anh === ANH, 'An đổi được ảnh của mình');
let anhSai = 0;
for (const a of ['https://vi-du.com/a.jpg', 'javascript:alert(1)', 'data:image/svg+xml;base64,PHN2Zz4=', 'data:text/html;base64,PGI+', ANH + '") ; x', ANH + '\nx', 'data:image/png;base64,' + 'A'.repeat(48000)])
  anhSai += /^LỖI Ảnh không hợp lệ/.test(await datAnh(an, a));
check(anhSai === 7 && (await toi(an)).anh === ANH, 'Link ngoài, mã độc, SVG, ảnh quá lớn: đều bị từ chối, ảnh cũ giữ nguyên');
await chan('Bình sửa thẳng ảnh của An', binh, `update profiles set avatar = null where id = $1`, [an]);
await chan('Bình xem ảnh của An', binh, 'select avatar from profiles where id = $1', [an]);
await chan('Giáo viên không dạy An xem ảnh của An', minh, 'select avatar from profiles where id = $1', [an]);
check((await toi(binh)).anh === null, 'Đổi ảnh không ảnh hưởng người khác');
check(await datAnh(an, '') === 'ok' && (await toi(an)).anh === null, 'Xóa được ảnh');

// ---- Bài kiểm tra ----
for (const u of TAI_KHOAN.filter(u => u.gv)) await db.query('insert into private.teachers (email_key, email) values (private.email_key($1), $1) on conflict do nothing', [u.email]);   // các phần trên đã thử thu hồi quyền
const loi = async (uid, sql, p) => { try { await q(uid, sql, p); return 'ok'; } catch (e) { return 'LỖI ' + e.message; } };
const DE = [{ id: 'cau1', loai: 'tn', hoi: '1+1=?', da: ['Một', 'Hai', 'Ba', 'Bốn'], dung: 1, diem: 2 }, { id: 'cau2', loai: 'tn', hoi: '2+2=?', da: ['Bốn', 'Năm'], dung: 0, diem: 3 },
  { id: 'cau3', loai: 'tl', hoi: 'Vì sao?', diem: 5 }];
const taoDe = (uid, lop, de = DE) => q(uid, `insert into exams (class_id,title,minutes,questions) values ($1,'Kiểm tra 1',15,$2) returning id`, [lop, JSON.stringify(de)]).then(r => r[0].id);
const [lopKT] = await q(lan, `insert into classes (name) values ('Lớp kiểm tra') returning *`);
await q(lan, `insert into class_members (class_id,email) values ($1,'an.nguyen@gmail.com'),($1,'binh.tran@gmail.com')`, [lopKT.id]);
const ex = await taoDe(lan, lopKT.id);
check(!!ex, 'Giáo viên soạn được đề');
let deSai = 0;
for (const c of [[], [{ ...DE[0], dung: 4 }], [{ ...DE[0], da: ['Một'] }], [DE[0], DE[0]], [{ ...DE[0], diem: -1 }], [{ ...DE[0], hoi: ' ' }], [{ ...DE[0], da: ['A', ''] }], [{ ...DE[2], id: '<b>x' }]])
  deSai += /^LỖI (Đề|Câu|Điểm)/.test(await loi(lan, `insert into exams (class_id,title,questions) values ($1,'x',$2)`, [lopKT.id, JSON.stringify(c)]));
check(deSai === 8, 'Đề thiếu đáp án, trùng câu, điểm âm, câu trống: đều bị từ chối');
await chan('Học sinh tự tạo đề', an, `insert into exams (class_id,title,questions) values ($1,'x',$2)`, [lopKT.id, JSON.stringify(DE)]);
await chan('Giáo viên khác tạo đề vào lớp của cô Lan', minh, `insert into exams (class_id,title,questions) values ($1,'x',$2)`, [lopKT.id, JSON.stringify(DE)]);
await chan('Giáo viên tự ghi giờ bắt đầu qua API', lan, `update exams set started_at = now() where id = $1`, [ex]);
for (const [t, u] of [['Học sinh', an], ['Giáo viên khác', minh], ['Người chưa đăng nhập', null]]) await chan(t + ' đọc bảng đề (có đáp án)', u, 'select questions from exams');
for (const [t, u] of [['Học sinh', an], ['Giáo viên (phải qua hàm)', lan], ['Người chưa đăng nhập', null]]) await chan(t + ' đọc thẳng bảng bài làm', u, 'select * from exam_attempts');
check(/không dành cho bạn/.test(await loi(an, 'select kt_vao($1)', [ex])) && !(await q(an, 'select * from kt_cua_toi($1)', [lopKT.id])).length, 'Đề chưa bắt đầu: học sinh không thấy, không vào được');
check(/không có quyền/.test(await loi(an, 'select kt_bat_dau($1)', [ex])) && /không có quyền/.test(await loi(minh, 'select kt_bat_dau($1)', [ex])), 'Học sinh, giáo viên khác không bắt đầu được bài');
await q(lan, 'select kt_bat_dau($1)', [ex]);
const ex2 = await taoDe(lan, lopKT.id);
check(/chưa thu/.test(await loi(lan, 'select kt_bat_dau($1)', [ex2])), 'Đang kiểm tra thì không mở thêm bài thứ hai');
check(await n(lan, `update exams set title='Đổi' where id=$1`, [ex]) === 0, 'Đã bắt đầu thì không sửa đề được nữa');
const maCua = async e => (await q(lan, 'select kt_ma($1) j', [e]))[0].j.ma, nhapMa = async (uid, e, m) => (await q(uid, 'select kt_mo_de($1,$2) j', [e, m]))[0].j;
check(/mã mở đề/.test(await loi(an, 'select kt_vao($1)', [ex])), 'Chưa nhập mã thì không lấy được đề');
const vao = async (uid, e = ex) => { if (!(await nhapMa(uid, e, await maCua(e))).ok) throw new Error('mã sai'); return (await q(uid, 'select kt_vao($1) j', [e]))[0].j; };
const vAn = await vao(an), chuoi = JSON.stringify(vAn);
check(vAn.cau.length === 3 && !/dung/.test(chuoi) && vAn.cau.every(c => c.tra_loi === null), 'Đề gửi cho học sinh KHÔNG có đáp án đúng');
check(JSON.stringify((await vao(an)).cau) === JSON.stringify(vAn.cau), 'Vào lại: giữ nguyên thứ tự câu và đáp án');
check(/không dành cho bạn/.test(await loi(chi, 'select kt_vao($1)', [ex])) && /không dành cho bạn/.test(await loi(minh, 'select kt_vao($1)', [ex])), 'Người ngoài lớp không lấy được đề');
await chan('Chưa đăng nhập mà lấy đề', null, 'select kt_vao($1)', [ex]);
const chon = (v, id, chu) => String(v.cau.find(c => c.id === id).da.indexOf(chu));
const luu = (uid, cau, v, e = ex) => loi(uid, 'select kt_luu($1,$2,$3)', [e, cau, v]);
check(await luu(an, 'cau1', chon(vAn, 'cau1', 'Hai')) === 'ok' && await luu(an, 'cau2', chon(vAn, 'cau2', 'Năm')) === 'ok' && await luu(an, 'cau3', 'Vì thế') === 'ok', 'An lưu được từng câu');
const vAn2 = await vao(an);
check(vAn2.cau.find(c => c.id === 'cau1').tra_loi === chon(vAn, 'cau1', 'Hai') && vAn2.cau.find(c => c.id === 'cau3').tra_loi === 'Vì thế', 'Vào lại thấy đúng câu trả lời đã lưu');
check(/không hợp lệ/.test(await luu(an, 'cau2', '5')) && /Không có câu/.test(await luu(an, 'la', '1')) && /10\.000/.test(await luu(an, 'cau3', 'x'.repeat(10001))), 'Đáp án lạ, câu lạ, bài quá dài: bị từ chối');
check(/chưa vào làm/.test(await luu(binh, 'cau1', '0')), 'Chưa vào làm thì không ghi bài được');
const vB = await vao(binh);
check(vB.ticket !== vAn.ticket && vB.cau.every(c => c.tra_loi === null), 'Bình không thấy câu trả lời của An');
check(/chưa công bố/.test(await loi(an, 'select kt_ket_qua($1)', [ex])), 'Đang làm thì không xem được kết quả, đáp án');
for (const [t, sql, p] of [['thêm giờ', 'select kt_them_gio($1,5)', [ex]], ['thu bài', 'select kt_thu_bai($1)', [ex]], ['xem bảng điểm', 'select * from kt_bang($1)', [ex]], ['tự chấm điểm', 'select kt_cham($1,$2,$3,$4)', [ex, an, { cau3: 5 }, '']],
  ['công bố điểm', 'select kt_cong_bo($1)', [ex]], ['ghi cảnh báo cho bạn', 'select kt_ghi_nhan($1,$2,$3,true)', [ex, binh, 'x']]])
  check(/không có quyền/.test(await loi(an, sql, p)) && /không có quyền/.test(await loi(minh, sql, p)), 'Học sinh và giáo viên khác không ' + t + ' được');
const han = async e => (await db.query('select ends_at from public.exams where id=$1', [e])).rows[0].ends_at, h0 = await han(ex);
await q(lan, 'select kt_them_gio($1,5)', [ex]); await q(lan, 'select kt_them_gio($1,0)', [ex]); check(await han(ex) - h0 === 300000 && /1 đến 60/.test(await loi(lan, 'select kt_them_gio($1,-5)', [ex])), 'Thêm 5 phút cho cả lớp, không bớt giờ được');
await q(an, 'select kt_nop($1)', [ex]);
check(/đã nộp/.test(await luu(an, 'cau1', '0')) && !!(await vao(an)).nop_luc && !(await vao(an)).cau, 'Nộp rồi thì không sửa, không mở lại đề được');
check(/Hãy thu bài/.test(await loi(lan, 'select kt_cham($1,$2,$3,$4)', [ex, an, { cau3: 5 }, ''])) && /Hãy thu bài/.test(await loi(lan, 'select kt_cong_bo($1)', [ex])), 'Chưa thu bài thì chưa chấm, chưa công bố');
await q(binh, 'select kt_luu($1,$2,$3)', [ex, 'cau1', chon(vB, 'cau1', 'Hai')]);
const t1 = (await db.query('select times from public.exam_attempts where exam_id=$1 and student_id=$2', [ex, binh])).rows[0].times;
await q(binh, 'select kt_luu($1,$2,$3,9999)', [ex, 'cau1', chon(vB, 'cau1', 'Hai')]);
await q(binh, 'select kt_luu($1,$2,$3,9999)', [ex, 'cau3', 'x']); await q(binh, 'select kt_luu($1,$2,$3)', [ex, 'cau3', '']);
const t2 = (await db.query('select times from public.exam_attempts where exam_id=$1 and student_id=$2', [ex, binh])).rows[0].times;
check(t1.cau1.t === t2.cau1.t && t2.cau3.g < 60, 'Tốc độ làm bài: chỉ tính lần trả lời đầu, học sinh không khai khống thời gian được');
await q(lan, 'select kt_ghi_nhan($1,$2,$3,true)', [ex, an, 'Rời tab']);
await q(lan, 'select kt_thu_bai($1)', [ex]);
check(/đã đóng/.test(await luu(binh, 'cau2', '0')) && /đã đóng/.test(await loi(binh, 'select kt_vao($1)', [ex])), 'Thu bài rồi thì học sinh không ghi thêm được');
const bang = async () => Object.fromEntries((await q(lan, 'select * from kt_bang($1)', [ex])).map(r => [r.student_id, r]));
let bg = await bang();
check(Number(bg[an].score_tn) === 2 && bg[an].con_cham === 1 && Number(bg[binh].score_tn) === 2 && bg[binh].con_cham === 0 && bg[binh].submitted_at && bg[an].flags.length === 1, 'Máy chấm đúng trắc nghiệm dù đáp án bị trộn, bỏ trống tự luận tính 0');
check(/chưa chấm/.test(await loi(lan, 'select kt_cong_bo($1)', [ex])), 'Còn bài chưa chấm tự luận thì chưa công bố được');
check(/từ 0 đến/.test(await loi(lan, 'select kt_cham($1,$2,$3,$4)', [ex, an, { cau3: 6 }, ''])) && /không hợp lệ/.test(await loi(lan, 'select kt_cham($1,$2,$3,$4)', [ex, an, { cau1: 1 }, ''])), 'Điểm vượt mức hoặc chấm tay câu trắc nghiệm: bị từ chối');
await q(lan, 'select kt_cham($1,$2,$3,$4)', [ex, an, { cau3: 4.5 }, 'Tốt']);
const cuaToi = async uid => (await q(uid, 'select * from kt_cua_toi($1)', [lopKT.id])).find(x => x.id === ex);
check((await cuaToi(an)).diem === null && /chưa công bố/.test(await loi(an, 'select kt_ket_qua($1)', [ex])), 'Chấm xong nhưng chưa công bố: học sinh chưa thấy điểm');
await q(lan, 'select kt_cong_bo($1)', [ex]);
const kq = (await q(an, 'select kt_ket_qua($1) j', [ex]))[0].j;
check(kq.diem === 6.5 && kq.tong === 10 && kq.feedback === 'Tốt' && Number((await cuaToi(an)).diem) === 6.5 && !/Rời tab/.test(JSON.stringify(kq)) && !('flags' in await cuaToi(an)), 'Công bố rồi: An thấy điểm và bài của mình, không thấy cảnh báo');
check(Number((await cuaToi(binh)).diem) === 2 && /không dành cho bạn/.test(await loi(chi, 'select kt_ket_qua($1)', [ex])), 'Bình chỉ thấy điểm của Bình, người ngoài lớp không xem được');
await q(lan, 'select kt_bat_dau($1)', [ex2]); await vao(an, ex2);
await db.query(`update public.exams set ends_at = now() - interval '6 seconds' where id=$1`, [ex2]);
check(/đã đóng/.test(await luu(an, 'cau3', 'trễ', ex2)) && /đã đóng/.test(await loi(binh, 'select kt_vao($1)', [ex2])), 'Hết giờ theo đồng hồ máy chủ: không ghi, không vào được nữa');
check((await q(lan, 'select * from kt_bang($1)', [ex2])).find(r => r.student_id === an).submitted_at !== null, 'Hết giờ thì bài đang làm tự được nộp');
check(await n(an, 'delete from exams where id=$1', [ex2]).catch(() => 0) === 0 && await n(minh, 'delete from exams where id=$1', [ex2]) === 0, 'Học sinh, giáo viên khác không xóa được bài kiểm tra');
// kt_file_mo là ngoại lệ: quy tắc mở file trong kho phải gọi được nó, và nó chỉ trả lời có hoặc không
check((await db.query(`select count(*)::int c from pg_proc p join pg_namespace s on s.oid=p.pronamespace where p.proname like 'kt\\_%' and (has_function_privilege('anon', p.oid, 'execute') or (s.nspname='private' and p.proname <> 'kt_file_mo' and has_function_privilege('authenticated', p.oid, 'execute')))`)).rows[0].c === 0, 'Hàm kiểm tra: người chưa đăng nhập không gọi được, hàm nội bộ không ai gọi được');

// ---- Phần nghe: lượt nghe riêng từng em, máy chủ đếm ----
const AM = `${lopKT.id}/kt-11111111-1111-4111-8111-111111111111.mp3`, AM0 = `${lopKT.id}/kt-22222222-2222-4222-8222-222222222222.mp3`, LA = `${lopKT.id}/kt-33333333-3333-4333-8333-333333333333.mp3`;
const ex3 = await taoDe(lan, lopKT.id, [{ ...DE[0], hoi: `[[phan:0|Part 1|${AM}|2]]Nghe[[/phan]]\nCâu nghe` }, { ...DE[1], hoi: `[[phan:1|Part 2|${AM0}|0]]Nghe[[/phan]]\nCâu nghe` }]);
for (const f of [AM, AM0, LA]) await them(lan, 'de-bai', f);
const nghe = (uid, f, t = true) => loi(uid, 'select kt_nghe($1,$2,$3)', [ex3, f, t]), xemNghe = async (uid, f) => (await q(uid, 'select kt_nghe($1,$2) j', [ex3, f]))[0].j;
const thayFile = async uid => (await q(uid, `select name from storage.objects where bucket_id='de-bai' and name like $1 order by name`, [lopKT.id + '/kt-%'])).map(r => r.name).join();
check(await thayFile(an) === '' && (await thayFile(lan)).split(',').length === 3, 'Chưa bắt đầu bài: học sinh chưa thấy file nghe, giáo viên thấy');
check(/không dành cho bạn/.test(await nghe(an, AM)), 'Chưa bắt đầu bài thì không nghe được');
await q(lan, 'select kt_bat_dau($1)', [ex3]);
check(await thayFile(an) === '', 'Bài đã mở nhưng chưa nhập mã: vẫn chưa thấy file nghe');
check(/chưa vào làm/.test(await nghe(an, AM)), 'Chưa vào làm bài thì chưa tính lượt nghe'); await vao(an, ex3); await vao(binh, ex3);
check(await thayFile(an) === [AM, AM0].join() && await thayFile(chi) === '', 'Vào làm rồi: học sinh mở được đúng file của bài, người ngoài lớp thì không');
check(await nghe(an, AM) === 'ok' && await nghe(an, AM) === 'ok' && /hết số lượt/.test(await nghe(an, AM)), 'Giáo viên cho 2 lượt: lượt thứ 3 bị máy chủ chặn');
check(JSON.stringify([await xemNghe(an, AM), await xemNghe(binh, AM), await xemNghe(an, AM0)].map(x => [x.da, x.toi_da])) === '[[2,2],[0,2],[0,0]]', 'Lượt nghe riêng từng em, riêng từng phần, hỏi thì không mất lượt');
for (let i = 0; i < 4; i++) await nghe(an, AM0); check((await xemNghe(an, AM0)).da === 4, 'Đặt 0 là nghe không giới hạn');
check(/Không có phần nghe/.test(await nghe(an, LA)) && /Không có phần nghe/.test(await nghe(an, '|')) && /Không có phần nghe/.test(await nghe(an, null)), 'File không thuộc bài thì bị từ chối');
check(/không dành cho bạn/.test(await nghe(chi, AM)) && await nghe(null, AM) !== 'ok', 'Người ngoài lớp, người chưa đăng nhập không gọi được');
await chan('Học sinh tự sửa số lượt nghe', an, `update exam_attempts set plays = '{}' where exam_id = $1`, [ex3]);
await q(binh, 'select kt_nop($1)', [ex3]); check(/đã nộp/.test(await nghe(binh, AM)), 'Nộp bài rồi thì không nghe thêm được');
await q(lan, 'select kt_thu_bai($1)', [ex3]); check(/đã đóng/.test(await nghe(an, AM0)), 'Thu bài rồi thì không nghe thêm được');

// ---- Hẹn giờ và mã mở đề ----
const ex4 = await taoDe(lan, lopKT.id), sap = async uid => q(uid, 'select * from kt_sap_toi($1)', [lopKT.id]), tuanSau = new Date(Date.now() + 7 * 864e5).toISOString();
check((await sap(an)).length === 0 && await n(lan, 'update exams set mo_luc=$2 where id=$1', [ex4, tuanSau]) === 1, 'Giáo viên hẹn được giờ mở trước 1 tuần');
const l1s = await sap(an); check(l1s.length === 1 && l1s[0].so_cau === 3 && !/1\+1|Vì sao|dung|ma_goc/.test(JSON.stringify(l1s)) && !(await sap(chi)).length, 'Học sinh trong lớp thấy lịch, không thấy đề; người ngoài lớp không thấy');
check(await n(an, 'update exams set mo_luc=now() where id=$1', [ex4]).catch(() => 0) === 0 && await n(minh, 'update exams set mo_luc=now() where id=$1', [ex4]).catch(() => 0) === 0, 'Học sinh, giáo viên khác không đổi được giờ');
await chan('Giáo viên tự đặt mã gốc', lan, 'update exams set ma_goc = gen_random_uuid() where id=$1', [ex4]);
check(await n(lan, 'update exams set mo_luc=$2, minutes=20 where id=$1', [ex4, new Date(Date.now() + 864e5).toISOString()]) === 1, 'Chưa mở thì sửa lại giờ được');
check(/không dành cho bạn/.test(await loi(an, 'select kt_mo_de($1,$2)', [ex4, '000000'])) && /đã đóng/.test(await loi(lan, 'select kt_ma($1)', [ex4])), 'Đề chưa mở: chưa có mã, không nhập được mã');
await q(lan, 'select kt_bat_dau($1)', [ex4]); check(!(await sap(an)).length, 'Đề mở rồi thì không còn trong lịch');
check(await n(lan, 'update exams set mo_luc=now() where id=$1', [ex4]) === 0, 'Đề mở rồi thì không đổi giờ hẹn nữa');
for (const [t, u] of [['Học sinh', an], ['Giáo viên khác', minh]]) check(/không có quyền/.test(await loi(u, 'select kt_ma($1)', [ex4])), t + ' không xem được mã');
await chan('Chưa đăng nhập mà xem mã', null, 'select kt_ma($1)', [ex4]); await chan('Học sinh đọc bảng nhập mã', an, 'select * from private.kt_thu_ma'); await chan('Học sinh tự tính mã', an, `select private.kt_ma_luot(gen_random_uuid(), 1)`);
const mk = (await q(lan, 'select kt_ma($1) j', [ex4]))[0].j, luot = (await db.query('select floor(extract(epoch from now())/120)::bigint l, ma_goc g from public.exams where id=$1', [ex4])).rows[0];
const maLuot = async l => (await db.query('select private.kt_ma_luot($1,$2) m', [luot.g, l])).rows[0].m, dayMa = await Promise.all([0, 1, 2, 3, 4].map(i => maLuot(Number(luot.l) + i)));
check(/^\d{6}$/.test(mk.ma) && mk.con > 0 && mk.con <= 120 && new Set(dayMa).size === 5 && dayMa.includes(mk.ma), 'Mã 6 số, mỗi 2 phút một mã khác', [mk, dayMa]);
check(!(await nhapMa(an, ex4, dayMa[4])).ok && !(await nhapMa(an, ex4, null)).ok && /mã mở đề/.test(await loi(an, 'select kt_vao($1)', [ex4])), 'Mã của lượt khác, mã trống: không vào được');
for (let i = 0; i < 4; i++) await nhapMa(binh, ex4, dayMa[4]); const lanSau = await nhapMa(binh, ex4, dayMa[4]); const khoaMa = await nhapMa(binh, ex4, await maCua(ex4)); check(!lanSau.ok && !khoaMa.ok && /Chờ giáo viên/.test(khoaMa.loi), 'Sai 5 lần: phải chờ mã mới, có mã đúng cũng chưa vào được', khoaMa);
await db.query('update private.kt_thu_ma set luot = luot - 1 where exam_id=$1 and student_id=$2', [ex4, binh]); check((await vao(binh, ex4)).cau.length === 3, 'Sang mã mới thì nhập lại được');
check((await vao(an, ex4)).cau.length === 3 && (await q(an, 'select kt_vao($1) j', [ex4]))[0].j.cau.length === 3, 'Đúng mã thì vào được, vào lại không cần mã');
await q(lan, 'select kt_thu_bai($1)', [ex4]); check(/đã đóng/.test(await loi(an, 'select kt_mo_de($1,$2)', [ex4, mk.ma])), 'Thu bài rồi thì mã hết tác dụng');

// ---- Đã là học sinh thì không tự đăng ký giáo viên được ----
{
const moi = async (so, ten) => { const id = '00000000-0000-4000-8000-0000000001' + so, email = ten + '@gmail.com'; await db.query('insert into auth.users values ($1,$2)', [id, email]); await db.query('insert into auth.identities values ($1,$2,$3)', [id, 'google', { email, full_name: 'Tên Google' }]); await q(id, 'select vao_he_thong()'); return id; };
const laHS = async u => (await q(u, 'select vao_he_thong() j'))[0].j.la_hoc_sinh, chanHS = r => /đã đăng ký là học sinh/.test(r), sach = async (...u) => { await db.query('delete from auth.users where id = any($1)', [u]).catch(async () => { await db.query('delete from auth.identities where user_id = any($1)', [u]); await db.query('delete from auth.users where id = any($1)', [u]); }); };
const [a, b, c, d] = [await moi('a1', 'hs.moi'), await moi('a2', 'hs.lop'), await moi('a3', 'gv.moi'), await moi('a4', 'gv.nham')];
const ma = (await db.query('select code from classes where id=$1', [l1.id])).rows[0].code;
check(await laHS(a) === false, 'Mới đăng nhập, chưa làm gì: chưa tính là học sinh');
await q(a, "select dat_ten('Trần Văn Mới')"); check(await laHS(a) === true && chanHS(await hsTot(a)) && chanHS(await loiCua(a, 'select xin_lam_giao_vien()')) && await trangThai(a) === null, 'Đã nhập tên học sinh: không đăng ký giáo viên được');
check((await db.query('select 1 from private.ho_so_gv where user_id=$1', [a])).rows.length === 0, 'Bị chặn thì không lưu số điện thoại');
await q(b, 'select xin_vao_lop($1)', [ma]); check(await laHS(b) === true && chanHS(await hsTot(b)), 'Đã xin vào lớp: không đăng ký giáo viên được');
await db.query("delete from private.join_requests where email='hs.lop@gmail.com'"); check(chanHS(await hsTot(b)), 'Rời lớp rồi vẫn không đăng ký được');
check(await hsTot(c) === 'cho' && await laHS(c) === false, 'Người mới đăng ký giáo viên bình thường'); await q(c, 'select xin_vao_lop($1)', [ma]); check(await laHS(c) === false, 'Đang chờ duyệt giáo viên thì không bị ghi thành học sinh');
await q(qt, "select tra_loi_yeu_cau('gv.moi@gmail.com', true)"); check(await vai(c) && await laHS(c) === false, 'Duyệt được bình thường');
await db.query("insert into private.teacher_requests (email_key,email,full_name) values (private.email_key('hs.moi@gmail.com'),'hs.moi@gmail.com','Mới')"); check(/đã đăng ký là học sinh/.test(await loiCua(qt, "select tra_loi_yeu_cau('hs.moi@gmail.com', true)")) && !(await vai(a)), 'Yêu cầu cũ của học sinh: không duyệt được'); await q(qt, "select tra_loi_yeu_cau('hs.moi@gmail.com', false)"); check(await trangThai(a) === 'tu_choi', 'Từ chối yêu cầu cũ của học sinh được');
await q(d, "select dat_ten('Cô Bấm Nhầm')"); await q(qt, "select cap_giao_vien('gv.nham@gmail.com')"); check(await vai(d) && await laHS(d) === false && await hs(d, 'Cô Bấm Nhầm', '0912345670', ['Toán'], []) === 'da_co', 'Bấm nhầm: quản trị viên tự cấp quyền thì vẫn dùng được');
await q(lan, 'select xin_vao_lop($1)', ['ZZZZZZ']).catch(() => 0); await q(minh, 'select xin_vao_lop($1)', [ma]); check((await db.query('select 1 from private.hoc_sinh where user_id=$1', [minh])).rows.length === 0, 'Giáo viên xin vào lớp khác không bị ghi thành học sinh'); await db.query("delete from private.join_requests where email in ('thay.minh@gmail.com','gv.moi@gmail.com')");
for (const [t, s] of [['tự xóa dấu học sinh', 'delete from private.hoc_sinh'], ['đọc bảng học sinh', 'select * from private.hoc_sinh'], ['gọi thẳng hàm ghi', 'select private.ghi_hoc_sinh()']]) { await chan('Học sinh ' + t, a, s); await chan('Chưa đăng nhập ' + t, null, s); }
await db.query("delete from private.teachers where email in ('gv.moi@gmail.com','gv.nham@gmail.com')"); await db.query("delete from private.teacher_requests where email='hs.moi@gmail.com'"); await sach(a, b, c, d);
}

// ---- Trang quản trị ----
{
const tq = async () => (await q(qt, 'select qt_tong_quan() j'))[0].j, tbao = async uid => (await q(uid, 'select thong_bao() j'))[0].j;
for (const [t, u] of [['Học sinh', an], ['Giáo viên', lan], ['Người chưa đăng nhập', null]]) {
  for (const [ten, sql] of [['xem số liệu', 'select qt_tong_quan()'], ['xem danh sách giáo viên', 'select * from qt_giao_vien()'], ['đọc góp ý', 'select * from qt_gop_y()'], ['đánh dấu góp ý', 'select qt_xu_ly_gop_y(1, true)'],
    ['gửi thông báo', "select qt_dat_thong_bao('Tin giả', 24)"], ['gỡ thông báo', "select qt_dat_thong_bao('', null)"], ['đọc thẳng bảng thông báo', 'select * from private.thong_bao'], ['đọc bảng lần dùng', 'select * from private.lan_dung']]) await chan(t + ' ' + ten, u, sql);
}
await chan('Học sinh xem thông báo', an, 'select thong_bao()'); await chan('Chưa đăng nhập xem thông báo', null, 'select thong_bao()');
const s1 = await tq(), dem1 = async s => Number((await db.query(s)).rows[0].c);
check(s1.lop === await dem1('select count(*) c from classes') && s1.giao_vien === await dem1('select count(*) c from private.teachers') && s1.hoc_sinh === await dem1('select count(distinct email_key) c from class_members'), 'Số liệu tổng quan khớp với database', s1);
check(s1.db_mb > 0 && s1.han_db === 500 && s1.han_file === 1024 && s1.giao_vien_dung <= s1.giao_vien && s1.hoc_sinh_dung > 0, 'Có dung lượng và số người dùng trong 7 ngày');
check(!/an\.nguyen|grade|answers|diem|title/.test(JSON.stringify(s1)), 'Số liệu không kèm tên, bài làm hay điểm');
const gvs = await q(qt, 'select * from qt_giao_vien()'), glan = gvs.find(g => g.email === 'co.lan@gmail.com');
check(glan.so_lop === await dem1(`select count(*) c from classes where teacher_id='${lan}'`) && glan.so_hs === await dem1(`select count(distinct m.email_key) c from class_members m join classes c on c.id=m.class_id where c.teacher_id='${lan}'`) && glan.lan_cuoi, 'Đúng số lớp, số học sinh và lần dùng của giáo viên');
await db.query("update private.lan_dung set luc = now() - interval '3 days' where user_id=$1", [minh]); await q(lan, 'select 1 from profiles');
check(Date.now() - new Date((await q(qt, 'select * from qt_giao_vien()')).find(g => g.email === 'thay.minh@gmail.com').lan_cuoi) > 2 * 864e5, 'Người khác dùng web không làm đổi lần dùng của giáo viên này');
await q(minh, 'select vao_he_thong()'); check(Date.now() - new Date((await q(qt, 'select * from qt_giao_vien()')).find(g => g.email === 'thay.minh@gmail.com').lan_cuoi) < 6e4, 'Mở web thì ghi lại lần dùng');
await db.query('delete from private.gop_y'); await q(chi, "select gui_gop_y('Góp ý để thử đánh dấu')"); await q(minh, "select gui_gop_y('Góp ý thứ hai')");
let gyA = await q(qt, 'select * from qt_gop_y()'); check(gyA.length === 2 && gyA.every(g => !g.xu_ly_luc) && (await tq()).gop_y === 2, 'Góp ý mới là chưa xử lý');
await q(qt, 'select qt_xu_ly_gop_y($1, true)', [gyA[0].id]); let gyB = await q(qt, 'select * from qt_gop_y()'); check(gyB[1].id === gyA[0].id && gyB[1].xu_ly_luc && !gyB[0].xu_ly_luc && (await tq()).gop_y === 1, 'Đánh dấu xong thì xuống cuối, số chờ giảm');
await q(qt, 'select qt_xu_ly_gop_y($1, false)', [gyA[0].id]); check((await tq()).gop_y === 2 && await q(qt, 'select qt_xu_ly_gop_y(999999, true)').then(() => false, e => /không còn/.test(e.message)), 'Bỏ đánh dấu được; góp ý không có thì báo');
check((await q(qt, 'select * from ds_gop_y()')).length === 2, 'Web bản cũ vẫn đọc được góp ý');
check(await tbao(lan) === null, 'Chưa có thông báo'); await q(qt, "select qt_dat_thong_bao($1, 24)", ['  Bảo trì\u202e 22 giờ\n\n\n\nXin cảm ơn ']);
const t1 = await tbao(lan); check(t1.noi_dung === 'Bảo trì 22 giờ\n\nXin cảm ơn' && t1.het_luc && (await tbao(minh)).luc === t1.luc, 'Mọi giáo viên thấy thông báo, chữ được làm sạch', t1);
await q(qt, "select qt_dat_thong_bao('Tin mới', null)"); const t2 = await tbao(lan); check(t2.noi_dung === 'Tin mới' && t2.het_luc === null && t2.luc !== t1.luc && await dem1('select count(*) c from private.thong_bao') === 1, 'Tin mới thay tin cũ');
for (const [c, g] of [['x'.repeat(501), 24], ['Tin', 0], ['Tin', 721]]) check(await q(qt, 'select qt_dat_thong_bao($1,$2)', [c, g]).then(() => false, () => true), 'Từ chối tin quá dài hoặc thời gian sai: ' + g);
await db.query("update private.thong_bao set het_luc = now() - interval '1 minute'"); check(await tbao(lan) === null, 'Hết giờ thì tự ẩn');
await q(qt, "select qt_dat_thong_bao('Tin nữa', 1)"); await q(qt, "select qt_dat_thong_bao('', null)"); check(await tbao(lan) === null, 'Gỡ thông báo');

// ---- Tài khoản nhận ủng hộ ----
const datUH = (u, ...p) => kq1(u, 'select qt_dat_ung_ho($1,$2,$3,$4)', p);
for (const [t, u] of [['Học sinh', an], ['Giáo viên', minh], ['Người chưa đăng nhập', null]]) await chan(t + ' đổi số tài khoản ủng hộ', u, "select qt_dat_ung_ho('', 'X', 'Kẻ xấu', '999999')");
check(await datUH(qt, QR, ' Ngân hàng\u202e A ', ' NGUYEN  VAN A', '0123 456.789-0') === 'ok', 'Quản trị viên lưu mã QR và tài khoản nhận');
const uh = await maQR(minh); check(uh.qr === QR && uh.ngan_hang === 'Ngân hàng A' && uh.ten_tk === 'NGUYEN VAN A' && uh.so_tk === '01234567890' && uh.ghi_chu === '', 'Giáo viên thấy đúng tài khoản, số đã bỏ dấu cách, giữ số 0 ở đầu', uh);
let uhSai = 0; for (const p of [['', '', 'A', ''], ['', '', '', '123456'], ['', '', 'A', '12'], ['', '', 'A', '123<b>456'], ['', '', 'x'.repeat(61), '123456'], ['https://vi-du.com/a.png', '', 'A', '123456']]) uhSai += (await datUH(qt, ...p)) !== 'ok';
check(uhSai === 6 && (await maQR(minh)).so_tk === '01234567890', 'Thiếu tên hoặc số, số sai dạng, ảnh lạ: bị từ chối, giữ tài khoản cũ');
await q(qt, 'select dat_ma_qr($1, $2)', [QR, 'ghi chú']); check((await maQR(minh)).so_tk === '01234567890', 'Web bản cũ lưu mã QR không làm mất số tài khoản');
check(await datUH(qt, '', '', '', '') === 'ok' && (await maQR(minh)).so_tk === '' && (await maQR(minh)).qr === null, 'Xóa hết được');
}

// ---- Đang dùng lúc này ----
{
const nay = async () => (await q(qt, 'select qt_luc_nay() j'))[0].j, cu = () => db.query("update private.lan_dung set luc = now() - interval '10 minutes'"), laGV = async u => (await db.query('select 1 from private.teachers t join profiles p on p.email_key=t.email_key where p.id=$1', [u])).rows.length;
for (const [t, u] of [['Học sinh', binh], ['Giáo viên', lan], ['Người chưa đăng nhập', null]]) await chan(t + ' xem số người đang dùng', u, 'select qt_luc_nay()'); await chan('Chưa đăng nhập báo đang dùng', null, 'select con_dung()');
await cu(); await db.query("update meetings set ended_at = now() where ended_at is null"); let x = await nay(); check(x.giao_vien === 0 && x.hoc_sinh === 0 && x.lop === 0, 'Không ai gửi tín hiệu: đều bằng 0', x);
check(await laGV(lan) && !(await laGV(binh)), 'Dữ liệu thử đúng vai'); await db.query("insert into class_members (class_id,email) values ($1,'binh.tran@gmail.com') on conflict do nothing", [l1.id]);
await q(lan, 'select con_dung()'); await q(binh, 'select con_dung()'); await q(qt, 'select con_dung()'); x = await nay(); check(x.giao_vien === 1 && x.hoc_sinh === 1, 'Một giáo viên, một học sinh đang mở web; không tính quản trị viên', x);
await db.query("update private.lan_dung set luc = now() - interval '151 seconds' where user_id=$1", [binh]); check((await nay()).hoc_sinh === 0, 'Quá 150 giây không có tín hiệu thì không tính');
await q(lan, "insert into meetings (class_id,code) values ($1,'NAY234')", [l1.id]); check((await nay()).lop === 1, 'Lớp đang họp được tính'); await q(lan, "update meetings set ended_at=now() where code='NAY234'"); check((await nay()).lop === 0, 'Họp xong thì hết tính');
// Biểu đồ
const bd = async ngay => (await q(qt, 'select qt_bieu_do($1) j', [!!ngay]))[0].j;
for (const [t, u] of [['Học sinh', binh], ['Giáo viên', lan], ['Người chưa đăng nhập', null]]) { await chan(t + ' xem biểu đồ', u, 'select qt_bieu_do()'); await chan(t + ' đọc thẳng bảng số liệu', u, 'select * from private.nhip_dung'); await chan(t + ' gọi hàm đếm nội bộ', u, 'select * from private.luc_nay()'); }
await db.query('delete from private.nhip_dung'); for (const [truoc, gv] of [['30 days', 0], ['26 hours', 9], ['5 hours', 4], ['4 hours 59 minutes', 7], ['30 minutes', 2]]) await db.query("insert into private.nhip_dung (phut,luc,gv,hs,lop) values (now() - $1::interval, now() - $1::interval, $2, 0, 0)", [truoc, gv]);
await q(binh, 'select con_dung()'); await q(binh, 'select con_dung()'); await q(lan, 'select con_dung()');
const con = (await db.query('select count(*)::int n, min(gv) d from private.nhip_dung')).rows[0]; check(con.n === 5, 'Mỗi phút chỉ ghi một dòng, bỏ dòng quá 25 giờ, giữ dòng đầu tiên', con);
const g1 = await bd(), g24 = await bd(true); check(g1.so.length === 2 && g1.so[0][1] === 2 && g1.so[1][2] === 1, 'Biểu đồ 1 giờ: đúng số liệu', g1); check(Math.max(...g24.so.map(x => x[1])) === 7 && g24.so.every(x => x[0] % 600000 === 0), 'Biểu đồ 24 giờ: gộp 10 phút, lấy số cao nhất', g24); check(Date.now() - new Date(g1.tu) > 29 * 864e5, 'Biết bắt đầu ghi từ lúc nào');
await db.query("delete from class_members where class_id=$1 and email='binh.tran@gmail.com'", [l1.id]);
}

// ---- Doanh thu Pro ----
{
const dt = async t => (await q(qt, 'select qt_doanh_thu($1) j', [t || null]))[0].j, ghi = (u, ...p) => q(u, 'select qt_ghi_thu($1,$2,$3)', p).then(() => 'ok', e => 'LỖI ' + e.message), tq = async () => (await q(qt, 'select qt_tong_quan() j'))[0].j;
const nay = (await db.query("select to_char(now() at time zone 'Asia/Ho_Chi_Minh','YYYY-MM-DD') d, to_char((now() at time zone 'Asia/Ho_Chi_Minh') + interval '1 day','YYYY-MM-DD') mai")).rows[0], thang = nay.d.slice(0, 7);
await db.query('insert into private.dang_ky_pro (user_id) values ($1) on conflict do nothing', [lan]); await db.query('delete from private.dang_ky_pro where user_id=$1', [minh]);
for (const [t, u] of [['Học sinh', an], ['Giáo viên', lan], ['Người chưa đăng nhập', null]]) for (const [v, s] of [['xem doanh thu', 'select qt_doanh_thu()'], ['mở đăng ký Pro', 'select qt_mo_pro(true)'], ['ghi khoản thu', `select qt_ghi_thu('co.lan@gmail.com', 30000, '${nay.d}')`], ['xóa khoản thu', 'select qt_xoa_thu(1)'], ['đọc bảng thu', 'select * from private.thu_pro'], ['sửa công tắc', 'insert into private.pro_mo default values']]) await chan(t + ' ' + v, u, s);
const d0 = await dt(); check(d0.mo === null && !('tong' in d0) && /Chưa mở/.test(await ghi(qt, 'co.lan@gmail.com', 30000, nay.d)) && (await tq()).pro_mo === false, 'Chưa mở Pro: doanh thu không hoạt động, không ghi được');
await q(qt, 'select qt_mo_pro(true)'); const m1 = (await dt()).mo; await q(qt, 'select qt_mo_pro(true)'); const d1 = await dt(); check(d1.mo === m1 && d1.tong === 0 && d1.thang === thang && d1.cac_thang.length === 12 && d1.cac_thang[0].thang === thang && !d1.khoan.length, 'Mở Pro: tháng này bằng 0, đủ 12 tháng');
let sai = 0; const xau = [['thay.minh@gmail.com', 30000, nay.d], ['la@gmail.com', 30000, nay.d], ['co.lan@gmail.com', 0, nay.d], ['co.lan@gmail.com', -5000, nay.d], ['co.lan@gmail.com', 100000001, nay.d], ['co.lan@gmail.com', null, nay.d], ['co.lan@gmail.com', 30000, nay.mai], ['co.lan@gmail.com', 30000, '2025-12-31'], ['co.lan@gmail.com', 30000, null]]; for (const p of xau) sai += (await ghi(qt, ...p)).startsWith('LỖI'); check(sai === xau.length && (await dt()).tong === 0, 'Người chưa đăng ký Pro, số tiền sai, ngày sai: không ghi');
check(await ghi(qt, 'Co.Lan@gmail.com', 30000, nay.d) === 'ok' && await ghi(qt, 'co.lan@gmail.com', 300000, thang + '-01') === 'ok', 'Ghi hai khoản');
const truoc = (await db.query("select to_char(date_trunc('month', $1::date) - interval '1 day','YYYY-MM-DD') d", [nay.d])).rows[0].d; await db.query("insert into private.thu_pro (user_id,ten,email,so_tien,ngay) values ($1,'Cô Lan','co.lan@gmail.com',50000,$2)", [lan, truoc]);
const d2 = await dt(), d3 = await dt(truoc); check(d2.tong === 330000 && d2.truoc === 50000 && d2.nguoi === 1 && d2.khoan.length === 2 && d3.tong === 50000 && d3.thang === truoc.slice(0, 7) && d2.cac_thang[1].tong === 50000, 'Tổng đúng, ngày cuối tháng trước và đầu tháng này không lẫn nhau', [d2, d3]);
check((await tq()).thu_thang === 330000, 'Tổng quan có doanh thu tháng này');
await q(qt, 'select qt_xoa_thu($1)', [d2.khoan[0].id]); check((await dt()).khoan.length === 1 && await q(qt, 'select qt_xoa_thu($1)', [d2.khoan[0].id]).then(() => false, e => /không còn/.test(e.message)), 'Xóa khoản ghi nhầm');
await q(qt, 'select qt_mo_pro(false)'); const d4 = await dt(); check(d4.mo === null && d4.da_ghi === 2 && !('tong' in d4) && await q(qt, 'select qt_xoa_thu($1)', [d2.khoan[1].id]).then(() => false, () => true), 'Đóng lại: ngừng hoạt động, khoản đã ghi vẫn giữ');
await q(qt, 'select qt_mo_pro(true)'); check((await dt(truoc)).tong === 50000, 'Mở lại thì thấy số cũ'); await db.query('delete from private.thu_pro'); await q(qt, 'select qt_mo_pro(false)');
}

// ---- Reset database (để cuối vì xóa dữ liệu) ----
{
const dem = async b => (await db.query('select count(*)::int n from ' + b)).rows[0].n, giu = ['public.profiles', 'public.classes', 'public.class_members', 'private.teachers', 'private.admins', 'private.gop_y', 'private.ho_so_gv'];
const them = async (ten, cot = {}) => { const f = l1.id + '/kt-' + ten + '.webp', k = Object.keys(cot);
  const id = (await db.query('insert into public.exams (class_id,title,questions) values ($1,$2,$3) returning id', [l1.id, ten, JSON.stringify([{ id: 'c0000001', loai: 'tl', hoi: '[[hinh:' + f + ']]\nCâu', diem: 10 }])])).rows[0].id;
  if (k.length) { await db.query('alter table public.exams disable trigger user'); await db.query('update public.exams set ' + k.map(x => x + '=' + cot[x]).join(',') + ' where id=$1', [id]); await db.query('alter table public.exams enable trigger user'); }
  await db.query("insert into storage.objects (bucket_id,name) values ('de-bai',$1)", [f]); return { id, f }; };
await db.query('delete from public.exams'); await db.query("delete from storage.objects"); await db.query("update public.profiles set avatar='data:image/png;base64,AAAA', avatar_luc=now() where id=$1", [binh]);
const xong = await them('xong', { started_at: "now()-interval '3 hours'", ends_at: "now()-interval '2 hours'", closed_at: "now()-interval '2 hours'" }), nhap = await them('nhap'), dang = await them('dang', { started_at: 'now()', ends_at: "now()+interval '1 hour'" }), hen = await them('hen', { mo_luc: "now()+interval '1 day'" });
await db.query("insert into storage.objects (bucket_id,name) values ('de-bai',$1),('bai-nop','x/y/la.pdf')", [l1.id + '/kt-chua-luu.webp']); await db.query("insert into public.exam_attempts (exam_id,student_id,layout) values ($1,$2,'[]')", [xong.id, binh]);
for (const [t, u] of [['Học sinh', binh], ['Giáo viên', lan], ['Người chưa đăng nhập', null]]) for (const f of ['qt_reset_xem()', 'qt_reset(true,true)', 'qt_file_xoa()']) await chan(t + ' gọi ' + f, u, 'select ' + f);
await chan('Admin đọc thẳng bảng file chờ xóa', qt, 'select * from private.file_cho_xoa'); check(!(await q(qt, 'select name from storage.objects')).length, 'Trước khi reset: admin không xem được file nào');
const x = (await q(qt, 'select qt_reset_xem() j'))[0].j; check(x.de === 2 && x.de_giu === 2 && x.bai_lam === 1 && x.de_chua_xong === 1, 'Đếm đúng', x);
const truoc = await Promise.all(giu.map(dem)), bt = await dem('public.assignments'); const r = (await q(qt, 'select qt_reset(true,false) j'))[0].j;
check(r.de === 2 && (await db.query('select id from public.exams')).rows.map(e => e.id).sort().join() === [dang.id, hen.id].sort().join() && await dem('public.exam_attempts') === 0, 'Xóa đề và bài làm, giữ đề đang làm và đề đã hẹn giờ', r);
check(await dem('public.assignments') === bt, 'Không chọn bài tập thì bài tập còn nguyên');
const thay = (await q(qt, 'select name from storage.objects')).map(o => o.name).sort(); check(thay.join() === [xong.f, nhap.f].sort().join(), 'Admin chỉ đụng được file của đề đã xóa', thay);
await q(qt, 'delete from storage.objects'); const f2 = (await q(qt, 'select qt_file_xoa() j'))[0].j, con = (await db.query('select name from storage.objects')).rows.length; check(f2.con === 0 && con === 4, 'File của đề còn lại, file vừa tải lên và bài nộp không mất', [f2, con]);
await db.query('delete from public.exams'); await db.query("insert into public.assignments (class_id,title,files) values ($1,'BT',$2)", [l1.id, JSON.stringify([{ name: 'a.pdf', path: l1.id + '/a.pdf', size: 1 }])]).catch(e => console.log('BT', e.message)); await db.query("insert into storage.objects (bucket_id,name) values ('de-bai',$1)", [l1.id + '/a.pdf']); await them('nua');
await q(qt, 'select qt_reset(true,true)'); check(await dem('public.exams') + await dem('public.assignments') + await dem('public.submissions') + await dem('public.exam_attempts') === 0, 'Chọn cả hai: xóa hết đề, bài tập, bài nộp'); check((await q(qt, 'select qt_file_xoa() j'))[0].j.ds.some(o => o[1] === l1.id + '/a.pdf'), 'File bài tập cũng được dọn');
check(JSON.stringify(await Promise.all(giu.map(dem))) === JSON.stringify(truoc) && (await db.query('select avatar from public.profiles where id=$1', [binh])).rows[0].avatar === 'data:image/png;base64,AAAA', 'Tài khoản, ảnh đại diện, lớp, học sinh, giáo viên, góp ý còn nguyên');
}

// ---- Danh sách tham gia buổi học ----
{
  await db.query("insert into private.teachers (email_key, email) values (private.email_key($1), $1) on conflict do nothing", ["co.lan@gmail.com"]);
  const [l] = await q(lan, "insert into classes (name) values ($1) returning *", ["Lớp điểm danh"]); await q(lan, "insert into class_members (class_id, email) values ($1, $2), ($1, $3)", [l.id, "an.nguyen@gmail.com", "chua.dang.nhap@gmail.com"]);
  const [m] = await q(lan, "insert into meetings (class_id, code) values ($1, $2) returning id", [l.id, "DDANH1"]), ds = u => q(u, "select * from ds_tham_gia($1)", [m.id]);
  check((await ds(lan)).every(x => !x.vao) && (await ds(lan)).length === 2, "Chưa ai vào: cả nhóm nằm ở phần vắng");
  await q(an, "select diem_danh($1)", ["ddanh1"]); await q(binh, "select diem_danh($1)", ["DDANH1"]); await q(lan, "select diem_danh($1)", ["DDANH1"]); await q(an, "select diem_danh($1)", ["KHONG1"]);
  let d = await ds(lan); check(d.length === 2 && d[0].student_id === an && d[0].vao && !d[1].vao && d[1].ten === "chua.dang.nhap@gmail.com", "Chỉ học sinh trong nhóm được ghi vào danh sách, người ngoài nhóm gọi vào không có tác dụng");
  await db.query("update private.tham_gia set cuoi = cuoi - interval $$60 seconds$$"); await q(an, "select diem_danh($1)", ["DDANH1"]); await db.query("update private.tham_gia set cuoi = cuoi - interval $$20 minutes$$"); await q(an, "select diem_danh($1)", ["DDANH1"]);
  d = await ds(lan); check(d[0].giay >= 60 && d[0].giay < 70, "Tính đúng thời gian có mặt, không tính lúc ra ngoài");
  await chan("Học sinh xem danh sách tham gia", an, "select * from ds_tham_gia($1)", [m.id]); await chan("Giáo viên khác xem danh sách tham gia", minh, "select * from ds_tham_gia($1)", [m.id]); await chan("Chưa đăng nhập xem danh sách tham gia", null, "select * from ds_tham_gia($1)", [m.id]);
  await chan("Chưa đăng nhập tự ghi tham gia", null, "select diem_danh($1)", ["DDANH1"]); for (const u of [an, lan]) await chan("Đọc thẳng bảng tham gia", u, "select * from private.tham_gia"); await chan("Xem buổi không có thật", lan, "select * from ds_tham_gia(gen_random_uuid())");
  await q(lan, "update meetings set ended_at = now() where id = $1", [m.id]); await db.query("update private.tham_gia set cuoi = cuoi - interval $$60 seconds$$"); await q(an, "select diem_danh($1)", ["DDANH1"]); check((await ds(lan))[0].giay < 70, "Buổi học kết thúc thì không ghi thêm được");
  await q(lan, "delete from class_members where class_id = $1 and email_key = private.email_key($2)", [l.id, "an.nguyen@gmail.com"]).catch(() => 0); await db.query("delete from class_members where class_id = $1 and email like $$an.%$$", [l.id]); check((await ds(lan)).some(x => x.student_id === an && x.vao), "Em đã rời nhóm vẫn còn trong danh sách buổi cũ");
}

// ---- Quản trị viên quản lý học sinh ----
{
  await db.query("insert into private.teachers (email_key, email) values (private.email_key($1), $1) on conflict do nothing", ["co.lan@gmail.com"]); const [chi] = TAI_KHOAN.filter(u => /^chi/.test(u.email)).map(u => u.id);
  for (const u of [an, binh, chi]) await q(u, "select vao_he_thong()").catch(() => 0);
  const [l] = await q(lan, "insert into classes (name) values ($1) returning *", ["Lớp quản lý"]); for (const e of ["an.nguyen@gmail.com", "binh.tran@gmail.com", "chuavao@gmail.com"]) await q(lan, "insert into class_members (class_id, email) values ($1, $2)", [l.id, e]);
  const tu = (t, u, s, p, re) => q(u, s, p).then(() => check(false, t), e => check(re.test(e.message), t, e.message));      // bị từ chối với đúng câu báo
  const HAM = ["qt_hoc_sinh()", "qt_hs_lop($$an.nguyen@gmail.com$$)", "qt_hs_ten($$an.nguyen@gmail.com$$, $$Tên Khác$$)", "qt_hs_khoa($$binh.tran@gmail.com$$, true)"];
  for (const [t, u] of [["Học sinh", an], ["Giáo viên", lan], ["Người chưa đăng nhập", null]]) for (const f of HAM) await chan(t + " gọi " + f.split("(")[0], u, "select " + f);
  for (const u of [an, lan, null]) { await chan("Đọc thẳng bảng khóa", u, "select * from private.tk_khoa"); await chan("Tự gỡ khóa", u, "delete from private.tk_khoa"); } await chan("Lấy danh sách học sinh qua hàm trong", lan, "select * from private.cac_hoc_sinh()");
  const ds = async (...p) => (await q(qt, "select qt_hoc_sinh($1, $2, $3) j", [p[0] ?? "", p[1] ?? "tat", p[2] ?? 0]))[0].j, khoa = (e, v = true) => q(qt, "select qt_hs_khoa($1, $2)", [e, v]).then(() => "ok", e => e.message);
  let d = await ds(); check(d.ds.some(x => x.email === "an.nguyen@gmail.com" && x.da_vao && x.so_lop >= 1) && d.ds.some(x => x.email === "chuavao@gmail.com" && !x.da_vao) && !d.ds.some(x => /co\.lan|quan\.tri/.test(x.email)) && d.tong === d.hien, "Danh sách có học sinh, không có giáo viên và quản trị viên", d);
  check(!/diem|grade|answers|avatar/.test(JSON.stringify(d)), "Danh sách không kèm điểm hay bài làm"); const ten = (await db.query("select full_name from public.profiles where id = $1", [an])).rows[0].full_name; const kd = ten.normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/đ/gi, "d").toLowerCase();
  check((await ds(kd)).ds.some(x => x.email === "an.nguyen@gmail.com") && (await ds("AN.NGUYEN@")).hien === 1 && (await ds("%")).hien === 0 && (await ds(null, null, null)).hien === d.tong, "Tìm không dấu, tìm theo Gmail, ký tự lạ không làm sai");
  check((await ds("", "tat", 1)).ds.length === d.ds.length - 1, "Xem thêm bỏ qua đúng số em đã hiện");
  check((await q(qt, "select qt_hs_ten($1, $2) t", ["an.nguyen@gmail.com", "  Nguyễn   Văn Ân "]))[0].t === "Nguyễn Văn Ân", "Sửa tên, gộp khoảng trắng"); for (const [e, t] of [["an.nguyen@gmail.com", "12"], ["an.nguyen@gmail.com", ""], ["chuavao@gmail.com", "Tên Mới"], ["co.lan@gmail.com", "Tên Mới"], ["khongco@gmail.com", "Tên Mới"]]) await tu("Sửa tên không hợp lệ: " + e + " " + t, qt, "select qt_hs_ten($1, $2)", [e, t], /Họ tên cần từ|Không tìm thấy học sinh|chưa đăng nhập lần nào/);
  const [bt] = await q(lan, "insert into assignments (class_id, title) values ($1, $2) returning id", [l.id, "BT khóa"]); await q(lan, "insert into meetings (class_id, code) values ($1, $2)", [l.id, "KHOA01"]);
  check((await q(an, "select id from classes where id = $1", [l.id])).length === 1, "Trước khi khóa: em thấy lớp"); check(/Chỉ khóa được/.test(await khoa("co.lan@gmail.com")) && /Chỉ khóa được/.test(await khoa("quan.tri@gmail.com")) && /Chỉ khóa được/.test(await khoa("nguoila@gmail.com")), "Không khóa được giáo viên, quản trị viên, người lạ");
  check(await khoa("An.Nguyen@gmail.com") === "ok" && await khoa("an.nguyen@gmail.com") === "ok", "Khóa được, bấm hai lần không lỗi");
  for (const [t, s, p] of [["đăng nhập", "select vao_he_thong()"], ["nộp bài", "insert into submissions (assignment_id, note) values ($1, $$x$$)", [bt.id]], ["xin vào lớp", "select xin_vao_lop($1)", [l.code]], ["đổi ảnh", "select dat_anh($$$$)"], ["góp ý", "select gui_gop_y($$abc def$$)"], ["báo đang dùng", "select con_dung()"]]) await tu("Bị khóa: không " + t + " được", an, s, p, /đang bị khóa|row-level security|Hãy đăng nhập bằng/);
  check((await q(an, "select id from classes")).length === 0 && (await q(an, "select id from assignments")).length === 0 && (await q(an, "select id from meetings")).length === 0, "Bị khóa: không thấy lớp, bài tập, cuộc họp"); await q(an, "select diem_danh($1)", ["KHOA01"]); check((await db.query("select 1 from private.tham_gia t join public.meetings m on m.id = t.meeting_id where m.code = $1", ["KHOA01"])).rows.length === 0, "Bị khóa: không ghi tham gia được");
  check((await q(binh, "select id from classes where id = $1", [l.id])).length === 1 && (await q(lan, "select email from class_members where class_id = $1", [l.id])).length === 3, "Em khác và giáo viên không bị ảnh hưởng, em bị khóa vẫn còn tên trong lớp");
  d = await ds("", "khoa"); check(d.khoa === 1 && d.ds.length === 1 && d.ds[0].khoa_luc, "Lọc em đang khóa"); check(await khoa("chuavao@gmail.com") === "ok" && await khoa("chuavao@gmail.com", false) === "ok", "Khóa được cả em chưa đăng nhập");
  await khoa("an.nguyen@gmail.com", false); check((await q(an, "select vao_he_thong() j"))[0].j.full_name === "Nguyễn Văn Ân" && (await q(an, "select id from classes where id = $1", [l.id])).length === 1, "Mở khóa: vào lại bình thường, giữ tên đã sửa");
  await khoa("chuavao@gmail.com"); await q(qt, "select cap_giao_vien($1)", ["chuavao@gmail.com"]); check((await db.query("select 1 from private.tk_khoa")).rows.length === 0, "Cấp quyền giáo viên thì tự mở khóa");
}

console.log(`\n${dat} đạt, ${hong} hỏng`);
process.exit(hong ? 1 : 0);
