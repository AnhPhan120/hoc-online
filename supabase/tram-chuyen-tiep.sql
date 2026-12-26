-- Trạm chuyển tiếp cho phòng họp (ExpressTURN, gói miễn phí), tự ngắt khi gần hết 1.000 GB mỗi tháng. Phần này không bắt buộc:
-- không dùng thì học sinh ở mạng chặn kết nối trực tiếp không vào được phòng họp, còn lại vẫn chạy bình thường.
-- Làm trước: cất 2 mục vào Supabase → Integrations → Vault (cách lấy có trong README):
--   tram_ten        tên người dùng của trạm
--   tram_mat_khau   mật khẩu của trạm
--            KHÔNG ghi các mã này vào file này.
-- Cách dùng: Supabase → SQL Editor → New query → dán TOÀN BỘ file → Run, rồi làm theo dòng chữ hiện ở phần kết quả.
-- Không đụng tới dữ liệu đang có. Chạy lại lúc nào cũng được để xem trạm đang ra sao.
begin;
create schema if not exists tram;
revoke all on schema tram from public, anon, authenticated;        -- chỉ quản trị viên dùng được trong SQL Editor

create table if not exists tram.trang_thai (
  id      boolean primary key default true check (id),             -- luôn chỉ có một dòng
  han_gb  int not null default 950 check (han_gb between 0 and 950),   -- mức tự ngắt. Trạm miễn phí 1.000 GB, chừa 50 GB vì web chỉ đếm gần đúng. 0 là tắt trạm
  muc     int not null default 0                                   -- mức đã nhắn Telegram: 70, 90, 100
);
create table if not exists tram.ngay (                             -- số byte đi qua trạm mỗi ngày (giờ UTC)
  ngay date primary key,
  byte numeric not null default 0
);
create table if not exists tram.bao (                              -- lần gần nhất mỗi giáo viên báo số đã dùng
  teacher_id uuid primary key references public.profiles(id) on delete cascade,
  luc        timestamptz not null default now()
);
alter table tram.trang_thai enable row level security;
alter table tram.ngay enable row level security;
alter table tram.bao enable row level security;
revoke all on all tables in schema tram from public, anon, authenticated;
insert into tram.trang_thai default values on conflict do nothing;

create or replace function tram.khoa(p_ten text) returns text language sql stable set search_path = '' as $$
  select nullif(regexp_replace(decrypted_secret, '\s', '', 'g'), '') from vault.decrypted_secrets where name = p_ten limit 1
$$;
create or replace function tram.thieu() returns text language sql stable set search_path = '' as $$
  select string_agg(x, ', ') from unnest(array['tram_ten', 'tram_mat_khau']) x where tram.khoa(x) is null
$$;

-- Tính 31 ngày gần nhất chứ không theo tháng: kỳ tính của trạm bắt đầu ngày nào cũng không vượt mức miễn phí
create or replace function tram.da_dung() returns numeric language sql stable set search_path = '' as $$
  select coalesce(sum(byte), 0) / 1e9 from tram.ngay where ngay > (now() at time zone 'UTC')::date - 31
$$;

-- Địa chỉ và mật khẩu trạm, đúng dạng trình duyệt cần
create or replace function tram.ve() returns jsonb language sql stable set search_path = '' as $$
  select jsonb_build_array(jsonb_build_object('urls', jsonb_build_array('turn:free.expressturn.com:3478?transport=udp', 'turn:free.expressturn.com:3478?transport=tcp'),
    'username', tram.khoa('tram_ten'), 'credential', tram.khoa('tram_mat_khau'))) where tram.thieu() is null
$$;

-- Nhắn qua bot Telegram nếu đã cài
create or replace function tram.nhan(p_chu text) returns void language plpgsql set search_path = '' as $$
begin
  if to_regprocedure('bot.nhan(text)') is not null then execute 'select bot.nhan($1)' using p_chu; end if;
exception when others then raise warning 'Chưa nhắn được: %', sqlerrm;
end $$;

create or replace function tram.tinh_trang() returns text language sql stable set search_path = '' as $$
  select case
    when tram.thieu() is not null then 'CÒN THIẾU MÃ TRONG VAULT: ' || tram.thieu() || '. Vào Integrations → Vault, thêm đúng tên đó rồi chạy lại file này.'
    when t.han_gb = 0 then 'TRẠM ĐANG TẮT. Bật lại ở mục Tổng quan của trang quản trị.'
    when tram.da_dung() >= t.han_gb then format('TRẠM ĐANG TỰ NGẮT vì đã dùng %s GB trong 31 ngày qua, mức là %s GB.', round(tram.da_dung(), 1), t.han_gb)
    else format('ĐÃ XONG. Đã dùng %s GB trong 31 ngày qua, tự ngắt khi tới %s GB. Vào trang quản trị → Tổng quan → Thử trạm để xem mật khẩu đúng chưa.', round(tram.da_dung(), 1), t.han_gb) end
  from tram.trang_thai t
$$;
revoke all on all functions in schema tram from public, anon, authenticated;

