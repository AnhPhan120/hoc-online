-- Cập nhật cho database đang chạy: hồ sơ bắt buộc khi đăng ký giáo viên (họ tên thật, số điện thoại, môn dạy, bằng cấp khi cần).
-- Chạy sau cap-nhat-quan-tri.sql, và sau khi bản web mới đã lên.
-- Cách dùng: Supabase → SQL Editor → New query → dán TOÀN BỘ file → Run.
-- Không mất dữ liệu đang có, giáo viên cũ vẫn dùng bình thường, chạy lại nhiều lần cũng được. Nội dung này đã có sẵn trong schema.sql.
begin;
-- Hồ sơ giáo viên: bắt buộc có trước khi được duyệt. Chỉ quản trị viên và chính người đó xem được
create table if not exists private.ho_so_gv (
  user_id      uuid primary key references public.profiles (id) on delete cascade,
  ho_ten       text not null,
  sdt          text not null,
  mon          text[] not null,
  bang         text[] not null default '{}',                       -- ảnh bằng cấp đã nén, tối đa 2 ảnh
  luc          timestamptz not null default now(),
  xac_minh_luc timestamptz                                         -- quản trị viên duyệt khi đã có ảnh bằng cấp
);
alter table private.ho_so_gv enable row level security;
revoke all on private.ho_so_gv from public, anon, authenticated;
-- 'bo_sung': quản trị viên muốn xem thêm bằng cấp
alter table private.teacher_requests drop constraint if exists teacher_requests_status_check;
alter table private.teacher_requests add constraint teacher_requests_status_check check (status in ('cho', 'tu_choi', 'bo_sung'));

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
    'ho_so_gv', exists (select 1 from private.ho_so_gv g where g.user_id = auth.uid()),
    'xin_lai_luc', (select r.decided_at + interval '24 hours' from private.teacher_requests r where r.email_key = private.email_key(e) and r.status = 'tu_choi' and r.decided_at > now() - interval '24 hours'),
    'yeu_cau_gv', (select r.status from private.teacher_requests r where r.email_key = private.email_key(e)));
end $$;

create or replace function public.xin_lam_giao_vien() returns text
language plpgsql security definer set search_path = '' as $$
declare k text := private.my_key(); p public.profiles;
begin
  select * into p from public.profiles where id = auth.uid();
  if k is null or p.id is null then raise exception 'Hãy đăng nhập bằng tài khoản Google'; end if;
  if private.is_teacher() then return 'da_co'; end if;
  if exists (select 1 from private.teacher_requests r
             where r.email_key = k and r.status = 'tu_choi' and r.decided_at > now() - interval '24 hours') then
    raise exception 'Yêu cầu trước đã bị từ chối. Bạn gửi lại được sau 24 giờ.';
  end if;
  if not exists (select 1 from private.ho_so_gv g where g.user_id = p.id) then
    raise exception 'Hãy tải lại trang rồi điền thông tin giáo viên.';
  end if;
  insert into private.teacher_requests (email_key, email, full_name) values (k, p.email, p.full_name)
    on conflict (email_key) do update set email = excluded.email, full_name = excluded.full_name,
      status = 'cho', requested_at = now(), decided_at = null
      where private.teacher_requests.status in ('tu_choi', 'bo_sung');
  return 'cho';
end $$;

