-- =====================================================================
--  LỚP HỌC P2P – cơ sở dữ liệu cho phần nhóm lớp, cuộc họp và bài tập
--  Cách dùng: Supabase → SQL Editor → New query → dán TOÀN BỘ file → Run.
--  Chạy lại nhiều lần không mất dữ liệu.
--
--  Nguyên tắc bảo mật (do database kiểm tra, không phụ thuộc giao diện web):
--   * Chưa đăng nhập        → không đọc / ghi được gì.
--   * Học sinh              → chỉ thấy nhóm lớp có mình, và CHỈ bài nộp của chính mình.
--   * Mã lớp học            → chỉ để gửi yêu cầu vào lớp; giáo viên của lớp đồng ý thì học sinh mới thấy lớp.
--   * Giáo viên             → chỉ quản lý nhóm lớp do mình tạo.
--   * Quản trị viên         → người duy nhất cấp / thu hồi quyền giáo viên (ngay trên web).
--   * Xin làm giáo viên     → chỉ tạo một yêu cầu chờ duyệt, không tự có thêm quyền gì.
--   * Quyền quản trị viên   → chỉ đặt được trong SQL Editor (xem file quan-tri-vien.sql).
-- =====================================================================

create schema if not exists private;
revoke all on schema private from public;
grant usage on schema private to authenticated;

-- Chuẩn hóa email để so khớp: Gmail coi a.b@gmail.com và ab@gmail.com là một
create or replace function private.email_key(e text) returns text
language sql immutable set search_path = '' as $$
  select case
    when split_part(lower(trim(e)), '@', 2) in ('gmail.com', 'googlemail.com')
      then replace(split_part(split_part(lower(trim(e)), '@', 1), '+', 1), '.', '') || '@gmail.com'
    else lower(trim(e))
  end
$$;

-- ---------- Bảng ----------
create table if not exists private.teachers (
  email_key text primary key,
  added_at  timestamptz not null default now()
);

alter table private.teachers add column if not exists email text;

create table if not exists private.admins (
  email_key text primary key
);

-- Yêu cầu làm giáo viên: mỗi Gmail tối đa một dòng, duyệt xong thì xóa
create table if not exists private.teacher_requests (
  email_key    text primary key,
  email        text not null,
  full_name    text not null,
  status       text not null default 'cho' check (status in ('cho', 'tu_choi')),
  requested_at timestamptz not null default now(),
  decided_at   timestamptz
);

create table if not exists public.profiles (
  id        uuid primary key references auth.users (id) on delete cascade,
  email     text not null,
  email_key text not null,
  full_name text not null
);
-- true = học sinh đã tự nhập họ tên (chỉ một lần), từ đó không lấy tên Google nữa
alter table public.profiles add column if not exists name_set boolean not null default false;
-- ảnh đại diện: ảnh vuông nhỏ đã nén, lưu thẳng dạng data URL (tối đa 12.000 ký tự)
alter table public.profiles add column if not exists avatar text;

create table if not exists public.classes (
  id           uuid primary key default gen_random_uuid(),
  name         text not null check (char_length(trim(name)) between 1 and 80),
  teacher_id   uuid not null default auth.uid() references auth.users (id) on delete cascade,
  teacher_name text not null default '',
  created_at   timestamptz not null default now()
);

