-- =====================================================================
--  MEET TEAM – cơ sở dữ liệu cho phần nhóm lớp, cuộc họp và bài tập
--  Cách dùng: Supabase → SQL Editor → New query → dán TOÀN BỘ file → Run.
--  Chạy lại nhiều lần không mất dữ liệu.
--
--  Nguyên tắc bảo mật (do database kiểm tra, không phụ thuộc giao diện web):
--   * Chưa đăng nhập        → không đọc / ghi được gì.
--   * Học sinh              → chỉ thấy nhóm lớp có mình, và CHỈ bài nộp của chính mình.
--   * Mã lớp học            → chỉ để gửi yêu cầu vào lớp; giáo viên của lớp đồng ý thì học sinh mới thấy lớp.
--   * Giáo viên             → chỉ quản lý nhóm lớp do mình tạo.
--   * Quản trị viên         → người duy nhất cấp / thu hồi quyền giáo viên (ngay trên web).
--   * Bài kiểm tra          → học sinh không bao giờ đọc được đáp án; chỉ thấy điểm của mình sau khi giáo viên công bố.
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
alter table public.profiles add column if not exists avatar_luc timestamptz;      -- đổi ảnh lúc nào: máy giáo viên chỉ tải lại ảnh mới
update public.profiles set avatar_luc = now() where avatar is not null and avatar_luc is null;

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

-- Tài khoản học sinh bị quản trị viên khóa. Khóa theo Gmail nên em chưa đăng nhập lần nào cũng khóa được
create table if not exists private.tk_khoa (
  email_key text primary key,
  luc       timestamptz not null default now()
);
alter table private.tk_khoa enable row level security;
revoke all on private.tk_khoa from public, anon, authenticated;

-- ---------- Hàm kiểm tra quyền (đặt ở schema private, web không gọi trực tiếp được) ----------
-- Chỉ tin email do Google xác nhận, không tin email người dùng tự khai.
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
-- Ghi tài khoản đang đăng nhập là học sinh. Giáo viên, quản trị viên và người đang chờ duyệt giáo viên thì không ghi
create or replace function private.ghi_hoc_sinh() returns void
language plpgsql security definer set search_path = '' as $$
begin
  if private.is_teacher() or private.is_admin() or exists (select 1 from private.teacher_requests r where r.email_key = private.my_key() and r.status in ('cho', 'bo_sung')) then return; end if;
  insert into private.hoc_sinh (user_id) select p.id from public.profiles p where p.id = auth.uid() on conflict do nothing;
end $$;
revoke all on function private.ghi_hoc_sinh() from public, anon, authenticated;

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

-- Học sinh nhập họ tên một lần duy nhất, ở lần đăng nhập đầu tiên. Giáo viên đổi tên của mình lúc nào cũng được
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

-- Đổi ảnh đại diện của chính mình; để trống là xóa ảnh
create or replace function public.dat_anh(p_anh text) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if private.my_key() is null then raise exception 'Hãy đăng nhập bằng tài khoản Google'; end if;
  if coalesce(p_anh, '') <> '' and (char_length(p_anh) > 48000 or p_anh !~ '^data:image/(jpeg|png|webp);base64,[A-Za-z0-9+/]+=*$') then
    raise exception 'Ảnh không hợp lệ. Hãy chọn ảnh khác.';
  end if;
  update public.profiles set avatar = nullif(p_anh, ''), avatar_luc = now() where id = auth.uid();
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
  delete from private.tk_khoa where email_key = private.email_key(p_email);      -- đã cấp quyền thì không còn bị khóa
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
  perform private.ghi_hoc_sinh();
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

-- ---------- Hồ sơ giáo viên ----------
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

-- ---------- Gói Pro (chưa thu tiền): giáo viên tự đăng ký hoặc hủy, chỉ quản trị viên xem được danh sách ----------
create table if not exists private.dang_ky_pro (
  user_id uuid primary key references public.profiles (id) on delete cascade,
  luc     timestamptz not null default now()
);
create or replace function public.dang_ky_pro(p_bat boolean) returns timestamptz
language plpgsql security definer set search_path = '' as $$
begin
  if not private.is_teacher() then raise exception 'Bạn không có quyền đăng ký Pro'; end if;
  if p_bat is null then raise exception 'Hãy chọn đăng ký hoặc hủy'; end if;
  if p_bat then insert into private.dang_ky_pro (user_id) values (auth.uid()) on conflict (user_id) do nothing;
  else delete from private.dang_ky_pro where user_id = auth.uid(); end if;
  return (select d.luc from private.dang_ky_pro d where d.user_id = auth.uid());
end $$;
create or replace function public.ds_pro() returns table (ten text, email text, luc timestamptz)
language plpgsql stable security definer set search_path = '' as $$
begin
  if not private.is_admin() then raise exception 'Bạn không có quyền xem danh sách Pro'; end if;
  return query select p.full_name, p.email, d.luc from private.dang_ky_pro d join public.profiles p on p.id = d.user_id order by d.luc desc, p.email;
end $$;

-- ---------- Ủng hộ nhà phát triển bằng mã QR: chỉ quản trị viên đổi được, giáo viên chỉ xem ----------
create table if not exists private.ung_ho (
  mot     boolean primary key default true check (mot),            -- chỉ có một dòng
  qr      text,
  ghi_chu text not null default '',
  luc     timestamptz not null default now()
);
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
create or replace function public.dat_ma_qr(p_qr text, p_ghi_chu text) returns void
language plpgsql security definer set search_path = '' as $$
declare g text := trim(regexp_replace(regexp_replace(coalesce(p_ghi_chu, ''), '\s+', ' ', 'g'), '[\u0001-\u001f\u007f-\u009f\u200b-\u200f\u2028-\u202e\u2060-\u206f\ufeff]', '', 'g'));
begin
  if not private.is_admin() then raise exception 'Bạn không có quyền đổi mã QR'; end if;
  if coalesce(p_qr, '') <> '' and (char_length(p_qr) > 300000 or p_qr !~ '^data:image/(jpeg|png|webp);base64,[A-Za-z0-9+/]+=*$') then
    raise exception 'Ảnh không hợp lệ. Hãy chọn ảnh khác.';
  end if;
  if char_length(g) > 120 then raise exception 'Dòng ghi dưới mã QR tối đa 120 ký tự.'; end if;
  insert into private.ung_ho (mot, qr, ghi_chu) values (true, nullif(p_qr, ''), g)
    on conflict (mot) do update set qr = excluded.qr, ghi_chu = excluded.ghi_chu, luc = now();