-- ---------- Phần web gọi ----------
-- Học sinh gửi mã phòng của nhóm mình đang họp, giáo viên gửi nhóm lớp của mình. Người khác không lấy được mật khẩu trạm
create or replace function public.tram_vao(p_ma text default null, p_lop uuid default null) returns json
language plpgsql stable security definer set search_path = '' as $$
declare han int := (select han_gb from tram.trang_thai); v jsonb;
begin
  if not coalesce(private.owns_class(p_lop), false) and not exists (select 1 from public.meetings m
      where m.code = upper(p_ma) and m.ended_at is null and public.dang_mo(m) and (private.in_class(m.class_id) or private.owns_class(m.class_id))) then
    raise exception 'Bạn không có quyền dùng trạm của phòng này'; end if;
  if tram.da_dung() >= han then return json_build_object('ice', null, 'ly_do', 'ngat'); end if;
  v := tram.ve();
  return json_build_object('ice', v, 'ly_do', case when v is null then 'chua' end);
end $$;

-- Máy giáo viên đếm số byte đi qua trạm trong phòng của mình rồi báo mỗi phút.
-- Mỗi lần chỉ nhận tối đa bằng 100 Mbps nhân với thời gian từ lần báo trước, để một người báo sai không làm trạm ngắt oan
create or replace function public.tram_dem(p_lop uuid, p_byte numeric) returns void
language plpgsql security definer set search_path = '' as $$
declare t tram.trang_thai; truoc timestamptz; gb numeric; m int;
begin
  if not coalesce(private.owns_class(p_lop), false) then raise exception 'Bạn không có quyền báo số liệu của nhóm này'; end if;
  if p_byte is null or not (p_byte > 0 and p_byte < 1e12) then return; end if;
  select * into t from tram.trang_thai for update;                  -- nhiều phòng báo cùng lúc thì lần lượt từng phòng
  select luc into truoc from tram.bao where teacher_id = auth.uid();
  insert into tram.bao values (auth.uid(), clock_timestamp()) on conflict (teacher_id) do update set luc = excluded.luc;
  insert into tram.ngay as n values ((now() at time zone 'UTC')::date, least(p_byte, 12.5e6 * least(300, coalesce(extract(epoch from clock_timestamp() - truoc), 60))))
    on conflict (ngay) do update set byte = n.byte + excluded.byte;
  delete from tram.ngay where ngay < (now() at time zone 'UTC')::date - 62;
  gb := tram.da_dung();
  m := case when t.han_gb = 0 then t.muc when gb >= t.han_gb then 100 when gb >= t.han_gb * 0.9 then 90 when gb >= t.han_gb * 0.7 then 70 else 0 end;
  if m > t.muc then
    perform tram.nhan(format(case when m = 100 then E'🔴 Meet Team: trạm chuyển tiếp đã dùng %s GB trong 31 ngày qua, tới mức %s GB nên đã tự ngắt.\nHọc sinh ở mạng chặn kết nối trực tiếp phải đổi mạng khác. Các em còn lại không bị ảnh hưởng.'
      else E'⚠️ Meet Team: trạm chuyển tiếp đã dùng %s GB trong 31 ngày qua, sẽ tự ngắt khi tới %s GB.' end, round(gb), t.han_gb));
  end if;
  update tram.trang_thai set muc = m where muc <> m;
end $$;

create or replace function public.qt_tram() returns json
language plpgsql stable security definer set search_path = '' as $$
begin
  if not private.is_admin() then raise exception 'Bạn không có quyền quản trị'; end if;
  return (select json_build_object('gb', round(tram.da_dung(), 1), 'han', t.han_gb, 'ngat', t.han_gb > 0 and tram.da_dung() >= t.han_gb, 'thieu', tram.thieu()) from tram.trang_thai t);
end $$;

-- Nút Thử trạm: máy quản trị viên nối thử vào trạm để biết mật khẩu đúng chưa
create or replace function public.qt_tram_thu() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  if not private.is_admin() then raise exception 'Bạn không có quyền quản trị'; end if;
  return tram.ve();
end $$;

create or replace function public.qt_tram_dat(p_gb int) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if not private.is_admin() then raise exception 'Bạn không có quyền quản trị'; end if;
  if p_gb is null or p_gb not between 0 and 950 then raise exception 'Mức ngắt từ 0 đến 950 GB. Để 0 là tắt trạm.'; end if;
  update tram.trang_thai set han_gb = p_gb, muc = case when p_gb = 0 then 0 else least(muc, 90) end where id;
end $$;
revoke all on function public.tram_vao(text, uuid), public.tram_dem(uuid, numeric), public.qt_tram(), public.qt_tram_thu(), public.qt_tram_dat(int) from public, anon;
grant execute on function public.tram_vao(text, uuid), public.tram_dem(uuid, numeric), public.qt_tram(), public.qt_tram_thu(), public.qt_tram_dat(int) to authenticated;

notify pgrst, 'reload schema';
commit;
select tram.tinh_trang() as "Kết quả";
