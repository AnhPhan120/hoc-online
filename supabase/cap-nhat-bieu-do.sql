-- Cập nhật cho database đang chạy: biểu đồ số giáo viên, học sinh đang dùng và lớp đang học ở trang quản trị.
-- Chạy sau cap-nhat-quan-tri.sql. Đã gồm cả cap-nhat-luc-nay.sql.
-- Cách dùng: Supabase → SQL Editor → New query → dán TOÀN BỘ file → Run.
-- Không mất dữ liệu đang có, chạy lại nhiều lần cũng được. Nội dung này đã có sẵn trong schema.sql.
begin;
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

notify pgrst, 'reload schema';
commit;
select 'ĐÃ XONG. Tải lại trang quản trị để thấy biểu đồ.' as "Kết quả";
