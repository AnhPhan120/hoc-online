-- Thêm phần nghe cho bài kiểm tra vào database đang chạy.
-- Cách dùng: Supabase → SQL Editor → New query → dán TOÀN BỘ file → Run.
-- Không cần xóa SQL cũ, không đụng tới dữ liệu đang có, chạy lại nhiều lần cũng được.
begin;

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

-- Hình và âm thanh của bài kiểm tra (file kt-...): học sinh chỉ mở được sau khi giáo viên bắt đầu bài
create or replace function private.kt_file_mo(p_ten text) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.exams e where e.class_id = private.to_uuid(split_part(p_ten, '/', 1)) and e.started_at is not null and position(p_ten in e.questions::text) > 0)
$$;
revoke all on function private.kt_file_mo(text) from public, anon;
grant execute on function private.kt_file_mo(text) to authenticated;
drop policy if exists "de-bai: lop xem" on storage.objects;
create policy "de-bai: lop xem" on storage.objects for select to authenticated using (bucket_id = 'de-bai'
  and (private.owns_class(private.to_uuid(split_part(name, '/', 1)))
    or (private.in_class(private.to_uuid(split_part(name, '/', 1))) and (split_part(name, '/', 2) not like 'kt-%' or private.kt_file_mo(name)))));

commit;
