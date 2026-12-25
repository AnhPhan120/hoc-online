-- Cập nhật cho database đang chạy: giáo viên đổi tên, ảnh đại diện nét hơn, đóng góp ý kiến và bot Telegram nhận góp ý.
-- Làm trước: đã chạy bot-telegram.sql. Tạo thêm một bot bằng @BotFather, bấm Start trong bot đó,
--            rồi cất mã bí mật vào Supabase → Integrations → Vault, đặt tên là  telegram_gop_y .  KHÔNG ghi mã vào file này.
-- Cách dùng: Supabase → SQL Editor → New query → dán TOÀN BỘ file → Run. Chưa có bot cũng chạy được, phần còn lại vẫn dùng bình thường.
-- Không mất dữ liệu đang có, chạy lại nhiều lần cũng được. Trừ phần bot, nội dung này đã có sẵn trong schema.sql.
begin;
do $$ begin if to_regclass('bot.trang_thai') is null then raise exception 'Hãy chạy file bot-telegram.sql trước, rồi chạy lại file này.'; end if; end $$;

alter table public.profiles add column if not exists avatar_luc timestamptz;
update public.profiles set avatar_luc = now() where avatar is not null and avatar_luc is null;

create or replace function public.vao_he_thong() returns json
language plpgsql security definer set search_path = '' as $$
declare n text; e text; d boolean; a text;
begin
  select i.identity_data ->> 'email',
         left(coalesce(nullif(trim(i.identity_data ->> 'full_name'), ''), nullif(trim(i.identity_data ->> 'name'), ''),
                       split_part(i.identity_data ->> 'email', '@', 1)), 60)
    into e, n
    from auth.identities i where i.user_id = auth.uid() and i.provider = 'google' limit 1;
  if e is null then raise exception 'Hãy đăng nhập bằng tài khoản Google'; end if;
  insert into public.profiles (id, email, email_key, full_name) values (auth.uid(), e, private.email_key(e), n)
    on conflict (id) do update set email = excluded.email, email_key = excluded.email_key,
      full_name = case when public.profiles.name_set then public.profiles.full_name else excluded.full_name end
    returning full_name, name_set, avatar into n, d, a;
  return json_build_object('id', auth.uid(), 'email', e, 'full_name', n, 'da_dat_ten', d, 'anh', a, 'is_teacher', private.is_teacher(), 'is_admin', private.is_admin(), 'gop_y', true,
    'yeu_cau_gv', (select r.status from private.teacher_requests r where r.email_key = private.email_key(e)));
end $$;

-- Học sinh nhập tên một lần, giáo viên đổi tên của mình lúc nào cũng được
create or replace function public.dat_ten(p_ten text) returns text
language plpgsql security definer set search_path = '' as $$
declare k text := private.my_key(); n text; gv boolean := private.is_teacher();
begin
  if k is null then raise exception 'Hãy đăng nhập bằng tài khoản Google'; end if;
  -- gộp khoảng trắng, bỏ ký tự điều khiển và ký tự ẩn
  n := regexp_replace(coalesce(p_ten, ''), '[\s\u00a0]+', ' ', 'g');
  n := trim(regexp_replace(n, '[\u0001-\u001f\u007f-\u009f\u200b-\u200f\u2028-\u202e\u2060-\u206f\ufeff]', '', 'g'));
  if char_length(n) < 2 or char_length(n) > 50 or n !~ '[^0-9[:space:][:punct:]]' then
    raise exception 'Họ tên cần từ 2 đến 50 ký tự và có chữ cái.';
  end if;
  update public.profiles set full_name = n, name_set = true where id = auth.uid() and (gv or not name_set);
  if not found then raise exception 'Bạn đã nhập họ tên rồi. Hãy tải lại trang.'; end if;
  update private.join_requests set full_name = n where email_key = k;
  if gv then
    update public.classes set teacher_name = n where teacher_id = auth.uid();
    update private.teacher_requests set full_name = n where email_key = k;
  end if;
  return n;
end $$;

