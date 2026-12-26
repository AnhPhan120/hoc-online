// Thử supabase/tram-chuyen-tiep.sql với phần hẹn giờ, gửi tin và kho Vault giả lập. Không gọi Cloudflare thật.
import fs from 'node:fs';
import { taoDb, voiQuyen, TAI_KHOAN } from './csdl.js';

let ok = 0, bad = 0;
const check = (c, t, x) => { c ? ok++ : bad++; console.log((c ? 'PASS ' : 'FAIL ') + t + (c || x === undefined ? '' : ' | ' + JSON.stringify(x))); };
const db = await taoDb(), [qt, lan, minh, an, binh] = TAI_KHOAN.map(u => u.id);
await db.exec(`
  create schema cron; create schema net; create schema vault; create schema if not exists extensions; create schema bot;
  create table cron.job (jobid bigserial primary key, jobname text unique, schedule text, command text);
  create table cron.job_run_details (jobid bigint, start_time timestamptz);
  create function cron.schedule(a text, b text, c text) returns bigint language sql as
    $$ insert into cron.job (jobname, schedule, command) values (a, b, c) on conflict (jobname) do update set schedule = b, command = c returning jobid $$;
  create table net.gui (id bigserial primary key, url text, body jsonb, headers jsonb);
  create table net._http_response (id bigint, status_code int, content text, error_msg text);
  create function net.http_post(url text, body jsonb default '{}', params jsonb default '{}', headers jsonb default '{}', timeout_milliseconds int default 2000) returns bigint language sql as
    $$ insert into net.gui (url, body, headers) values (url, body, headers) returning id $$;
  create table vault.decrypted_secrets (name text, decrypted_secret text);
  create table bot.tin (id serial, chu text); create function bot.nhan(t text) returns void language sql as $$ insert into bot.tin (chu) values (t) $$;`);
const sql = fs.readFileSync(new URL('../supabase/tram-chuyen-tiep.sql', import.meta.url), 'utf8').replace(/^create extension.*$/gm, '');
const mot = async (q, p) => Object.values((await db.query(q, p)).rows[0] || {})[0];
const cai = async () => Object.values((await db.exec(sql)).at(-1).rows[0])[0];
const nhip = () => db.query('select tram.nhip()'), cho = giay => db.query(`update tram.trang_thai set do_gui = do_gui - make_interval(secs => $1), do_luc = do_luc - make_interval(secs => $1), ve_gui = ve_gui - make_interval(secs => $1)`, [giay]);
const cuoi = async duoi => (await db.query(`select * from net.gui where url like '%' || $1 order by id desc limit 1`, [duoi])).rows[0];
const dem = duoi => mot(`select count(*)::int from net.gui where url like '%' || $1`, [duoi]);
const dap = async (id, ma, noi) => db.query('insert into net._http_response values ($1, $2, $3)', [id, ma, typeof noi === 'string' ? noi : JSON.stringify(noi)]);
const ngay = (...gb) => ({ data: { viewer: { accounts: [Object.fromEntries([0, 1, 2, 3].map(i => ['d' + i, gb[i] ? [{ sum: { egressBytes: gb[i] * 1e9 } }] : []]))] } }, errors: null });
const do_ = async (...gb) => { await cho(300); await nhip(); await dap((await cuoi('/graphql')).id, 200, ngay(...gb)); await nhip(); };
const VE = i => ({ iceServers: [{ urls: ['stun:stun.cloudflare.com:3478'] }, { urls: ['turn:turn.cloudflare.com:3478?transport=udp'], username: 'vethunghiem' + i, credential: 'mk' + i }] });
const goi = (uid, q, p) => voiQuyen(db, uid, t => t.query(q, p)).then(r => Object.values(r.rows[0] || {})[0], e => 'LỖI ' + e.message);

for (const u of TAI_KHOAN) await voiQuyen(db, u.id, t => t.query('select vao_he_thong()'));
const l = (await voiQuyen(db, lan, t => t.query(`insert into classes (name) values ('Lớp') returning id`))).rows[0].id;
await voiQuyen(db, lan, t => t.query(`insert into class_members (class_id, email) values ($1, 'an.nguyen@gmail.com')`, [l]));
await voiQuyen(db, lan, t => t.query(`insert into meetings (class_id, code) values ($1, 'ABC123')`, [l]));

