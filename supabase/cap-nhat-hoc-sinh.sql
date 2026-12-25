-- Cập nhật cho database đang chạy: tài khoản đã đăng ký là học sinh thì không tự đăng ký giáo viên được.
-- Chạy sau cap-nhat-ho-so-gv.sql.
-- Cách dùng: Supabase → SQL Editor → New query → dán TOÀN BỘ file → Run.
-- Không mất dữ liệu đang có, giáo viên cũ vẫn dùng bình thường, chạy lại nhiều lần cũng được. Nội dung này đã có sẵn trong schema.sql.
begin;
-- Tài khoản đã đăng ký là học sinh (nhập họ tên học sinh hoặc xin vào lớp) thì không tự đăng ký giáo viên được nữa
do $$ begin
  if to_regclass('private.hoc_sinh') is null then
    create table private.hoc_sinh (
      user_id uuid primary key references public.profiles (id) on delete cascade,
      luc     timestamptz not null default now()
    );
    -- học sinh có từ trước: chỉ xét một lần lúc tạo bảng. Bỏ qua giáo viên, quản trị viên và người từng có lớp riêng
    insert into private.hoc_sinh (user_id) select p.id from public.profiles p
      where not exists (select 1 from private.teachers t where t.email_key = p.email_key)
        and not exists (select 1 from private.admins a where a.email_key = p.email_key)
        and not exists (select 1 from public.classes c where c.teacher_id = p.id)
        and (exists (select 1 from public.class_members m where m.email_key = p.email_key)
          or exists (select 1 from private.join_requests j where j.email_key = p.email_key)
          or (p.name_set and not exists (select 1 from private.ho_so_gv g where g.user_id = p.id)
                         and not exists (select 1 from private.teacher_requests r where r.email_key = p.email_key)));
  end if;
end $$;
alter table private.hoc_sinh enable row level security;
revoke all on private.hoc_sinh from public, anon, authenticated;

-- Ghi tài khoản đang đăng nhập là học sinh. Giáo viên, quản trị viên và người đang chờ duyệt giáo viên thì không ghi
create or replace function private.ghi_hoc_sinh() returns void
language plpgsql security definer set search_path = '' as $$
begin
  if private.is_teacher() or private.is_admin() or exists (select 1 from private.teacher_requests r where r.email_key = private.my_key() and r.status in ('cho', 'bo_sung')) then return; end if;
  insert into private.hoc_sinh (user_id) select p.id from public.profiles p where p.id = auth.uid() on conflict do nothing;
end $$;
revoke all on function private.ghi_hoc_sinh() from public, anon, authenticated;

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
    'la_hoc_sinh', not private.is_teacher() and exists (select 1 from private.hoc_sinh x where x.user_id = auth.uid()),
    'xin_lai_luc', (select r.decided_at + interval '24 hours' from private.teacher_requests r where r.email_key = private.email_key(e) and r.status = 'tu_choi' and r.decided_at > now() - interval '24 hours'),
    'yeu_cau_gv', (select r.status from private.teacher_requests r where r.email_key = private.email_key(e)));
end $$;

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
  else perform private.ghi_hoc_sinh();
  end if;
  return n;
end $$;

create or replace function public.xin_lam_giao_vien() returns text
language plpgsql security definer set search_path = '' as $$
declare k text := private.my_key(); p public.profiles;
begin
  select * into p from public.profiles where id = auth.uid();
  if k is null or p.id is null then raise exception 'Hãy đăng nhập bằng tài khoản Google'; end if;
  if private.is_teacher() then return 'da_co'; end if;
  if exists (select 1 from private.hoc_sinh x where x.user_id = p.id) then raise exception 'Gmail này đã đăng ký là học sinh nên không đăng ký giáo viên được. Hãy dùng Gmail khác.'; end if;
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
    if exists (select 1 from private.hoc_sinh x where x.user_id = u) then raise exception 'Gmail này đã đăng ký là học sinh nên không duyệt được. Hãy bấm Từ chối.'; end if;
    if not exists (select 1 from private.ho_so_gv g where g.user_id = u) then raise exception 'Người này chưa gửi thông tin giáo viên nên chưa duyệt được'; end if;
    perform public.cap_giao_vien(p_email);
    update private.ho_so_gv set xac_minh_luc = case when cardinality(bang) > 0 then now() end where user_id = u;
    update public.profiles p set full_name = g.ho_ten, name_set = true from private.ho_so_gv g where g.user_id = u and p.id = u;
  else update private.teacher_requests set status = 'tu_choi', decided_at = now() where email_key = k;
    delete from private.ho_so_gv where user_id = u;                 -- không duyệt thì không giữ số điện thoại, bằng cấp
  end if;
end $$;

create or replace function public.xin_vao_lop(p_code text) returns json
language plpgsql security definer set search_path = '' as $$
declare k text := private.my_key(); p public.profiles; c public.classes;
begin
  select * into p from public.profiles where id = auth.uid();
  if k is null or p.id is null then raise exception 'Hãy đăng nhập bằng tài khoản Google'; end if;
  select * into c from public.classes x where x.code = upper(regexp_replace(coalesce(p_code, ''), '[^A-Za-z0-9]', '', 'g'));
  if c.id is null then raise exception 'Không có lớp nào dùng mã này. Hãy hỏi lại giáo viên.'; end if;
  if c.teacher_id = auth.uid() then raise exception 'Đây là lớp của bạn.'; end if;
  if private.in_class(c.id) then return json_build_object('trang_thai', 'da_vao', 'ten', c.name); end if;
  if exists (select 1 from private.join_requests r where r.class_id = c.id and r.email_key = k
             and r.status = 'tu_choi' and r.decided_at > now() - interval '24 hours') then
    raise exception 'Giáo viên chưa đồng ý yêu cầu trước. Bạn gửi lại được sau 24 giờ.';
  end if;
  if (select count(*) from private.join_requests r where r.email_key = k and r.status = 'cho' and r.class_id <> c.id) >= 20 then
    raise exception 'Bạn đang có quá nhiều yêu cầu chờ. Hãy đợi giáo viên trả lời.';
  end if;
  insert into private.join_requests (class_id, email_key, email, full_name) values (c.id, k, p.email, p.full_name)
    on conflict (class_id, email_key) do update set email = excluded.email, full_name = excluded.full_name,
      status = 'cho', requested_at = now(), decided_at = null
      where private.join_requests.status = 'tu_choi';
  perform private.ghi_hoc_sinh();
  return json_build_object('trang_thai', 'cho', 'ten', c.name);
end $$;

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
  if not gv and exists (select 1 from private.hoc_sinh x where x.user_id = p.id) then raise exception 'Gmail này đã đăng ký là học sinh nên không đăng ký giáo viên được. Hãy dùng Gmail khác.'; end if;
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
notify pgrst, 'reload schema';
commit;
select 'ĐÃ XONG. Tải lại trang Meet Team. Số tài khoản học sinh đã ghi: ' || count(*) as "Kết quả" from private.hoc_sinh;