end $$;

-- Web hỏi sau khi giáo viên đăng nhập: đã đăng ký Pro chưa, đã có mã QR chưa
create or replace function public.goi_cua_toi() returns json
language plpgsql stable security definer set search_path = '' as $$
begin
  if not private.is_teacher() then raise exception 'Bạn không có quyền xem mục này'; end if;
  return json_build_object('pro', (select d.luc from private.dang_ky_pro d where d.user_id = auth.uid()), 'ung_ho', exists (select 1 from private.ung_ho u where u.qr is not null));
end $$;
alter table private.dang_ky_pro enable row level security;
alter table private.ung_ho enable row level security;
revoke all on private.dang_ky_pro, private.ung_ho from public, anon, authenticated;
revoke all on function public.dang_ky_pro(boolean), public.ds_pro(), public.ma_qr(), public.dat_ma_qr(text, text), public.goi_cua_toi() from public, anon;
grant execute on function public.dang_ky_pro(boolean), public.ds_pro(), public.ma_qr(), public.dat_ma_qr(text, text), public.goi_cua_toi() to authenticated;

-- =====================================================================
--  BÀI KIỂM TRA (làm ngay trong phòng họp)
--   * Học sinh KHÔNG đọc được bảng nào ở đây. Đề đã bỏ đáp án chỉ lấy qua hàm kt_vao, khi bài đang mở.
--   * Giờ làm bài tính theo đồng hồ máy chủ. Hết giờ hoặc đã nộp thì không ghi thêm được.
--   * Học sinh chỉ xem được điểm của chính mình, sau khi giáo viên công bố.
-- =====================================================================
create table if not exists public.exams (
  id           uuid primary key default gen_random_uuid(),
  class_id     uuid not null references public.classes (id) on delete cascade,
  title        text not null check (char_length(trim(title)) between 1 and 150),
  minutes      int  not null default 15 check (minutes between 1 and 180),
  shuffle      boolean not null default true,
  monitor      boolean not null default true,
  questions    jsonb not null,             -- [{id, loai: 'tn'|'tl', hoi, da: [...], dung, diem}]
  created_at   timestamptz not null default now(),
  started_at   timestamptz,
  ends_at      timestamptz,
  closed_at    timestamptz,
  published_at timestamptz
);
create index if not exists exams_class on public.exams (class_id, created_at desc);

create table if not exists public.exam_attempts (
  exam_id      uuid not null references public.exams (id) on delete cascade,
  student_id   uuid not null references auth.users (id) on delete cascade,
  ticket       uuid not null default gen_random_uuid(),   -- để máy giáo viên biết đúng ai đang ở trong phòng họp
  layout       jsonb not null,                            -- thứ tự câu và đáp án riêng của em này
  answers      jsonb not null default '{}',
  times        jsonb not null default '{}',               -- lần đầu trả lời mỗi câu: {t: lúc nào, g: đã xem câu đó bao nhiêu giây}
  started_at   timestamptz not null default now(),
  submitted_at timestamptz,
  scores       jsonb not null default '{}',               -- điểm tự luận theo từng câu
  feedback     text not null default '' check (char_length(feedback) <= 5000),
  flags        jsonb not null default '[]',               -- cảnh báo giáo viên đã ghi nhận hoặc chưa kịp xem
  primary key (exam_id, student_id)
);

alter table public.exams         enable row level security;
alter table public.exam_attempts enable row level security;        -- không có quy tắc nào: chỉ các hàm bên dưới đọc và ghi được
drop policy if exists xem on public.exams;
create policy xem on public.exams for select to authenticated using (private.owns_class(class_id));
drop policy if exists tao on public.exams;
create policy tao on public.exams for insert to authenticated with check (private.owns_class(class_id));
drop policy if exists sua on public.exams;
create policy sua on public.exams for update to authenticated       -- đã bắt đầu thì không sửa đề được nữa
  using (private.owns_class(class_id) and started_at is null) with check (private.owns_class(class_id));
drop policy if exists xoa on public.exams;
create policy xoa on public.exams for delete to authenticated using (private.owns_class(class_id));
revoke all on public.exams, public.exam_attempts from anon, authenticated;
grant select, delete on public.exams to authenticated;
grant insert (class_id, title, minutes, shuffle, monitor, questions), update (title, minutes, shuffle, monitor, questions) on public.exams to authenticated;

