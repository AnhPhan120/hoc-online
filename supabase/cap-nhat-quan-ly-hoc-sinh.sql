-- Cập nhật: trang quản trị có mục Học sinh (tìm, xem lớp, sửa tên, khóa tài khoản).
-- Cách dùng: Supabase → SQL Editor → New query → dán TOÀN BỘ file → Run.
-- Không xóa dữ liệu nào. Chạy lại nhiều lần cũng không sao. Cài mới bằng schema.sql thì không cần file này.
begin;
-- Tài khoản học sinh bị quản trị viên khóa. Khóa theo Gmail nên em chưa đăng nhập lần nào cũng khóa được
create table if not exists private.tk_khoa (
  email_key text primary key,
  luc       timestamptz not null default now()
);
alter table private.tk_khoa enable row level security;
revoke all on private.tk_khoa from public, anon, authenticated;

-- Các hàm có từ trước, thêm phần kiểm tra tài khoản bị khóa
create or replace function private.my_key() returns text
language sql stable security definer set search_path = '' as $$
  select k.key
  from (select private.email_key(i.identity_data ->> 'email') as key from auth.identities i
        where i.user_id = auth.uid() and i.provider = 'google' limit 1) k
  where not exists (select 1 from private.tk_khoa x where x.email_key = k.key)      -- bị khóa thì mất hết quyền với các lớp
$$;
create or replace function private.bi_khoa() returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from private.tk_khoa x join auth.identities i on private.email_key(i.identity_data ->> 'email') = x.email_key
                 where i.user_id = auth.uid() and i.provider = 'google')
$$;
revoke all on function private.bi_khoa() from public, anon;
grant execute on function private.bi_khoa() to authenticated;       -- chỉ trả lời về chính người gọi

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
  if private.bi_khoa() then raise exception 'Tài khoản này đang bị khóa. Hãy hỏi giáo viên của bạn.'; end if;
  insert into public.profiles (id, email, email_key, full_name) values (auth.uid(), e, private.email_key(e), n)
    on conflict (id) do update set email = excluded.email, email_key = excluded.email_key,
      full_name = case when public.profiles.name_set then public.profiles.full_name else excluded.full_name end
    returning full_name, name_set, avatar into n, d, a;
  return json_build_object('id', auth.uid(), 'email', e, 'full_name', n, 'da_dat_ten', d, 'anh', a, 'is_teacher', private.is_teacher(), 'is_admin', private.is_admin(), 'gop_y', true,
    'ho_so_gv', exists (select 1 from private.ho_so_gv g where g.user_id = auth.uid()),
    'la_hoc_sinh', not private.is_teacher() and exists (select 1 from private.hoc_sinh x where x.user_id = auth.uid()),
    'xin_lai_luc', (select r.decided_at + interval '24 hours' from private.teacher_requests r where r.email_key = private.email_key(e) and r.status = 'tu_choi' and r.decided_at > now() - interval '24 hours'),
    'yeu_cau_gv', (select r.status from private.teacher_requests r where r.email_key = private.email_key(e)));
end $$;

create or replace function public.cap_giao_vien(p_email text) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if not private.is_admin() then raise exception 'Bạn không có quyền quản trị'; end if;
  if trim(p_email) !~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' then raise exception 'Email chưa đúng'; end if;
  insert into private.teachers (email_key, email) values (private.email_key(p_email), lower(trim(p_email)))
    on conflict (email_key) do update set email = excluded.email;
  delete from private.teacher_requests where email_key = private.email_key(p_email);
  delete from private.tk_khoa where email_key = private.email_key(p_email);      -- đã cấp quyền thì không còn bị khóa
end $$;

create or replace function public.con_dung() returns void
language plpgsql security definer set search_path = '' as $$
declare p timestamptz := date_trunc('minute', now());
begin
  if private.bi_khoa() then raise exception 'Tài khoản này đang bị khóa. Hãy hỏi giáo viên của bạn.'; end if;      -- trang đang mở thấy câu này thì tự thoát
  insert into private.lan_dung as l (user_id, luc) select p.id, now() from public.profiles p where p.id = auth.uid()
    on conflict (user_id) do update set luc = now() where l.luc < now() - interval '20 seconds';
  if exists (select 1 from private.nhip_dung n where n.phut = p) then return; end if;
  insert into private.nhip_dung (phut, gv, hs, lop) select p, x.gv, x.hs, x.lop from private.luc_nay() x on conflict do nothing;
  delete from private.nhip_dung n where n.phut < now() - interval '25 hours' and n.phut > (select min(d.phut) from private.nhip_dung d);
end $$;

-- ---------- Quản lý học sinh ở trang quản trị: tìm, xem lớp, sửa tên, khóa tài khoản. Không có bài làm hay điểm ----------
-- Học sinh: Gmail nằm trong nhóm lớp hoặc đã đăng ký học sinh, trừ giáo viên và quản trị viên
create or replace function private.cac_hoc_sinh() returns table (email_key text, email text, user_id uuid, ten text)
language sql stable security definer set search_path = '' as $$
  select k.key, coalesce(p.email, k.email), p.id, coalesce(p.full_name, k.email)
  from (select x.key, max(x.email) as email from (
          select m.email_key as key, m.email from public.class_members m
          union all select q.email_key, q.email from private.hoc_sinh h join public.profiles q on q.id = h.user_id) x group by x.key) k
  left join lateral (select q.id, q.email, q.full_name from public.profiles q where q.email_key = k.key limit 1) p on true
  where not exists (select 1 from private.teachers t where t.email_key = k.key) and not exists (select 1 from private.admins a where a.email_key = k.key)