create table if not exists public.class_members (
  class_id  uuid not null references public.classes (id) on delete cascade,
  email     text not null check (email ~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' and char_length(email) <= 200),
  email_key text not null default '',
  added_at  timestamptz not null default now(),
  primary key (class_id, email_key)
);
create index if not exists class_members_key on public.class_members (email_key);

-- Yêu cầu vào lớp bằng mã lớp học: mỗi Gmail một dòng cho mỗi lớp, vào lớp rồi thì xóa
create table if not exists private.join_requests (
  class_id     uuid not null references public.classes (id) on delete cascade,
  email_key    text not null,
  email        text not null,
  full_name    text not null,
  status       text not null default 'cho' check (status in ('cho', 'tu_choi')),
  requested_at timestamptz not null default now(),
  decided_at   timestamptz,
  primary key (class_id, email_key)
);
create index if not exists join_requests_key on private.join_requests (email_key);

create table if not exists public.meetings (
  id         uuid primary key default gen_random_uuid(),
  class_id   uuid not null references public.classes (id) on delete cascade,
  title      text not null default 'Buổi học' check (char_length(title) between 1 and 120),
  code       text not null check (code ~ '^[A-Z0-9]{6}$'),
  started_at timestamptz not null default now(),
  last_seen  timestamptz not null default now(),
  ended_at   timestamptz
);
create index if not exists meetings_class on public.meetings (class_id, started_at desc);

create table if not exists public.assignments (
  id         uuid primary key default gen_random_uuid(),
  class_id   uuid not null references public.classes (id) on delete cascade,
  title      text not null check (char_length(trim(title)) between 1 and 150),
  body       text not null default '' check (char_length(body) <= 10000),
  files      jsonb not null default '[]',
  due_at     timestamptz,
  created_at timestamptz not null default now()
);
create index if not exists assignments_class on public.assignments (class_id, created_at desc);

create table if not exists public.submissions (
  id            uuid primary key default gen_random_uuid(),
  assignment_id uuid not null references public.assignments (id) on delete cascade,
  student_id    uuid not null default auth.uid() references auth.users (id) on delete cascade,
  note          text not null default '' check (char_length(note) <= 10000),
  files         jsonb not null default '[]',
  submitted_at  timestamptz not null default now(),
  grade         numeric(4, 2) check (grade between 0 and 10),
  feedback      text not null default '' check (char_length(feedback) <= 5000),
  graded_at     timestamptz,
  unique (assignment_id, student_id)
);

-- ---------- Hàm kiểm tra quyền (đặt ở schema private, web không gọi trực tiếp được) ----------
-- Chỉ tin email do Google xác nhận, không tin email người dùng tự khai.
create or replace function private.my_key() returns text
language sql stable security definer set search_path = '' as $$
  select private.email_key(i.identity_data ->> 'email')
  from auth.identities i
  where i.user_id = auth.uid() and i.provider = 'google'
  limit 1
$$;

create or replace function private.is_admin() returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from private.admins a where a.email_key = private.my_key())
$$;

create or replace function private.is_teacher() returns boolean
language sql stable security definer set search_path = '' as $$
  select private.is_admin() or exists (select 1 from private.teachers t where t.email_key = private.my_key())
$$;

create or replace function private.owns_class(c uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  -- bị thu hồi quyền giáo viên thì mất luôn quyền với các nhóm đã tạo
  select private.is_teacher() and exists (select 1 from public.classes k where k.id = c and k.teacher_id = auth.uid())
$$;

create or replace function private.in_class(c uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.class_members m where m.class_id = c and m.email_key = private.my_key())
$$;

create or replace function private.owns_assignment(a uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.assignments x where x.id = a and private.owns_class(x.class_id))
$$;

-- Học sinh còn được nộp / sửa bài: đang ở trong nhóm lớp và bài chưa bị chấm
create or replace function private.can_submit(a uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.assignments x where x.id = a and private.in_class(x.class_id))
     and not exists (select 1 from public.submissions s
                     where s.assignment_id = a and s.student_id = auth.uid() and s.graded_at is not null)
$$;

create or replace function private.teaches_student(k text) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.class_members m where m.email_key = k and private.owns_class(m.class_id))
$$;

-- Chuyển chữ thành uuid, sai định dạng thì trả về null (dùng cho đường dẫn file)
create or replace function private.to_uuid(t text) returns uuid
language sql immutable set search_path = '' as $$
  select case when t ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' then t::uuid end
$$;

revoke all on all functions in schema private from public;
grant execute on all functions in schema private to authenticated;