create or replace function public.dat_anh(p_anh text) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if private.my_key() is null then raise exception 'Hãy đăng nhập bằng tài khoản Google'; end if;
  if coalesce(p_anh, '') <> '' and (char_length(p_anh) > 48000 or p_anh !~ '^data:image/(jpeg|png|webp);base64,[A-Za-z0-9+/]+=*$') then
    raise exception 'Ảnh không hợp lệ. Hãy chọn ảnh khác.';
  end if;
  update public.profiles set avatar = nullif(p_anh, ''), avatar_luc = now() where id = auth.uid();
end $$;

-- ---------- Đóng góp ý kiến: ai đăng nhập cũng gửi được, chỉ quản trị viên đọc được ----------
create table if not exists private.gop_y (
  id       bigint generated always as identity primary key,
  user_id  uuid references public.profiles (id) on delete set null,
  ten      text not null,
  email    text not null,
  vai      text not null,
  noi_dung text not null,
  luc      timestamptz not null default now(),
  gui_luc  timestamptz,                                            -- đã tới Telegram lúc nào
  yc       bigint,                                                 -- lần gửi Telegram gần nhất
  so_lan   int not null default 0
);
create index if not exists gop_y_nguoi on private.gop_y (user_id, luc);

create or replace function public.gui_gop_y(p_noi_dung text) returns void
language plpgsql security definer set search_path = '' as $$
declare p public.profiles; n text;
begin
  if private.my_key() is null then raise exception 'Hãy đăng nhập bằng tài khoản Google'; end if;
  select * into p from public.profiles where id = auth.uid() for update;       -- khóa dòng của mình: bấm nhiều lần cùng lúc cũng không vượt giới hạn
  if p.id is null then raise exception 'Hãy tải lại trang rồi gửi lại.'; end if;
  n := trim(regexp_replace(regexp_replace(coalesce(p_noi_dung, ''), '[\u0001-\u0009\u000b-\u001f\u007f-\u009f\u200b-\u200f\u2028-\u202e\u2060-\u206f\ufeff]', '', 'g'), '\n{3,}', E'\n\n', 'g'), E' \n');
  if char_length(n) < 5 or char_length(n) > 1500 then raise exception 'Ý kiến cần từ 5 đến 1500 ký tự.'; end if;
  if (select count(*) from private.gop_y g where g.user_id = p.id and g.luc > now() - interval '1 day') >= 5 then
    raise exception 'Hôm nay bạn đã gửi 5 ý kiến. Hãy gửi tiếp vào ngày mai.'; end if;
  insert into private.gop_y (user_id, ten, email, vai, noi_dung) values (p.id, p.full_name, p.email,
    case when private.is_admin() then 'Quản trị viên' when private.is_teacher() then 'Giáo viên' else 'Học sinh' end, n);
  if to_regprocedure('bot.gui_gop_y()') is not null then            -- có bot thì chuyển ngay; bot lỗi thì ý kiến vẫn được lưu
    begin execute 'select bot.gui_gop_y()'; exception when others then null; end;
  end if;
end $$;

create or replace function public.ds_gop_y() returns table (id bigint, ten text, email text, vai text, noi_dung text, luc timestamptz)
language plpgsql stable security definer set search_path = '' as $$
begin
  if not private.is_admin() then raise exception 'Bạn không có quyền xem góp ý'; end if;
  return query select g.id, g.ten, g.email, g.vai, g.noi_dung, g.luc from private.gop_y g order by g.id desc limit 100;
end $$;

create or replace function public.xoa_gop_y(p_id bigint) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if not private.is_admin() then raise exception 'Bạn không có quyền xóa góp ý'; end if;
  delete from private.gop_y where id = p_id;
end $$;
alter table private.gop_y enable row level security;
revoke all on private.gop_y from public, anon, authenticated;
revoke all on function public.gui_gop_y(text), public.ds_gop_y(), public.xoa_gop_y(bigint) from public, anon;
grant execute on function public.gui_gop_y(text), public.ds_gop_y(), public.xoa_gop_y(bigint) to authenticated;

-- ---------- Bot Telegram thứ hai: chuyển góp ý về cho quản trị viên ----------
-- Gửi tới đúng người đã kết nối với bot báo dung lượng. Bot góp ý có mã bí mật riêng, tên trong Vault là  telegram_gop_y
alter table bot.trang_thai add column if not exists thu_gop_y bigint;

