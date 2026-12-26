-- Trạm chuyển tiếp Cloudflare cho phòng họp, tự ngắt khi gần hết phần miễn phí. Phần này không bắt buộc:
-- không dùng thì học sinh ở mạng chặn kết nối trực tiếp không vào được phòng họp, còn lại vẫn chạy bình thường.
-- Làm trước: cất 4 mục vào Supabase → Integrations → Vault (cách lấy từng mục có trong README):
--   cf_tai_khoan   mã tài khoản Cloudflare (Account ID)
--   cf_so_lieu     API token chỉ có quyền Account Analytics: Read, để đếm số GB đã dùng
--   tram_id        ID của khóa TURN
--   tram_khoa      phần bí mật của khóa TURN
--            KHÔNG ghi các mã này vào file này.
-- Cách dùng: Supabase → SQL Editor → New query → dán TOÀN BỘ file → Run, rồi làm theo dòng chữ hiện ở phần kết quả.
-- Không đụng tới dữ liệu đang có. Chạy lại lúc nào cũng được để xem trạm đang ra sao.
begin;
create extension if not exists pg_cron with schema pg_catalog;     -- hẹn giờ
create extension if not exists pg_net with schema extensions;      -- hỏi Cloudflare

create schema if not exists tram;
revoke all on schema tram from public, anon, authenticated;        -- chỉ quản trị viên dùng được trong SQL Editor

create table if not exists tram.trang_thai (
  id      boolean primary key default true check (id),             -- luôn chỉ có một dòng
  han_gb  int not null default 950 check (han_gb between 0 and 950),   -- mức tự ngắt. Cloudflare miễn phí 1.000 GB, chừa 50 GB vì số liệu tới chậm. 0 là tắt trạm
  ngat    boolean not null default false,                          -- đã tới mức, đang ngừng
  do_hoi  bigint, do_gui timestamptz,                              -- lần hỏi số GB đang chờ trả lời
  do_luc  timestamptz,                                             -- lần gần nhất đếm được số GB
  do_loi  text,
  ve_hoi  bigint, ve_gui timestamptz,                              -- lần xin vé đang chờ trả lời
  ve_loi  text,
  muc     int not null default 0                                   -- mức đã nhắn Telegram: 70, 90, 100
);
create table if not exists tram.ngay (                             -- số byte đi qua trạm mỗi ngày (giờ UTC như Cloudflare)
  ngay date primary key,
  byte numeric not null default 0
);
create table if not exists tram.ve (                               -- vé vào trạm, dùng trong 24 giờ, mỗi 6 giờ có vé mới
  ten     text primary key check (ten ~ '^[A-Za-z0-9._~:-]+$'),
  ice     jsonb not null,
  tao     timestamptz not null default now(),
  het     timestamptz not null,
  huy     boolean not null default false,                          -- Cloudflare đã xác nhận hủy
  huy_hoi bigint, huy_gui timestamptz
);
alter table tram.trang_thai enable row level security;
alter table tram.ngay enable row level security;
alter table tram.ve enable row level security;
revoke all on all tables in schema tram from public, anon, authenticated;
insert into tram.trang_thai default values on conflict do nothing;

create or replace function tram.khoa(p_ten text) returns text language sql stable set search_path = '' as $$
  select nullif(regexp_replace(decrypted_secret, '\s', '', 'g'), '') from vault.decrypted_secrets where name = p_ten limit 1
$$;
create or replace function tram.thieu() returns text language sql stable set search_path = '' as $$
  select string_agg(x, ', ') from unnest(array['cf_tai_khoan', 'cf_so_lieu', 'tram_id', 'tram_khoa']) x where tram.khoa(x) is null
$$;

-- Tính 31 ngày gần nhất chứ không theo tháng: kỳ tính tiền của Cloudflare bắt đầu ngày nào cũng không vượt được mức miễn phí
create or replace function tram.da_dung() returns numeric language sql stable set search_path = '' as $$
  select coalesce(sum(byte), 0) / 1e9 from tram.ngay where ngay > (now() at time zone 'UTC')::date - 31
$$;

-- Nhắn qua bot Telegram nếu đã cài
create or replace function tram.nhan(p_chu text) returns void language plpgsql set search_path = '' as $$
begin
  if to_regprocedure('bot.nhan(text)') is not null then execute 'select bot.nhan($1)' using p_chu; end if;
exception when others then raise warning 'Chưa nhắn được: %', sqlerrm;
end $$;

