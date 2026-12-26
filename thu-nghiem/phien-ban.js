// Gắn mã phiên bản (?v=...) theo nội dung file vào các liên kết .js/.css của trang web.
// GitHub Pages cho trình duyệt giữ file cũ tới 10 phút; không có mã này thì trang mới có thể chạy với app.js cũ.
//   node thu-nghiem/phien-ban.js          cập nhật (chạy trước mỗi lần commit)
//   node thu-nghiem/phien-ban.js --xem    chỉ kiểm tra, báo lỗi nếu quên cập nhật
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';

const GOC = fileURLToPath(new URL('..', import.meta.url)), chiXem = process.argv.includes('--xem');
// app.js đứng trước các trang html, vì đổi nội dung app.js thì mã của nó cũng đổi
const NGUON = ['phong/app.js', 'index.html', 'phong/index.html', 'quyen-rieng-tu/index.html'];
const ma = f => crypto.createHash('sha256').update(fs.readFileSync(f, 'utf8').replace(/\r\n/g, '\n')).digest('hex').slice(0, 8);
let cu = 0;
for (const f of NGUON) {
  const p = path.join(GOC, f), truoc = fs.readFileSync(p, 'utf8');
  const sau = truoc.replace(/(["'])((?:\.\.\/)?(?:lop\/)?(?:app|lop|hop|config|kiem-tra|toc-do|doc-de|mo-hinh-de|hinh-de|cong-thuc|excel|don-cu|quan-tri|ho-so)\.(?:js|css))(?:\?v=[0-9a-f]+)?\1/g,
    (_, q, url) => `${q}${url}?v=${ma(path.join(path.dirname(p), url))}${q}`);
  if (sau === truoc) continue;
  cu++;
  console.log((chiXem ? 'Chưa cập nhật: ' : 'Đã cập nhật: ') + f);
  if (!chiXem) fs.writeFileSync(p, sau);
}
if (!cu) console.log('Mã phiên bản đều đúng.');
process.exit(chiXem && cu ? 1 : 0);
