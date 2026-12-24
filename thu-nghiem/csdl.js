// Database Postgres giả lập chạy ngay trong Node (PGlite), nạp đúng file supabase/schema.sql.
// Phần auth / storage của Supabase được dựng tối thiểu để các quy tắc bảo mật chạy y như thật.
import { PGlite } from '@electric-sql/pglite';
import fs from 'node:fs';

const SCHEMA = new URL(process.env.SCHEMA || '../supabase/schema.sql', import.meta.url);
export const TAI_KHOAN = [
  { id: '00000000-0000-4000-8000-0000000000ad', email: 'quan.tri@gmail.com', name: 'Quản Trị', qt: true },
  { id: '00000000-0000-4000-8000-000000000001', email: 'co.lan@gmail.com', name: 'Cô Lan', gv: true },
  { id: '00000000-0000-4000-8000-000000000002', email: 'thay.minh@gmail.com', name: 'Thầy Minh', gv: true },
  { id: '00000000-0000-4000-8000-00000000000a', email: 'an.nguyen@gmail.com', name: 'Nguyễn Văn An' },
  { id: '00000000-0000-4000-8000-00000000000b', email: 'binh.tran@gmail.com', name: 'Trần Thị Bình' },
  { id: '00000000-0000-4000-8000-00000000000c', email: 'chi.le@gmail.com', name: 'Lê Mai Chi' },
];

export async function taoDb() {
  const db = new PGlite();
  await db.exec(`
    create role anon nologin; create role authenticated nologin;
    create schema auth; create schema storage;
    grant usage on schema auth, storage to anon, authenticated;
    create table auth.users (id uuid primary key, email text);
    create table auth.identities (user_id uuid references auth.users, provider text, identity_data jsonb);
    create function auth.uid() returns uuid language sql stable as
      $$ select nullif(current_setting('request.uid', true), '')::uuid $$;
    create table storage.buckets (id text primary key, name text, public boolean, file_size_limit bigint);
    create table storage.objects (id uuid default gen_random_uuid(), bucket_id text, name text, owner_id text,
      primary key (bucket_id, name));
    alter table storage.objects enable row level security;
    grant all on storage.objects to anon, authenticated;
    -- giống Supabase: bảng mới mặc định mở quyền, để chắc chắn schema.sql tự siết lại
    alter default privileges in schema public grant all on tables to anon, authenticated;
    alter default privileges in schema public grant execute on functions to anon, authenticated;`);
  const sql = fs.readFileSync(SCHEMA, 'utf8');
  await db.exec(sql);
  await db.exec(sql);                                   // chạy lại lần 2 phải không lỗi
  for (const u of TAI_KHOAN) {
    await db.query('insert into auth.users values ($1,$2)', [u.id, u.email]);
    await db.query('insert into auth.identities values ($1,$2,$3)', [u.id, 'google', { email: u.email, full_name: u.name }]);
    if (u.gv) await db.query('insert into private.teachers (email_key, email) values (private.email_key($1), $1)', [u.email]);
    if (u.qt) await db.query('insert into private.admins values (private.email_key($1))', [u.email]);
  }
  return db;
}

// Chạy câu lệnh với đúng quyền của người dùng (uid = null là chưa đăng nhập)
export function voiQuyen(db, uid, fn) {
  return db.transaction(async tx => {
    await tx.query(`select set_config('request.uid', $1, true)`, [uid || '']);
    await tx.exec('set local role ' + (uid ? 'authenticated' : 'anon'));
    return fn(tx);
  });
}