-- ---------- Tự điền dữ liệu, không cho web tự khai ----------
-- Mã lớp học: 7 ký tự ngẫu nhiên, bỏ các ký tự dễ nhầm (0 O 1 I L)
create or replace function private.ma_lop() returns text
language plpgsql volatile security definer set search_path = '' as $$
declare b bytea; c text;
begin
  loop
    b := uuid_send(gen_random_uuid()) || uuid_send(gen_random_uuid());
    select string_agg(substr('ABCDEFGHJKMNPQRSTUVWXYZ23456789', get_byte(b, i) % 31 + 1, 1), '')
      into c from unnest(array[0, 1, 2, 3, 4, 5, 16]) i;
    exit when not exists (select 1 from public.classes k where k.code = c);
  end loop;
  return c;
end $$;
alter table public.classes add column if not exists code text;
update public.classes set code = private.ma_lop() where code is null;      -- lớp đã tạo từ trước cũng có mã
alter table public.classes alter column code set not null;
create unique index if not exists classes_code on public.classes (code);

create or replace function private.on_class() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  new.code := private.ma_lop();
  new.teacher_name := coalesce((select p.full_name from public.profiles p where p.id = new.teacher_id), '');
  return new;
end $$;
drop trigger if exists on_class on public.classes;
create trigger on_class before insert on public.classes for each row execute function private.on_class();

create or replace function private.on_member() returns trigger
language plpgsql set search_path = '' as $$
begin
  new.email := lower(trim(new.email));
  new.email_key := private.email_key(new.email);
  return new;
end $$;
drop trigger if exists on_member on public.class_members;
create trigger on_member before insert or update on public.class_members for each row execute function private.on_member();

create or replace function private.on_member_added() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  delete from private.join_requests where class_id = new.class_id and email_key = new.email_key;
  return null;
end $$;
drop trigger if exists on_member_added on public.class_members;
create trigger on_member_added after insert on public.class_members for each row execute function private.on_member_added();

-- Mỗi nhóm lớp chỉ có 1 cuộc họp đang mở: mở cuộc họp mới thì cuộc họp cũ tự kết thúc
create or replace function private.on_meeting() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  update public.meetings set ended_at = now() where class_id = new.class_id and ended_at is null;
  return new;
end $$;
drop trigger if exists on_meeting on public.meetings;
create trigger on_meeting before insert on public.meetings for each row execute function private.on_meeting();

create or replace function private.files_ok(f jsonb, prefix text) returns boolean
language sql immutable set search_path = '' as $$
  select jsonb_typeof(f) = 'array' and jsonb_array_length(f) <= 10
     and not exists (select 1 from jsonb_array_elements(case when jsonb_typeof(f) = 'array' then f else '[]' end) x
                     where not coalesce(starts_with(x ->> 'path', prefix), false))
$$;

create or replace function private.on_submission() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if not private.files_ok(new.files, new.assignment_id || '/' || new.student_id || '/') then
    raise exception 'Danh sách file không hợp lệ';
  end if;
  -- Giờ nộp luôn lấy theo đồng hồ của máy chủ, học sinh không sửa được
  if tg_op = 'INSERT' or new.note is distinct from old.note or new.files is distinct from old.files then
    new.submitted_at := now();
  end if;
  return new;
end $$;
drop trigger if exists on_submission on public.submissions;
create trigger on_submission before insert or update on public.submissions for each row execute function private.on_submission();

create or replace function private.on_assignment() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if not private.files_ok(new.files, new.class_id || '/') then
    raise exception 'Danh sách file không hợp lệ';
  end if;
  return new;
end $$;
drop trigger if exists on_assignment on public.assignments;
create trigger on_assignment before insert or update on public.assignments for each row execute function private.on_assignment();

-- Giờ giấc cuộc họp lấy theo đồng hồ máy chủ. Trang chủ trì báo "còn mở" mỗi 30 giây;
-- nếu máy giáo viên tắt đột ngột thì sau 2,5 phút cuộc họp tự coi như đã kết thúc.
create or replace function private.on_meeting_beat() returns trigger
language plpgsql set search_path = '' as $$
begin
  new.last_seen := now();
  if old.ended_at is not null then new.ended_at := old.ended_at;
  elsif new.ended_at is not null then new.ended_at := now(); end if;
  return new;
end $$;
drop trigger if exists on_meeting_beat on public.meetings;
create trigger on_meeting_beat before update on public.meetings for each row execute function private.on_meeting_beat();

