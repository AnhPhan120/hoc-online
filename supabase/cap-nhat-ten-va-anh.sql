-- Cập nhật ngắn cho database đang chạy: họ tên nhập một lần + ảnh đại diện. Chạy lại nhiều lần cũng không mất dữ liệu.
-- Nội dung này đã có sẵn trong schema.sql.
begin;

alter table public.profiles add column if not exists name_set boolean not null default false;
alter table public.profiles add column if not exists avatar text;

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

create or replace function public.dat_anh(p_anh text) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if private.my_key() is null then raise exception 'Hãy đăng nhập bằng tài khoản Google'; end if;
  if coalesce(p_anh, '') <> '' and (char_length(p_anh) > 12000 or p_anh !~ '^data:image/(jpeg|png|webp);base64,[A-Za-z0-9+/]+=*$') then
    raise exception 'Ảnh không hợp lệ. Hãy chọn ảnh khác.';
  end if;
  update public.profiles set avatar = nullif(p_anh, '') where id = auth.uid();
end $$;

revoke all on function public.vao_he_thong(), public.dat_ten(text), public.dat_anh(text) from public, anon;
grant execute on function public.vao_he_thong(), public.dat_ten(text), public.dat_anh(text) to authenticated;

commit;
