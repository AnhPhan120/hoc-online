-- Thêm hẹn giờ mở đề và mã mở đề cho bài kiểm tra vào database đang chạy.
-- Chạy sau cap-nhat-phan-nghe.sql.
-- Cách dùng: Supabase → SQL Editor → New query → dán TOÀN BỘ file → Run.
-- Không cần xóa SQL cũ, không đụng tới dữ liệu đang có, chạy lại nhiều lần cũng được.
begin;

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

-- Vào làm bài lần đầu thì phải nhập đúng mã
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

-- File hình và âm thanh của đề: học sinh vào làm bài rồi mới mở được
create or replace function private.kt_file_mo(p_ten text) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.exams e join public.exam_attempts a on a.exam_id = e.id and a.student_id = auth.uid()
    where e.class_id = private.to_uuid(split_part(p_ten, '/', 1)) and e.started_at is not null and position(p_ten in e.questions::text) > 0)
$$;

commit;
