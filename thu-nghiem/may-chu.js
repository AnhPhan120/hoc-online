// MÔI TRƯỜNG THỬ NGHIỆM: chạy cả trang web + Supabase giả lập ngay trên máy, không đụng tới dữ liệu thật.
//   cd thu-nghiem && npm install && npm start  →  mở http://localhost:5180/
// Dữ liệu nằm trong bộ nhớ, tắt đi là mất. Quy tắc bảo mật lấy đúng từ supabase/schema.sql.
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { taoDb, voiQuyen, TAI_KHOAN } from './csdl.js';

const PORT = Number(process.env.PORT || 5180), GOC = fileURLToPath(new URL('..', import.meta.url));
const URL_GOC = `http://localhost:${PORT}`;
const db = await taoDb(), kho = new Map();
const MIME = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml' };
const b64 = o => Buffer.from(JSON.stringify(o)).toString('base64url');
const nguoi = id => { const u = TAI_KHOAN.find(x => x.id === id); return u && { id: u.id, aud: 'authenticated', role: 'authenticated', email: u.email, app_metadata: { provider: 'google' }, user_metadata: { full_name: u.name } }; };
const phien = id => { const exp = Math.floor(Date.now() / 1000) + 3600;
  return { access_token: `${b64({ alg: 'none', typ: 'JWT' })}.${b64({ sub: id, iat: exp - 3600, exp, role: 'authenticated' })}.gia`, token_type: 'bearer', expires_in: 3600, expires_at: exp, refresh_token: id, user: nguoi(id) }; };
const uidCua = req => { try { const u = JSON.parse(Buffer.from(req.headers.authorization.split('.')[1], 'base64url')).sub; return nguoi(u) ? u : null; } catch { return null; } };
const ten = s => { if (!/^[a-z_]+$/.test(s)) throw new Error('Tên không hợp lệ: ' + s); return `"${s}"`; };
const giaTri = v => v !== null && typeof v === 'object' ? JSON.stringify(v) : v;

function dieuKien(q, p) {
  const w = [];
  for (const [k, v] of q) {
    if (['select', 'order', 'limit', 'columns'].includes(k)) continue;
    const [, op, val] = v.match(/^(eq|is|in)\.(.*)$/s) || [];
    if (op === 'eq') w.push(`${ten(k)} = $${p.push(val)}`);
    else if (op === 'is' && val === 'null') w.push(`${ten(k)} is null`);
    else if (op === 'in') w.push(`${ten(k)}::text = any($${p.push(val.slice(1, -1).split(',').map(x => x.replace(/^"|"$/g, '')))})`);
    else throw new Error('Máy chủ thử chưa hỗ trợ bộ lọc: ' + v);
  }
  return w.length ? ' where ' + w.join(' and ') : '';
}
const cot = (q, t) => (q.get('select') || '*').split(',').map(c => c === '*' ? '*' : c === 'dang_mo' ? `public.dang_mo(${ten(t)}) as dang_mo` : ten(c)).join(',');

async function rest(req, url, body, uid) {
  const q = url.searchParams, dich = url.pathname.slice('/rest/v1/'.length), p = [];
  if (dich.startsWith('rpc/')) {
    const d = body.length ? JSON.parse(body) : {};
    const goi = `public.${ten(dich.slice(4))}(${Object.entries(d).map(([k, v]) => `${ten(k)} => $${p.push(v)}`).join(',')})`;
    // hàm trả về bảng → danh sách; hàm thường → một giá trị (giống Supabase)
    const bang = (await db.query('select proretset from pg_proc where proname = $1', [dich.slice(4)])).rows[0]?.proretset;
    const { rows } = await voiQuyen(db, uid, t => t.query(bang ? `select * from ${goi}` : `select ${goi} as r`, p));
    return bang ? rows : rows[0].r;
  }
  const t = ten(dich), tra = /return=representation/.test(req.headers.prefer || '') ? ` returning ${cot(q, dich)}` : '';
  let sql;
  if (req.method === 'GET') {
    sql = `select ${cot(q, dich)} from public.${t}${dieuKien(q, p)}`;
    if (q.get('order')) sql += ' order by ' + q.get('order').split(',').map(o => { const [c, d] = o.split('.'); return ten(c) + (d === 'desc' ? ' desc' : ''); }).join(',');
    if (q.get('limit')) sql += ' limit ' + Number(q.get('limit'));
  } else if (req.method === 'POST') {
    const d = JSON.parse(body), k = Object.keys(d);
    sql = `insert into public.${t} (${k.map(ten).join(',')}) values (${k.map(x => '$' + p.push(giaTri(d[x]))).join(',')})${tra}`;
  } else if (req.method === 'PATCH') {
    const d = JSON.parse(body), set = Object.keys(d).map(x => `${ten(x)} = $${p.push(giaTri(d[x]))}`).join(',');
    sql = `update public.${t} set ${set}${dieuKien(q, p)}${tra}`;
  } else if (req.method === 'DELETE') sql = `delete from public.${t}${dieuKien(q, p)}${tra}`;
  const r = await voiQuyen(db, uid, x => x.query(sql, p));
  return req.method === 'GET' || tra ? r.rows : undefined;
}

