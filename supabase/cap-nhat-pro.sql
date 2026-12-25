-- Cập nhật cho database đang chạy: đăng ký gói Pro (chưa thu tiền) và ủng hộ nhà phát triển bằng mã QR.
-- Cách dùng: Supabase → SQL Editor → New query → dán TOÀN BỘ file → Run.
-- Chỉ thêm phần mới, không mất dữ liệu đang có, chạy lại nhiều lần cũng được. Nội dung này đã có sẵn trong schema.sql.
begin;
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

-- ---------- Ủng hộ nhà phát triển bằng mã QR: chỉ quản trị viên đổi được. Chưa có mã thì giáo viên không thấy nút ----------
create table if not exists private.ung_ho (
  mot     boolean primary key default true check (mot),            -- chỉ có một dòng
  qr      text,
  ghi_chu text not null default '',
  luc     timestamptz not null default now()
);
create or replace function public.ma_qr() returns json
language plpgsql stable security definer set search_path = '' as $$
begin
  if not private.is_teacher() then raise exception 'Bạn không có quyền xem mã QR'; end if;
  return json_build_object('qr', (select u.qr from private.ung_ho u), 'ghi_chu', coalesce((select u.ghi_chu from private.ung_ho u), ''));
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

-- Web hỏi sau khi giáo viên đăng nhập: đã đăng ký Pro chưa, có mã QR để hiện nút ủng hộ không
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
commit;
select 'ĐÃ XONG. Tải lại trang Meet Team để thấy phần mới.' as "Kết quả";