create or replace function public.dang_mo(m public.meetings) returns boolean
language sql stable set search_path = '' as $$
  select m.ended_at is null and m.last_seen > now() - interval '150 seconds'
$$;
revoke all on function public.dang_mo(public.meetings) from public, anon;
grant execute on function public.dang_mo(public.meetings) to authenticated;

-- ---------- Bật bảo mật cấp hàng (RLS) ----------
alter table private.teachers     enable row level security;
alter table private.admins       enable row level security;
alter table private.teacher_requests enable row level security;
alter table private.join_requests    enable row level security;
alter table public.profiles      enable row level security;
alter table public.classes       enable row level security;
alter table public.class_members enable row level security;
alter table public.meetings      enable row level security;
alter table public.assignments   enable row level security;
alter table public.submissions   enable row level security;

drop policy if exists xem on public.profiles;
create policy xem on public.profiles for select to authenticated
  using (id = (select auth.uid()) or private.teaches_student(email_key));

drop policy if exists xem on public.classes;
create policy xem on public.classes for select to authenticated
  using ((teacher_id = (select auth.uid()) and (select private.is_teacher())) or private.in_class(id));
drop policy if exists tao on public.classes;
create policy tao on public.classes for insert to authenticated
  with check (teacher_id = (select auth.uid()) and (select private.is_teacher()));
drop policy if exists sua on public.classes;
create policy sua on public.classes for update to authenticated
  using (private.owns_class(id)) with check (teacher_id = (select auth.uid()));
drop policy if exists xoa on public.classes;
create policy xoa on public.classes for delete to authenticated using (private.owns_class(id));

-- Học sinh không thấy danh sách email của cả lớp, chỉ thấy dòng của mình
drop policy if exists xem on public.class_members;
create policy xem on public.class_members for select to authenticated
  using (private.owns_class(class_id) or email_key = (select private.my_key()));
drop policy if exists them on public.class_members;
create policy them on public.class_members for insert to authenticated with check (private.owns_class(class_id));
drop policy if exists xoa on public.class_members;
create policy xoa on public.class_members for delete to authenticated using (private.owns_class(class_id));

drop policy if exists xem on public.meetings;
create policy xem on public.meetings for select to authenticated
  using (private.owns_class(class_id) or private.in_class(class_id));
drop policy if exists tao on public.meetings;
create policy tao on public.meetings for insert to authenticated with check (private.owns_class(class_id));
drop policy if exists sua on public.meetings;
create policy sua on public.meetings for update to authenticated
  using (private.owns_class(class_id)) with check (private.owns_class(class_id));

drop policy if exists xem on public.assignments;
create policy xem on public.assignments for select to authenticated
  using (private.owns_class(class_id) or private.in_class(class_id));
drop policy if exists tao on public.assignments;
create policy tao on public.assignments for insert to authenticated with check (private.owns_class(class_id));
drop policy if exists sua on public.assignments;
create policy sua on public.assignments for update to authenticated
  using (private.owns_class(class_id)) with check (private.owns_class(class_id));
drop policy if exists xoa on public.assignments;
create policy xoa on public.assignments for delete to authenticated using (private.owns_class(class_id));

-- BÀI NỘP: học sinh chỉ thấy bài của CHÍNH MÌNH, giáo viên thấy bài của lớp mình dạy
drop policy if exists xem on public.submissions;
create policy xem on public.submissions for select to authenticated
  using (student_id = (select auth.uid()) or private.owns_assignment(assignment_id));
drop policy if exists nop on public.submissions;
create policy nop on public.submissions for insert to authenticated
  with check (student_id = (select auth.uid()) and private.can_submit(assignment_id));
drop policy if exists nop_lai on public.submissions;
create policy nop_lai on public.submissions for update to authenticated
  using (student_id = (select auth.uid()) and private.can_submit(assignment_id))
  with check (student_id = (select auth.uid()));

-- ---------- Quyền theo từng cột ----------
-- Học sinh KHÔNG có quyền ghi vào cột điểm, nhận xét, giờ nộp.
revoke all on public.profiles, public.classes, public.class_members, public.meetings,
              public.assignments, public.submissions from anon, authenticated;
