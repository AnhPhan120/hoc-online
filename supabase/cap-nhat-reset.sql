-- Cập nhật cho database đang chạy: thêm nút reset ở trang quản trị.
-- Chạy file này KHÔNG xóa gì. Chỉ khi quản trị viên bấm nút reset trên web thì đề mới bị xóa.
-- Chạy sau cap-nhat-quan-tri.sql.
-- Cách dùng: Supabase → SQL Editor → New query → dán TOÀN BỘ file → Run. Chạy lại nhiều lần cũng được. Nội dung này đã có sẵn trong schema.sql.
begin;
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

notify pgrst, 'reload schema';
commit;
select 'ĐÃ XONG. Chưa xóa gì cả. Tải lại trang quản trị để thấy nút reset.' as "Kết quả";
