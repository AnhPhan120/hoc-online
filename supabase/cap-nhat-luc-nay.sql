-- Cập nhật cho database đang chạy: trang quản trị thấy số giáo viên, học sinh đang dùng và số lớp đang học lúc này.
-- Chạy sau cap-nhat-quan-tri.sql.
-- Cách dùng: Supabase → SQL Editor → New query → dán TOÀN BỘ file → Run.
-- Không mất dữ liệu đang có, chạy lại nhiều lần cũng được. Nội dung này đã có sẵn trong schema.sql.
begin;
-- Đang dùng lúc này: trang đang mở gửi tín hiệu mỗi phút. Quá 150 giây không có tín hiệu thì coi như đã rời
create or replace function public.con_dung() returns void
language plpgsql security definer set search_path = '' as $$
begin
  insert into private.lan_dung as l (user_id, luc) select p.id, now() from public.profiles p where p.id = auth.uid()
    on conflict (user_id) do update set luc = now() where l.luc < now() - interval '20 seconds';
end $$;
create or replace function public.qt_luc_nay() returns json
language plpgsql stable security definer set search_path = '' as $$
begin
  if not private.is_admin() then raise exception 'Bạn không có quyền quản trị'; end if;
  return (with dung as (select p.email_key k, exists (select 1 from private.teachers t where t.email_key = p.email_key) gv
                          from private.lan_dung l join public.profiles p on p.id = l.user_id where l.luc > now() - interval '150 seconds')
    select json_build_object('giao_vien', count(*) filter (where d.gv),
      'hoc_sinh', count(*) filter (where not d.gv and exists (select 1 from public.class_members m where m.email_key = d.k)
                                     and not exists (select 1 from private.admins a where a.email_key = d.k)),
      'lop', (select count(distinct m.class_id) from public.meetings m where m.ended_at is null and public.dang_mo(m))) from dung d);
end $$;
revoke all on function public.con_dung(), public.qt_luc_nay() from public, anon;
grant execute on function public.con_dung(), public.qt_luc_nay() to authenticated;

notify pgrst, 'reload schema';
commit;
select 'ĐÃ XONG. Tải lại trang quản trị để thấy số người đang dùng lúc này.' as "Kết quả";
