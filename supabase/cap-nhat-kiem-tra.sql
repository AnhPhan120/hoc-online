-- Thêm phần Kiểm tra vào database đang chạy.
-- Cách dùng: Supabase → SQL Editor → New query → dán TOÀN BỘ file → Run.
-- Không cần xóa SQL cũ, không đụng tới dữ liệu đang có, chạy lại nhiều lần cũng được.
begin;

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

commit;