create or replace function public.tra_loi_yeu_cau(p_email text, p_dong_y boolean) returns void
language plpgsql security definer set search_path = '' as $$
declare k text := private.email_key(p_email); u uuid := (select p.id from public.profiles p where p.email_key = private.email_key(p_email) limit 1);
begin
  if not private.is_admin() then raise exception 'Bạn không có quyền quản trị'; end if;
  if p_dong_y is null then raise exception 'Hãy chọn duyệt hoặc từ chối'; end if;
  if not exists (select 1 from private.teacher_requests r where r.email_key = k and r.status in ('cho', 'bo_sung')) then
    raise exception 'Yêu cầu này không còn nữa';
  end if;
  if p_dong_y then
    if not exists (select 1 from private.ho_so_gv g where g.user_id = u) then raise exception 'Người này chưa gửi thông tin giáo viên nên chưa duyệt được'; end if;
    perform public.cap_giao_vien(p_email);
    update private.ho_so_gv set xac_minh_luc = case when cardinality(bang) > 0 then now() end where user_id = u;
    update public.profiles p set full_name = g.ho_ten, name_set = true from private.ho_so_gv g where g.user_id = u and p.id = u;
  else update private.teacher_requests set status = 'tu_choi', decided_at = now() where email_key = k;
    delete from private.ho_so_gv where user_id = u;                 -- không duyệt thì không giữ số điện thoại, bằng cấp
  end if;
end $$;

-- Gửi hồ sơ giáo viên. Email lấy từ tài khoản Google đã xác minh. Thiếu thông tin thì không tạo yêu cầu
create or replace function public.gui_ho_so_gv(p_ho_ten text, p_sdt text, p_mon text[], p_bang text[]) returns text
language plpgsql security definer set search_path = '' as $$
declare k text := private.my_key(); p public.profiles; gv boolean := private.is_teacher(); tt text; an text := '[\u0001-\u001f\u007f-\u009f\u200b-\u200f\u2028-\u202e\u2060-\u206f\ufeff]';
  ten text := trim(regexp_replace(regexp_replace(coalesce(p_ho_ten, ''), '[\s\u00a0]+', ' ', 'g'), an, '', 'g'));
  so text := regexp_replace(regexp_replace(coalesce(p_sdt, ''), '[^0-9+]', '', 'g'), '^(\+84|84)0?', '0');
  m text[]; b text[] := coalesce(p_bang, '{}');
begin
  select * into p from public.profiles where id = auth.uid() for update;
  if k is null or p.id is null then raise exception 'Hãy đăng nhập bằng tài khoản Google'; end if;
  if private.is_admin() then return 'da_co'; end if;
  tt := (select r.status from private.teacher_requests r where r.email_key = k);
  if exists (select 1 from private.ho_so_gv g where g.user_id = p.id) and (gv or tt = 'cho') then raise exception 'Bạn đã gửi thông tin này rồi.'; end if;
  if char_length(ten) > 50 or ten !~ '^\S+( \S+)+$' or ten ~ '[0-9<>@]' then raise exception 'Hãy nhập đủ họ và tên thật, tối đa 50 ký tự.'; end if;
  if so !~ '^0[35789][0-9]{8}$' then raise exception 'Số điện thoại chưa đúng. Hãy nhập số di động 10 chữ số.'; end if;
  select coalesce(array_agg(distinct x.t), '{}') into m from (select trim(regexp_replace(regexp_replace(y, '\s+', ' ', 'g'), an, '', 'g')) t from unnest(p_mon) y) x where x.t <> '';
  if cardinality(m) not between 1 and 10 or exists (select 1 from unnest(m) y where char_length(y) > 40) then raise exception 'Hãy chọn từ 1 đến 10 môn bạn dạy.'; end if;
  if cardinality(b) > 2 or exists (select 1 from unnest(b) y where y is null or char_length(y) > 500000 or y !~ '^data:image/(jpeg|png|webp);base64,[A-Za-z0-9+/]+=*$') then
    raise exception 'Ảnh bằng cấp không hợp lệ. Chọn tối đa 2 ảnh JPG hoặc PNG.'; end if;
  if tt = 'bo_sung' and cardinality(b) = 0 then raise exception 'Quản trị viên cần xem bằng cấp. Hãy tải ảnh lên.'; end if;
  insert into private.ho_so_gv as g (user_id, ho_ten, sdt, mon, bang) values (p.id, ten, so, m, b)
    on conflict (user_id) do update set ho_ten = excluded.ho_ten, sdt = excluded.sdt, mon = excluded.mon, bang = excluded.bang, luc = now(), xac_minh_luc = null;
  if gv then return 'da_co'; end if;                                 -- giáo viên cũ bổ sung hồ sơ, không cần duyệt lại
  -- học sinh chỉ được nhập tên một lần, nên ai đã có tên thì giữ nguyên tới khi được duyệt
  update public.profiles set full_name = ten, name_set = true where id = p.id and not name_set;
  update private.teacher_requests set full_name = ten where email_key = k;
  return public.xin_lam_giao_vien();