create or replace function bot.khoa_gop_y() returns text language sql stable set search_path = '' as $$
  select nullif(regexp_replace(decrypted_secret, '\s', '', 'g'), '') from vault.decrypted_secrets where name = 'telegram_gop_y' limit 1
$$;
create or replace function bot.nhan_gop_y(p_chu text) returns bigint language plpgsql set search_path = '' as $$
declare k text := bot.khoa_gop_y(); c bigint := (select chat_id from bot.trang_thai);
begin
  if k is null or c is null then return null; end if;
  return net.http_post(url := 'https://api.telegram.org/bot' || k || '/sendMessage', timeout_milliseconds := 10000,
    body := jsonb_build_object('chat_id', c, 'text', p_chu, 'link_preview_options', jsonb_build_object('is_disabled', true)));
end $$;

-- Chạy ngay khi có góp ý mới, và mỗi 30 phút để gửi lại những cái Telegram chưa nhận. Thử tối đa 48 lần, sau đó vẫn xem được trên web
create or replace function bot.gui_gop_y() returns void language plpgsql set search_path = '' as $$
declare g private.gop_y; r int; y bigint;
begin
  for g in select * from private.gop_y where gui_luc is null and so_lan < 48 order by id limit 20 for update skip locked loop
    r := (select status_code from net._http_response where id = g.yc);
    if r = 200 then update private.gop_y set gui_luc = now() where id = g.id; continue; end if;
    if g.yc is not null and r is null and not exists (select 1 from net._http_response where id = g.yc) and g.luc > now() - interval '2 minutes' then continue; end if;   -- vừa gửi, đang chờ trả lời
    y := bot.nhan_gop_y(format(E'💬 Góp ý từ %s: %s\n%s\n\n%s', lower(g.vai), g.ten, to_char(g.luc at time zone 'Asia/Ho_Chi_Minh', 'HH24:MI DD/MM/YYYY'), g.noi_dung));
    exit when y is null;                                           -- chưa có mã bí mật hoặc chưa kết nối
    update private.gop_y set yc = y, so_lan = so_lan + 1 where id = g.id;
  end loop;
end $$;

create or replace function bot.thu_gop_y() returns text language plpgsql set search_path = '' as $$
declare k text := bot.khoa_gop_y(); t bot.trang_thai := (select x from bot.trang_thai x); r int := (select status_code from net._http_response where id = t.thu_gop_y);
begin
  if t.chat_id is null then return 'BOT BÁO DUNG LƯỢNG CHƯA KẾT NỐI. Hãy làm xong bot đó trước (file bot-telegram.sql), rồi chạy lại file này.'; end if;
  if k is null then return 'CHƯA THẤY MÃ BÍ MẬT. Vào Integrations → Vault, thêm mục tên telegram_gop_y, dán mã của bot góp ý vào, rồi chạy lại file này.'; end if;
  if k !~ '^\d+:[\w-]+$' or r in (401, 404) and t.thu_gop_y is not null then
    update bot.trang_thai set thu_gop_y = null;
    return 'MÃ BÍ MẬT CHƯA ĐÚNG. Chép lại mã của bot góp ý từ BotFather vào mục telegram_gop_y trong Vault, rồi chạy lại file này.'; end if;
  if k = bot.khoa() then return 'MÃ NÀY LÀ CỦA BOT BÁO DUNG LƯỢNG. Hãy dán mã của bot góp ý mới tạo vào mục telegram_gop_y, rồi chạy lại file này.'; end if;
  update bot.trang_thai set thu_gop_y = bot.nhan_gop_y('✅ Bot góp ý của Meet Team đã sẵn sàng. Ý kiến của giáo viên và học sinh sẽ được gửi vào đây.');
  return case when r in (400, 403) then 'BOT CHƯA NHẮN ĐƯỢC CHO BẠN. Mở bot góp ý trên Telegram, bấm Start, rồi chạy lại file này.'
    else 'ĐÃ GỬI TIN THỬ. Nếu 1 phút nữa chưa thấy tin, hãy mở bot góp ý trên Telegram, bấm Start, rồi chạy lại file này.' end;
end $$;
revoke all on all functions in schema bot from public, anon, authenticated;
select cron.schedule('bot-gop-y', '*/30 * * * *', 'select bot.gui_gop_y()');
commit;
select bot.thu_gop_y() as "Kết quả";
