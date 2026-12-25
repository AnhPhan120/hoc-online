-- Bot Telegram báo cho quản trị viên khi Supabase sắp đầy. Phần này không bắt buộc, web vẫn chạy bình thường nếu không dùng.
-- Làm trước: tạo bot bằng @BotFather, rồi cất mã bí mật của bot vào Supabase → Integrations → Vault, đặt tên là  telegram_bot
--            KHÔNG ghi mã bí mật vào file này.
-- Cách dùng: Supabase → SQL Editor → New query → dán TOÀN BỘ file → Run, rồi làm theo dòng chữ hiện ở phần kết quả.
-- Không đụng tới dữ liệu đang có. Chạy lại lúc nào cũng được để xem bot đang ra sao.
begin;
create extension if not exists pg_cron with schema pg_catalog;     -- hẹn giờ
create extension if not exists pg_net with schema extensions;      -- gửi tin ra ngoài

create schema if not exists bot;
revoke all on schema bot from public, anon, authenticated;         -- chỉ quản trị viên dùng được trong SQL Editor

create table if not exists bot.trang_thai (
  id       boolean primary key default true check (id),            -- luôn chỉ có một dòng
  ma       text not null default lpad((('x' || substr(md5(gen_random_uuid()::text), 1, 8))::bit(32)::bigint % 100000000)::text, 8, '0'),
  ma_luc   timestamptz not null default now(),                     -- số kết nối dùng được trong 24 giờ
  chat_id  bigint,                                                 -- người nhận tin, có sau khi kết nối
  hoi      bigint,                                                 -- lần hỏi Telegram gần nhất
  loi      text,
  nhip     timestamptz,                                            -- lần gần nhất lịch hẹn chạy
  muc      int not null default 0,                                 -- mức đã báo: 70, 85, 95
  bao_luc  timestamptz,
  han_db   int not null default 500,                               -- giới hạn gói miễn phí, tính bằng MB
  han_file int not null default 1000
);
alter table bot.trang_thai add column if not exists nhip timestamptz;
alter table bot.trang_thai enable row level security;
revoke all on bot.trang_thai from public, anon, authenticated;
insert into bot.trang_thai default values on conflict do nothing;
update bot.trang_thai set ma = default, ma_luc = now(), hoi = null, loi = null where chat_id is null and ma_luc < now() - interval '24 hours';

create or replace function bot.khoa() returns text language sql stable set search_path = '' as $$
  select nullif(regexp_replace(decrypted_secret, '\s', '', 'g'), '') from vault.decrypted_secrets where name = 'telegram_bot' limit 1
$$;

create or replace function bot.goi(p_viec text, p_body jsonb) returns bigint language plpgsql set search_path = '' as $$
declare k text := bot.khoa();
begin
  if k is null then return null; end if;
  return net.http_post(url := 'https://api.telegram.org/bot' || k || '/' || p_viec, body := p_body, timeout_milliseconds := 10000);
end $$;

create or replace function bot.nhan(p_chu text) returns void language plpgsql set search_path = '' as $$
declare c bigint := (select chat_id from bot.trang_thai);
begin
  if c is not null then perform bot.goi('sendMessage', jsonb_build_object('chat_id', c, 'text', p_chu)); end if;
end $$;

create or replace function bot.da_dung() returns table (ten text, mb numeric, han int, phan_tram int) language sql stable set search_path = '' as $$
  select x.ten, round(x.b / 1048576.0, 1), x.han, floor(x.b / 1048576.0 / x.han * 100)::int
  from bot.trang_thai t, lateral (values
    ('Kho file (ảnh, bài nộp, âm thanh)', (select coalesce(sum((o.metadata ->> 'size')::numeric), 0) from storage.objects o), t.han_file),
    ('Database (điểm, bài làm, đề)', (select sum(pg_database_size(d.datname))::numeric from pg_database d where has_database_privilege(d.oid, 'CONNECT')), t.han_db)) x (ten, b, han)
$$;

create or replace function bot.bang() returns text language plpgsql stable set search_path = '' as $$
begin
  return (select string_agg(format('• %s: %s%% (%s/%s MB)', ten, phan_tram, replace(mb::text, '.', ','), han), E'\n') from bot.da_dung());
exception when others then return '• Chưa đo được dung lượng: ' || sqlerrm;
end $$;

