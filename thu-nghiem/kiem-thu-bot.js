// Thử supabase/bot-telegram.sql với phần hẹn giờ, gửi tin và kho Vault giả lập. Không gọi Telegram thật.
import fs from 'node:fs';
import { taoDb, voiQuyen, TAI_KHOAN } from './csdl.js';

let ok = 0, bad = 0;
const check = (c, t, x) => { c ? ok++ : bad++; console.log((c ? 'PASS ' : 'FAIL ') + t + (c || x === undefined ? '' : ' | ' + JSON.stringify(x))); };
const db = await taoDb(), KHOA = '123456:ABC-def_1';
await db.exec(`
  create schema cron; create schema net; create schema vault; create schema if not exists extensions;
  create table cron.job (jobid bigserial primary key, jobname text unique, schedule text, command text);
  create function cron.schedule(a text, b text, c text) returns bigint language sql as
    $$ insert into cron.job (jobname, schedule, command) values (a, b, c) on conflict (jobname) do update set schedule = b, command = c returning jobid $$;
  create function cron.unschedule(j bigint) returns boolean language sql as $$ delete from cron.job where jobid = j returning true $$;
  create table net.gui (id bigserial primary key, url text, body jsonb);
  create table net._http_response (id bigint, status_code int, content text, error_msg text);
  create function net.http_post(url text, body jsonb default '{}', params jsonb default '{}', headers jsonb default '{}', timeout_milliseconds int default 2000) returns bigint language sql as
    $$ insert into net.gui (url, body) values (url, body) returning id $$;
  create table vault.decrypted_secrets (name text, decrypted_secret text);
  alter table storage.objects add column metadata jsonb;`);
// Trên Supabase, SQL Editor và lịch hẹn không chạy bằng quyền cao nhất, và có database không cho đọc dung lượng
await db.exec(`create role thuong nologin bypassrls; grant create on database template1 to thuong; revoke connect on database template0 from public; revoke connect on database template1 from public;
  do $$ begin execute format('grant connect, create on database %I to thuong', current_database()); end $$;
  grant usage, create on schema cron, net, vault, storage to thuong; grant all on all tables in schema cron, net, vault, storage to thuong; grant all on all sequences in schema cron, net to thuong;
  create table cron.job_run_details (jobid bigint, status text, return_message text, start_time timestamptz); grant all on cron.job_run_details to thuong; set role thuong;`);
const sql = fs.readFileSync(new URL('../supabase/bot-telegram.sql', import.meta.url), 'utf8').replace(/^create extension.*$/gm, '');
const mot = async q => Object.values((await db.query(q)).rows[0] || {})[0];
const cai = async () => { const r = await db.exec(sql); return Object.values(r.at(-1).rows[0])[0]; };
const nhip = () => db.query('select bot.ket_noi()'), ngay = () => db.query('select bot.hang_ngay()');
const tin = async () => (await db.query(`select body from net.gui where url like '%/sendMessage' order by id`)).rows.map(r => r.body);
const viec = async () => (await db.query('select jobname from cron.job order by 1')).rows.map(r => r.jobname).join();
const dap = async (ma, noi) => db.query('insert into net._http_response select max(id), $1, $2 from net.gui', [ma, typeof noi === 'string' ? noi : JSON.stringify(noi)]);
const thu = (id, chu, loai = 'private') => ({ update_id: id, message: { chat: { id, type: loai }, text: chu } });