create or replace function tram.goi(p_duoi text, p_body jsonb) returns bigint language sql set search_path = '' as $$
  select net.http_post(url := 'https://rtc.live.cloudflare.com/v1/turn/keys/' || tram.khoa('tram_id') || '/credentials/' || p_duoi, body := p_body,
    headers := jsonb_build_object('Authorization', 'Bearer ' || tram.khoa('tram_khoa'), 'Content-Type', 'application/json'), timeout_milliseconds := 10000)
$$;

-- Số GB: hỏi 4 ngày gần nhất, lỡ mất mạng vài ngày thì lần sau vẫn bù đủ
create or replace function tram.nhan_so() returns void language plpgsql set search_path = '' as $$
declare t tram.trang_thai := (select x from tram.trang_thai x); r record; j jsonb; d date := (t.do_gui at time zone 'UTC')::date; loi text;
begin
  if t.do_hoi is null then return; end if;
  select status_code, content, error_msg into r from net._http_response where id = t.do_hoi;
  if not found then
    if t.do_gui < now() - interval '3 minutes' then update tram.trang_thai set do_hoi = null, do_loi = 'Cloudflare không trả lời'; end if;
    return;
  end if;
  begin
    j := r.content::jsonb;
    if r.status_code is distinct from 200 then loi := coalesce(r.error_msg, 'mã ' || r.status_code);
    elsif jsonb_typeof(j -> 'errors') = 'array' and jsonb_array_length(j -> 'errors') > 0 then loi := j -> 'errors' -> 0 ->> 'message';
    elsif jsonb_typeof(j #> '{data,viewer,accounts,0}') is distinct from 'object' then loi := 'không thấy tài khoản, xem lại cf_tai_khoan';
    else
      for i in 0..3 loop
        if jsonb_typeof(j #> array['data', 'viewer', 'accounts', '0', 'd' || i]) is distinct from 'array' then raise exception 'số liệu thiếu ngày'; end if;
        insert into tram.ngay as n (ngay, byte)
          select d - i, coalesce(sum((x #>> '{sum,egressBytes}')::numeric), 0) from jsonb_array_elements(j #> array['data', 'viewer', 'accounts', '0', 'd' || i]) x
          on conflict (ngay) do update set byte = greatest(n.byte, excluded.byte);
      end loop;
    end if;
  exception when others then loi := coalesce(r.error_msg, 'lỗi: ' || sqlerrm);
  end;
  update tram.trang_thai set do_hoi = null, do_loi = left(loi, 300), do_luc = case when loi is null then do_gui else do_luc end;
end $$;

create or replace function tram.hoi_so() returns bigint language sql set search_path = '' as $$
  select net.http_post(url := 'https://api.cloudflare.com/client/v4/graphql',
    body := jsonb_build_object('query', 'query($a:string!,$n0:Date!,$n1:Date!,$n2:Date!,$n3:Date!){viewer{accounts(filter:{accountTag:$a}){'
        || (select string_agg(format('d%s:callsTurnUsageAdaptiveGroups(limit:1,filter:{date_geq:$n%s,date_leq:$n%s}){sum{egressBytes}}', i, i, i), ' ' order by i) from generate_series(0, 3) i) || '}}}',
      'variables', (select jsonb_object_agg('n' || i, (now() at time zone 'UTC')::date - i) from generate_series(0, 3) i) || jsonb_build_object('a', tram.khoa('cf_tai_khoan'))),
    headers := jsonb_build_object('Authorization', 'Bearer ' || tram.khoa('cf_so_lieu'), 'Content-Type', 'application/json'), timeout_milliseconds := 10000)
$$;

create or replace function tram.nhan_ve() returns void language plpgsql set search_path = '' as $$
declare t tram.trang_thai := (select x from tram.trang_thai x); r record; x jsonb; ds jsonb; loi text;
begin
  if t.ve_hoi is null then return; end if;
  select status_code, content, error_msg into r from net._http_response where id = t.ve_hoi;
  if not found then
    if t.ve_gui < now() - interval '3 minutes' then update tram.trang_thai set ve_hoi = null, ve_loi = 'Cloudflare không trả lời'; end if;
    return;
  end if;
  begin
    if r.status_code not between 200 and 299 or r.status_code is null then loi := coalesce(r.error_msg, 'mã ' || r.status_code);
    else
      ds := r.content::jsonb -> 'iceServers'; if jsonb_typeof(ds) = 'object' then ds := jsonb_build_array(ds); end if;
      select e into x from jsonb_array_elements(ds) e where e ->> 'username' is not null and e ->> 'credential' is not null limit 1;
      if x is null then loi := 'Cloudflare không trả về vé';
      else insert into tram.ve (ten, ice, tao, het) values (x ->> 'username', ds, t.ve_gui, t.ve_gui + interval '24 hours'); end if;
    end if;
  exception when others then loi := 'lỗi: ' || sqlerrm;
  end;
  update tram.trang_thai set ve_hoi = null, ve_loi = left(loi, 300);
end $$;

-- Hủy hết vé đang dùng: Cloudflare ngắt người đang đi qua trạm và ngừng tính. Chưa được xác nhận thì phút sau gửi lại
create or replace function tram.huy_ve() returns void language plpgsql set search_path = '' as $$
begin
  update tram.ve v set huy = true from net._http_response r where r.id = v.huy_hoi and not v.huy and (r.status_code between 200 and 299 or r.status_code = 404);
  update tram.ve v set huy_hoi = tram.goi(v.ten || '/revoke', '{}'), huy_gui = now()
    where not v.huy and v.het > now() and (v.huy_gui is null or v.huy_gui < now() - interval '50 seconds');
end $$;

-- Mỗi phút một lần: đọc số GB, tới mức thì ngắt, còn mức thì giữ sẵn vé mới. Không đếm được số GB quá 3 giờ thì cũng ngắt
create or replace function tram.nhip() returns void language plpgsql set search_path = '' as $$
declare t tram.trang_thai; gb numeric; m int; dung boolean;
begin
  if not pg_try_advisory_xact_lock(hashtext('tram.nhip')) then return; end if;
  if tram.thieu() is not null then return; end if;
  perform tram.nhan_so(); perform tram.nhan_ve();
  t := (select x from tram.trang_thai x); gb := tram.da_dung();
  t.ngat := gb >= t.han_gb * case when t.ngat then 0.95 else 1 end;                           -- ngắt rồi thì xuống dưới 95% mức mới mở lại, để khỏi bật tắt liên tục
  m := case when t.han_gb = 0 then t.muc when t.ngat then 100 when gb >= t.han_gb * 0.9 then 90 when gb >= t.han_gb * 0.7 then 70 else 0 end;
  if m > t.muc then
    perform tram.nhan(format(case when m = 100 then E'🔴 Meet Team: trạm chuyển tiếp đã dùng %s GB trong 31 ngày qua, tới mức %s GB nên đã tự ngắt.\nHọc sinh ở mạng chặn kết nối trực tiếp phải đổi mạng khác. Các em còn lại không bị ảnh hưởng.'
      else E'⚠️ Meet Team: trạm chuyển tiếp đã dùng %s GB trong 31 ngày qua, sẽ tự ngắt khi tới %s GB.' end, round(gb), t.han_gb));
  elsif m < 100 and t.muc = 100 then perform tram.nhan('✅ Meet Team: trạm chuyển tiếp đã mở lại.');
  end if;
  update tram.trang_thai set ngat = t.ngat, muc = m;
  dung := t.ngat or t.do_luc < now() - interval '3 hours';
  if dung then perform tram.huy_ve();
  elsif t.do_luc > now() - interval '30 minutes' and t.ve_hoi is null and (t.ve_gui is null or t.ve_loi is null or t.ve_gui < now() - interval '5 minutes')
    and not exists (select 1 from tram.ve v where v.huy_gui is null and v.tao > now() - interval '6 hours') then
    update tram.trang_thai set ve_hoi = tram.goi('generate-ice-servers', '{"ttl": 86400}'), ve_gui = now();
  end if;
  if t.do_hoi is null and (t.do_gui is null or t.do_gui < now() - interval '270 seconds') then update tram.trang_thai set do_hoi = tram.hoi_so(), do_gui = now(); end if;
  delete from tram.ve where het < now() - interval '1 day';
  delete from tram.ngay where ngay < (now() at time zone 'UTC')::date - 62;
  begin                                                                                      -- nhật ký lịch hẹn chạy mỗi phút, không dọn thì đầy dần
    delete from cron.job_run_details where jobid in (select jobid from cron.job where jobname = 'tram-nhip') and start_time < now() - interval '1 day';
  exception when others then null;
  end;
end $$;

create or replace function tram.tinh_trang() returns text language sql stable set search_path = '' as $$
  select case
    when tram.thieu() is not null then 'CÒN THIẾU MÃ TRONG VAULT: ' || tram.thieu() || '. Vào Integrations → Vault, thêm đúng tên đó, đợi 2 phút rồi chạy lại file này.'
    when t.do_loi is not null then 'CHƯA ĐẾM ĐƯỢC SỐ GB (' || t.do_loi || '). Trạm chưa mở. Xem lại cf_tai_khoan và cf_so_lieu, đợi 6 phút rồi chạy lại file này.'
    when t.do_luc is null then 'ĐANG HỎI CLOUDFLARE. Đợi khoảng 3 phút rồi chạy lại file này.'
    when t.han_gb = 0 then 'TRẠM ĐANG TẮT. Bật lại ở mục Tổng quan của trang quản trị.'
    when t.ngat then format('TRẠM ĐANG TỰ NGẮT vì đã dùng %s GB trong 31 ngày qua, mức là %s GB.', round(tram.da_dung(), 1), t.han_gb)
    when t.ve_loi is not null then 'CHƯA LẤY ĐƯỢC VÉ (' || t.ve_loi || '). Xem lại tram_id và tram_khoa, đợi 6 phút rồi chạy lại file này.'
    when not exists (select 1 from tram.ve v where v.huy_gui is null and v.het > now()) then 'ĐÃ ĐẾM ĐƯỢC SỐ GB, đang lấy vé. Đợi khoảng 2 phút rồi chạy lại file này.'
    else format('ĐÃ XONG. Trạm đang chạy, đã dùng %s GB trong 31 ngày qua, tự ngắt khi tới %s GB.', round(tram.da_dung(), 1), t.han_gb) end
  from tram.trang_thai t
$$;
revoke all on all functions in schema tram from public, anon, authenticated;

-- ---------- Phần web gọi ----------
-- Học sinh gửi mã phòng của nhóm mình đang họp, giáo viên gửi nhóm lớp của mình. Người khác không lấy được vé
create or replace function public.tram_vao(p_ma text default null, p_lop uuid default null) returns json
language plpgsql stable security definer set search_path = '' as $$
declare t tram.trang_thai := (select x from tram.trang_thai x); v jsonb;
begin
  if not coalesce(private.owns_class(p_lop), false) and not exists (select 1 from public.meetings m
      where m.code = upper(p_ma) and m.ended_at is null and public.dang_mo(m) and (private.in_class(m.class_id) or private.owns_class(m.class_id))) then
    raise exception 'Bạn không có quyền dùng trạm của phòng này'; end if;
  if t.ngat or t.han_gb = 0 or tram.da_dung() >= t.han_gb then return json_build_object('ice', null, 'ly_do', 'ngat'); end if;
  if t.do_luc > now() - interval '30 minutes' then
    v := (select x.ice from tram.ve x where x.huy_gui is null and x.het > now() + interval '6 hours' order by x.tao desc limit 1);
  end if;
  return json_build_object('ice', v, 'ly_do', case when v is null then 'chua' end);
end $$;

create or replace function public.qt_tram() returns json
language plpgsql stable security definer set search_path = '' as $$
begin
  if not private.is_admin() then raise exception 'Bạn không có quyền quản trị'; end if;
  return (select json_build_object('gb', round(tram.da_dung(), 1), 'han', t.han_gb, 'ngat', t.ngat or (t.han_gb > 0 and tram.da_dung() >= t.han_gb), 'do_luc', t.do_luc, 'thieu', tram.thieu(), 'loi', coalesce(t.do_loi, t.ve_loi),
    'chay', t.do_luc > now() - interval '30 minutes' and exists (select 1 from tram.ve v where v.huy_gui is null and v.het > now() + interval '6 hours')) from tram.trang_thai t);
end $$;

create or replace function public.qt_tram_dat(p_gb int) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if not private.is_admin() then raise exception 'Bạn không có quyền quản trị'; end if;
  if p_gb is null or p_gb not between 0 and 950 then raise exception 'Mức ngắt từ 0 đến 950 GB. Để 0 là tắt trạm.'; end if;
  update tram.trang_thai set han_gb = p_gb, muc = case when p_gb = 0 then 0 else least(muc, 90) end where id;
end $$;
revoke all on function public.tram_vao(text, uuid), public.qt_tram(), public.qt_tram_dat(int) from public, anon;
grant execute on function public.tram_vao(text, uuid), public.qt_tram(), public.qt_tram_dat(int) to authenticated;

select cron.schedule('tram-nhip', '* * * * *', 'select tram.nhip()');
select tram.nhip();
notify pgrst, 'reload schema';
commit;
select tram.tinh_trang() as "Kết quả";