end $$;

-- Người đang được yêu cầu bổ sung xem lại phần mình đã điền
create or replace function public.ho_so_cua_toi() returns json
language sql stable security definer set search_path = '' as $$
  select json_build_object('ho_ten', g.ho_ten, 'sdt', g.sdt, 'mon', g.mon) from private.ho_so_gv g where g.user_id = auth.uid()
$$;

-- Quản trị viên: hồ sơ của người đang chờ và của giáo viên. Ảnh bằng cấp chỉ tải khi bấm xem
create or replace function public.qt_ho_so() returns table (email text, ho_ten text, sdt text, mon text[], so_anh int, luc timestamptz, xac_minh_luc timestamptz, trang_thai text, xin_luc timestamptz)
language plpgsql stable security definer set search_path = '' as $$
begin
  if not private.is_admin() then raise exception 'Bạn không có quyền quản trị'; end if;
  return query select x.email, g.ho_ten, g.sdt, g.mon, coalesce(cardinality(g.bang), 0), g.luc, g.xac_minh_luc, x.tt, x.xl
    from (select coalesce(t.email, t.email_key) email, t.email_key, 'giao_vien' tt, null::timestamptz xl from private.teachers t
          union all select r.email, r.email_key, r.status, r.requested_at from private.teacher_requests r
            where r.status in ('cho', 'bo_sung') and not exists (select 1 from private.teachers t where t.email_key = r.email_key)) x
    left join lateral (select h.* from private.ho_so_gv h join public.profiles p on p.id = h.user_id where p.email_key = x.email_key limit 1) g on true
    order by x.xl;
end $$;
create or replace function public.qt_bang_cap(p_email text) returns text[]
language plpgsql stable security definer set search_path = '' as $$
begin
  if not private.is_admin() then raise exception 'Bạn không có quyền xem bằng cấp'; end if;
  return (select g.bang from private.ho_so_gv g join public.profiles p on p.id = g.user_id where p.email_key = private.email_key(p_email) limit 1);
end $$;
create or replace function public.qt_xoa_bang_cap(p_email text) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if not private.is_admin() then raise exception 'Bạn không có quyền xóa bằng cấp'; end if;
  update private.ho_so_gv g set bang = '{}' from public.profiles p where p.id = g.user_id and p.email_key = private.email_key(p_email);
end $$;
create or replace function public.qt_xin_bang_cap(p_email text) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if not private.is_admin() then raise exception 'Bạn không có quyền quản trị'; end if;
  update private.teacher_requests set status = 'bo_sung', decided_at = now() where email_key = private.email_key(p_email) and status = 'cho';
  if not found then raise exception 'Yêu cầu này không còn nữa'; end if;
end $$;
revoke all on function public.gui_ho_so_gv(text, text, text[], text[]), public.ho_so_cua_toi(), public.qt_ho_so(), public.qt_bang_cap(text), public.qt_xoa_bang_cap(text), public.qt_xin_bang_cap(text) from public, anon;
grant execute on function public.gui_ho_so_gv(text, text, text[], text[]), public.ho_so_cua_toi(), public.qt_ho_so(), public.qt_bang_cap(text), public.qt_xoa_bang_cap(text), public.qt_xin_bang_cap(text) to authenticated;

notify pgrst, 'reload schema';
commit;
select 'ĐÃ XONG. Tải lại trang Meet Team để dùng hồ sơ giáo viên.' as "Kết quả";