async function storage(req, url, body, uid) {
  const d = decodeURIComponent(url.pathname.slice('/storage/v1/object/'.length));
  if (/^sign\/[^/]+$/.test(d)) {                                            // xin link cho nhiều file một lần
    const bucket = d.slice(5), ds = JSON.parse(body).paths, r = await voiQuyen(db, uid, t => t.query('select name from storage.objects where bucket_id=$1 and name = any($2)', [bucket, ds])), co = new Set(r.rows.map(x => x.name));
    return ds.map(p => co.has(p) ? { path: p, error: null, signedURL: `/object/sign/${bucket}/${p}?token=${encodeURIComponent(bucket + '/' + p)}` } : { path: p, error: 'Either the object does not exist or you do not have access to it', signedURL: null });
  }
  if (d.startsWith('sign/')) {
    const [, bucket, name] = d.match(/^sign\/([^/]+)\/(.+)$/);
    if (req.method === 'GET') return { file: kho.get(url.searchParams.get('token')), ten: url.searchParams.get('download') };
    const r = await voiQuyen(db, uid, t => t.query('select 1 from storage.objects where bucket_id=$1 and name=$2', [bucket, name]));
    if (!r.rows.length) throw Object.assign(new Error('Object not found'), { status: 400 });
    return { signedURL: `/object/sign/${bucket}/${name}?token=${encodeURIComponent(bucket + '/' + name)}` };
  }
  if (req.method === 'DELETE') {
    const r = await voiQuyen(db, uid, t => t.query('delete from storage.objects where bucket_id=$1 and name = any($2) returning name', [d, JSON.parse(body).prefixes]));
    r.rows.forEach(x => kho.delete(d + '/' + x.name));
    return r.rows;
  }
  const [, bucket, name] = d.match(/^([^/]+)\/(.+)$/);
  const f = [...(await new Response(body, { headers: { 'content-type': req.headers['content-type'] } }).formData()).values()].find(v => typeof v !== 'string');
  await voiQuyen(db, uid, t => t.query('insert into storage.objects (bucket_id,name) values ($1,$2)', [bucket, name]));
  kho.set(d, Buffer.from(await f.arrayBuffer()));
  return { Id: name, Key: d };
}

function trangTaiKhoan(ve) {
  return `<!DOCTYPE html><html lang="vi"><meta charset="utf-8"><title>Tài khoản thử nghiệm</title>
<body style="font:16px system-ui;background:#f4f6fb;display:grid;place-items:center;min-height:100vh;margin:0"><div style="background:#fff;padding:28px;border-radius:16px;width:360px">
<h2 style="margin:0 0 6px">Chọn tài khoản thử nghiệm</h2><p style="color:#667">Đây là trang giả lập, không phải đăng nhập Google thật.</p>
${TAI_KHOAN.map(u => `<a id="tk-${u.email.split('@')[0].replace('.', '-')}" href="${ve}${ve.includes('?') ? '&' : '?'}code=${u.id}" style="display:block;padding:12px;border:1px solid #dde;border-radius:10px;margin-top:8px;text-decoration:none;color:#223"><b>${u.name}</b> ${u.qt ? '(quản trị viên)' : u.gv ? '(giáo viên)' : '(học sinh)'}<br><small>${u.email}</small></a>`).join('')}</div></body></html>`;
}

http.createServer(async (req, res) => {
  const url = new URL(req.url, URL_GOC), H = { 'cache-control': 'no-store' };
  const json = (c, o) => { res.writeHead(c, { ...H, 'content-type': 'application/json; charset=utf-8' }); res.end(o === undefined ? '' : JSON.stringify(o)); };
  const parts = []; for await (const c of req) parts.push(c);
  const body = Buffer.concat(parts), uid = uidCua(req), P = url.pathname;
  try {
    if (P === '/auth/v1/authorize') {
      const ve = new URL(url.searchParams.get('redirect_to'), URL_GOC);
      if (ve.origin !== URL_GOC) return json(400, { message: 'redirect_to không hợp lệ' });
      res.writeHead(200, { ...H, 'content-type': 'text/html; charset=utf-8' }); return res.end(trangTaiKhoan(ve.pathname + ve.search));
    }
    if (P === '/auth/v1/token') { const d = JSON.parse(body), id = d.auth_code || d.refresh_token; return nguoi(id) ? json(200, phien(id)) : json(400, { message: 'Phiên không hợp lệ' }); }
    if (P === '/auth/v1/user') return uid ? json(200, nguoi(uid)) : json(401, { message: 'Chưa đăng nhập' });
    if (P === '/auth/v1/logout') return json(204);
    if (P.startsWith('/rest/v1/')) { const r = await rest(req, url, body, uid); return json(r === undefined ? 204 : req.method === 'POST' && !P.includes('/rpc/') ? 201 : 200, r); }
    if (P.startsWith('/storage/v1/object/')) {
      const r = await storage(req, url, body, uid);
      if (!('file' in r)) return json(200, r);
      res.writeHead(r.file ? 200 : 404, { ...H, 'content-type': 'application/octet-stream', 'content-disposition': `attachment; filename*=UTF-8''${encodeURIComponent(r.ten || 'file')}` }); return res.end(r.file);
    }
    if (P === '/lop/config.js') { res.writeHead(200, { ...H, 'content-type': 'text/javascript' }); return res.end(`window.LOP_CONFIG={url:${JSON.stringify(URL_GOC)},key:'khoa-thu-nghiem'};`); }
    // File tĩnh: chỉ đúng những gì trang web thật cũng công khai
    const f = decodeURIComponent(P.endsWith('/') ? P + 'index.html' : P);
    if (!/^\/(index\.html|phong\/(index\.html|app\.js|kiem-tra\.(js|css))|(chu-tri|quyen-rieng-tu)\/index\.html|lop\/[a-z-]+\.(html|js|css|svg))$/.test(f)) { res.writeHead(404); return res.end(); }
    res.writeHead(200, { ...H, 'content-type': MIME[path.extname(f)] + '; charset=utf-8' }); fs.createReadStream(path.join(GOC, f)).pipe(res);
  } catch (e) { json(e.status || (e.code === '42501' ? 403 : 400), { message: e.message, code: e.code }); }
}).listen(PORT, 'localhost', () => console.log(`Môi trường thử nghiệm: ${URL_GOC}/`));
