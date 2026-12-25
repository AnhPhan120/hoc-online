-- Cập nhật cho database đang chạy: trang quản trị (tổng quan, giáo viên, góp ý, thông báo) và tài khoản nhận ủng hộ.
-- Chạy sau cap-nhat-pro.sql.
-- Cách dùng: Supabase → SQL Editor → New query → dán TOÀN BỘ file → Run.
-- Chỉ thêm phần mới, không mất dữ liệu đang có, chạy lại nhiều lần cũng được. Nội dung này đã có sẵn trong schema.sql.
begin;
-- ---------- Trang quản trị: chỉ quản trị viên gọi được. Chỉ có số lượng, không có bài làm hay điểm của học sinh ----------
-- Lần dùng gần nhất: mỗi lần mở web, dòng profiles của người đó được ghi lại nên ghi luôn ở đây.
-- Để ở bảng riêng vì giáo viên và bạn cùng lớp đọc được bảng profiles.
create table if not exists private.lan_dung (
  user_id uuid primary key references public.profiles (id) on delete cascade,
  luc     timestamptz not null default now()
);
create or replace function private.on_dung() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if new.id = auth.uid() then
    insert into private.lan_dung as l (user_id, luc) values (new.id, now())
      on conflict (user_id) do update set luc = now() where l.luc < now() - interval '5 minutes';
  end if;
  return null;
end $$;
drop trigger if exists lan_dung on public.profiles;
create trigger lan_dung after insert or update on public.profiles for each row execute function private.on_dung();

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
    'db_mb', round(db / 1048576, 1), 'han_db', coalesce(han_db, 500), 'kho_mb', round(kho / 1048576, 1), 'han_file', coalesce(han_file, 1024));
end $$;

create or replace function public.qt_giao_vien() returns table (email text, full_name text, added_at timestamptz, so_lop int, so_hs int, lan_cuoi timestamptz)
language plpgsql stable security definer set search_path = '' as $$
begin
  if not private.is_admin() then raise exception 'Bạn không có quyền quản trị'; end if;
  return query select coalesce(t.email, t.email_key), p.full_name, t.added_at,
      (select count(*)::int from public.classes c where c.teacher_id = p.id),
      (select count(distinct m.email_key)::int from public.class_members m join public.classes c on c.id = m.class_id where c.teacher_id = p.id),
      (select l.luc from private.lan_dung l where l.user_id = p.id)
    from private.teachers t left join lateral (select x.id, x.full_name from public.profiles x where x.email_key = t.email_key limit 1) p on true
    order by t.added_at;
end $$;

-- Góp ý: đánh dấu đã xử lý
alter table private.gop_y add column if not exists xu_ly_luc timestamptz;
create or replace function public.qt_gop_y() returns table (id bigint, ten text, email text, vai text, noi_dung text, luc timestamptz, xu_ly_luc timestamptz)
language plpgsql stable security definer set search_path = '' as $$
begin
  if not private.is_admin() then raise exception 'Bạn không có quyền xem góp ý'; end if;
  return query select g.id, g.ten, g.email, g.vai, g.noi_dung, g.luc, g.xu_ly_luc from private.gop_y g
    order by (g.xu_ly_luc is not null), g.id desc limit 300;
end $$;
create or replace function public.qt_xu_ly_gop_y(p_id bigint, p_xong boolean) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if not private.is_admin() then raise exception 'Bạn không có quyền sửa góp ý'; end if;
  update private.gop_y g set xu_ly_luc = case when p_xong then coalesce(g.xu_ly_luc, now()) end where g.id = p_id;
  if not found then raise exception 'Góp ý này không còn nữa'; end if;
end $$;

-- Thông báo cho mọi giáo viên: mỗi lúc chỉ có một tin, tin mới thay tin cũ
create table if not exists private.thong_bao (
  mot      boolean primary key default true check (mot),
  noi_dung text not null,
  luc      timestamptz not null default now(),
  het_luc  timestamptz                                               -- trống là hiện tới khi gỡ
);
create or replace function public.thong_bao() returns json
language plpgsql stable security definer set search_path = '' as $$
begin
  if not private.is_teacher() then raise exception 'Bạn không có quyền xem thông báo'; end if;
  return (select json_build_object('noi_dung', t.noi_dung, 'luc', t.luc, 'het_luc', t.het_luc) from private.thong_bao t
    where t.het_luc is null or t.het_luc > now());
end $$;
create or replace function public.qt_dat_thong_bao(p_noi_dung text, p_gio int) returns void
language plpgsql security definer set search_path = '' as $$
declare n text := trim(regexp_replace(regexp_replace(coalesce(p_noi_dung, ''), '[\u0001-\u0009\u000b-\u001f\u007f-\u009f\u200b-\u200f\u2028-\u202e\u2060-\u206f\ufeff]', '', 'g'), '\n{3,}', E'\n\n', 'g'), E' \n');
begin
  if not private.is_admin() then raise exception 'Bạn không có quyền gửi thông báo'; end if;
  if n = '' then delete from private.thong_bao where mot; return; end if;
  if char_length(n) > 500 then raise exception 'Thông báo tối đa 500 ký tự.'; end if;
  if p_gio is not null and p_gio not between 1 and 720 then raise exception 'Thời gian hiện từ 1 giờ đến 30 ngày.'; end if;
  insert into private.thong_bao (mot, noi_dung, het_luc) values (true, n, now() + make_interval(hours => p_gio))
    on conflict (mot) do update set noi_dung = excluded.noi_dung, het_luc = excluded.het_luc, luc = now();