let kq = await cai(); check(/^CÒN THIẾU MÃ/.test(kq) && /cf_tai_khoan, cf_so_lieu, tram_id, tram_khoa/.test(kq), 'Chưa cất mã: nói rõ thiếu mục nào', kq);
await nhip(); check(await mot('select count(*)::int from net.gui') === 0, 'Thiếu mã thì không gọi ra ngoài');
check((await goi(an, `select tram_vao('ABC123')`)).ice === null, 'Chưa cài xong: học sinh không có vé, web vẫn chạy như cũ');
for (const [n, v] of [['cf_tai_khoan', 'taikhoan1\n'], ['cf_so_lieu', ' tokendem '], ['tram_id', 'khoa1'], ['tram_khoa', 'bimat1']]) await db.query('insert into vault.decrypted_secrets values ($1, $2)', [n, v]);
await nhip(); let g = await cuoi('/graphql');
check(g.headers.Authorization === 'Bearer tokendem' && g.body.variables.a === 'taikhoan1' && /^\d{4}-\d\d-\d\d$/.test(g.body.variables.n3) && !JSON.stringify(g).includes('bimat1'), 'Hỏi số GB bằng token chỉ đọc, bỏ khoảng trắng thừa, không gửi kèm khóa trạm', g);
check((g.body.query.match(/\{/g).length) === (g.body.query.match(/\}/g).length) && (g.body.query.match(/callsTurnUsageAdaptiveGroups/g).length) === 4, 'Câu hỏi đủ ngoặc, đủ 4 ngày');
check(await dem('/generate-ice-servers') === 0, 'Chưa đếm được số GB thì chưa xin vé');
await dap(g.id, 200, { data: null, errors: [{ message: 'not authorized' }] }); await nhip(); kq = await cai(); check(/^CHƯA ĐẾM ĐƯỢC SỐ GB \(not authorized\)/.test(kq) && await dem('/generate-ice-servers') === 0, 'Token sai quyền: báo rõ, trạm không mở', kq);
await do_(12, 3); g = await cuoi('/generate-ice-servers');
check(g && g.url === 'https://rtc.live.cloudflare.com/v1/turn/keys/khoa1/credentials/generate-ice-servers' && g.headers.Authorization === 'Bearer bimat1' && g.body.ttl === 86400, 'Đếm được số GB rồi mới xin vé 24 giờ', g);
await dap(g.id, 201, VE(1)); await nhip(); kq = await cai(); check(/^ĐÃ XONG/.test(kq) && /đã dùng 15\.0 GB/.test(kq), 'Có vé: báo xong kèm số GB', kq);
const la = n => x => x.ice && x.ice[1].username === 'vethunghiem' + n;
check(la(1)(await goi(an, `select tram_vao('abc123')`)) && la(1)(await goi(lan, `select tram_vao(null, $1)`, [l])), 'Học sinh trong nhóm và giáo viên của nhóm lấy được vé');
for (const [t, u, q, p] of [['Học sinh ngoài nhóm', binh, `select tram_vao('ABC123')`], ['Giáo viên khác', minh, 'select tram_vao(null, $1)', [l]], ['Học sinh gửi mã nhóm lớp thay vì mã phòng', an, 'select tram_vao(null, $1)', [l]], ['Sai mã phòng', an, `select tram_vao('ZZZ999')`], ['Không gửi gì', an, 'select tram_vao()'], ['Chưa đăng nhập', null, `select tram_vao('ABC123')`]]) check(/^LỖI/.test(await goi(u, q, p)), t + ': không lấy được vé');
for (const u of [null, an, lan, qt]) for (const q of ['select * from tram.ve', 'select * from tram.trang_thai', `select tram.khoa('tram_khoa')`, 'select tram.nhip()', 'select tram.huy_ve()']) check(/permission denied/.test(await goi(u, q)), `Người dùng web không chạy được: ${q}`);
for (const u of [null, an, lan]) for (const q of ['select qt_tram()', 'select qt_tram_dat(10)']) check(/permission denied|quyền quản trị/.test(await goi(u, q)), 'Không phải quản trị viên: ' + q);
let x = await goi(qt, 'select qt_tram()'); check(Number(x.gb) === 15 && x.han === 950 && x.chay && !x.ngat && !/bimat|tokendem|mk1/.test(JSON.stringify(x)), 'Quản trị viên thấy số GB, không lộ mã', x);