$$;
-- Chữ thường, bỏ dấu: gõ "nguyen van an" vẫn tìm ra "Nguyễn Văn An"
create or replace function private.bo_dau(t text) returns text
language sql immutable set search_path = '' as $$
  select translate(regexp_replace(normalize(lower(coalesce(t, '')), NFD), '[\u0300-\u036f]', '', 'g'), 'đ', 'd')
$$;
revoke all on function private.cac_hoc_sinh(), private.bo_dau(text) from public, anon, authenticated;

-- p_loc: 'tat' là tất cả, 'khoa' là đang bị khóa, 'chua_lop' là chưa vào lớp nào. Mỗi lần trả 50 em, p_bo là số em đã hiện
create or replace function public.qt_hoc_sinh(p_tim text default '', p_loc text default 'tat', p_bo int default 0) returns json
language plpgsql stable security definer set search_path = '' as $$
declare t text := trim(regexp_replace(private.bo_dau(left(p_tim, 100)), '\s+', ' ', 'g'));
begin
  if not private.is_admin() then raise exception 'Bạn không có quyền quản trị'; end if;
  return (with hs as (
      select h.*, (select x.luc from private.tk_khoa x where x.email_key = h.email_key) as khoa_luc,
        (select count(*)::int from public.class_members m where m.email_key = h.email_key) as so_lop,
        (select l.luc from private.lan_dung l where l.user_id = h.user_id) as lan_cuoi
      from private.cac_hoc_sinh() h),
    loc as (select * from hs where (t = '' or strpos(private.bo_dau(hs.ten), t) > 0 or strpos(private.bo_dau(hs.email), t) > 0)
      and case p_loc when 'khoa' then hs.khoa_luc is not null when 'chua_lop' then hs.so_lop = 0 else true end)
    select json_build_object('tong', (select count(*) from hs), 'khoa', (select count(*) from hs where hs.khoa_luc is not null), 'chua_lop', (select count(*) from hs where hs.so_lop = 0),
      'hien', (select count(*) from loc),
      'ds', coalesce((select json_agg(json_build_object('email', d.email, 'ten', d.ten, 'da_vao', d.user_id is not null, 'so_lop', d.so_lop, 'lan_cuoi', d.lan_cuoi, 'khoa_luc', d.khoa_luc))
        from (select * from loc order by loc.lan_cuoi desc nulls last, loc.ten, loc.email_key limit 50 offset greatest(0, coalesce(p_bo, 0))) d), '[]')));
end $$;

create or replace function public.qt_hs_lop(p_email text) returns table (ten text, giao_vien text, vao_luc timestamptz)
language plpgsql stable security definer set search_path = '' as $$
begin
  if not private.is_admin() then raise exception 'Bạn không có quyền quản trị'; end if;
  return query select c.name, c.teacher_name, m.added_at from public.class_members m join public.classes c on c.id = m.class_id
    where m.email_key = private.email_key(p_email) and exists (select 1 from private.cac_hoc_sinh() h where h.email_key = m.email_key) order by m.added_at;
end $$;

-- Học sinh chỉ nhập tên được một lần, gõ sai thì quản trị viên sửa giúp
create or replace function public.qt_hs_ten(p_email text, p_ten text) returns text
language plpgsql security definer set search_path = '' as $$
declare h record; n text;
begin
  if not private.is_admin() then raise exception 'Bạn không có quyền quản trị'; end if;
  select * into h from private.cac_hoc_sinh() x where x.email_key = private.email_key(p_email);
  if h.email_key is null then raise exception 'Không tìm thấy học sinh này'; end if;
  if h.user_id is null then raise exception 'Em này chưa đăng nhập lần nào. Em sẽ tự nhập họ tên ở lần đầu đăng nhập.'; end if;
  n := regexp_replace(coalesce(p_ten, ''), '[\s\u00a0]+', ' ', 'g');
  n := trim(regexp_replace(n, '[\u0001-\u001f\u007f-\u009f\u200b-\u200f\u2028-\u202e\u2060-\u206f\ufeff]', '', 'g'));
  if char_length(n) < 2 or char_length(n) > 50 or n !~ '[^0-9[:space:][:punct:]]' then raise exception 'Họ tên cần từ 2 đến 50 ký tự và có chữ cái.'; end if;
  update public.profiles set full_name = n, name_set = true where id = h.user_id;
  update private.join_requests set full_name = n where email_key = h.email_key;
  return n;
end $$;

create or replace function public.qt_hs_khoa(p_email text, p_khoa boolean) returns void
language plpgsql security definer set search_path = '' as $$
declare k text := private.email_key(p_email);
begin
  if not private.is_admin() then raise exception 'Bạn không có quyền quản trị'; end if;
  if p_khoa is null then raise exception 'Hãy chọn khóa hoặc mở khóa'; end if;
  if not p_khoa then delete from private.tk_khoa where email_key = k; return; end if;
  if not exists (select 1 from private.cac_hoc_sinh() x where x.email_key = k) then raise exception 'Chỉ khóa được tài khoản học sinh'; end if;
  insert into private.tk_khoa (email_key) values (k) on conflict do nothing;
end $$;
revoke all on function public.qt_hoc_sinh(text, text, int), public.qt_hs_lop(text), public.qt_hs_ten(text, text), public.qt_hs_khoa(text, boolean) from public, anon;
grant execute on function public.qt_hoc_sinh(text, text, int), public.qt_hs_lop(text), public.qt_hs_ten(text, text), public.qt_hs_khoa(text, boolean) to authenticated;

notify pgrst, 'reload schema';
commit;
select 'ĐÃ XONG. Mở trang quản trị → Học sinh để dùng.' as "Kết quả";
