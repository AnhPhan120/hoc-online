-- Cập nhật cho database đang chạy: mục Doanh thu ở trang quản trị, chỉ hoạt động khi quản trị viên mở đăng ký Pro.
-- Chạy sau cap-nhat-quan-tri.sql.
-- Cách dùng: Supabase → SQL Editor → New query → dán TOÀN BỘ file → Run.
-- Không mất dữ liệu đang có, chạy lại nhiều lần cũng được. Nội dung này đã có sẵn trong schema.sql.
begin;
-- ---------- Doanh thu gói Pro: chỉ quản trị viên xem và ghi, chỉ hoạt động khi đã mở đăng ký Pro ----------
create table if not exists private.pro_mo (
  mot boolean primary key default true check (mot),                -- có dòng này là đang mở
  luc timestamptz not null default now()
);
-- Mỗi dòng là một lần quản trị viên ghi đã nhận tiền. Tài khoản bị xóa thì khoản thu vẫn còn để tổng không đổi
create table if not exists private.thu_pro (
  id      bigint generated always as identity primary key,
  user_id uuid references public.profiles (id) on delete set null,
  ten     text not null,
  email   text not null,
  so_tien int  not null check (so_tien between 1000 and 100000000),
  ngay    date not null,
  luc     timestamptz not null default now()
);
create index if not exists thu_pro_ngay on private.thu_pro (ngay);
create index if not exists thu_pro_user on private.thu_pro (user_id);
alter table private.pro_mo enable row level security;
alter table private.thu_pro enable row level security;
revoke all on private.pro_mo, private.thu_pro from public, anon, authenticated;

create or replace function public.qt_mo_pro(p_mo boolean) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if not private.is_admin() then raise exception 'Bạn không có quyền quản trị'; end if;
  if p_mo is null then raise exception 'Hãy chọn mở hoặc đóng'; end if;
  if p_mo then insert into private.pro_mo (mot) values (true) on conflict (mot) do nothing;
  else delete from private.pro_mo where mot; end if;               -- đóng lại không xóa các khoản đã ghi
end $$;
-- Tháng tính theo ngày nhận tiền, giờ Việt Nam. Chưa mở thì chỉ báo là chưa mở
create or replace function public.qt_doanh_thu(p_thang date default null) returns json
language plpgsql stable security definer set search_path = '' as $$
declare nay date := date_trunc('month', now() at time zone 'Asia/Ho_Chi_Minh')::date; t date := coalesce(date_trunc('month', p_thang)::date, date_trunc('month', now() at time zone 'Asia/Ho_Chi_Minh')::date); m timestamptz := (select x.luc from private.pro_mo x);
begin
  if not private.is_admin() then raise exception 'Bạn không có quyền quản trị'; end if;
  if m is null then return json_build_object('mo', null, 'da_ghi', (select count(*) from private.thu_pro)); end if;
  return json_build_object('mo', m, 'thang', to_char(t, 'YYYY-MM'),
    'tong', (select coalesce(sum(x.so_tien), 0) from private.thu_pro x where x.ngay >= t and x.ngay < t + interval '1 month'),
    'truoc', (select coalesce(sum(x.so_tien), 0) from private.thu_pro x where x.ngay >= t - interval '1 month' and x.ngay < t),
    'nguoi', (select count(distinct x.email) from private.thu_pro x where x.ngay >= t and x.ngay < t + interval '1 month'),
    'khoan', (select coalesce(json_agg(json_build_object('id', x.id, 'ten', x.ten, 'email', x.email, 'so_tien', x.so_tien, 'ngay', x.ngay) order by x.ngay desc, x.id desc), '[]') from private.thu_pro x where x.ngay >= t and x.ngay < t + interval '1 month'),
    'cac_thang', (select json_agg(json_build_object('thang', to_char(g, 'YYYY-MM'), 'tong', (select coalesce(sum(x.so_tien), 0) from private.thu_pro x where x.ngay >= g and x.ngay < g + interval '1 month')) order by g desc)
                    from generate_series(nay - interval '11 months', nay, interval '1 month') g));