await do_(12, 3); check(Number((await goi(qt, 'select qt_tram()')).gb) === 15, 'Hỏi lại cùng ngày: không cộng trùng'); await do_(0, 0); check(Number((await goi(qt, 'select qt_tram()')).gb) === 15, 'Cloudflare trả số nhỏ hơn: giữ số lớn');
const xin = await dem('/generate-ice-servers'); await nhip(); check(await dem('/generate-ice-servers') === xin, 'Vé còn mới thì không xin thêm');
await db.query(`update tram.ve set tao = tao - interval '7 hours', het = het - interval '7 hours'`); await nhip(); await dap((await cuoi('/generate-ice-servers')).id, 201, VE(2)); await nhip(); check(la(2)(await goi(an, `select tram_vao('ABC123')`)), 'Sau 6 giờ phát vé mới');
const tin = async () => (await db.query('select chu from bot.tin order by id')).rows.map(r => r.chu); check(!(await tin()).length, 'Dùng ít thì không nhắn Telegram');
await db.query(`insert into tram.ngay values ((now() at time zone 'UTC')::date - 10, 660e9)`); await do_(12, 3); let t = await tin(); check(t.length === 1 && /^⚠️.*675 GB/.test(t[0]) && /950 GB/.test(t[0]), 'Quá 70%: nhắn một tin', t); await do_(12, 3); check((await tin()).length === 1, 'Không nhắn lặp');
await do_(200, 3); check((await tin()).length === 2, 'Quá 90%: nhắn tiếp'); check(await dem('/revoke') === 0, 'Chưa tới mức thì chưa hủy vé');
await do_(300, 3); t = await tin(); check(t.length === 3 && /^🔴/.test(t[2]) && /tự ngắt/.test(t[2]), 'Tới mức: nhắn đã tự ngắt', t); check(await dem('/revoke') === 2 && await dem('/vethunghiem1/revoke') === 1 && await dem('/vethunghiem2/revoke') === 1, 'Tới mức: hủy mọi vé còn hạn');
x = await goi(an, `select tram_vao('ABC123')`); check(x.ice === null && x.ly_do === 'ngat', 'Tới mức: không phát vé nữa', x); check(/^TRẠM ĐANG TỰ NGẮT/.test(await cai()), 'Chạy lại file: báo đang tự ngắt');
await db.query(`update tram.ve set huy_gui = huy_gui - interval '2 minutes'`); await dap((await cuoi('/vethunghiem1/revoke')).id, 204, ''); await nhip(); check(await dem('/vethunghiem1/revoke') === 1 && await dem('/vethunghiem2/revoke') === 2, 'Vé đã hủy xong thì thôi, vé chưa được xác nhận thì hủy lại');
await db.query(`update tram.ngay set byte = 610e9 where byte = 660e9`); await do_(300, 3); check((await goi(qt, 'select qt_tram()')).ngat, 'Vừa xuống dưới mức một chút: chưa mở lại');
await db.query(`update tram.ngay set ngay = ngay - 21 where byte = 610e9`); await do_(300, 3); t = await tin(); check(t.length === 4 && /mở lại/.test(t[3]) && !(await goi(qt, 'select qt_tram()')).ngat, 'Ngày cũ quá 31 ngày không tính nữa: tự mở lại và nhắn', t);
await dap((await cuoi('/generate-ice-servers')).id, 201, VE(3)); await nhip(); check(la(3)(await goi(an, `select tram_vao('ABC123')`)), 'Mở lại thì phát vé mới, không dùng vé đã hủy');
await goi(qt, 'select qt_tram_dat(200)'); check((await goi(an, `select tram_vao('ABC123')`)).ly_do === 'ngat', 'Quản trị viên hạ mức xuống dưới số đã dùng: ngừng phát vé ngay'); await nhip(); check(await dem('/vethunghiem3/revoke') === 1, 'và hủy vé trong vòng một phút');
check(/0 đến 950/.test(await goi(qt, 'select qt_tram_dat(1000)')) && /0 đến 950/.test(await goi(qt, 'select qt_tram_dat(-1)')), 'Không đặt được mức vượt phần miễn phí'); await goi(qt, 'select qt_tram_dat(0)'); await nhip(); check(/ĐANG TẮT/.test(await cai()) && (await goi(an, `select tram_vao('ABC123')`)).ice === null, 'Đặt 0 là tắt trạm');
await goi(qt, 'select qt_tram_dat(950)'); await nhip(); await dap((await cuoi('/generate-ice-servers')).id, 201, VE(4)); await nhip(); check(la(4)(await goi(an, `select tram_vao('ABC123')`)), 'Bật lại thì chạy tiếp');
await db.query(`update tram.trang_thai set do_luc = now() - interval '31 minutes'`); check((await goi(an, `select tram_vao('ABC123')`)).ice === null, 'Quá 30 phút không đếm được số GB: không phát vé'); await nhip(); check(await dem('/vethunghiem4/revoke') === 0, 'nhưng chưa ngắt người đang học');
await db.query(`update tram.trang_thai set do_luc = now() - interval '4 hours'`); await nhip(); check(await dem('/vethunghiem4/revoke') === 1, 'Quá 3 giờ không đếm được: ngắt luôn cho chắc');
await cho(300); await nhip(); await cho(300); await nhip(); check(/Cloudflare không trả lời/.test(await cai()), 'Cloudflare không trả lời: báo và hỏi lại');
await db.query(`insert into cron.job_run_details select jobid, now() - interval '2 days' from cron.job`); await nhip(); check(await mot('select count(*)::int from cron.job_run_details') === 0, 'Tự dọn nhật ký lịch hẹn');
await db.query(`update meetings set ended_at = now()`); check(/^LỖI/.test(await goi(an, `select tram_vao('ABC123')`)), 'Buổi học kết thúc: học sinh không lấy vé được nữa');
console.log(`\n${ok} đạt, ${bad} hỏng`); process.exit(bad ? 1 : 0);
