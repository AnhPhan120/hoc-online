-- Cập nhật cho database đang chạy: thêm danh sách học sinh tham gia từng buổi học.
-- Không đụng tới dữ liệu đang có. Những buổi đã học trước khi chạy file này thì không có danh sách.
-- Cách dùng: Supabase → SQL Editor → New query → dán TOÀN BỘ file → Run. Chạy lại nhiều lần cũng được. Nội dung này đã có sẵn trong schema.sql.
begin;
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

notify pgrst, 'reload schema';
commit;
select 'ĐÃ XONG. Từ buổi học tới, mở nhóm lớp → Cuộc họp → Các buổi trước để xem học sinh tham gia.' as "Kết quả";