end $$;
create or replace function public.qt_ghi_thu(p_email text, p_so_tien int, p_ngay date) returns void
language plpgsql security definer set search_path = '' as $$
declare p public.profiles;
begin
  if not private.is_admin() then raise exception 'Bạn không có quyền quản trị'; end if;
  if not exists (select 1 from private.pro_mo) then raise exception 'Chưa mở đăng ký Pro nên chưa ghi doanh thu được.'; end if;
  select x.* into p from public.profiles x join private.dang_ky_pro d on d.user_id = x.id where x.email_key = private.email_key(p_email) limit 1;
  if p.id is null then raise exception 'Tài khoản này chưa đăng ký Pro.'; end if;
  if p_so_tien is null or p_so_tien not between 1000 and 100000000 then raise exception 'Số tiền cần từ 1.000đ đến 100.000.000đ.'; end if;
  if p_ngay is null or p_ngay < date '2026-01-01' or p_ngay > (now() at time zone 'Asia/Ho_Chi_Minh')::date then raise exception 'Ngày nhận tiền chưa đúng. Không chọn ngày sau hôm nay.'; end if;
  insert into private.thu_pro (user_id, ten, email, so_tien, ngay) values (p.id, p.full_name, p.email, p_so_tien, p_ngay);
end $$;
create or replace function public.qt_xoa_thu(p_id bigint) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if not private.is_admin() then raise exception 'Bạn không có quyền quản trị'; end if;
  if not exists (select 1 from private.pro_mo) then raise exception 'Chưa mở đăng ký Pro.'; end if;
  delete from private.thu_pro where id = p_id;
  if not found then raise exception 'Khoản này không còn nữa'; end if;
end $$;
revoke all on function public.qt_mo_pro(boolean), public.qt_doanh_thu(date), public.qt_ghi_thu(text, int, date), public.qt_xoa_thu(bigint) from public, anon;
grant execute on function public.qt_mo_pro(boolean), public.qt_doanh_thu(date), public.qt_ghi_thu(text, int, date), public.qt_xoa_thu(bigint) to authenticated;

create or replace function public.qt_tong_quan() returns json
language plpgsql stable security definer set search_path = '' as $$
declare han_db int := 500; han_file int := 1024; db numeric; kho numeric;
begin
  if not private.is_admin() then raise exception 'Bạn không có quyền quản trị'; end if;
  if to_regclass('bot.trang_thai') is not null then                 -- cùng giới hạn với bot báo dung lượng
    execute 'select t.han_db, t.han_file from bot.trang_thai t limit 1' into han_db, han_file;
  end if;
  select sum(pg_database_size(d.datname)) into db from pg_database d where has_database_privilege(d.oid, 'CONNECT');
  select coalesce(sum((to_jsonb(o) -> 'metadata' ->> 'size')::numeric), 0) into kho from storage.objects o;
  return json_build_object(
    'cho_duyet', (select count(*) from private.teacher_requests r where r.status = 'cho'),
    'gop_y', (select count(*) from private.gop_y g where g.xu_ly_luc is null),
    'giao_vien', (select count(*) from private.teachers),
    'giao_vien_dung', (select count(*) from private.lan_dung l join public.profiles p on p.id = l.user_id
                        where l.luc > now() - interval '7 days' and exists (select 1 from private.teachers t where t.email_key = p.email_key)),
    'hoc_sinh', (select count(distinct m.email_key) from public.class_members m),
    'hoc_sinh_dung', (select count(*) from private.lan_dung l join public.profiles p on p.id = l.user_id
                       where l.luc > now() - interval '7 days' and exists (select 1 from public.class_members m where m.email_key = p.email_key)),
    'lop', (select count(*) from public.classes),
    'dang_hop', (select count(*) from public.meetings m where m.ended_at is null and public.dang_mo(m)),
    'pro', (select count(*) from private.dang_ky_pro),
    'pro_mo', exists (select 1 from private.pro_mo),
    'thu_thang', (select coalesce(sum(x.so_tien), 0) from private.thu_pro x where x.ngay >= date_trunc('month', now() at time zone 'Asia/Ho_Chi_Minh')::date),
    'db_mb', round(db / 1048576, 1), 'han_db', coalesce(han_db, 500), 'kho_mb', round(kho / 1048576, 1), 'han_file', coalesce(han_file, 1024));
end $$;
notify pgrst, 'reload schema';
commit;
select 'ĐÃ XONG. Tải lại trang quản trị để thấy mục Doanh thu.' as "Kết quả";