let kq = await cai(); const so = await mot('select ma from bot.trang_thai');
check(/^CHƯA THẤY MÃ BÍ MẬT/.test(kq) && /^\d{8}$/.test(so) && kq.includes(so), 'Chưa có mã bí mật: nói rõ phải làm gì và cho số kết nối', kq);
await nhip(); check(await mot('select count(*)::int from net.gui') === 0, 'Chưa có mã bí mật thì không gửi gì ra ngoài');
await db.query('insert into vault.decrypted_secrets values ($1, $2)', ['telegram_bot', ' ' + KHOA + '\n']);
kq = await cai(); check(/^GỬI SỐ/.test(kq) && kq.includes(so), 'Chạy lại: số kết nối giữ nguyên', kq);
await nhip(); check(await mot('select url from net.gui') === `https://api.telegram.org/bot${KHOA}/getUpdates`, 'Hỏi đúng địa chỉ Telegram, bỏ khoảng trắng thừa trong mã');
await dap(401, '{"ok":false}'); await nhip(); check(/^MÃ BÍ MẬT CHƯA ĐÚNG/.test(await cai()), 'Mã bí mật sai: báo rõ');
await dap(200, { ok: true, result: [thu(9, 'chào bot'), thu(8, so, 'group'), thu(7, '00000000')] }); await nhip();
check(await mot('select chat_id from bot.trang_thai') === null && !(await tin()).length, 'Người lạ hoặc nhóm nhắn cho bot: không kết nối, không trả lời');
await db.query(`insert into net._http_response (id, error_msg) select max(id), 'Timeout' from net.gui`); await nhip(); check(/CHƯA GỌI ĐƯỢC TELEGRAM \(Timeout\)/.test(await cai()), 'Mạng lỗi: báo và thử lại');
check(await mot(`select not body ? 'offset' from net.gui order by id desc limit 1`), 'Bình thường: hỏi mà không đánh dấu đã đọc, tin không bị mất');
await dap(200, { ok: true, result: Array.from({ length: 100 }, (_, i) => thu(1000 + i, 'rác')) }); await nhip(); check(await mot(`select (body ->> 'offset')::int from net.gui order by id desc limit 1`) === 1100, 'Bị gửi 100 tin rác: đọc tiếp phần sau');
await dap(200, 'không phải JSON'); await nhip(); kq = await cai(); check(/CHƯA GỌI ĐƯỢC TELEGRAM \(lỗi: /.test(kq) && /ket-noi/.test(await viec()), 'Lỗi bất ngờ: được ghi lại, không im lặng, vẫn chạy tiếp', kq);
await nhip(); await dap(200, { ok: true, result: [] }); await nhip(); kq = await cai(); check(/Lịch hẹn chạy lúc \d\d:/.test(kq), 'Đang chờ: có ghi lịch hẹn chạy lúc nào', kq);
await dap(200, { ok: true, result: [thu(9, 'chào'), thu(555, ` ${so} `)] }); await nhip();
let t = await tin(); check(t.length === 1 && t[0].chat_id === 555 && /đã kết nối/.test(t[0].text) && /Kho file.*MB/.test(t[0].text) && /Database.*MB/.test(t[0].text), 'Gửi đúng số: kết nối và bot trả lời', t);
check(await viec() === 'bot-hang-ngay', 'Kết nối xong thì ngừng hỏi mỗi phút', await viec());
kq = await cai(); check(/^ĐÃ KẾT NỐI/.test(kq) && await viec() === 'bot-hang-ngay', 'Chạy lại file sau khi kết nối: không mất kết nối', kq);

// Kho file: bắt đầu từ rỗng, đổi dung lượng rồi chạy lượt kiểm tra hằng ngày
const baoCao = m => m.length === 1 && /^📊 Meet Team, dung lượng ngày \d\d\/\d\d\n• Kho file.*MB\)\n• Database.*MB\)$/s.test(m[0]);
const day = async mb => { await db.query(`delete from storage.objects where bucket_id = 'thu'`); await db.query(`insert into storage.objects (bucket_id, name, metadata) values ('thu', 'a', $1), ('thu', 'b', null)`, [{ size: mb * 1048576 }]); const n = (await tin()).length; await ngay(); return (await tin()).slice(n).map(x => x.text); };
let m = await day(690); check(baoCao(m), 'Dùng 69%: gửi báo cáo hằng ngày, không cảnh báo', m); console.log(m[0]);
m = await day(710); check(m.length === 1 && /^⚠️/.test(m[0]) && /đã dùng 71%/.test(m[0]) && /710,0\/1000 MB/.test(m[0]), 'Dùng 71%: nhắn một tin', m); console.log(m[0]);
m = await day(720); check(baoCao(m), 'Hôm sau vẫn trên 70%: chỉ báo cáo, không cảnh báo lặp', m);
m = await day(860); check(m.length === 1 && /86%/.test(m[0]), 'Lên 86%: nhắn tiếp', m);
m = await day(960); check(m.length === 1 && /🔴/.test(m[0]) && /Sắp đầy/.test(m[0]), 'Lên 96%: báo gấp', m);
await db.query(`update bot.trang_thai set bao_luc = now() - interval '7 days'`); m = await day(960); check(m.length === 1 && /^🔴/.test(m[0]), 'Một tuần sau vẫn đầy: nhắc lại');
m = await day(100); check(baoCao(m), 'Dọn xong: về lại báo cáo thường', m); m = await day(750); check(m.length === 1 && /^⚠️/.test(m[0]), 'Dọn xong rồi đầy lại: báo lại từ đầu', m);
await db.query('update bot.trang_thai set han_db = 1, muc = 0'); m = await day(10); check(m.length === 1 && /Database/.test(m[0]), 'Database đầy cũng được báo', m);

await db.exec('reset role');
for (const u of [null, TAI_KHOAN[1].id, TAI_KHOAN[0].id]) for (const q of ['select * from bot.trang_thai', 'select bot.khoa()', `select bot.nhan('x')`, 'select bot.hang_ngay()'])
  check(await voiQuyen(db, u, x => x.query(q)).then(() => false, e => /permission denied/.test(e.message)), `Người dùng web (${u ? 'đã' : 'chưa'} đăng nhập) không chạy được: ${q}`);
await db.query(`update bot.trang_thai set chat_id = null, ma_luc = now() - interval '2 days'`); await db.query(`select cron.schedule('bot-ket-noi', '* * * * *', 'x')`); await nhip();
check(await viec() === 'bot-hang-ngay', 'Quá 24 giờ không kết nối: tự ngừng hỏi'); await cai(); check(await mot('select ma from bot.trang_thai') !== so && /ket-noi/.test(await viec()), 'Chạy lại file: có số kết nối mới');

