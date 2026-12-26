// Thử supabase/tram-chuyen-tiep.sql với kho Vault và bot giả lập. Không gọi trạm thật.
import fs from 'node:fs';
import { taoDb, voiQuyen, TAI_KHOAN } from './csdl.js';

let ok = 0, bad = 0;
const check = (c, t, x) => { c ? ok++ : bad++; console.log((c ? 'PASS ' : 'FAIL ') + t + (c || x === undefined ? '' : ' | ' + JSON.stringify(x))); };
const db = await taoDb(), [qt, lan, minh, an, binh] = TAI_KHOAN.map(u => u.id);
await db.exec(`create schema vault; create schema bot; create table vault.decrypted_secrets (name text, decrypted_secret text);
  create table bot.tin (id serial, chu text); create function bot.nhan(t text) returns void language sql as $$ insert into bot.tin (chu) values (t) $$;`);
const sql = fs.readFileSync(new URL('../supabase/tram-chuyen-tiep.sql', import.meta.url), 'utf8');
const cai = async () => Object.values((await db.exec(sql)).at(-1).rows[0])[0];
const goi = (uid, q, p) => voiQuyen(db, uid, t => t.query(q, p)).then(r => Object.values(r.rows[0] || {})[0], e => 'LỖI ' + e.message);
const so = async () => Number((await goi(qt, 'select qt_tram()')).gb), tin = async () => (await db.query('select chu from bot.tin order by id')).rows.map(r => r.chu);
const dat = gb => db.query(`insert into tram.ngay values ((now() at time zone 'UTC')::date - 3, $1) on conflict (ngay) do update set byte = excluded.byte`, [gb * 1e9]);
const lui = giay => db.query('update tram.bao set luc = luc - make_interval(secs => $1)', [giay]);

for (const u of TAI_KHOAN) await voiQuyen(db, u.id, t => t.query('select vao_he_thong()'));
const l = (await voiQuyen(db, lan, t => t.query(`insert into classes (name) values ('Lớp') returning id`))).rows[0].id;
await voiQuyen(db, lan, t => t.query(`insert into class_members (class_id, email) values ($1, 'an.nguyen@gmail.com')`, [l]));
await voiQuyen(db, lan, t => t.query(`insert into meetings (class_id, code) values ($1, 'ABC123')`, [l]));
const VAO = `select tram_vao('ABC123')`, DEM = 'select tram_dem($1, $2)';

let kq = await cai(); check(/^CÒN THIẾU MÃ/.test(kq) && /tram_ten, tram_mat_khau/.test(kq), 'Chưa cất mã: nói rõ thiếu mục nào', kq);
check((await goi(an, VAO)).ice === null, 'Chưa cất mã: học sinh không có vé, web vẫn chạy như cũ');
for (const [n, v] of [['tram_ten', ' tenthu\n'], ['tram_mat_khau', 'matkhauthu= ']]) await db.query('insert into vault.decrypted_secrets values ($1, $2)', [n, v]);
kq = await cai(); check(/^ĐÃ XONG/.test(kq) && !/matkhauthu|tenthu/.test(kq), 'Đủ mã: báo xong, không lộ mã', kq);
const dung = x => x.ice && x.ice[0].username === 'tenthu' && x.ice[0].credential === 'matkhauthu=' && x.ice[0].urls.every(u => /^turn:free\.expressturn\.com:3478\?transport=(udp|tcp)$/.test(u));
check(dung(await goi(an, `select tram_vao('abc123')`)) && dung(await goi(lan, 'select tram_vao(null, $1)', [l])), 'Học sinh trong nhóm và giáo viên của nhóm lấy được vé, bỏ khoảng trắng thừa');
for (const [t, u, q, p] of [['Học sinh ngoài nhóm', binh, VAO], ['Giáo viên khác', minh, 'select tram_vao(null, $1)', [l]], ['Học sinh gửi mã nhóm lớp thay vì mã phòng', an, 'select tram_vao(null, $1)', [l]], ['Sai mã phòng', an, `select tram_vao('ZZZ999')`], ['Không gửi gì', an, 'select tram_vao()'], ['Chưa đăng nhập', null, VAO]]) check(/^LỖI/.test(await goi(u, q, p)), t + ': không lấy được vé');
for (const u of [null, an, lan, qt]) for (const q of ['select * from tram.trang_thai', 'select * from tram.ngay', 'select * from tram.bao', `select tram.khoa('tram_mat_khau')`, 'select tram.ve()', `select tram.nhan('x')`]) check(/permission denied/.test(await goi(u, q)), `Người dùng web không chạy được: ${q}`);
for (const u of [null, an, lan]) for (const q of ['select qt_tram()', 'select qt_tram_dat(10)', 'select qt_tram_thu()']) check(/permission denied|quyền quản trị/.test(await goi(u, q)), 'Không phải quản trị viên: ' + q);
let x = await goi(qt, 'select qt_tram()'); check(Number(x.gb) === 0 && x.han === 950 && !x.ngat && !x.thieu && !/tenthu|matkhau/.test(JSON.stringify(x)), 'Quản trị viên thấy số GB, không lộ mã', x);
check((await goi(qt, 'select qt_tram_thu()'))[0].username === 'tenthu', 'Quản trị viên lấy được mã để thử trạm');