-- Mỗi phút một lần, chỉ tới khi kết nối xong: ai gửi đúng số kết nối cho bot thì bot nhắn tin cho người đó
create or replace function bot.ket_noi() returns void language plpgsql set search_path = '' as $$
declare t bot.trang_thai := (select x from bot.trang_thai x); r record; c bigint; tiep bigint;
begin
  if t.chat_id is not null or t.ma_luc < now() - interval '24 hours' then
    perform cron.unschedule(jobid) from cron.job where jobname = 'bot-ket-noi';
    return;
  end if;
  update bot.trang_thai set nhip = now();
  select status_code, content, error_msg into r from net._http_response where id = t.hoi;
  if found then
    if r.status_code = 200 then
      select (u -> 'message' -> 'chat' ->> 'id')::bigint into c from jsonb_array_elements(r.content::jsonb -> 'result') u
        where u -> 'message' -> 'chat' ->> 'type' = 'private' and regexp_replace(u -> 'message' ->> 'text', '\s', '', 'g') = t.ma limit 1;
      -- Telegram trả tối đa 100 tin: đủ 100 mà chưa thấy số thì lần sau đọc tiếp. Ít hơn thì không đánh dấu gì, tin vẫn còn đó nếu lượt này lỗi
      if c is null and jsonb_array_length(r.content::jsonb -> 'result') >= 100 then
        tiep := (select max((u ->> 'update_id')::bigint) + 1 from jsonb_array_elements(r.content::jsonb -> 'result') u);
      end if;
    end if;
    update bot.trang_thai set chat_id = c, loi = case when r.status_code = 200 then null when r.status_code in (401, 404) then 'sai' else coalesce(r.error_msg, 'mã ' || r.status_code) end;
    if c is not null then
      perform bot.nhan(E'✅ Meet Team đã kết nối.\nMình sẽ nhắn khi Supabase dùng tới 70%, 85% và 95%, và gửi báo cáo ngày 1 mỗi tháng.\n\nHiện tại:\n' || bot.bang());
      perform cron.unschedule(jobid) from cron.job where jobname = 'bot-ket-noi';
      return;
    end if;
  end if;
  update bot.trang_thai set hoi = bot.goi('getUpdates', jsonb_strip_nulls(jsonb_build_object('offset', tiep, 'limit', 100, 'allowed_updates', '["message"]'::jsonb)));
exception when others then update bot.trang_thai set nhip = now(), hoi = null, loi = left('lỗi: ' || sqlerrm, 300);      -- ghi lại để bot.tinh_trang() báo, phút sau thử tiếp
end $$;

-- Mỗi ngày 8 giờ sáng giờ Việt Nam. Báo khi lên mức mới, nhắc lại mỗi tuần nếu vẫn còn cao
create or replace function bot.hang_ngay() returns void language plpgsql set search_path = '' as $$
declare t bot.trang_thai := (select x from bot.trang_thai x); p int; m int;
begin
  if t.chat_id is null then return; end if;
  begin p := (select max(phan_tram) from bot.da_dung());
  exception when others then perform bot.nhan(E'⚠️ Meet Team: hôm nay bot không đo được dung lượng Supabase.\n' || left(sqlerrm, 300)); return; end;
  m := case when p >= 95 then 95 when p >= 85 then 85 when p >= 70 then 70 else 0 end;
  if m > 0 and (m > t.muc or t.bao_luc is null or t.bao_luc < now() - interval '6 days 12 hours') then
    perform bot.nhan(format(E'%s Meet Team: Supabase đã dùng %s%%\n%s\n\n%s', case when m = 95 then '🔴' else '⚠️' end, p, bot.bang(),
      case when m = 95 then 'Sắp đầy, hôm nay nên xóa bớt bài tập cũ hoặc nâng gói Supabase, nếu không học sinh có thể không nộp bài được.'
        else 'Nên xóa bớt bài tập cũ có nhiều ảnh, hoặc tính tới việc nâng gói.' end));
    update bot.trang_thai set bao_luc = now();
  elsif extract(day from now() at time zone 'Asia/Ho_Chi_Minh') = 1 then
    perform bot.nhan(E'📊 Meet Team, báo cáo đầu tháng\n' || bot.bang() || E'\n\nBot vẫn chạy bình thường. Tháng nào không thấy tin này thì vào Supabase xem dự án có bị tạm dừng không.');
  end if;
  update bot.trang_thai set muc = m;
end $$;

create or replace function bot.tinh_trang() returns text language sql stable set search_path = '' as $$
  select case
    when t.chat_id is not null then E'ĐÃ KẾT NỐI. Bot tự kiểm tra lúc 8 giờ sáng mỗi ngày.\n' || bot.bang()
    when bot.khoa() is null then 'CHƯA THẤY MÃ BÍ MẬT. Vào Integrations → Vault, thêm mục tên telegram_bot, rồi gửi số ' || t.ma || ' cho bot của bạn trên Telegram.'
    when bot.khoa() !~ '^\d+:[\w-]+$' or t.loi = 'sai' then 'MÃ BÍ MẬT CHƯA ĐÚNG. Chép lại từ BotFather vào mục telegram_bot trong Vault, rồi gửi số ' || t.ma || ' cho bot.'
    when t.loi is not null then 'CHƯA GỌI ĐƯỢC TELEGRAM (' || t.loi || '). Đợi vài phút rồi chạy lại.'
    else 'GỬI SỐ ' || t.ma || ' cho bot của bạn trên Telegram. Khoảng 2 phút sau bot sẽ trả lời. (' || case when t.nhip is null then 'Lịch hẹn chưa chạy lần nào'
      else format('Lịch hẹn chạy lúc %s, Telegram %s', to_char(t.nhip at time zone 'Asia/Ho_Chi_Minh', 'HH24:MI:SS'), case when exists (select 1 from net._http_response where id = t.hoi) then 'đã trả lời' else 'chưa trả lời' end) end || ')' end
  from bot.trang_thai t
$$;
revoke all on all functions in schema bot from public, anon, authenticated;

select cron.schedule('bot-ket-noi', '* * * * *', 'select bot.ket_noi()') from bot.trang_thai where chat_id is null;
select cron.schedule('bot-hang-ngay', '0 1 * * *', 'select bot.hang_ngay()');
commit;
select bot.tinh_trang() as "Kết quả";
