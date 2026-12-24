-- Cấp quyền giáo viên cho một tài khoản Gmail.
-- Thay địa chỉ bên dưới bằng Gmail thật NGAY TRONG SQL Editor của Supabase rồi bấm Run.
-- Đừng lưu Gmail thật vào file này: kho code trên GitHub đang để công khai.
insert into private.teachers (email_key)
values (private.email_key('gmail-giao-vien@gmail.com'))
on conflict do nothing;

-- Thu hồi quyền (bỏ hai dấu gạch ở đầu dòng để dùng):
-- delete from private.teachers where email_key = private.email_key('gmail-giao-vien@gmail.com');