for (const [t, u] of [['Học sinh', an], ['Giáo viên khác', minh], ['Quản trị viên', qt], ['Chưa đăng nhập', null]]) check(/^LỖI/.test(await goi(u, DEM, [l, 1e8])), t + ': không báo số GB thay được');
await goi(lan, DEM, [l, 4e8]); check(await so() === 0.4, 'Máy giáo viên báo 0,4 GB: cộng đúng', await so());
await goi(lan, DEM, [l, 5e8]); check(await so() === 0.4, 'Báo dồn liên tiếp: không cộng quá tốc độ thật', await so());
await lui(60); await goi(lan, DEM, [l, 9e11]); check(Math.abs(await so() - 1.2) < 0.11, 'Báo số quá lớn: chỉ nhận tối đa 100 Mbps', await so());
await lui(86400); await goi(lan, DEM, [l, 9e11]); check(await so() < 5.1, 'Nghỉ lâu rồi báo số quá lớn: vẫn chặn', await so());
const cu = await so(); for (const v of [0, -5e9, null, 'NaN', 'Infinity']) { await lui(60); await goi(lan, DEM, [l, v]); } check(await so() === cu, 'Số âm, rỗng hoặc vô lý: bỏ qua', await so());

const bao = async () => { await lui(60); await goi(lan, DEM, [l, 1000]); };
check(!(await tin()).length, 'Dùng ít thì không nhắn Telegram');
await dat(680); await bao(); let t = await tin(); check(t.length === 1 && /^⚠️/.test(t[0]) && /950 GB/.test(t[0]), 'Quá 70%: nhắn một tin', t); await bao(); check((await tin()).length === 1, 'Không nhắn lặp');
await dat(870); await bao(); check((await tin()).length === 2, 'Quá 90%: nhắn tiếp'); check(dung(await goi(an, VAO)), 'Chưa tới mức thì vẫn phát vé');
await dat(950); await bao(); t = await tin(); check(t.length === 3 && /^🔴/.test(t[2]) && /tự ngắt/.test(t[2]), 'Tới mức: nhắn đã tự ngắt', t);
x = await goi(an, VAO); check(x.ice === null && x.ly_do === 'ngat' && (await goi(lan, 'select tram_vao(null, $1)', [l])).ice === null, 'Tới mức: không phát vé cho ai nữa', x); check(/^TRẠM ĐANG TỰ NGẮT/.test(await cai()) && (await goi(qt, 'select qt_tram()')).ngat, 'Chạy lại file: báo đang tự ngắt, số GB vẫn giữ');
await db.query('update tram.ngay set ngay = ngay - 28 where byte > 900e9'); check(dung(await goi(an, VAO)), 'Ngày cũ quá 31 ngày không tính nữa: tự mở lại'); await bao(); await dat(870); await bao(); check((await tin()).length === 4, 'Đợt sau gần đầy thì nhắn lại');
await goi(qt, 'select qt_tram_dat(200)'); check((await goi(an, VAO)).ly_do === 'ngat', 'Quản trị viên hạ mức xuống dưới số đã dùng: ngừng phát vé ngay');
check(/0 đến 950/.test(await goi(qt, 'select qt_tram_dat(1000)')) && /0 đến 950/.test(await goi(qt, 'select qt_tram_dat(-1)')), 'Không đặt được mức vượt phần miễn phí'); await goi(qt, 'select qt_tram_dat(0)'); check(/ĐANG TẮT/.test(await cai()) && (await goi(an, VAO)).ice === null, 'Đặt 0 là tắt trạm'); await bao();
await goi(qt, 'select qt_tram_dat(950)'); check(dung(await goi(an, VAO)), 'Bật lại thì chạy tiếp');
await db.query(`update tram.ngay set ngay = ngay - 90`); await bao(); check(Number((await db.query('select count(*) n from tram.ngay')).rows[0].n) === 1, 'Tự dọn số liệu cũ');
await db.query(`update meetings set ended_at = now()`); check(/^LỖI/.test(await goi(an, VAO)), 'Buổi học kết thúc: học sinh không lấy vé được nữa'); await db.query('drop schema bot cascade'); await dat(700); await lui(60); check(!/^LỖI/.test(await goi(lan, DEM, [l, 3e8]) ?? '') && await so() === 700.3, 'Chưa cài bot Telegram: vẫn đếm bình thường');
console.log(`\n${ok} đạt, ${bad} hỏng`); process.exit(bad ? 1 : 0);