grant select on public.profiles, public.classes, public.class_members, public.meetings,
                public.assignments, public.submissions to authenticated;
grant insert (name), update (name), delete on public.classes to authenticated;
grant insert (class_id, email), delete on public.class_members to authenticated;
grant insert (class_id, title, code), update (last_seen, ended_at) on public.meetings to authenticated;
grant insert (class_id, title, body, files, due_at), update (title, body, files, due_at), delete on public.assignments to authenticated;
grant insert (assignment_id, note, files), update (note, files) on public.submissions to authenticated;

-- ---------- Hàm web được gọi ----------
-- Gọi sau khi đăng nhập: lưu tên từ tài khoản Google và cho biết có phải giáo viên không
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
  return json_build_object('id', auth.uid(), 'email', e, 'full_name', n, 'da_dat_ten', d, 'anh', a, 'is_teacher', private.is_teacher(), 'is_admin', private.is_admin(),
    'yeu_cau_gv', (select r.status from private.teacher_requests r where r.email_key = private.email_key(e)));
end $$;

-- Học sinh nhập họ tên một lần duy nhất, ở lần đăng nhập đầu tiên
create or replace function public.dat_ten(p_ten text) returns text
language plpgsql security definer set search_path = '' as $$
declare k text := private.my_key(); n text;
begin
  if k is null then raise exception 'Hãy đăng nhập bằng tài khoản Google'; end if;
  if private.is_teacher() then raise exception 'Giáo viên dùng tên của tài khoản Google.'; end if;
  -- gộp khoảng trắng, bỏ ký tự điều khiển và ký tự ẩn
  n := regexp_replace(coalesce(p_ten, ''), '[\s\u00a0]+', ' ', 'g');
  n := trim(regexp_replace(n, '[\u0001-\u001f\u007f-\u009f\u200b-\u200f\u2028-\u202e\u2060-\u206f\ufeff]', '', 'g'));
  if char_length(n) < 2 or char_length(n) > 50 or n !~ '[^0-9[:space:][:punct:]]' then
    raise exception 'Họ tên cần từ 2 đến 50 ký tự và có chữ cái.';
  end if;
  update public.profiles set full_name = n, name_set = true where id = auth.uid() and not name_set;
  if not found then raise exception 'Bạn đã nhập họ tên rồi. Hãy tải lại trang.'; end if;
  update private.join_requests set full_name = n where email_key = k;
  return n;
end $$;

-- Đổi ảnh đại diện của chính mình; để trống là xóa ảnh
create or replace function public.dat_anh(p_anh text) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if private.my_key() is null then raise exception 'Hãy đăng nhập bằng tài khoản Google'; end if;
  if coalesce(p_anh, '') <> '' and (char_length(p_anh) > 12000 or p_anh !~ '^data:image/(jpeg|png|webp);base64,[A-Za-z0-9+/]+=*$') then
    raise exception 'Ảnh không hợp lệ. Hãy chọn ảnh khác.';
  end if;
  update public.profiles set avatar = nullif(p_anh, '') where id = auth.uid();
end $$;

-- Quản trị viên: xem, cấp và thu hồi quyền giáo viên
create or replace function public.ds_giao_vien() returns table (email text, full_name text, added_at timestamptz)
language plpgsql stable security definer set search_path = '' as $$
begin
  if not private.is_admin() then raise exception 'Bạn không có quyền quản trị'; end if;
  return query select coalesce(t.email, t.email_key),
      (select p.full_name from public.profiles p where p.email_key = t.email_key limit 1), t.added_at
    from private.teachers t order by t.added_at;
end $$;

create or replace function public.cap_giao_vien(p_email text) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if not private.is_admin() then raise exception 'Bạn không có quyền quản trị'; end if;
  if trim(p_email) !~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' then raise exception 'Email chưa đúng'; end if;
  insert into private.teachers (email_key, email) values (private.email_key(p_email), lower(trim(p_email)))
    on conflict (email_key) do update set email = excluded.email;
  delete from private.teacher_requests where email_key = private.email_key(p_email);
end $$;

