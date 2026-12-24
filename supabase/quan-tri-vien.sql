-- Đặt QUẢN TRỊ VIÊN: người duy nhất cấp / thu hồi quyền giáo viên (nút "Quản lý giáo viên" trên web).
-- Thay địa chỉ bên dưới bằng Gmail thật NGAY TRONG SQL Editor của Supabase rồi bấm Run.
-- Đừng lưu Gmail thật vào file này: kho code trên GitHub đang để công khai.
insert into private.admins (email_key)
values (private.email_key('gmail-quan-tri@gmail.com'))
on conflict do nothing;