create or replace function private.on_exam() returns trigger
language plpgsql set search_path = '' as $$
declare c jsonb; ds text[] := '{}'; n int;
begin
  if tg_op = 'UPDATE' and new.questions = old.questions then return new; end if;
  if jsonb_typeof(new.questions) is distinct from 'array' or jsonb_array_length(new.questions) not between 1 and 100
     or char_length(new.questions::text) > 300000 then raise exception 'Đề cần từ 1 đến 100 câu.'; end if;
  for c in select * from jsonb_array_elements(new.questions) loop
    if jsonb_typeof(c) <> 'object' or coalesce(c ->> 'id', '') !~ '^[a-z0-9]{4,16}$' or (c ->> 'id') = any (ds)
       or coalesce(c ->> 'loai', '') not in ('tn', 'tl') or char_length(trim(coalesce(c ->> 'hoi', ''))) not between 1 and 3000
       or jsonb_typeof(c -> 'diem') is distinct from 'number' then raise exception 'Đề có câu chưa hợp lệ.'; end if;
    if (c ->> 'diem')::numeric <= 0 or (c ->> 'diem')::numeric > 100 then raise exception 'Điểm mỗi câu phải lớn hơn 0 và tối đa 100.'; end if;
    ds := ds || (c ->> 'id');
    if c ->> 'loai' = 'tn' then
      if jsonb_typeof(c -> 'da') is distinct from 'array' then raise exception 'Đề có câu chưa hợp lệ.'; end if;
      n := jsonb_array_length(c -> 'da');
      if n not between 2 and 8 or coalesce(c ->> 'dung', '') !~ '^[0-7]$' or exists (select 1 from jsonb_array_elements(c -> 'da') x
           where jsonb_typeof(x) <> 'string' or char_length(trim(x #>> '{}')) not between 1 and 1000) then
        raise exception 'Câu trắc nghiệm cần từ 2 đến 8 đáp án và một đáp án đúng.'; end if;
      if (c ->> 'dung')::int >= n then raise exception 'Câu trắc nghiệm cần một đáp án đúng.'; end if;
    end if;
  end loop;
  return new;
end $$;
drop trigger if exists on_exam on public.exams;
create trigger on_exam before insert or update on public.exams for each row execute function private.on_exam();

-- Đang mở: đã bắt đầu, chưa thu, chưa hết giờ (thêm 5 giây cho mạng chậm)
create or replace function private.kt_mo(e public.exams) returns boolean
language sql stable set search_path = '' as $$
  select e.started_at is not null and e.closed_at is null and now() < e.ends_at + interval '5 seconds'
$$;
create or replace function private.kt_tong(q jsonb) returns numeric
language sql immutable set search_path = '' as $$ select coalesce(sum((c ->> 'diem')::numeric), 0) from jsonb_array_elements(q) c $$;
create or replace function private.kt_diem_tn(q jsonb, t jsonb) returns numeric
language sql immutable set search_path = '' as $$
  select coalesce(sum((c ->> 'diem')::numeric), 0) from jsonb_array_elements(q) c where c ->> 'loai' = 'tn' and t ->> (c ->> 'id') = c ->> 'dung'
$$;
create or replace function private.kt_diem_tl(q jsonb, s jsonb) returns numeric
language sql immutable set search_path = '' as $$
  select coalesce(sum((s ->> (c ->> 'id'))::numeric), 0) from jsonb_array_elements(q) c where c ->> 'loai' = 'tl'
$$;
-- Số câu tự luận có làm mà giáo viên chưa chấm (bỏ trống thì tính 0 điểm)
create or replace function private.kt_con_cham(q jsonb, t jsonb, s jsonb) returns int
language sql immutable set search_path = '' as $$
  select count(*)::int from jsonb_array_elements(q) c where c ->> 'loai' = 'tl' and t ? (c ->> 'id') and not s ? (c ->> 'id')
$$;
-- Lấy đề của lớp mình dạy; hết giờ mà chưa thu thì chốt luôn
create or replace function private.kt_cua_gv(p_exam uuid) returns public.exams
language plpgsql security definer set search_path = '' as $$
declare e public.exams;
begin
  select * into e from public.exams x where x.id = p_exam for update;
  if e.id is null or not private.owns_class(e.class_id) then raise exception 'Bạn không có quyền với bài kiểm tra này'; end if;
  if e.started_at is not null and not private.kt_mo(e) then
    if e.closed_at is null then update public.exams set closed_at = ends_at where id = e.id returning * into e; end if;
    update public.exam_attempts set submitted_at = e.closed_at where exam_id = e.id and submitted_at is null;
  end if;
  return e;
end $$;

-- ---------- Giáo viên ----------
create or replace function public.kt_bat_dau(p_exam uuid) returns json
language plpgsql security definer set search_path = '' as $$
declare e public.exams := private.kt_cua_gv(p_exam);
begin
  if e.started_at is not null then raise exception 'Bài này đã bắt đầu rồi.'; end if;
  perform 1 from public.classes k where k.id = e.class_id for update;          -- bấm hai lần cùng lúc cũng chỉ mở một bài
  if exists (select 1 from public.exams x where x.class_id = e.class_id and private.kt_mo(x)) then raise exception 'Lớp đang có bài kiểm tra khác chưa thu.'; end if;
  update public.exams set started_at = now(), ends_at = now() + make_interval(mins => minutes) where id = e.id returning * into e;
  return json_build_object('het_luc', e.ends_at, 'bay_gio', now());
end $$;

create or replace function public.kt_them_gio(p_exam uuid, p_phut int) returns json
language plpgsql security definer set search_path = '' as $$
declare e public.exams := private.kt_cua_gv(p_exam);
begin
  if not private.kt_mo(e) then raise exception 'Bài kiểm tra đã đóng.'; end if;
  if p_phut is null or p_phut not between 0 and 60 then raise exception 'Thêm từ 1 đến 60 phút.'; end if;      -- 0 phút: chỉ xem giờ máy chủ
  update public.exams set ends_at = ends_at + make_interval(mins => p_phut) where id = e.id returning * into e;
  return json_build_object('het_luc', e.ends_at, 'bay_gio', now());
end $$;

create or replace function public.kt_thu_bai(p_exam uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare e public.exams := private.kt_cua_gv(p_exam);
begin
  if e.started_at is null then raise exception 'Bài này chưa bắt đầu.'; end if;
  update public.exams set closed_at = now() where id = e.id and closed_at is null;
  update public.exam_attempts set submitted_at = now() where exam_id = e.id and submitted_at is null;
end $$;

-- Tiến độ khi đang làm và bảng điểm khi đã thu: cả lớp, kể cả em chưa vào làm
create or replace function public.kt_bang(p_exam uuid) returns table (student_id uuid, full_name text, ticket uuid, started_at timestamptz,
  submitted_at timestamptz, answered int, answers jsonb, times jsonb, scores jsonb, feedback text, flags jsonb, score_tn numeric, score_tl numeric, con_cham int)
language plpgsql security definer set search_path = '' as $$
declare e public.exams := private.kt_cua_gv(p_exam);
begin
  return query
    select coalesce(a.student_id, m.id), coalesce(p.full_name, m.ten), a.ticket, a.started_at, a.submitted_at,
           (select count(*)::int from jsonb_object_keys(a.answers)), a.answers, a.times, a.scores, a.feedback, a.flags,
           private.kt_diem_tn(e.questions, a.answers), private.kt_diem_tl(e.questions, a.scores), private.kt_con_cham(e.questions, a.answers, a.scores)
    from (select q.id, coalesce(q.full_name, c.email) as ten from public.class_members c left join public.profiles q on q.email_key = c.email_key where c.class_id = e.class_id) m
    full join (select * from public.exam_attempts x where x.exam_id = e.id) a on a.student_id = m.id
    left join public.profiles p on p.id = a.student_id
    order by 2;
end $$;

create or replace function public.kt_cham(p_exam uuid, p_student uuid, p_diem jsonb, p_nhan_xet text) returns void
language plpgsql security definer set search_path = '' as $$
declare e public.exams := private.kt_cua_gv(p_exam); c jsonb; k text; v jsonb;
begin
  if e.started_at is null or private.kt_mo(e) then raise exception 'Hãy thu bài trước khi chấm.'; end if;
  if jsonb_typeof(p_diem) is distinct from 'object' then raise exception 'Điểm không hợp lệ.'; end if;
  for k, v in select * from jsonb_each(p_diem) loop
    select x into c from jsonb_array_elements(e.questions) x where x ->> 'id' = k and x ->> 'loai' = 'tl';
    if c is null or jsonb_typeof(v) <> 'number' then raise exception 'Điểm không hợp lệ.'; end if;
    if (v #>> '{}')::numeric not between 0 and (c ->> 'diem')::numeric then raise exception 'Điểm mỗi câu phải từ 0 đến điểm tối đa của câu đó.'; end if;
  end loop;
  update public.exam_attempts a set scores = a.scores || p_diem, feedback = left(coalesce(p_nhan_xet, ''), 5000) where a.exam_id = e.id and a.student_id = p_student;
  if not found then raise exception 'Học sinh này không làm bài.'; end if;
end $$;

create or replace function public.kt_cong_bo(p_exam uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare e public.exams := private.kt_cua_gv(p_exam);
begin
  if e.started_at is null or private.kt_mo(e) then raise exception 'Hãy thu bài trước khi công bố điểm.'; end if;
  if exists (select 1 from public.exam_attempts a where a.exam_id = e.id and private.kt_con_cham(e.questions, a.answers, a.scores) > 0) then
    raise exception 'Còn bài chưa chấm tự luận.'; end if;
  update public.exams set published_at = now() where id = e.id and published_at is null;
end $$;

-- Cảnh báo giám sát: máy giáo viên ghi lại, học sinh không gọi được
create or replace function public.kt_ghi_nhan(p_exam uuid, p_student uuid, p_viec text, p_da_xem boolean) returns void
language plpgsql security definer set search_path = '' as $$
declare e public.exams := private.kt_cua_gv(p_exam);
begin
  update public.exam_attempts a
     set flags = a.flags || jsonb_build_array(jsonb_build_object('viec', left(coalesce(p_viec, ''), 120), 'luc', now(), 'da_xem', coalesce(p_da_xem, false)))
   where a.exam_id = e.id and a.student_id = p_student and jsonb_array_length(a.flags) < 100;
end $$;

-- ---------- Học sinh ----------
create or replace function public.kt_cua_toi(p_class uuid) returns table (id uuid, title text, minutes int, monitor boolean, so_cau int, tong numeric, het_luc timestamptz,
  dang_mo boolean, da_cong_bo boolean, vao_luc timestamptz, nop_luc timestamptz, so_lam int, diem numeric, bay_gio timestamptz)
language sql stable security definer set search_path = '' as $$
  select e.id, e.title, e.minutes, e.monitor, jsonb_array_length(e.questions), private.kt_tong(e.questions), e.ends_at,
         private.kt_mo(e), e.published_at is not null, a.started_at,
         coalesce(a.submitted_at, case when a.started_at is not null and not private.kt_mo(e) then coalesce(e.closed_at, e.ends_at) end),
         (select count(*)::int from jsonb_object_keys(a.answers)),
         case when e.published_at is not null and a.started_at is not null then private.kt_diem_tn(e.questions, a.answers) + private.kt_diem_tl(e.questions, a.scores) end, now()
  from public.exams e left join public.exam_attempts a on a.exam_id = e.id and a.student_id = auth.uid()
  where e.class_id = p_class and e.started_at is not null and private.in_class(p_class)
  order by e.started_at desc limit 200
$$;

create or replace function private.kt_cua_hs(p_exam uuid) returns public.exams
language plpgsql stable security definer set search_path = '' as $$
declare e public.exams;
begin
  select * into e from public.exams x where x.id = p_exam and x.started_at is not null and private.in_class(x.class_id);
  if e.id is null then raise exception 'Bài kiểm tra này không dành cho bạn.'; end if;
  return e;
end $$;

-- Vào làm bài (hoặc vào lại): trả về đề ĐÃ BỎ đáp án, theo thứ tự riêng của em này
create or replace function public.kt_vao(p_exam uuid) returns json
language plpgsql security definer set search_path = '' as $$
declare e public.exams := private.kt_cua_hs(p_exam); a public.exam_attempts;
begin
  if not private.kt_mo(e) then raise exception 'Bài kiểm tra đã đóng.'; end if;
  if not exists (select 1 from public.exam_attempts x where x.exam_id = e.id and x.student_id = auth.uid())           -- vào lại thì không hỏi mã nữa
     and not exists (select 1 from private.kt_thu_ma x where x.exam_id = e.id and x.student_id = auth.uid() and x.dung) then
    raise exception 'Nhập mã mở đề giáo viên cấp.'; end if;
  insert into public.exam_attempts (exam_id, student_id, layout)
    select e.id, auth.uid(), jsonb_agg(jsonb_build_object('id', c ->> 'id', 'da', case when c ->> 'loai' = 'tn' then
             (select jsonb_agg(i order by case when e.shuffle then random() else i end) from generate_series(0, jsonb_array_length(c -> 'da') - 1) i) end)
             order by case when e.shuffle then random() else stt end)
    from jsonb_array_elements(e.questions) with ordinality q(c, stt)
    on conflict do nothing;
  select * into a from public.exam_attempts x where x.exam_id = e.id and x.student_id = auth.uid();
  if a.submitted_at is not null then return json_build_object('nop_luc', a.submitted_at); end if;
  return json_build_object('lop', e.class_id, 'ticket', a.ticket, 'giam_sat', e.monitor, 'het_luc', e.ends_at, 'bay_gio', now(), 'cau', (
    select json_agg(json_build_object('id', c ->> 'id', 'loai', c ->> 'loai', 'hoi', c ->> 'hoi', 'diem', c -> 'diem',
        'da', (select json_agg(c -> 'da' -> (v #>> '{}')::int order by o) from jsonb_array_elements(case when c ->> 'loai' = 'tn' then l -> 'da' else '[]' end) with ordinality d(v, o)),
        'tra_loi', case when c ->> 'loai' = 'tl' then a.answers ->> (c ->> 'id')
          else (select (o - 1)::text from jsonb_array_elements(case when c ->> 'loai' = 'tn' then l -> 'da' else '[]' end) with ordinality d(v, o) where v #>> '{}' = a.answers ->> (c ->> 'id')) end) order by stt)
    from jsonb_array_elements(a.layout) with ordinality x(l, stt) join jsonb_array_elements(e.questions) c on c ->> 'id' = l ->> 'id'));
end $$;

-- Lưu một câu. Trắc nghiệm gửi vị trí đáp án đang thấy trên màn hình (0, 1, 2...); để trống là bỏ câu trả lời
create or replace function public.kt_luu(p_exam uuid, p_cau text, p_tra_loi text, p_giay int default null) returns timestamptz
language plpgsql security definer set search_path = '' as $$
declare e public.exams := private.kt_cua_hs(p_exam); a public.exam_attempts; c jsonb; v text := p_tra_loi;
begin
  if not private.kt_mo(e) then raise exception 'Bài kiểm tra đã đóng.'; end if;
  select * into a from public.exam_attempts x where x.exam_id = e.id and x.student_id = auth.uid() for update;
  if a.exam_id is null then raise exception 'Bạn chưa vào làm bài này.'; end if;
  if a.submitted_at is not null then raise exception 'Bạn đã nộp bài rồi.'; end if;
  select x into c from jsonb_array_elements(e.questions) x where x ->> 'id' = p_cau;
  if c is null then raise exception 'Không có câu này.'; end if;
  if c ->> 'loai' = 'tn' and coalesce(v, '') <> '' then
    if v !~ '^[0-7]$' then raise exception 'Câu trả lời không hợp lệ.'; end if;
    select l -> 'da' ->> v::int into v from jsonb_array_elements(a.layout) l where l ->> 'id' = p_cau;
    if v is null then raise exception 'Câu trả lời không hợp lệ.'; end if;
  elsif char_length(v) > 10000 then raise exception 'Câu trả lời dài quá 10.000 ký tự.'; end if;
  update public.exam_attempts x set answers = case when trim(coalesce(v, '')) = '' then x.answers - p_cau else x.answers || jsonb_build_object(p_cau, v) end,
      times = case when trim(coalesce(v, '')) = '' or x.times ? p_cau then x.times                  -- sửa lại đáp án thì không tính lại
        else x.times || jsonb_build_object(p_cau, jsonb_build_object('t', clock_timestamp(), 'g', greatest(0, least(p_giay, extract(epoch from now() - x.started_at)::int)))) end
    where x.exam_id = e.id and x.student_id = auth.uid();
  return now();
end $$;

create or replace function public.kt_nop(p_exam uuid) returns timestamptz
language plpgsql security definer set search_path = '' as $$
declare e public.exams := private.kt_cua_hs(p_exam); t timestamptz;
begin
  update public.exam_attempts x set submitted_at = coalesce(x.submitted_at, least(now(), e.ends_at, e.closed_at))
    where x.exam_id = e.id and x.student_id = auth.uid() returning x.submitted_at into t;
  if t is null then raise exception 'Bạn chưa vào làm bài này.'; end if;
  return t;
end $$;

create or replace function public.kt_ket_qua(p_exam uuid) returns json
language plpgsql stable security definer set search_path = '' as $$
declare e public.exams := private.kt_cua_hs(p_exam); a public.exam_attempts;
begin
  if e.published_at is null then raise exception 'Giáo viên chưa công bố điểm.'; end if;
  select * into a from public.exam_attempts x where x.exam_id = e.id and x.student_id = auth.uid();
  if a.exam_id is null then raise exception 'Bạn không làm bài này.'; end if;
  return json_build_object('title', e.title, 'nop_luc', a.submitted_at, 'tong', private.kt_tong(e.questions), 'feedback', a.feedback,
    'diem', private.kt_diem_tn(e.questions, a.answers) + private.kt_diem_tl(e.questions, a.scores), 'questions', e.questions, 'answers', a.answers, 'scores', a.scores);
end $$;

revoke all on function private.on_exam(), private.kt_mo(public.exams), private.kt_tong(jsonb), private.kt_diem_tn(jsonb, jsonb), private.kt_diem_tl(jsonb, jsonb),
  private.kt_con_cham(jsonb, jsonb, jsonb), private.kt_cua_gv(uuid), private.kt_cua_hs(uuid) from public, anon, authenticated;
revoke all on function public.kt_bat_dau(uuid), public.kt_them_gio(uuid, int), public.kt_thu_bai(uuid), public.kt_bang(uuid), public.kt_cham(uuid, uuid, jsonb, text),
  public.kt_cong_bo(uuid), public.kt_ghi_nhan(uuid, uuid, text, boolean), public.kt_cua_toi(uuid), public.kt_vao(uuid), public.kt_luu(uuid, text, text, int),
  public.kt_nop(uuid), public.kt_ket_qua(uuid) from public, anon;
grant execute on function public.kt_bat_dau(uuid), public.kt_them_gio(uuid, int), public.kt_thu_bai(uuid), public.kt_bang(uuid), public.kt_cham(uuid, uuid, jsonb, text),
  public.kt_cong_bo(uuid), public.kt_ghi_nhan(uuid, uuid, text, boolean), public.kt_cua_toi(uuid), public.kt_vao(uuid), public.kt_luu(uuid, text, text, int),
  public.kt_nop(uuid), public.kt_ket_qua(uuid) to authenticated;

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

-- ---------- Phần nghe: mỗi học sinh có số lượt nghe riêng, máy chủ đếm nên tải lại trang hay đổi máy vẫn tính tiếp ----------
alter table public.exam_attempts add column if not exists plays jsonb not null default '{}';      -- {tên file âm thanh: đã nghe mấy lượt}

-- p_them = false: chỉ hỏi đã nghe mấy lượt. p_them = true: bắt đầu một lượt mới. Số lượt tối đa giáo viên đặt trong đề, 0 là không giới hạn
create or replace function public.kt_nghe(p_exam uuid, p_file text, p_them boolean default false) returns json
language plpgsql security definer set search_path = '' as $$
declare e public.exams := private.kt_cua_hs(p_exam); a public.exam_attempts; toi_da int; da int;
begin
  if not private.kt_mo(e) then raise exception 'Bài kiểm tra đã đóng.'; end if;
  if coalesce(p_file, '') !~ '^[0-9a-f-]{36}/kt-[0-9a-f-]{36}\.[a-z0-9]{2,4}$' then raise exception 'Không có phần nghe này.'; end if;
  select min(substring(split_part(c ->> 'hoi', '|' || p_file || '|', 2) from '^\d{1,2}')::int) into toi_da
    from jsonb_array_elements(e.questions) c where position('|' || p_file || '|' in c ->> 'hoi') > 0;
  if toi_da is null then raise exception 'Không có phần nghe này.'; end if;
  select * into a from public.exam_attempts x where x.exam_id = e.id and x.student_id = auth.uid() for update;
  if a.exam_id is null then raise exception 'Bạn chưa vào làm bài này.'; end if;
  if a.submitted_at is not null then raise exception 'Bạn đã nộp bài rồi.'; end if;
  da := coalesce((a.plays ->> p_file)::int, 0);
  if p_them then
    if toi_da > 0 and da >= toi_da then raise exception 'Bạn đã nghe hết số lượt.'; end if;
    da := da + 1;
    update public.exam_attempts x set plays = x.plays || jsonb_build_object(p_file, da) where x.exam_id = e.id and x.student_id = auth.uid();
  end if;
  return json_build_object('da', da, 'toi_da', toi_da);
end $$;
revoke all on function public.kt_nghe(uuid, text, boolean) from public, anon;
grant execute on function public.kt_nghe(uuid, text, boolean) to authenticated;

-- Hình và âm thanh của bài kiểm tra (file kt-...): học sinh chỉ mở được sau khi đã nhập mã và vào làm bài
create or replace function private.kt_file_mo(p_ten text) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.exams e join public.exam_attempts a on a.exam_id = e.id and a.student_id = auth.uid()
    where e.class_id = private.to_uuid(split_part(p_ten, '/', 1)) and e.started_at is not null and position(p_ten in e.questions::text) > 0)
$$;
revoke all on function private.kt_file_mo(text) from public, anon;
grant execute on function private.kt_file_mo(text) to authenticated;
drop policy if exists "de-bai: lop xem" on storage.objects;
create policy "de-bai: lop xem" on storage.objects for select to authenticated using (bucket_id = 'de-bai'
  and (private.owns_class(private.to_uuid(split_part(name, '/', 1)))
    or (private.in_class(private.to_uuid(split_part(name, '/', 1))) and (split_part(name, '/', 2) not like 'kt-%' or private.kt_file_mo(name)))));

-- ---------- Hẹn giờ mở đề và mã mở đề ----------
alter table public.exams add column if not exists mo_luc timestamptz;                            -- giờ hẹn mở, để trống là giáo viên tự bấm Bắt đầu
alter table public.exams add column if not exists ma_goc uuid not null default gen_random_uuid();   -- chỉ giáo viên của lớp đọc được bảng này
grant insert (mo_luc), update (mo_luc) on public.exams to authenticated;

create table if not exists private.kt_thu_ma (
  exam_id    uuid not null references public.exams (id) on delete cascade,
  student_id uuid not null references auth.users (id) on delete cascade,
  luot       bigint not null default 0,          -- lượt mã 2 phút đang thử
  sai        int not null default 0,             -- số lần nhập sai trong lượt đó
  dung       boolean not null default false,     -- đã nhập đúng, được vào làm
  primary key (exam_id, student_id)
);
revoke all on private.kt_thu_ma from public, anon, authenticated;

-- Mã 6 số, mỗi 2 phút một mã, tính từ mã gốc của đề
create or replace function private.kt_ma_luot(p_goc uuid, p_luot bigint) returns text
language sql immutable set search_path = '' as $$
  select lpad((('x' || substr(md5(p_goc::text || ':' || p_luot), 1, 8))::bit(32)::bigint % 1000000)::text, 6, '0')
$$;
revoke all on function private.kt_ma_luot(uuid, bigint) from public, anon, authenticated;

-- Giáo viên xem mã đang dùng
create or replace function public.kt_ma(p_exam uuid) returns json
language plpgsql stable security definer set search_path = '' as $$
declare e public.exams; g numeric := extract(epoch from now());
begin
  select * into e from public.exams x where x.id = p_exam;
  if e.id is null or not private.owns_class(e.class_id) then raise exception 'Bạn không có quyền với bài kiểm tra này'; end if;
  if not private.kt_mo(e) then raise exception 'Bài kiểm tra đã đóng.'; end if;
  return json_build_object('ma', private.kt_ma_luot(e.ma_goc, floor(g / 120)::bigint), 'con', ceil(120 - mod(g, 120)));
end $$;

-- Học sinh nhập mã. Sai 5 lần thì chờ mã mới. Mã cũ còn dùng được 15 giây sau khi đổi, phòng khi đang gõ dở
create or replace function public.kt_mo_de(p_exam uuid, p_ma text) returns json
language plpgsql security definer set search_path = '' as $$
declare e public.exams := private.kt_cua_hs(p_exam); t private.kt_thu_ma; g numeric := extract(epoch from clock_timestamp()); l bigint := floor(extract(epoch from clock_timestamp()) / 120)::bigint; v_dung boolean;
begin
  if not private.kt_mo(e) then raise exception 'Bài kiểm tra đã đóng.'; end if;
  insert into private.kt_thu_ma (exam_id, student_id, luot) values (e.id, auth.uid(), l) on conflict do nothing;
  select * into t from private.kt_thu_ma x where x.exam_id = e.id and x.student_id = auth.uid() for update;
  if t.dung then return json_build_object('ok', true); end if;
  if t.luot = l and t.sai >= 5 then return json_build_object('ok', false, 'loi', 'Bạn nhập sai nhiều lần. Chờ giáo viên có mã mới rồi nhập lại.'); end if;
  v_dung := coalesce(p_ma = private.kt_ma_luot(e.ma_goc, l) or (mod(g, 120) < 15 and p_ma = private.kt_ma_luot(e.ma_goc, l - 1)), false);
  update private.kt_thu_ma x set dung = v_dung, sai = case when v_dung then 0 when x.luot = l then x.sai + 1 else 1 end, luot = l
    where x.exam_id = e.id and x.student_id = auth.uid();
  if v_dung then return json_build_object('ok', true); end if;
  return json_build_object('ok', false, 'loi', 'Mã chưa đúng hoặc đã đổi. Hỏi giáo viên mã đang hiện rồi nhập lại.');
end $$;

-- Học sinh xem lịch: chỉ có tên bài, số câu, số phút và giờ mở, không có đề
create or replace function public.kt_sap_toi(p_class uuid) returns table (id uuid, title text, minutes int, so_cau int, mo_luc timestamptz, bay_gio timestamptz)
language sql stable security definer set search_path = '' as $$
  select e.id, e.title, e.minutes, jsonb_array_length(e.questions), e.mo_luc, now() from public.exams e
  where e.class_id = p_class and e.started_at is null and e.mo_luc > now() - interval '1 day' and private.in_class(p_class)
  order by e.mo_luc limit 50
$$;
revoke all on function public.kt_ma(uuid), public.kt_mo_de(uuid, text), public.kt_sap_toi(uuid) from public, anon;
grant execute on function public.kt_ma(uuid), public.kt_mo_de(uuid, text), public.kt_sap_toi(uuid) to authenticated;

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
    'pro_mo', exists (select 1 from private.pro_mo),
    'thu_thang', (select coalesce(sum(x.so_tien), 0) from private.thu_pro x where x.ngay >= date_trunc('month', now() at time zone 'Asia/Ho_Chi_Minh')::date),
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

-- Đang dùng lúc này: trang đang mở gửi tín hiệu mỗi phút. Quá 150 giây không có tín hiệu thì coi như đã rời
create or replace function private.luc_nay(out gv int, out hs int, out lop int)
language sql stable security definer set search_path = '' as $$
  with dung as (select p.email_key k, exists (select 1 from private.teachers t where t.email_key = p.email_key) la_gv
                  from private.lan_dung l join public.profiles p on p.id = l.user_id where l.luc > now() - interval '150 seconds')
  select count(*) filter (where d.la_gv)::int,
         count(*) filter (where not d.la_gv and exists (select 1 from public.class_members m where m.email_key = d.k)
                                and not exists (select 1 from private.admins a where a.email_key = d.k))::int,
         (select count(distinct m.class_id) from public.meetings m where m.ended_at is null and public.dang_mo(m))::int from dung d
$$;
revoke all on function private.luc_nay() from public, anon, authenticated;

-- Số liệu cho biểu đồ: mỗi phút có người dùng thì ghi một dòng, chỉ có số lượng, không có tên ai. Giữ 25 giờ.
-- Dòng đầu tiên được giữ mãi để biết bắt đầu ghi từ lúc nào. Không có dòng nghĩa là lúc đó không ai dùng.
create table if not exists private.nhip_dung (
  phut timestamptz primary key,
  luc  timestamptz not null default now(),
  gv   int not null,
  hs   int not null,
  lop  int not null
);
alter table private.nhip_dung enable row level security;
revoke all on private.nhip_dung from public, anon, authenticated;
insert into private.nhip_dung (phut, gv, hs, lop) select date_trunc('minute', now()), 0, 0, 0 where not exists (select 1 from private.nhip_dung);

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
create or replace function public.qt_luc_nay() returns json
language plpgsql stable security definer set search_path = '' as $$
begin
  if not private.is_admin() then raise exception 'Bạn không có quyền quản trị'; end if;
  return (select json_build_object('giao_vien', x.gv, 'hoc_sinh', x.hs, 'lop', x.lop) from private.luc_nay() x);
end $$;
-- p_ngay = false: một giờ qua, từng phút. p_ngay = true: 24 giờ qua, gộp mỗi 10 phút, lấy số cao nhất
create or replace function public.qt_bieu_do(p_ngay boolean default false) returns json
language plpgsql stable security definer set search_path = '' as $$
begin
  if not private.is_admin() then raise exception 'Bạn không có quyền quản trị'; end if;
  return json_build_object('bay_gio', now(), 'tu', (select min(n.luc) from private.nhip_dung n), 'so', coalesce((
    select json_agg(json_build_array(floor(extract(epoch from d.t) * 1000), d.gv, d.hs, d.lop) order by d.t) from (
      select case when p_ngay then date_bin('10 minutes', n.luc, 'epoch'::timestamptz) else n.luc end t, max(n.gv) gv, max(n.hs) hs, max(n.lop) lop
        from private.nhip_dung n where n.luc > now() - case when p_ngay then interval '24 hours 10 minutes' else interval '63 minutes' end group by 1) d), '[]'::json));
end $$;
revoke all on function public.con_dung(), public.qt_luc_nay(), public.qt_bieu_do(boolean) from public, anon;
grant execute on function public.con_dung(), public.qt_luc_nay(), public.qt_bieu_do(boolean) to authenticated;

-- ---------- Nút reset ở trang quản trị: xóa đề, bài làm và điểm. Tài khoản, ảnh đại diện, nhóm lớp giữ nguyên ----------
-- Xóa dòng trong database trước, file thì ghi vào đây rồi trang quản trị xóa qua kho file (Supabase không cho xóa file bằng SQL).
-- Quản trị viên chỉ đụng được tới file có tên trong bảng này, tức file của đề đã xóa. File khác vẫn không xem được.
create table if not exists private.file_cho_xoa (
  bucket_id text not null,
  name      text not null,
  primary key (bucket_id, name)
);
alter table private.file_cho_xoa enable row level security;
revoke all on private.file_cho_xoa from public, anon, authenticated;

create or replace function private.xoa_duoc_file(p_bucket text, p_name text) returns boolean
language sql stable security definer set search_path = '' as $$
  select private.is_admin() and exists (select 1 from private.file_cho_xoa f where f.bucket_id = p_bucket and f.name = p_name)
$$;
revoke all on function private.xoa_duoc_file(text, text) from public, anon;
grant execute on function private.xoa_duoc_file(text, text) to authenticated;
drop policy if exists "reset: quan tri xem file cho xoa" on storage.objects;
create policy "reset: quan tri xem file cho xoa" on storage.objects for select to authenticated using (private.xoa_duoc_file(bucket_id, name));
drop policy if exists "reset: quan tri xoa file" on storage.objects;
create policy "reset: quan tri xoa file" on storage.objects for delete to authenticated using (private.xoa_duoc_file(bucket_id, name));

-- Đề đang có người làm hoặc đã hẹn giờ mở thì không xóa
create or replace function private.de_giu(e public.exams) returns boolean
language sql stable set search_path = '' as $$
  select coalesce(e.started_at is not null and e.closed_at is null and e.ends_at > now() - interval '2 minutes', false)
      or coalesce(e.started_at is null and e.mo_luc > now() - interval '1 hour', false)
$$;
revoke all on function private.de_giu(public.exams) from public, anon, authenticated;

create or replace function public.qt_reset_xem() returns json
language plpgsql stable security definer set search_path = '' as $$
begin
  if not private.is_admin() then raise exception 'Bạn không có quyền quản trị'; end if;
  return json_build_object(
    'de', (select count(*) from public.exams e where not private.de_giu(e)),
    'de_giu', (select count(*) from public.exams e where private.de_giu(e)),
    'de_chua_xong', (select count(*) from public.exams e where e.started_at is not null and e.published_at is null and not private.de_giu(e)),
    'bai_lam', (select count(*) from public.exam_attempts a join public.exams e on e.id = a.exam_id where not private.de_giu(e)),
    'bai_tap', (select count(*) from public.assignments),
    'con_han', (select count(*) from public.assignments b where b.due_at > now()),
    'bai_nop', (select count(*) from public.submissions),
    'file_sot', (select count(*) from private.file_cho_xoa f join storage.objects o on o.bucket_id = f.bucket_id and o.name = f.name));
end $$;

create or replace function public.qt_reset(p_kiem_tra boolean, p_bai_tap boolean) returns json
language plpgsql security definer set search_path = '' set lock_timeout = '5s' as $$
declare n_de int := 0; n_bt int := 0;
begin
  if not private.is_admin() then raise exception 'Bạn không có quyền quản trị'; end if;
  if p_kiem_tra then
    lock table public.exams, public.exam_attempts, private.kt_thu_ma in access exclusive mode;      -- không ai bắt đầu đề mới giữa lúc đang xóa
    insert into private.file_cho_xoa (bucket_id, name)
      select o.bucket_id, o.name from storage.objects o where o.bucket_id = 'de-bai' and split_part(o.name, '/', 2) like 'kt-%'
        and exists (select 1 from public.exams e where e.class_id = private.to_uuid(split_part(o.name, '/', 1)) and not private.de_giu(e) and position(o.name in e.questions::text) > 0)
        and not exists (select 1 from public.exams e where private.de_giu(e) and position(o.name in e.questions::text) > 0)
      on conflict do nothing;
    select count(*) into n_de from public.exams e where not private.de_giu(e);
    if exists (select 1 from public.exams e where private.de_giu(e)) then delete from public.exams e where not private.de_giu(e);
    else truncate public.exams, public.exam_attempts, private.kt_thu_ma; end if;                    -- truncate trả lại chỗ trống ngay
  end if;
  if p_bai_tap then
    lock table public.assignments, public.submissions in access exclusive mode;
    insert into private.file_cho_xoa (bucket_id, name)
      select 'de-bai', f ->> 'path' from public.assignments b, jsonb_array_elements(b.files) f where f ->> 'path' is not null
      union select 'bai-nop', f ->> 'path' from public.submissions s, jsonb_array_elements(s.files) f where f ->> 'path' is not null
      on conflict do nothing;
    select count(*) into n_bt from public.assignments;
    truncate public.assignments, public.submissions;
  end if;
  return json_build_object('de', n_de, 'bai_tap', n_bt);
end $$;

-- File còn phải xóa, mỗi lần 100. File nào kho đã xóa xong thì bỏ khỏi bảng
create or replace function public.qt_file_xoa() returns json
language plpgsql security definer set search_path = '' as $$
begin
  if not private.is_admin() then raise exception 'Bạn không có quyền quản trị'; end if;
  delete from private.file_cho_xoa f where not exists (select 1 from storage.objects o where o.bucket_id = f.bucket_id and o.name = f.name);
  return json_build_object('con', (select count(*) from private.file_cho_xoa),
    'ds', (select coalesce(json_agg(json_build_array(x.bucket_id, x.name)), '[]') from (select f.bucket_id, f.name from private.file_cho_xoa f order by 1, 2 limit 100) x));
end $$;
revoke all on function public.qt_reset_xem(), public.qt_reset(boolean, boolean), public.qt_file_xoa() from public, anon;
grant execute on function public.qt_reset_xem(), public.qt_reset(boolean, boolean), public.qt_file_xoa() to authenticated;

-- ---------- Danh sách tham gia từng buổi học: học sinh tự được ghi khi vào phòng họp, chỉ giáo viên của nhóm xem được ----------
create table if not exists private.tham_gia (
  meeting_id uuid not null references public.meetings (id) on delete cascade,
  student_id uuid not null references public.profiles (id) on delete cascade,
  vao        timestamptz not null default now(),
  cuoi       timestamptz not null default now(),
  giay       int not null default 0,                               -- tổng thời gian có mặt, không tính lúc ra ngoài
  primary key (meeting_id, student_id)
);
create index if not exists tham_gia_student on private.tham_gia (student_id);
alter table private.tham_gia enable row level security;
revoke all on private.tham_gia from public, anon, authenticated;

-- Phòng họp gọi lúc vào và mỗi phút một lần. Cách lần trước quá 150 giây thì coi như em đã ra rồi vào lại
create or replace function public.diem_danh(p_ma text) returns void
language plpgsql security definer set search_path = '' as $$
begin
  insert into private.tham_gia as t (meeting_id, student_id)
    select m.id, auth.uid() from public.meetings m
    where m.code = upper(p_ma) and public.dang_mo(m) and private.in_class(m.class_id) order by m.started_at desc limit 1
    on conflict (meeting_id, student_id) do update
      set giay = t.giay + case when now() - t.cuoi <= interval '150 seconds' then round(extract(epoch from now() - t.cuoi))::int else 0 end, cuoi = now();
end $$;

-- Cả nhóm: em có vào thì kèm giờ vào và số giây có mặt, em vắng thì để trống
create or replace function public.ds_tham_gia(p_meeting uuid) returns table (student_id uuid, ten text, vao timestamptz, giay int)
language plpgsql stable security definer set search_path = '' as $$
declare lop uuid := (select m.class_id from public.meetings m where m.id = p_meeting);
begin
  if not coalesce(private.owns_class(lop), false) then raise exception 'Bạn không có quyền với lớp này'; end if;
  return query
    select coalesce(t.student_id, c.id), coalesce(p.full_name, c.ten), t.vao, t.giay
    from (select q.id, coalesce(q.full_name, k.email) as ten from public.class_members k left join public.profiles q on q.email_key = k.email_key where k.class_id = lop) c
    full join (select * from private.tham_gia x where x.meeting_id = p_meeting) t on t.student_id = c.id
    left join public.profiles p on p.id = t.student_id
    order by t.vao nulls last, 2;
end $$;
revoke all on function public.diem_danh(text), public.ds_tham_gia(uuid) from public, anon;
grant execute on function public.diem_danh(text), public.ds_tham_gia(uuid) to authenticated;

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

-- Tìm nhanh hơn khi có nhiều lớp và nhiều bài
create index if not exists classes_teacher on public.classes (teacher_id);
create index if not exists submissions_student on public.submissions (student_id);
create index if not exists exam_attempts_student on public.exam_attempts (student_id);
create index if not exists kt_thu_ma_student on private.kt_thu_ma (student_id);