create or replace function public.thu_hoi_giao_vien(p_email text) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if not private.is_admin() then raise exception 'Bạn không có quyền quản trị'; end if;
  delete from private.teachers where email_key = private.email_key(p_email);
end $$;

-- Người dùng xin làm giáo viên. Tên và email lấy từ tài khoản Google, không nhận từ web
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
  insert into private.teacher_requests (email_key, email, full_name) values (k, p.email, p.full_name)
    on conflict (email_key) do update set email = excluded.email, full_name = excluded.full_name,
      status = 'cho', requested_at = now(), decided_at = null
      where private.teacher_requests.status = 'tu_choi';
  return 'cho';
end $$;

-- Quản trị viên: xem và trả lời yêu cầu
create or replace function public.ds_yeu_cau_giao_vien() returns table (email text, full_name text, requested_at timestamptz)
language plpgsql stable security definer set search_path = '' as $$
begin
  if not private.is_admin() then raise exception 'Bạn không có quyền quản trị'; end if;
  return query select r.email, r.full_name, r.requested_at
    from private.teacher_requests r where r.status = 'cho' order by r.requested_at limit 100;
end $$;

create or replace function public.tra_loi_yeu_cau(p_email text, p_dong_y boolean) returns void
language plpgsql security definer set search_path = '' as $$
declare k text := private.email_key(p_email);
begin
  if not private.is_admin() then raise exception 'Bạn không có quyền quản trị'; end if;
  if p_dong_y is null then raise exception 'Hãy chọn duyệt hoặc từ chối'; end if;
  if not exists (select 1 from private.teacher_requests r where r.email_key = k and r.status = 'cho') then
    raise exception 'Yêu cầu này không còn nữa';
  end if;
  if p_dong_y then perform public.cap_giao_vien(p_email);
  else update private.teacher_requests set status = 'tu_choi', decided_at = now() where email_key = k;
  end if;
end $$;

-- Học sinh nhập mã lớp học: chỉ tạo yêu cầu, chưa vào lớp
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
  return json_build_object('trang_thai', 'cho', 'ten', c.name);
end $$;

create or replace function public.yeu_cau_cua_toi() returns table (class_name text, teacher_name text, status text, requested_at timestamptz)
language sql stable security definer set search_path = '' as $$
  select c.name, c.teacher_name, r.status, r.requested_at
  from private.join_requests r join public.classes c on c.id = r.class_id
  where r.email_key = private.my_key() and (r.status = 'cho' or r.decided_at > now() - interval '24 hours')
  order by r.requested_at desc
$$;

-- Giáo viên: xem và trả lời yêu cầu vào các lớp của mình
create or replace function public.ds_xin_vao_lop() returns table (class_id uuid, email text, full_name text, requested_at timestamptz)
language sql stable security definer set search_path = '' as $$
  select r.class_id, r.email, r.full_name, r.requested_at
  from private.join_requests r join public.classes c on c.id = r.class_id
  where r.status = 'cho' and c.teacher_id = auth.uid() and private.is_teacher()
  order by r.requested_at limit 500
$$;

create or replace function public.tra_loi_vao_lop(p_class uuid, p_email text, p_dong_y boolean) returns void
language plpgsql security definer set search_path = '' as $$
declare k text := private.email_key(p_email); e text;
begin
  if not private.owns_class(p_class) then raise exception 'Bạn không có quyền với lớp này'; end if;
  if p_dong_y is null then raise exception 'Hãy chọn đồng ý hoặc từ chối'; end if;
  select r.email into e from private.join_requests r where r.class_id = p_class and r.email_key = k and r.status = 'cho';
  if e is null then raise exception 'Yêu cầu này không còn nữa'; end if;
  if p_dong_y then
    insert into public.class_members (class_id, email) values (p_class, e) on conflict do nothing;
    delete from private.join_requests where class_id = p_class and email_key = k;
  else
    update private.join_requests set status = 'tu_choi', decided_at = now() where class_id = p_class and email_key = k;
  end if;
end $$;