end $$;

alter table private.lan_dung  enable row level security;
alter table private.thong_bao enable row level security;
alter table private.kt_thu_ma enable row level security;
revoke all on private.lan_dung, private.thong_bao from public, anon, authenticated;
revoke all on function private.on_dung() from public, anon, authenticated;
revoke all on function public.qt_tong_quan(), public.qt_giao_vien(), public.qt_gop_y(), public.qt_xu_ly_gop_y(bigint, boolean), public.thong_bao(), public.qt_dat_thong_bao(text, int) from public, anon;
grant execute on function public.qt_tong_quan(), public.qt_giao_vien(), public.qt_gop_y(), public.qt_xu_ly_gop_y(bigint, boolean), public.thong_bao(), public.qt_dat_thong_bao(text, int) to authenticated;

-- Tài khoản nhận ủng hộ: giáo viên xem và sao chép được số tài khoản
alter table private.ung_ho add column if not exists ngan_hang text not null default '';
alter table private.ung_ho add column if not exists ten_tk    text not null default '';
alter table private.ung_ho add column if not exists so_tk     text not null default '';
create or replace function public.ma_qr() returns json
language plpgsql stable security definer set search_path = '' as $$
declare u private.ung_ho;
begin
  if not private.is_teacher() then raise exception 'Bạn không có quyền xem mã QR'; end if;
  select * into u from private.ung_ho;
  return json_build_object('qr', u.qr, 'ghi_chu', coalesce(u.ghi_chu, ''), 'ngan_hang', coalesce(u.ngan_hang, ''), 'ten_tk', coalesce(u.ten_tk, ''), 'so_tk', coalesce(u.so_tk, ''));
end $$;

-- Lưu mã QR và tài khoản nhận ủng hộ cùng một lần. Số tài khoản bỏ dấu cách, dấu chấm, dấu gạch để dán vào app ngân hàng được ngay
create or replace function public.qt_dat_ung_ho(p_qr text, p_ngan_hang text, p_ten text, p_so text) returns void
language plpgsql security definer set search_path = '' as $$
declare an text := '[\u0001-\u001f\u007f-\u009f\u200b-\u200f\u2028-\u202e\u2060-\u206f\ufeff]';
  nh text := trim(regexp_replace(regexp_replace(coalesce(p_ngan_hang, ''), '\s+', ' ', 'g'), an, '', 'g'));
  ten text := trim(regexp_replace(regexp_replace(coalesce(p_ten, ''), '\s+', ' ', 'g'), an, '', 'g'));
  so text := regexp_replace(regexp_replace(coalesce(p_so, ''), an, '', 'g'), '[\s.-]', '', 'g');
begin
  if not private.is_admin() then raise exception 'Bạn không có quyền đổi mã QR'; end if;
  if coalesce(p_qr, '') <> '' and (char_length(p_qr) > 300000 or p_qr !~ '^data:image/(jpeg|png|webp);base64,[A-Za-z0-9+/]+=*$') then
    raise exception 'Ảnh không hợp lệ. Hãy chọn ảnh khác.';
  end if;
  if char_length(nh) > 60 or char_length(ten) > 60 then raise exception 'Tên ngân hàng và tên tài khoản tối đa 60 ký tự.'; end if;
  if so <> '' and so !~ '^[A-Za-z0-9]{4,30}$' then raise exception 'Số tài khoản chỉ gồm chữ số hoặc chữ cái không dấu, từ 4 đến 30 ký tự.'; end if;
  if (so = '') <> (ten = '') then raise exception 'Hãy nhập đủ tên tài khoản và số tài khoản.'; end if;
  insert into private.ung_ho (mot, qr, ghi_chu, ngan_hang, ten_tk, so_tk) values (true, nullif(p_qr, ''), '', nh, ten, so)
    on conflict (mot) do update set qr = excluded.qr, ghi_chu = '', ngan_hang = excluded.ngan_hang, ten_tk = excluded.ten_tk, so_tk = excluded.so_tk, luc = now();
end $$;
revoke all on function public.qt_dat_ung_ho(text, text, text, text) from public, anon;
grant execute on function public.qt_dat_ung_ho(text, text, text, text) to authenticated;

-- Tìm nhanh hơn khi có nhiều lớp và nhiều bài
create index if not exists classes_teacher on public.classes (teacher_id);
create index if not exists submissions_student on public.submissions (student_id);
create index if not exists exam_attempts_student on public.exam_attempts (student_id);
create index if not exists kt_thu_ma_student on private.kt_thu_ma (student_id);

-- Để web nhận ra các hàm mới ngay, không phải chờ
notify pgrst, 'reload schema';
commit;
select 'Đã cập nhật xong. Mở lại web để dùng trang quản trị.' as "Kết quả";