// ---- Bot thứ hai: chuyển góp ý ----
const sqlGY = fs.readFileSync(new URL('../supabase/cap-nhat-gop-y.sql', import.meta.url), 'utf8'), caiGY = async () => Object.values((await db.exec(sqlGY)).at(-1).rows[0])[0], K2 = '654321:XYZ_ab-9';
const an = TAI_KHOAN[3].id, gui = chu => voiQuyen(db, an, x => x.query('select gui_gop_y($1)', [chu])), quaGY = async () => (await db.query(`select url, body from net.gui where url like '%' || $1 || '/sendMessage' order by id`, [K2])).rows;
await voiQuyen(db, an, x => x.query('select vao_he_thong()'));
kq = await caiGY(); check(/^BOT BÁO DUNG LƯỢNG CHƯA KẾT NỐI/.test(kq), 'Góp ý: chưa nối bot đầu tiên thì nói rõ', kq);
await db.query('update bot.trang_thai set chat_id = 555'); kq = await caiGY(); check(/^CHƯA THẤY MÃ BÍ MẬT.*telegram_gop_y/.test(kq), 'Góp ý: chưa có mã thì chỉ chỗ dán', kq);
await gui('Ý kiến khi chưa có bot'); check(await mot('select count(*)::int from private.gop_y where gui_luc is null') === 1 && !(await quaGY()).length, 'Góp ý: chưa có bot thì ý kiến vẫn được lưu');
await db.query(`insert into vault.decrypted_secrets values ('telegram_gop_y', $1)`, [KHOA]); kq = await caiGY(); check(/CỦA BOT BÁO DUNG LƯỢNG/.test(kq), 'Góp ý: dán nhầm mã của bot cũ thì báo', kq);
await db.query(`update vault.decrypted_secrets set decrypted_secret = $1 where name = 'telegram_gop_y'`, [' ' + K2 + '\n']); kq = await caiGY(); let g2 = await quaGY();
check(/^ĐÃ GỬI TIN THỬ/.test(kq) && g2.length === 1 && g2[0].body.chat_id === 555 && /sẵn sàng/.test(g2[0].body.text), 'Góp ý: gửi tin thử bằng đúng bot mới, đúng người nhận', [kq, g2]);
const dapGY = ma => db.query('insert into net._http_response select max(id), $1 from net.gui', [ma]);
await dapGY(403); kq = await caiGY(); check(/bấm Start/.test(kq) && /CHƯA NHẮN ĐƯỢC/.test(kq), 'Góp ý: chưa bấm Start thì nhắc', kq); await dapGY(401); kq = await caiGY(); check(/^MÃ BÍ MẬT CHƯA ĐÚNG/.test(kq), 'Góp ý: mã sai thì báo', kq); kq = await caiGY(); check(/^ĐÃ GỬI TIN THỬ/.test(kq), 'Góp ý: sửa xong chạy lại được', kq);
let n0 = (await quaGY()).length; await db.query('select bot.gui_gop_y()'); g2 = (await quaGY()).slice(n0); check(g2.length === 1 && /^💬 Góp ý từ học sinh: Nguyễn Văn An\n\d\d:\d\d \d\d\/\d\d\/\d{4}\n\nÝ kiến khi chưa có bot$/.test(g2[0].body.text) && !/@gmail/.test(g2[0].body.text), 'Góp ý: ý kiến cũ được gửi bù, không kèm Gmail', g2); console.log(g2[0]?.body.text);
await dapGY(200); await db.query('select bot.gui_gop_y()'); await db.query('select bot.gui_gop_y()'); check((await quaGY()).length === n0 + 1 && await mot('select count(*)::int from private.gop_y where gui_luc is not null') === 1, 'Góp ý: Telegram đã nhận thì không gửi lại');
await gui('Ý kiến thứ hai <b>đậm</b>'); check((await quaGY()).at(-1).body.text.endsWith('Ý kiến thứ hai <b>đậm</b>') && (await quaGY()).length === n0 + 2, 'Góp ý: gửi ngay khi có ý kiến mới'); await db.query('select bot.gui_gop_y()'); check((await quaGY()).length === n0 + 2, 'Góp ý: đang chờ Telegram trả lời thì chưa gửi lại');
await dapGY(500); await db.query('select bot.gui_gop_y()'); check((await quaGY()).length === n0 + 3, 'Góp ý: Telegram lỗi thì gửi lại');
await db.exec(`alter function net.http_post(text, jsonb, jsonb, jsonb, int) rename to hong`); await gui('Khi phần gửi bị hỏng'); check(await mot(`select count(*)::int from private.gop_y where noi_dung = 'Khi phần gửi bị hỏng'`) === 1, 'Góp ý: bot hỏng thì ý kiến vẫn được lưu, người gửi không thấy lỗi');
for (const u of [null, an, TAI_KHOAN[0].id]) for (const q of ['select bot.khoa_gop_y()', `select bot.nhan_gop_y('x')`, 'select bot.gui_gop_y()']) check(await voiQuyen(db, u, x => x.query(q)).then(() => false, e => /permission denied/.test(e.message)), 'Người dùng web không chạy được: ' + q);
console.log(`\n${ok} đạt, ${bad} hỏng`); process.exit(bad ? 1 : 0);