-- Chấm bài. Để trống điểm và nhận xét (p_done = false) là trả bài về cho học sinh sửa tiếp
create or replace function public.cham_bai(p_id uuid, p_grade numeric, p_feedback text, p_done boolean) returns void
language plpgsql security definer set search_path = '' as $$
begin
  update public.submissions s
     set grade = case when p_done then p_grade end, feedback = coalesce(p_feedback, ''),
         graded_at = case when p_done then now() end
   where s.id = p_id and private.owns_assignment(s.assignment_id);
  if not found then raise exception 'Bạn không có quyền chấm bài này'; end if;
end $$;

revoke all on function public.vao_he_thong(), public.dat_ten(text), public.dat_anh(text), public.cham_bai(uuid, numeric, text, boolean),
  public.ds_giao_vien(), public.cap_giao_vien(text), public.thu_hoi_giao_vien(text),
  public.xin_lam_giao_vien(), public.ds_yeu_cau_giao_vien(), public.tra_loi_yeu_cau(text, boolean),
  public.xin_vao_lop(text), public.yeu_cau_cua_toi(), public.ds_xin_vao_lop(), public.tra_loi_vao_lop(uuid, text, boolean) from public, anon;
grant execute on function public.vao_he_thong(), public.dat_ten(text), public.dat_anh(text), public.cham_bai(uuid, numeric, text, boolean),
  public.ds_giao_vien(), public.cap_giao_vien(text), public.thu_hoi_giao_vien(text),
  public.xin_lam_giao_vien(), public.ds_yeu_cau_giao_vien(), public.tra_loi_yeu_cau(text, boolean),
  public.xin_vao_lop(text), public.yeu_cau_cua_toi(), public.ds_xin_vao_lop(), public.tra_loi_vao_lop(uuid, text, boolean) to authenticated;

-- ---------- Kho file (riêng tư, tối đa 20 MB mỗi file) ----------
insert into storage.buckets (id, name, public, file_size_limit) values
  ('de-bai', 'de-bai', false, 20971520), ('bai-nop', 'bai-nop', false, 20971520)
on conflict (id) do update set public = false, file_size_limit = excluded.file_size_limit;

-- de-bai/<mã lớp>/<file>
drop policy if exists "de-bai: lop xem" on storage.objects;
create policy "de-bai: lop xem" on storage.objects for select to authenticated using (bucket_id = 'de-bai'
  and (private.owns_class(private.to_uuid(split_part(name, '/', 1))) or private.in_class(private.to_uuid(split_part(name, '/', 1)))));
drop policy if exists "de-bai: giao vien them" on storage.objects;
create policy "de-bai: giao vien them" on storage.objects for insert to authenticated with check (bucket_id = 'de-bai'
  and private.owns_class(private.to_uuid(split_part(name, '/', 1))));
drop policy if exists "de-bai: giao vien xoa" on storage.objects;
create policy "de-bai: giao vien xoa" on storage.objects for delete to authenticated using (bucket_id = 'de-bai'
  and private.owns_class(private.to_uuid(split_part(name, '/', 1))));

-- bai-nop/<mã bài tập>/<mã học sinh>/<file>
drop policy if exists "bai-nop: xem" on storage.objects;
create policy "bai-nop: xem" on storage.objects for select to authenticated using (bucket_id = 'bai-nop'
  and (split_part(name, '/', 2) = (select auth.uid())::text or private.owns_assignment(private.to_uuid(split_part(name, '/', 1)))));
drop policy if exists "bai-nop: hoc sinh them" on storage.objects;
create policy "bai-nop: hoc sinh them" on storage.objects for insert to authenticated with check (bucket_id = 'bai-nop'
  and split_part(name, '/', 2) = (select auth.uid())::text and private.can_submit(private.to_uuid(split_part(name, '/', 1))));
drop policy if exists "bai-nop: xoa" on storage.objects;
create policy "bai-nop: xoa" on storage.objects for delete to authenticated using (bucket_id = 'bai-nop'
  and ((split_part(name, '/', 2) = (select auth.uid())::text and private.can_submit(private.to_uuid(split_part(name, '/', 1))))
       or private.owns_assignment(private.to_uuid(split_part(name, '/', 1)))));
