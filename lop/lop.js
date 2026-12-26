'use strict';
/* =========================================================
   NHÓM LỚP: đăng nhập Google → nhóm lớp → cuộc họp / bài tập / học sinh
   Giao diện chỉ hiển thị; quyền xem và ghi do database kiểm tra (supabase/schema.sql).
   Mọi chữ do người dùng nhập đều đưa vào bằng textNode nên không chạy được mã lạ.
   ========================================================= */
const sb = supabase.createClient(LOP_CONFIG.url, LOP_CONFIG.key, { auth: { flowType: 'pkce' } });
const MAX_FILE = 20 * 1024 * 1024, MAX_FILES = 10;
const st = { me: null, goi: null, classes: [], live: {}, cls: null, tab: 'hop', bai: null, seq: 0, yc: [], daBao: new Set(), xin: [], choVao: [], anh: new Map(), anhLuc: 0, tb: null, tbLuc: 0 };
const app = document.getElementById('app'), TIEU_DE = document.title;

/* ---------- Tiện ích ---------- */
function h(tag, props, ...kids) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(props || {})) {
    if (v == null || v === false) continue;
    if (k === 'class') el.className = v;
    else if (k.startsWith('on')) el[k] = v;
    else if (k === 'style') el.style.cssText = v;
    else if (k === 'value') el.value = v;
    else el.setAttribute(k, v === true ? '' : v);
  }
  for (const c of kids.flat(Infinity)) if (c != null && c !== false) el.append(c);
  return el;
}
// Biểu tượng nét, vẽ sẵn
const IC = {
  mu: '<path d="M22 10 12 5 2 10l10 5 10-5Z"/><path d="M6 12v5c3 2.5 9 2.5 12 0v-5M22 10v6"/>',
  hocsinh: '<path d="M4 20V9a5 5 0 0 1 5-5h6a5 5 0 0 1 5 5v11a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1Z"/><path d="M9 4a3 3 0 0 1 6 0M8 21v-6h8v6M9 10h6"/>',
  but: '<path d="M4 20l1-4L16 5l3 3L8 19z"/>',
  khoa: '<rect x="5" y="11" width="14" height="9" rx="2"/><path d="M8 11V8a4 4 0 0 1 8 0v3"/>',
  giaovien: '<path d="M3 4h18v11H3zM8 20l4-5 4 5M7 8h6M7 11h4"/>',
  hop: '<path d="m16 13 5.2 3.5a.5.5 0 0 0 .8-.4V7.9a.5.5 0 0 0-.8-.4L16 11"/><rect x="2" y="6" width="14" height="12" rx="2"/>',
  kt: '<path d="M9 3h6v4H9zM15 5h3a1 1 0 0 1 1 1v14a1 1 0 0 1-1 1H6a1 1 0 0 1-1-1V6a1 1 0 0 1 1-1h3M9 14l2 2 4-4"/>',
  bt: '<path d="M14 3H6a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V9Z"/><path d="M14 3v6h6M8 13h8M8 17h5"/>',
  hs: '<circle cx="9" cy="8" r="4"/><path d="M2 21a7 7 0 0 1 14 0M16 4a4 4 0 0 1 0 8M22 21a7 7 0 0 0-4.500-6.500"/>',
  toi: '<path d="M5 12h14M13 6l6 6-6 6"/>',
  bang: '<path d="M4 20V10M10 20V4M16 20v-7M22 20H2"/>',
  chat: '<path d="M21 12a8 8 0 0 1-8 8H4l2-3a8 8 0 1 1 15-5Z"/>',
  tien: '<rect x="3" y="6" width="18" height="12" rx="2"/><circle cx="12" cy="12" r="2.6"/><path d="M6.5 12h.01M17.5 12h.01"/>',
  tim: '<path d="M12 20S4 15 4 9a4 4 0 0 1 8-1 4 4 0 0 1 8 1c0 6-8 11-8 11Z"/>',
  loa: '<path d="M4 10v4h3l8 5V5L7 10H4ZM19 9a4 4 0 0 1 0 6"/>',
};
function ic(ten) {
  const el = h('span', { class: 'ic', 'aria-hidden': 'true' });
  el.innerHTML = `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">${IC[ten]}</svg>`;
  return el;
}
const logo = () => h('div', { class: 'logo' }, ic('mu'), 'Meet Team');
const tacGia = () => h('p', { class: 'tacgia' }, 'Được phát triển bởi ', h('b', {}, 'Anh Phan'));
let toastT;
function toast(t) {
  const el = document.getElementById('toast');
  el.textContent = t; el.classList.remove('hidden');
  clearTimeout(toastT); toastT = setTimeout(() => el.classList.add('hidden'), 4000);
}
function loi(e) {
  const m = String((e && e.message) || e);
  if (/Failed to fetch|NetworkError|Load failed/i.test(m)) return 'Không kết nối được. Kiểm tra Internet rồi thử lại.';
  if (/schema cache|does not exist/i.test(m)) return 'Database chưa có bảng. Cần chạy file supabase/schema.sql trong SQL Editor.';
  if (/row-level security|permission denied/i.test(m)) return 'Bạn không có quyền làm việc này.';
  if (/maximum allowed size/i.test(m)) return 'File quá lớn (tối đa 20 MB).';
  return m;
}
async function run(p) { const { data, error } = await p; if (error) throw error; return data; }
// Chạy việc khi bấm nút: khóa nút để không bấm 2 lần, có lỗi thì báo
function act(fn, errEl) {
  return async ev => {
    if (ev) ev.preventDefault();
    const form = ev && ev.currentTarget;
    const btn = form && form.tagName === 'FORM' ? form.querySelector('[type=submit]') : form;
    if (btn && btn.disabled) return;
    if (btn) btn.disabled = true;
    if (errEl) errEl.textContent = '';
    try { await fn(); }
    catch (e) { console.warn(e); if (errEl) errEl.textContent = loi(e); else toast(loi(e)); }
    finally { if (btn) btn.disabled = false; }
  };
}
const fmt = t => new Date(t).toLocaleString('vi-VN', { hour: '2-digit', minute: '2-digit', day: '2-digit', month: '2-digit', year: 'numeric' });
const size = b => b > 1048576 ? (b / 1048576).toFixed(1) + ' MB' : Math.max(1, Math.round(b / 1024)) + ' KB';
const so = g => String(Math.round(Number(g) * 100) / 100).replace('.', ',');
const MAU = ['#3b62e6', '#11807a', '#b9531c', '#bd3a70', '#7048d6', '#2b8048', '#1c76ad', '#c03d3d'];      // đều đủ đậm để đọc chữ trắng
const mau = s => MAU[[...s].reduce((a, c) => (a * 31 + c.codePointAt(0)) % 9973, 7) % MAU.length];
const chuDau = s => { const w = s.trim().split(/\s+/); return ((w.length > 1 ? w[w.length - 2][0] : '') + w[w.length - 1][0]).toUpperCase(); };
const anhHopLe = a => typeof a === 'string' && a.length <= 48000 && /^data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+/]+=*$/.test(a);
const avatar = (s, tron, anh) => h('span', { class: 'av' + (tron ? ' r' : ''), style: 'background:' + mau(s), 'aria-hidden': 'true' },
  anhHopLe(anh) ? h('img', { src: anh, alt: '' }) : chuDau(s));
const laGV = () => st.cls && st.cls.teacher_id === st.me.id;

/* ---------- File ---------- */
/* Nén ảnh chụp trước khi lưu: cạnh ngắn còn tối đa 1500 điểm ảnh (trang A4 vẫn đọc rõ chữ viết tay), lưu JPEG.
   Tính theo cạnh ngắn để ảnh chụp màn hình dài không bị bóp nhỏ chữ. Không nén được, hoặc nén xong không nhỏ hơn, thì giữ file gốc */
const ANH_NEN = /^image\/(jpeg|png|webp|bmp|avif|heic|heif)$/i, ANH_NHO = 300 * 1024, ANH_DICH = 450 * 1024, ANH_DIEM = 16e6;
// Mỗi tấm ảnh chọn từ máy tối đa 10 MB, tính theo ảnh gốc
const MAX_ANH = 10 * 1024 * 1024, anhQuaTo = f => f.size > MAX_ANH && (/^image\//i.test(f.type) || /\.(?:jpe?g|png|webp|heic|heif|bmp|gif|avif|tiff?)$/i.test(f.name));
const chuQuaTo = ds => `Ảnh ${ds.map(f => `"${f.name}" (${size(f.size)})`).join(', ')} quá nặng. Mỗi ảnh tối đa 10 MB.`;
async function nenFile(f) {
  if (!ANH_NEN.test(f.type) || f.size <= ANH_NHO) return f;
  const url = URL.createObjectURL(f), img = new Image(), c = document.createElement('canvas');
  try {
    img.src = url; await img.decode();                                    // trình duyệt tự xoay ảnh theo hướng cầm điện thoại
    const w = img.naturalWidth, h = img.naturalHeight, z = Math.min(1, 1500 / Math.min(w, h), Math.sqrt(ANH_DIEM / (w * h)));
    c.width = Math.max(1, Math.round(w * z)); c.height = Math.max(1, Math.round(h * z));
    const g = c.getContext('2d'); g.fillStyle = '#fff'; g.fillRect(0, 0, c.width, c.height); g.imageSmoothingQuality = 'high'; g.drawImage(img, 0, 0, c.width, c.height);
    let b = null;
    for (const q of [.8, .7, .6]) { b = await new Promise(r => c.toBlob(r, 'image/jpeg', q)); if (!b || b.size <= ANH_DICH) break; }
    if (!b || b.type !== 'image/jpeg' || b.size >= f.size * .9) return f;
    return new File([b], (f.name.replace(/\.[^.]*$/, '') || 'anh') + '.jpg', { type: 'image/jpeg' });
  } catch (e) { console.warn('Không nén được ảnh, giữ file gốc:', e); return f; }
  finally { URL.revokeObjectURL(url); c.width = c.height = 0; }           // trả bộ nhớ ngay, điện thoại yếu không bị đầy
}
async function taiLen(bucket, prefix, files) {
  const xong = [];
  try {
    for (const goc of files) {
      const f = await nenFile(goc);
      if (f.size > MAX_FILE) throw new Error(`"${goc.name}" lớn hơn 20 MB nên không gửi được.`);
      const ext = (f.name.match(/\.([A-Za-z0-9]{1,8})$/) || [])[1];
      const path = prefix + crypto.randomUUID() + (ext ? '.' + ext.toLowerCase() : '');
      await run(sb.storage.from(bucket).upload(path, f, { contentType: f.type || 'application/octet-stream' }));
      xong.push({ name: f.name.slice(0, 200), size: f.size, path });
    }
    return xong;
  } catch (e) { await xoaFile(bucket, xong); throw e; }
}
async function xoaFile(bucket, files) {
  if (files.length) await sb.storage.from(bucket).remove(files.map(f => f.path)).catch(() => {});
}
async function taiVe(bucket, f) {
  const { signedUrl } = await run(sb.storage.from(bucket).createSignedUrl(f.path, 60, { download: f.name }));
  const a = h('a', { href: signedUrl, download: f.name });
  document.body.append(a); a.click(); a.remove();
}
function dsFile(bucket, files) {
  if (!files.length) return null;
  return h('div', { class: 'files' }, files.map(f => h('span', { class: 'file' }, '📎',
    h('button', { class: 'n', type: 'button', title: 'Tải về ' + f.name, onclick: act(() => taiVe(bucket, f)) }, String(f.name)),
    h('small', { class: 'muted' }, size(f.size || 0)))));
}
// Ô chọn file: giữ lại file cũ, thêm file mới, bỏ từng file
function chonFile(cu) {
  const moi = [], giu = [...cu], box = h('div', { class: 'files' });
  const ve = () => box.replaceChildren(...[[giu, false], [moi, true]].flatMap(([ds]) => ds.map(f => h('span', { class: 'file' }, '📎',
    h('span', { class: 'n' }, f.name), h('small', { class: 'muted' }, size(f.size || 0)),
    h('button', { type: 'button', 'aria-label': 'Bỏ file ' + f.name, onclick: () => { ds.splice(ds.indexOf(f), 1); ve(); } }, '✕')))));
  const inp = h('input', { type: 'file', multiple: true, class: 'hidden', onchange: () => {
    const to = [...inp.files].filter(anhQuaTo); if (to.length) toast(chuQuaTo(to));
    for (const f of inp.files) {
      if (to.includes(f)) continue;
      if (f.size > MAX_FILE) toast(`"${f.name}" lớn hơn 20 MB nên không thêm được.`);
      else if (giu.length + moi.length >= MAX_FILES) { toast(`Tối đa ${MAX_FILES} file.`); break; }
      else moi.push(f);
    }
    inp.value = ''; ve();
  } });
  ve();
  return { el: h('div', {}, h('button', { type: 'button', class: 'btn sm', onclick: () => inp.click() }, '+ Thêm file'), inp, box),
    giu, moi, bo: () => cu.filter(f => !giu.includes(f)) };
}

/* ---------- Hộp thoại ---------- */
function hop(title, ...kids) {
  const d = h('dialog', { 'aria-label': title, onclose: () => d.remove() }, h('h2', {}, title), ...kids);
  document.body.append(d); d.showModal();
  return d;
}
const nutHuy = () => h('button', { type: 'button', class: 'btn', onclick: e => e.currentTarget.closest('dialog').close() }, 'Hủy');

/* ---------- Đăng nhập ---------- */
const XIN_GV = 'lophoc-xin-gv';                          // nhớ lựa chọn trong lúc chuyển sang trang Google rồi quay lại
const VAO_QT = 'lophoc-vao-qt';                          // đang đăng nhập bằng lối của nhà phát triển
async function dangNhap(gv, qt) {
  if (qt) sessionStorage.setItem(VAO_QT, '1'); else sessionStorage.removeItem(VAO_QT);
  if (gv) sessionStorage.setItem(XIN_GV, '1'); else sessionStorage.removeItem(XIN_GV);
  await run(sb.auth.signInWithOAuth({ provider: 'google',
    options: { redirectTo: location.origin + location.pathname, queryParams: { prompt: 'select_account' } } }));
}
async function xinLamGV() {
  await run(sb.rpc('xin_lam_giao_vien'));
  st.me = await run(sb.rpc('vao_he_thong'));
}
function khungDangNhap(...kids) {
  app.replaceChildren(h('div', { class: 'cua' },
    h('section', { class: 'gioithieu' }, logo(),
      h('h1', {}, 'Vào lớp, họp trực tuyến và nộp bài ở cùng một chỗ'),
      h('img', { src: 'lop/minh-hoa.svg', width: 760, height: 500, alt: 'Phòng học trực tuyến: giáo viên giảng bài trên bảng, ba học sinh theo dõi' })),
    h('section', { class: 'vaocua' }, h('div', { class: 'trong' }, ...kids),
      h('footer', {}, tacGia(), h('a', { href: 'quyen-rieng-tu/' }, 'Chính sách quyền riêng tư')))));
}
function veDangNhap(msg) {
  const err = h('p', { class: 'err', role: 'alert' }, msg || '');
  const vai = (id, gv, hinh, ten, phu) => h('button', { class: 'vai', id, onclick: act(() => dangNhap(gv), err) },
    h('span', { class: 'hinh' }, ic(hinh)), h('span', { class: 'chu' }, h('b', {}, ten), h('small', {}, phu)), ic('toi'));
  khungDangNhap(
      h('h2', {}, 'Đăng nhập'),
      h('p', { class: 'muted' }, 'Dùng tài khoản Google (Gmail) của bạn.'),
      vai('dangNhap', false, 'hocsinh', 'Đăng nhập là học sinh', 'Lần đầu: đăng nhập xong thì nhập mã lớp học giáo viên gửi.'),
      vai('dangNhapGV', true, 'giaovien', 'Đăng nhập là giáo viên', 'Lần đầu: điền thông tin rồi chờ admin phê duyệt.'),
      err);
  app.querySelector('.tacgia b').onclick = () => veDangNhapQT();      // lối vào ẩn: bấm vào tên người phát triển
}
// Trang này chỉ là lối vào riêng. Quyền quản trị do máy chủ quyết định, Gmail khác đăng nhập ở đây thì bị đăng xuất ngay
function veDangNhapQT(msg) {
  const err = h('p', { class: 'err', role: 'alert' }, msg || '');
  khungDangNhap(
    h('h2', {}, 'Đăng nhập nhà phát triển'),
    h('p', { class: 'muted' }, 'Chỉ Gmail quản trị viên vào được.'),
    h('button', { class: 'vai', id: 'dangNhapQT', onclick: act(() => dangNhap(false, true), err) },
      h('span', { class: 'hinh' }, ic('khoa')), h('span', { class: 'chu' }, h('b', {}, 'Đăng nhập bằng Google'), h('small', {}, 'Chọn đúng Gmail quản trị viên.')), ic('toi')),
    err, h('button', { class: 'btn', id: 'veDangNhapThuong', style: 'margin-top:18px', onclick: () => veDangNhap() }, 'Quay lại'));
}

/* ---------- Họ tên: học sinh nhập một lần duy nhất, ở lần đăng nhập đầu tiên ---------- */
const canTen = m => m.da_dat_ten === false && !m.is_teacher && m.yeu_cau_gv !== 'cho';
function veDatTen() {
  const o = h('input', { class: 'field', id: 'hoTen', maxlength: 50, required: true, autocomplete: 'name', placeholder: 'VD: Nguyễn Văn An' });
  const err = h('p', { class: 'err', role: 'alert' });
  app.replaceChildren(h('div', { class: 'login' }, h('form', { class: 'box', id: 'datTen', onsubmit: act(async () => {
    const ten = o.value.replace(/\s+/g, ' ').trim();
    if (ten.length < 2 || !/\p{L}/u.test(ten)) throw new Error('Họ tên cần ít nhất 2 ký tự và có chữ cái.');
    await run(sb.rpc('dat_ten', { p_ten: ten }));
    st.me = await run(sb.rpc('vao_he_thong'));
    await vaoTrang();
  }, err) },
    logo(),
    h('h1', {}, 'Họ tên của bạn'),
    h('p', { class: 'muted' }, 'Giáo viên thấy tên này khi điểm danh, họp và chấm bài.'),
    h('label', { class: 'l', for: 'hoTen', style: 'text-align:left' }, 'Họ và tên'), o,
    h('small', {}, 'Bạn chỉ nhập một lần và không tự đổi được, hãy kiểm tra kỹ.'),
    st.me.la_hoc_sinh === false ? h('small', { id: 'luuYHS' }, 'Bấm Tiếp tục là đăng ký học sinh, Gmail này sẽ không đăng ký giáo viên được nữa. ',
      st.me.xin_lai_luc ? null : h('a', { href: '#', id: 'laGiaoVien', onclick: e => { e.preventDefault(); sessionStorage.setItem(XIN_GV, '1'); st.boQuaHoSo = false; act(vaoTrang, err)(); } }, 'Tôi là giáo viên')) : null,
    h('button', { class: 'btn primary', type: 'submit', style: 'width:100%;margin-top:18px;padding:12px' }, 'Tiếp tục'), err,
    h('small', {}, st.me.email + ' · ', h('a', { href: '#', id: 'doiTk', onclick: e => { e.preventDefault(); act(dangXuat, err)(); } }, 'Dùng Gmail khác')))));
  o.focus();
}
async function dangXuat() {
  await sb.auth.signOut({ scope: 'local' }); location.hash = ''; veDangNhap();
  st.me = null; st.goi = null; st.yc = []; st.xin = []; st.choVao = []; st.daBao.clear(); st.anh = new Map(); st.anhMoc = null; st.anhLuc = 0; st.tb = null; st.tbLuc = 0; st.boQuaHoSo = false; QT.hoSo = null; sessionStorage.removeItem(XIN_GV); st.veCho = null; QT.so = null; QT.xong = false; localStorage.removeItem('lophoc-anh'); veSoYeuCau();
}

/* ---------- Ảnh đại diện ---------- */
// Database chưa có phần ảnh (chưa chạy SQL mới) thì st.me không có mục "anh" → chỉ hiện chữ cái như trước
const coAnh = () => 'anh' in st.me;
const nutAnh = () => coAnh()
  ? h('button', { class: 'doianh', id: 'doiAnh', title: 'Đổi ảnh đại diện', 'aria-label': 'Đổi ảnh đại diện', onclick: hopAnh }, avatar(st.me.full_name, true, st.me.anh))
  : avatar(st.me.full_name, true);
// Cắt vuông ở giữa, thu nhỏ và nén tới khi đủ nhỏ. Vẽ lại qua canvas nên thông tin kèm trong ảnh (vị trí chụp...) cũng bị bỏ
async function nenAnh(file) {
  if (anhQuaTo(file)) throw new Error(chuQuaTo([file]));
  const img = new Image(), url = URL.createObjectURL(file);
  try {
    img.src = url;
    await img.decode().catch(() => { throw new Error('Không đọc được ảnh này. Hãy chọn ảnh JPG hoặc PNG.'); });
    const canh = Math.min(img.naturalWidth, img.naturalHeight);
    const coMoi = 'gop_y' in st.me, max = coMoi ? 48000 : 12000;                  // database chưa chạy SQL mới thì còn giới hạn cũ
    for (const cx of coMoi ? [320, 256, 192, 128, 64] : [160, 128, 96, 64]) {
      const c = Object.assign(document.createElement('canvas'), { width: cx, height: cx }), g = c.getContext('2d');
      g.fillStyle = '#fff'; g.fillRect(0, 0, cx, cx); g.imageSmoothingQuality = 'high';
      g.drawImage(img, (img.naturalWidth - canh) / 2, (img.naturalHeight - canh) / 2, canh, canh, 0, 0, cx, cx);
      for (const q of [.88, .78, .65]) { const a = c.toDataURL('image/jpeg', q); if (a.length <= max && anhHopLe(a)) return a; }
    }
    throw new Error('Không nén được ảnh này. Hãy chọn ảnh khác.');
  } finally { URL.revokeObjectURL(url); }
}
function hopAnh() {
  let anh = st.me.anh;
  const err = h('p', { class: 'err', role: 'alert' }), xem = h('div', { class: 'xemanh', id: 'xemAnh' });
  const xoa = h('button', { type: 'button', class: 'btn sm', id: 'xoaAnh', onclick: () => { anh = null; ve(); } }, 'Xóa ảnh');
  const ve = () => { xem.replaceChildren(avatar(st.me.full_name, true, anh)); xoa.classList.toggle('hidden', !anh); };
  const inp = h('input', { type: 'file', id: 'fileAnh', accept: 'image/*', class: 'hidden', onchange: act(async () => {
    const f = inp.files[0]; inp.value = ''; if (!f) return;
    anh = await nenAnh(f); err.textContent = ''; ve();
  }, err) });
  ve();
  const d = hop('Ảnh đại diện', h('form', { onsubmit: act(async () => {
    await run(sb.rpc('dat_anh', { p_anh: anh || '' }));
    st.me.anh = anh || null;
    document.getElementById('doiAnh').replaceWith(nutAnh());
    d.close(); toast(anh ? 'Đã đổi ảnh đại diện.' : 'Đã xóa ảnh đại diện.');
  }, err) }, xem,
    h('div', { class: 'row', style: 'justify-content:center' }, h('button', { type: 'button', class: 'btn sm', id: 'chonAnh', onclick: () => inp.click() }, 'Chọn ảnh'), xoa), inp,
    h('p', { class: 'muted', style: 'text-align:center;margin-top:12px;font-size:13px' }, 'Ảnh được cắt vuông ở giữa. Giáo viên của bạn và mọi người trong phòng họp sẽ thấy ảnh này.'), err,
    h('div', { class: 'foot' }, nutHuy(), h('button', { class: 'btn primary', type: 'submit' }, 'Lưu'))));
}
/* ---------- Giáo viên tự đổi tên ---------- */
function hopTen() {
  const o = h('input', { class: 'field', id: 'tenMoi', maxlength: 50, required: true, autocomplete: 'name', value: st.me.full_name }), err = h('p', { class: 'err', role: 'alert' });
  const d = hop('Đổi tên của bạn', h('form', { onsubmit: act(async () => {
    const ten = o.value.replace(/\s+/g, ' ').trim();
    if (ten.length < 2 || !/\p{L}/u.test(ten)) throw new Error('Tên cần ít nhất 2 ký tự và có chữ cái.');
    st.me.full_name = await run(sb.rpc('dat_ten', { p_ten: ten })); st.me.da_dat_ten = true;
    d.close(); if (st.me.is_admin) await veKhungQT(); else { await taiLop(); veKhung(); await moLop(st.cls?.id, st.tab, st.bai); } toast('Đã đổi tên.');
  }, err) }, h('label', { class: 'l', for: 'tenMoi' }, 'Tên hiển thị'), o,
    h('small', { class: 'muted' }, 'Học sinh thấy tên này ở nhóm lớp và trong phòng họp. Đang họp thì tên mới hiện từ cuộc họp sau.'), err,
    h('div', { class: 'foot' }, nutHuy(), h('button', { class: 'btn primary', type: 'submit' }, 'Lưu'))));
  o.select();
}

/* ---------- Đóng góp ý kiến ---------- */
async function hopGopY() {
  const o = h('textarea', { class: 'field', id: 'gopY', rows: 5, minlength: 5, maxlength: 1500, required: true, placeholder: 'VD: Em muốn xem lại đề sau khi có điểm.' }), err = h('p', { class: 'err', role: 'alert' });
  const d = hop('Đóng góp ý kiến', h('form', { onsubmit: act(async () => {
    await run(sb.rpc('gui_gop_y', { p_noi_dung: o.value.trim() })); o.value = '';
    toast('Đã gửi ý kiến. Cảm ơn bạn!'); d.close();
  }, err) }, h('label', { class: 'l', for: 'gopY' }, 'Bạn muốn Meet Team tốt hơn ở điểm nào?'), o,
    h('small', { class: 'muted' }, 'Người quản lý trang sẽ thấy tên, Gmail và ý kiến của bạn. Giáo viên và bạn học không thấy.'), err,
    h('div', { class: 'foot' }, nutHuy(), h('button', { class: 'btn primary', type: 'submit' }, 'Gửi'))));
  o.focus();
}

/* ---------- Gói Pro (chưa thu tiền) ---------- */
const nutDong = () => h('div', { class: 'foot' }, h('button', { type: 'button', class: 'btn', onclick: e => e.currentTarget.closest('dialog').close() }, 'Đóng'));
// Nút ở cột trái. Database chưa chạy SQL mới thì không hiện. Lúc này giáo viên đăng ký Pro ngay trong phần ủng hộ, chưa có nút Pro riêng
async function taiGoi() {
  const id = st.me.id, g = await run(sb.rpc('goi_cua_toi'));
  if (st.me && st.me.id === id) { st.goi = g; veGoi(); }
}
function veGoi() {
  const box = document.getElementById('nutGoi'); if (!box || !st.goi) return;
  box.replaceChildren(h('button', { class: 'btn sm', id: 'nutUngHo', onclick: act(hopUngHo) }, 'Ủng hộ nhà phát triển'));
}
function khungPro() {
  const err = h('p', { class: 'err', role: 'alert' }), khung = h('div', { class: 'card', id: 'khungPro' });
  const ve = () => { const luc = st.goi.pro; khung.replaceChildren(
    h('p', {}, luc ? `Bạn đã đăng ký Pro lúc ${fmt(luc)}.` : 'Đăng ký trước để nhà phát triển biết bạn quan tâm tới gói Pro sau này.'),
    h('p', { class: 'muted', style: 'margin:6px 0 12px;font-size:13px' }, 'Hiện chưa thu tiền, đăng ký hay không thì các chức năng vẫn như nhau. Người quản lý trang sẽ thấy tên, Gmail và lúc bạn đăng ký.'),
    h('button', { type: 'button', class: 'btn' + (luc ? ' sm' : ' primary'), id: luc ? 'huyPro' : 'dangKyPro', onclick: act(async () => {
      if (luc && !confirm('Hủy đăng ký Pro?')) return;
      st.goi.pro = await run(sb.rpc('dang_ky_pro', { p_bat: !luc })); err.textContent = ''; ve(); toast(luc ? 'Đã hủy đăng ký Pro.' : 'Đã đăng ký Pro. Cảm ơn bạn!');
    }, err) }, luc ? 'Hủy đăng ký' : 'Đăng ký Pro'), err); };
  ve(); return khung;
}

/* ---------- Ủng hộ nhà phát triển bằng mã QR ---------- */
const qrHopLe = a => typeof a === 'string' && a.length <= 300000 && /^data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+/]+=*$/.test(a);
// Giữ nguyên khung ảnh, chỉ thu nhỏ khi quá lớn để mã QR vẫn quét được
const nenQR = file => nenAnhVua(file, qrHopLe, [1200, 1000, 800, 640], 'Không nén được ảnh này. Hãy cắt bớt phần thừa quanh mã QR rồi chọn lại.');
async function nenAnhVua(file, hopLe, coAnhThu, chuLoi) {
  if (anhQuaTo(file)) throw new Error(chuQuaTo([file]));
  const img = new Image(), url = URL.createObjectURL(file);
  try {
    img.src = url;
    await img.decode().catch(() => { throw new Error('Không đọc được ảnh này. Hãy chọn ảnh JPG hoặc PNG.'); });
    for (const canh of coAnhThu) {
      const k = Math.min(1, canh / Math.max(img.naturalWidth, img.naturalHeight)), co = x => Math.max(1, Math.round(x * k));
      const c = Object.assign(document.createElement('canvas'), { width: co(img.naturalWidth), height: co(img.naturalHeight) }), g = c.getContext('2d');
      g.fillStyle = '#fff'; g.fillRect(0, 0, c.width, c.height); g.imageSmoothingQuality = 'high'; g.drawImage(img, 0, 0, c.width, c.height);
      for (const [loai, q] of [['image/png'], ['image/jpeg', .92], ['image/jpeg', .8]]) { const a = c.toDataURL(loai, q); if (hopLe(a)) return a; }
    }
    throw new Error(chuLoi);
  } finally { URL.revokeObjectURL(url); }
}
async function hopUngHo() {
  const [u, goi] = await Promise.all([run(sb.rpc('ma_qr')), run(sb.rpc('goi_cua_toi'))]), qr = qrHopLe(u.qr) ? u.qr : null; st.goi = goi;
  let doi; const nutChep = h('button', { type: 'button', class: 'btn sm primary', id: 'chepSTK', 'aria-live': 'polite', onclick: () => Promise.resolve().then(() => navigator.clipboard.writeText(u.so_tk)).then(() => {
    nutChep.textContent = 'Đã sao chép'; clearTimeout(doi); doi = setTimeout(() => { nutChep.textContent = 'Sao chép'; }, 2000);
  }, () => { getSelection().selectAllChildren(document.getElementById('stk')); nutChep.textContent = 'Hãy giữ để chép'; }) }, 'Sao chép');
  hop('Ủng hộ nhà phát triển', h('p', { class: 'muted', style: 'margin-top:6px' }, 'Nếu Meet Team giúp ích cho bạn, bạn có thể quét mã QR hoặc chuyển khoản để ủng hộ. Việc này hoàn toàn tự nguyện.'),
    h('div', { class: 'maqr', id: 'xemQR' }, qr ? h('img', { src: qr, alt: 'Mã QR ủng hộ nhà phát triển' }) : h('div', { class: 'empty' }, 'Nhà phát triển chưa đăng mã QR.')),
    u.so_tk ? h('div', { class: 'card taikhoan', id: 'taiKhoan' }, u.ngan_hang ? h('p', {}, h('span', { class: 'muted' }, 'Ngân hàng'), h('b', {}, u.ngan_hang)) : null,
      h('p', {}, h('span', { class: 'muted' }, 'Tên tài khoản'), h('b', {}, u.ten_tk)),
      h('p', {}, h('span', { class: 'muted' }, 'Số tài khoản'), h('b', { class: 'stk', id: 'stk' }, u.so_tk), nutChep)) : qr && u.ghi_chu ? h('p', { class: 'ghiqr' }, u.ghi_chu) : null,
    qr ? h('div', { class: 'row', style: 'justify-content:center' }, h('a', { class: 'btn sm', id: 'taiQR', href: qr, download: 'ung-ho-meet-team.' + (qr.startsWith('data:image/png') ? 'png' : 'jpg') }, 'Tải ảnh QR')) : null,
    h('p', { class: 'sec' }, 'Gói Pro'), khungPro(), nutDong());
}

/* ---------- Thông báo của nhà phát triển cho giáo viên: hiện ở đầu trang, bấm Đã xem thì ẩn trên máy này ---------- */
const DA_XEM_TB = 'lophoc-tb';
async function taiThongBao() {
  if (!st.me || !st.me.is_teacher || st.me.is_admin || Date.now() - st.tbLuc < 60000) return;
  const t = await run(sb.rpc('thong_bao')).catch(e => { if (!thieuHam(e)) throw e; return null; });
  st.tbLuc = Date.now(); st.tb = t; veThongBao();
}
function veThongBao() {
  const box = document.getElementById('thongBao'); if (!box) return;
  const t = st.tb; let xem = null; try { xem = localStorage.getItem(DA_XEM_TB); } catch { /* không lưu được thì lần sau hiện lại */ }
  box.replaceChildren(...(t && t.luc !== xem && !(t.het_luc && new Date(t.het_luc) < Date.now()) ? [h('div', { class: 'card tbao' }, ic('loa'),
    h('div', { class: 'grow' }, h('b', {}, 'Thông báo từ nhà phát triển'), h('p', { class: 'pre' }, t.noi_dung)),
    h('button', { class: 'btn sm', onclick: () => { try { localStorage.setItem(DA_XEM_TB, t.luc); } catch { /* như trên */ } box.replaceChildren(); } }, 'Đã xem'))] : []));
}

// Ảnh của học sinh tải riêng, 5 phút một lần, và chỉ tải những ảnh vừa đổi
async function taiAnh() {
  if (!coAnh() || Date.now() - st.anhLuc < 300000) return;
  if ('gop_y' in st.me) {
    const ds = await run(sb.from('profiles').select('id,avatar_luc')), cu = st.anhMoc || new Map(), moc = new Map(ds.filter(p => p.avatar_luc).map(p => [p.id, p.avatar_luc]));
    const doi = [...moc.keys()].filter(id => moc.get(id) !== cu.get(id)), anh = new Map([...st.anh].filter(([id]) => moc.has(id)));
    for (let i = 0; i < doi.length; i += 50) for (const p of await run(sb.from('profiles').select('id,avatar').in('id', doi.slice(i, i + 50)))) if (p.avatar) anh.set(p.id, p.avatar); else anh.delete(p.id);
    st.anh = anh; st.anhMoc = moc; st.anhLuc = Date.now(); return;
  }
  const ds = await run(sb.from('profiles').select('id,avatar'));
  st.anh = new Map(ds.filter(p => p.avatar).map(p => [p.id, p.avatar])); st.anhLuc = Date.now();
}

/* ---------- Khung chính ---------- */
async function taiLop() {
  const gv = st.me.is_teacher;
  const [lop] = await Promise.all([
    run(sb.from('classes').select('id,name,code,teacher_id,teacher_name,created_at').order('created_at')), taiHop(),
    gv ? taiXinVao() : run(sb.rpc('yeu_cau_cua_toi')).then(ds => { st.choVao = ds; })]);
  st.classes = lop;
}
async function taiHop() {
  const ds = await run(sb.from('meetings').select('id,class_id,title,code,started_at,ended_at,dang_mo')
    .is('ended_at', null).order('started_at', { ascending: false }));
  st.live = {};
  for (const m of ds) if (m.dang_mo) st.live[m.class_id] = st.live[m.class_id] || m;
}
function veNav() {
  const box = document.getElementById('dsLop'); if (!box) return;
  box.replaceChildren(...st.classes.map(c => h('button', { class: 'cls' + (st.cls && st.cls.id === c.id ? ' sel' : ''), 'data-lop': c.id,
    onclick: () => moLop(c.id, 'hop') }, avatar(c.name),
    h('span', { class: 'two' }, h('b', {}, c.name), h('small', {}, c.teacher_id === st.me.id ? 'Bạn là giáo viên' : c.teacher_name)),
    xinCua(c.id).length ? h('span', { class: 'num', title: 'Học sinh xin vào lớp' }, xinCua(c.id).length) : null,
    st.live[c.id] ? h('span', { class: 'live', title: 'Đang có cuộc họp' }, 'Họp') : null)));
  const chon = box.querySelector('.sel'); if (chon) chon.scrollIntoView({ block: 'nearest', inline: 'nearest' });
  const so = document.getElementById('soXin'), n = st.cls ? xinCua(st.cls.id).length : 0;
  if (so) { so.textContent = n; so.classList.toggle('hidden', !n); }
}
const khoiMe = () => h('div', { class: 'me' }, nutAnh(),
  h('span', { class: 'two' }, st.me.is_teacher && 'gop_y' in st.me ? h('button', { class: 'doiten', id: 'doiTen', title: 'Đổi tên', 'aria-label': 'Đổi tên: ' + st.me.full_name, onclick: hopTen }, h('b', {}, st.me.full_name), ic('but'))
    : h('b', {}, st.me.full_name), h('small', { title: st.me.email }, st.me.email)),
  h('button', { class: 'btn sm', onclick: act(dangXuat) }, 'Thoát'));
function veKhung() {
  app.replaceChildren(h('div', { class: 'shell' },
    h('nav', { class: 'nav', 'aria-label': 'Nhóm lớp' },
      logo(),
      h('div', { class: 'row' }, h('h2', {}, 'Nhóm lớp'),
        st.me.is_teacher ? h('button', { class: 'btn sm', id: 'taoLop', onclick: () => hopTaoLop() }, '+ Tạo nhóm')
          : h('button', { class: 'btn sm', id: 'vaoLop', onclick: () => hopVaoLop() }, '+ Vào lớp')),
      h('div', { class: 'list', id: 'dsLop' }),
      !st.me.is_teacher && st.me.yeu_cau_gv === 'cho' ? h('p', { class: 'note', id: 'choDuyet' }, 'Đang chờ admin phê duyệt') : null,
      'gop_y' in st.me ? h('button', { class: 'btn sm', id: 'nutGopY', style: 'margin-bottom:12px', onclick: act(hopGopY) }, 'Đóng góp ý kiến') : null,
      st.me.is_teacher ? h('div', { class: 'nutgoi', id: 'nutGoi' }) : null,
      khoiMe(),
      tacGia()),
    h('main', { class: 'main' }, h('div', { class: 'bao' }, nhacHoSo()), h('div', { class: 'bao', id: 'thongBao' }), h('div', { class: 'wrap', id: 'noiDung' }), tacGia())));
  veNav(); veSoYeuCau(); veThongBao();
  taiThongBao().catch(e => console.warn('Chưa xem được thông báo:', e));
  if (st.goi) veGoi(); else if (st.me.is_teacher) taiGoi().catch(e => console.warn('Chưa có phần Pro và ủng hộ:', e));
}
const noiDung = () => document.getElementById('noiDung');

function moLop(id, tab, bai) {
  if (st.ktDo && !confirm('Đề đang soạn chưa lưu. Bỏ các thay đổi?')) return;
  st.ktDo = false;
  st.cls = st.classes.find(c => c.id === id) || null;
  st.tab = tab || 'hop'; st.bai = bai || null;
  if ((st.tab === 'hs' && !laGV()) || (st.tab === 'kt' && !st.coKT)) st.tab = 'hop', st.bai = null;
  history.replaceState(null, '', location.pathname + (st.cls ? `#${st.cls.id}/${st.tab}${st.bai ? '/' + st.bai : ''}` : ''));
  veNav();
  return veLop();
}
async function veLop() {
  const seq = ++st.seq, root = noiDung(); if (!root) return;
  if (!st.cls) {
    root.replaceChildren(h('div', { class: 'empty', id: 'trong' }, h('span', { class: 'hinh' }, ic(st.me.is_teacher ? 'giaovien' : 'hocsinh')), st.me.is_teacher
      ? 'Chưa có nhóm lớp nào. Bấm "+ Tạo nhóm" để tạo nhóm lớp đầu tiên.'
      : st.me.yeu_cau_gv === 'cho'
        ? [h('p', {}, h('b', {}, 'Đăng ký hoàn tất.'), ' Vui lòng chờ admin phê duyệt.'),
          h('p', { style: 'margin-top:8px;font-size:13px' }, `Gmail của bạn: ${st.me.email}. Khi được duyệt, trang này tự mở phần giáo viên.`)]
        : [st.me.yeu_cau_gv === 'tu_choi' ? h('p', { style: 'margin-bottom:14px', id: 'biTuChoi' }, 'Yêu cầu làm giáo viên của bạn chưa được chấp nhận.') : null,
          h('p', {}, 'Bạn chưa ở nhóm lớp nào. Nhập mã lớp học giáo viên gửi để xin vào lớp.'),
          formMaLop(() => veLop()), dsChoVao()]));
    return;
  }
  const than = h('div', { id: 'than' }, h('p', { class: 'muted' }, 'Đang tải…'));
  const tabs = [['hop', 'Cuộc họp'], ['bt', 'Bài tập']].concat(st.coKT ? [['kt', 'Kiểm tra']] : [], laGV() ? [['hs', 'Học sinh']] : []);
  root.replaceChildren(
    h('div', { class: 'head', style: '--mau:' + mau(st.cls.name) }, avatar(st.cls.name), h('div', { class: 'grow' }, h('h1', {}, st.cls.name),
      laGV() ? h('p', { class: 'muted malop' }, 'Mã lớp học: ', h('b', { id: 'maLopHoc' }, st.cls.code),
        h('button', { class: 'btn sm', id: 'chepMa', title: 'Sao chép mã lớp học', onclick: act(async () => { await navigator.clipboard.writeText(st.cls.code); toast('Đã sao chép mã lớp học.'); }) }, 'Sao chép'))
        : h('p', { class: 'muted' }, 'Giáo viên: ' + st.cls.teacher_name)),
      laGV() ? h('button', { class: 'btn sm', onclick: hopSuaLop }, 'Sửa nhóm') : null),
    h('div', { class: 'tabs' }, tabs.map(([k, t]) => h('button', { class: 'tab' + (st.tab === k ? ' sel' : ''), 'data-tab': k, 'aria-current': st.tab === k ? 'page' : null, onclick: () => moLop(st.cls.id, k) }, ic(k), t,
      k === 'hs' ? h('span', { class: 'num' + (xinCua(st.cls.id).length ? '' : ' hidden'), id: 'soXin' }, xinCua(st.cls.id).length) : null))),
    h('div', { id: 'don' }), than);
  donCu().catch(e => console.warn('Chưa xem được bài cũ:', e));
  try {
    const el = await veTab();
    if (seq === st.seq) than.replaceChildren(...[el].flat(Infinity).filter(Boolean));     // người dùng chưa chuyển sang trang khác
  } catch (e) {
    console.warn(e);
    if (seq === st.seq) than.replaceChildren(h('p', { class: 'err' }, loi(e)), h('button', { class: 'btn sm', onclick: veLop }, 'Thử lại'));
  }
}

const veTab = () => st.tab === 'kt' ? veKiemTra() : st.bai ? veBai() : st.tab === 'bt' ? veDsBai() : st.tab === 'hs' ? veHocSinh() : veHop();

/* ---------- Vào lớp bằng mã lớp học ---------- */
const xinCua = lop => st.xin.filter(x => x.class_id === lop);
function formMaLop(xong) {
  const o = h('input', { class: 'field', id: 'maLop', maxlength: 12, required: true, autocomplete: 'off', spellcheck: 'false', placeholder: 'Mã lớp học', 'aria-label': 'Mã lớp học' });
  const err = h('p', { class: 'err', role: 'alert' });
  return h('form', { class: 'formma', onsubmit: act(async () => {
    const ma = o.value.replace(/[^A-Za-z0-9]/g, '').toUpperCase();
    if (ma.length === 6) throw new Error('Mã lớp học gồm 7 ký tự. Mã 6 ký tự là mã phòng họp.');
    if (ma.length !== 7) throw new Error('Mã lớp học gồm 7 ký tự.');
    const r = await run(sb.rpc('xin_vao_lop', { p_code: ma }));
    toast(r.trang_thai === 'da_vao' ? `Bạn đã ở trong lớp ${r.ten}.` : `Đã gửi yêu cầu vào lớp ${r.ten}. Chờ giáo viên đồng ý.`);
    await taiLop(); await xong();
  }, err) }, h('div', { class: 'row' }, h('div', { class: 'grow' }, o), h('button', { class: 'btn primary', type: 'submit' }, 'Xin vào lớp')), err);
}
function dsChoVao() {
  return h('div', { id: 'choVao' }, st.choVao.map(y => h('div', { class: 'item' },
    h('span', { class: 'two' }, h('b', {}, y.class_name), h('small', {}, 'Giáo viên: ' + y.teacher_name)),
    y.status === 'cho' ? h('span', { class: 'chip b' }, 'Chờ giáo viên đồng ý') : h('span', { class: 'chip r' }, 'Chưa được đồng ý'))));
}
function hopVaoLop() {
  const d = hop('Vào lớp bằng mã', h('p', { class: 'muted', style: 'margin:6px 0 14px' }, 'Nhập mã lớp học giáo viên gửi. Giáo viên đồng ý là lớp hiện ra.'),
    formMaLop(async () => { d.close(); veNav(); if (!st.cls) await veLop(); }), dsChoVao(),
    h('div', { class: 'foot' }, h('button', { type: 'button', class: 'btn', onclick: () => d.close() }, 'Đóng')));
}
// Giáo viên: báo khi có học sinh mới xin vào lớp
async function taiXinVao() {
  const ds = await run(sb.rpc('ds_xin_vao_lop')), khoa = x => x.class_id + x.email + x.requested_at, moi = ds.filter(x => !st.daBao.has(khoa(x)));
  st.xin = ds; moi.forEach(x => st.daBao.add(khoa(x)));
  if (moi.length) toast(moi.length === 1 ? `${moi[0].full_name} xin vào lớp. Xem ở tab Học sinh.` : `Có ${moi.length} học sinh xin vào lớp. Xem ở tab Học sinh.`);
}
function veXinVao() {
  const o = document.getElementById('xinVao'); if (!o || !st.cls) return;
  const lop = st.cls.id, ds = xinCua(lop);
  const traLoi = (cac, dongY) => act(async () => {
    if (!dongY && !confirm(`Từ chối ${cac[0].full_name} (${cac[0].email}) vào lớp?`)) return;
    const giu = (document.getElementById('themEmail') || {}).value;           // không làm mất Gmail đang gõ dở
    try { for (const x of cac) await run(sb.rpc('tra_loi_vao_lop', { p_class: lop, p_email: x.email, p_dong_y: dongY })); }
    finally {
      await taiXinVao(); veNav();
      if (st.cls && st.cls.id === lop && st.tab === 'hs') { await veLop(); const t = document.getElementById('themEmail'); if (t && giu) t.value = giu; }
    }
    toast(!dongY ? `Đã từ chối ${cac[0].full_name}.` : cac.length > 1 ? `Đã cho ${cac.length} học sinh vào lớp.` : `${cac[0].full_name} đã vào lớp.`);
  });
  o.replaceChildren(...(ds.length ? [h('div', { class: 'row' }, h('p', { class: 'sec grow' }, `Xin vào lớp (${ds.length})`),
    ds.length > 1 ? h('button', { class: 'btn sm', id: 'dongYHet', onclick: traLoi(ds, true) }, 'Đồng ý tất cả') : null),
  ...ds.map(x => h('div', { class: 'item', 'data-xin': x.email }, avatar(x.full_name, true),
    h('span', { class: 'two' }, h('b', {}, x.full_name), h('small', {}, x.email)),
    h('button', { class: 'btn sm', onclick: traLoi([x], false) }, 'Từ chối'),
    h('button', { class: 'btn sm primary', onclick: traLoi([x], true) }, 'Đồng ý')))] : []).flat().filter(Boolean));
}

/* ---------- Nhóm lớp ---------- */
function hopTaoLop() {
  const ten = h('input', { class: 'field', id: 'tenLop', maxlength: 80, required: true, placeholder: 'VD: Nhóm lớp 1' }), err = h('p', { class: 'err' });
  const d = hop('Tạo nhóm lớp', h('form', { onsubmit: act(async () => {
    const [c] = await run(sb.from('classes').insert({ name: ten.value.trim() }).select('id'));
    d.close(); await taiLop(); await moLop(c.id, 'hs');
  }, err) }, h('label', { class: 'l', for: 'tenLop' }, 'Tên nhóm lớp'), ten, err,
    h('div', { class: 'foot' }, nutHuy(), h('button', { class: 'btn primary', type: 'submit' }, 'Tạo nhóm'))));
}
function hopSuaLop() {
  const c = st.cls, ten = h('input', { class: 'field', id: 'tenLop', maxlength: 80, required: true, value: c.name }), err = h('p', { class: 'err' });
  const d = hop('Sửa nhóm lớp', h('form', { onsubmit: act(async () => {
    await run(sb.from('classes').update({ name: ten.value.trim() }).eq('id', c.id));
    d.close(); await taiLop(); await moLop(c.id, st.tab, st.bai);
  }, err) }, h('label', { class: 'l', for: 'tenLop' }, 'Tên nhóm lớp'), ten, err,
    h('div', { class: 'foot' },
      h('button', { type: 'button', class: 'btn danger', style: 'margin-right:auto', onclick: act(async () => {
        if (!confirm(`Xóa nhóm "${c.name}"?\nToàn bộ bài tập, bài kiểm tra, bài nộp và điểm của nhóm sẽ mất, không khôi phục được. Muốn giữ điểm thì bấm Hủy rồi tải bảng điểm trước.`)) return;
        const bai = await run(sb.from('assignments').select('id,files').eq('class_id', c.id));
        await xoaFileBai(bai);
        if (st.coKT) await xoaFile('de-bai', (await run(sb.from('exams').select('questions').eq('class_id', c.id))).flatMap(e => HinhDe.cua(e.questions)).map(path => ({ path })));
        await run(sb.from('classes').delete().eq('id', c.id));
        d.close(); await taiLop(); await moLop((st.classes[0] || {}).id);
      }, err) }, 'Xóa nhóm'), nutHuy(), h('button', { class: 'btn primary', type: 'submit' }, 'Lưu'))));
}

// Yêu cầu làm giáo viên: báo cho quản trị viên bằng con số trên nút, tiêu đề tab và thông báo của máy
function veSoYeuCau() {
  const n = st.me && st.me.is_admin ? st.yc.length : 0, el = document.getElementById('soYeuCau');
  document.title = (n ? `(${n}) ` : '') + TIEU_DE;
  if (el) { el.textContent = n; el.classList.toggle('hidden', !n); }
}
async function taiYeuCau() {
  const ds = await run(sb.rpc('ds_yeu_cau_giao_vien'));
  if (!st.me || !st.me.is_admin) return;
  const khoa = y => y.email + y.requested_at, moi = ds.filter(y => !st.daBao.has(khoa(y)));
  st.yc = ds; moi.forEach(y => st.daBao.add(khoa(y)));
  veSoYeuCau();
  if (st.veCho && document.getElementById('dsYeuCau')) st.veCho();
  if (!moi.length) return;
  const loiBao = moi.length === 1 ? `${moi[0].full_name} (${moi[0].email}) xin làm giáo viên.` : `Có ${moi.length} người xin làm giáo viên.`;
  toast(loiBao);
  if (document.hidden && 'Notification' in window && Notification.permission === 'granted') {
    try { const t = new Notification('Yêu cầu làm giáo viên', { body: loiBao, tag: 'xin-gv' }); t.onclick = () => { window.focus(); t.close(); }; }
    catch (e) { console.warn('Máy này không hiện được thông báo:', e); }
  }
}

/* ---------- Tab Học sinh (giáo viên) ---------- */
async function taiHocSinh(lop) {
  const [mem, prof] = await Promise.all([
    run(sb.from('class_members').select('email,email_key').eq('class_id', lop).order('added_at')),
    run(sb.from('profiles').select('id,email_key,full_name')),
    taiAnh().catch(e => console.warn('Chưa tải được ảnh đại diện:', e))]);
  const by = new Map(prof.map(p => [p.email_key, p]));
  return mem.map(m => ({ ...m, id: (by.get(m.email_key) || {}).id, ten: (by.get(m.email_key) || {}).full_name }));
}
async function veHocSinh() {
  const lop = st.cls.id, ds = await taiHocSinh(lop);
  const o = h('textarea', { class: 'field', id: 'themEmail', placeholder: 'an@gmail.com\nbinh@gmail.com' }), err = h('p', { class: 'err' });
  setTimeout(veXinVao);                                    // vẽ sau khi khung đã nằm trên trang
  return [h('div', { id: 'xinVao' }),
    h('form', { class: 'card', onsubmit: act(async () => {
      const nhap = [...new Set(o.value.split(/[\s,;]+/).map(x => x.trim().toLowerCase()).filter(Boolean))];
      const sai = nhap.filter(x => !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(x));
      if (!nhap.length) throw new Error('Nhập ít nhất một Gmail.');
      if (sai.length) throw new Error('Email chưa đúng: ' + sai.join(', '));
      let them = 0;
      for (const email of nhap) {
        const { error } = await sb.from('class_members').insert({ class_id: lop, email });
        if (!error) them++; else if (error.code !== '23505') throw error;           // 23505 = đã có trong nhóm
      }
      toast(`Đã thêm ${them} học sinh` + (them < nhap.length ? `, ${nhap.length - them} người đã có sẵn.` : '.'));
      await veLop();
    }, err) }, h('h3', {}, 'Thêm học sinh'),
      h('label', { class: 'l', for: 'themEmail' }, 'Gmail của học sinh, mỗi dòng một người (dán cả danh sách được)'), o, err,
      h('div', { class: 'row', style: 'margin-top:12px' }, h('button', { class: 'btn primary', type: 'submit' }, 'Thêm vào nhóm'))),
    h('p', { class: 'sec' }, `Học sinh trong nhóm (${ds.length})`),
    ds.length ? ds.map(m => h('div', { class: 'item', 'data-hs': m.email }, avatar(m.ten || m.email, true, st.anh.get(m.id)),
      h('span', { class: 'two' }, h('b', {}, m.ten || m.email), h('small', {}, m.ten ? m.email : 'Chưa đăng nhập lần nào')),
      h('button', { class: 'btn sm', onclick: act(async () => {
        if (!confirm(`Đưa ${m.ten || m.email} ra khỏi nhóm? Bài đã nộp vẫn được giữ.`)) return;
        await run(sb.from('class_members').delete().eq('class_id', lop).eq('email_key', m.email_key));
        await veLop();
      }) }, 'Đưa ra khỏi nhóm')))
      : h('div', { class: 'empty' }, 'Nhóm chưa có học sinh. Gửi mã lớp học ' + st.cls.code + ' cho các em, hoặc dán Gmail vào ô ở trên.')];
}

/* ---------- Tab Cuộc họp ---------- */
function moPhong(url) {
  try {                                                                                        // phòng họp dùng luôn tên và ảnh này
    localStorage.setItem('lophoc-name', st.me.full_name.slice(0, 30));
    if (anhHopLe(st.me.anh)) localStorage.setItem('lophoc-anh', st.me.anh); else localStorage.removeItem('lophoc-anh');
  } catch (e) {}
  sessionStorage.setItem('lophoc-ve', location.hash);                                          // họp xong quay về đúng nhóm này
  location.href = url;
}
function theHop() {
  const m = st.live[st.cls.id];
  if (m) return h('div', { class: 'card on', id: 'hopMo' }, h('div', { class: 'row' },
    h('div', { class: 'grow' }, h('span', { class: 'live' }, 'Đang diễn ra'), h('h3', { style: 'margin-top:8px' }, m.title),
      h('p', { class: 'muted' }, 'Bắt đầu lúc ' + fmt(m.started_at))),
    laGV() ? h('button', { class: 'btn danger', onclick: act(async () => {
      if (!confirm('Đánh dấu cuộc họp này đã kết thúc? Dùng khi bạn đã lỡ đóng tab phòng họp.')) return;
      await run(sb.from('meetings').update({ ended_at: new Date().toISOString() }).eq('id', m.id));
      await taiHop(); veNav(); await veLop();
    }) }, 'Đánh dấu kết thúc')
      : h('button', { class: 'btn primary', id: 'thamGia', onclick: () => moPhong('phong/?ngay#' + m.code) }, 'Tham gia')));
  if (!laGV()) {
    const ma = h('input', { class: 'field', id: 'maPhong', maxlength: 6, pattern: '[A-Za-z0-9]{6}', required: true, title: 'Mã gồm 6 ký tự', placeholder: 'Mã phòng', 'aria-label': 'Mã phòng', style: 'width:130px' });
    return h('div', { class: 'empty', id: 'hopTrong' }, h('span', { class: 'hinh' }, ic('hop')), 'Hiện không có cuộc họp. Khi giáo viên bắt đầu, nút Tham gia sẽ hiện ở đây.',
      h('form', { class: 'row', style: 'justify-content:center;margin-top:18px', onsubmit: e => { e.preventDefault(); moPhong('phong/?ngay#' + ma.value.trim().toUpperCase()); } },
        h('small', {}, 'Giáo viên gửi mã phòng?'), ma, h('button', { class: 'btn sm', type: 'submit' }, 'Vào')));
  }
  const ten = h('input', { class: 'field', id: 'tenHop', maxlength: 120, placeholder: 'VD: Ôn tập chương 1' });
  return h('form', { class: 'card', id: 'taoHop', onsubmit: e => {
    e.preventDefault();
    moPhong(`phong/?chu-tri&ngay&lop=${st.cls.id}&ten=${encodeURIComponent(ten.value.trim() || 'Buổi học')}`);
  } }, h('h3', {}, 'Bắt đầu cuộc họp cho nhóm này'),
    h('label', { class: 'l', for: 'tenHop' }, 'Tên buổi học (không bắt buộc)'),
    h('div', { class: 'row' }, h('div', { class: 'grow' }, ten), h('button', { class: 'btn primary', type: 'submit' }, 'Tạo cuộc họp')),
    h('p', { class: 'muted', style: 'margin-top:10px;font-size:13px' }, 'Bấm là vào phòng họp luôn, học sinh trong nhóm sẽ thấy nút Tham gia.'));
}
async function veHop() {
  const cu = (await run(sb.from('meetings').select('id,title,started_at,ended_at,dang_mo').eq('class_id', st.cls.id)
    .order('started_at', { ascending: false }).limit(20))).filter(m => !m.dang_mo);
  return [h('div', { id: 'oHop' }, theHop()),
    cu.length ? h('p', { class: 'sec' }, 'Các buổi trước') : null,
    ...cu.map(m => h('div', { class: 'item' }, h('span', { class: 'two' }, h('b', {}, m.title), h('small', {}, fmt(m.started_at))),
      laGV() ? h('button', { class: 'btn sm', 'data-buoi': m.id, 'aria-label': `Học sinh tham gia ${m.title} lúc ${fmt(m.started_at)}`, onclick: act(() => hopThamGia(m)) }, 'Học sinh tham gia') : null))].filter(Boolean);
}
// Ai đã vào buổi học, vào lúc mấy giờ, có mặt bao lâu, và ai vắng. Chỉ giáo viên của nhóm xem được
async function hopThamGia(m) {
  const [ds] = await Promise.all([run(sb.rpc('ds_tham_gia', { p_meeting: m.id })).catch(e => { if (!thieuHam(e)) throw e; return null; }), taiAnh().catch(e => console.warn('Chưa tải được ảnh đại diện:', e))]);
  const dong = h('div', { class: 'foot' }, h('button', { type: 'button', class: 'btn', onclick: e => e.currentTarget.closest('dialog').close() }, 'Đóng'));
  if (!ds) return hop('Học sinh tham gia', h('p', {}, 'Chức năng này chưa mở trên máy chủ. Hãy báo quản trị viên chạy file supabase/cap-nhat-diem-danh.sql.'), dong);
  const co = ds.filter(x => x.vao), vang = ds.filter(x => !x.vao), gio = t => new Date(t).toLocaleTimeString('vi-VN', { hour: '2-digit', minute: '2-digit' });
  const lau = s => { const p = Math.max(1, Math.round(s / 60)); return p < 60 ? p + ' phút' : `${Math.floor(p / 60)} giờ${p % 60 ? ' ' + p % 60 + ' phút' : ''}`; };
  const hang = x => h('div', { class: 'item', 'data-hs': x.vao ? 'co' : 'vang' }, avatar(x.ten, true, st.anh.get(x.student_id)), h('span', { class: 'two' }, h('b', {}, x.ten),
    h('small', {}, x.vao ? `Vào lúc ${gio(x.vao)}, có mặt khoảng ${lau(x.giay)}` : 'Không vào buổi này')));
  hop('Học sinh tham gia', h('p', { class: 'muted' }, `${m.title}, ${fmt(m.started_at)}`), h('div', { class: 'dsbuoi', id: 'dsThamGia', tabindex: 0, role: 'region', 'aria-label': 'Danh sách học sinh' },
    co.length ? [h('p', { class: 'sec' }, `Có tham gia (${co.length}/${ds.length})`), ...co.map(hang), vang.length ? h('p', { class: 'sec' }, `Vắng (${vang.length})`) : null, ...vang.map(hang)]
      : h('p', { class: 'muted', style: 'margin:14px 0' }, 'Không có học sinh nào được ghi lại. Những buổi trước khi có chức năng này thì không có danh sách.')), dong);
}

/* ---------- Tab Bài tập ---------- */
const treHan = (b, s) => b.due_at && new Date(s ? s.submitted_at : Date.now()) > new Date(b.due_at);
function nhanBai(b, s) {
  if (s && s.graded_at) return h('span', { class: 'chip g' }, 'Đã chấm: ' + so(s.grade));
  if (s && s.feedback) return h('span', { class: 'chip a' }, 'Cần sửa lại');
  if (s) return h('span', { class: 'chip ' + (treHan(b, s) ? 'a' : 'b') }, treHan(b, s) ? 'Nộp trễ' : 'Đã nộp');
  return h('span', { class: 'chip ' + (treHan(b) ? 'r' : '') }, treHan(b) ? 'Quá hạn, chưa nộp' : 'Chưa nộp');
}
async function veDsBai() {
  const ds = await run(sb.from('assignments').select('id,title,due_at,created_at').eq('class_id', st.cls.id).order('created_at', { ascending: false }));
  const nop = ds.length ? await run(sb.from('submissions').select('id,assignment_id,submitted_at,grade,feedback,graded_at').in('assignment_id', ds.map(b => b.id))) : [];
  const gv = laGV();
  return [
    gv ? h('div', { class: 'row', style: 'margin-bottom:16px' }, h('button', { class: 'btn primary', id: 'giaoBai', onclick: () => hopBai() }, '+ Giao bài tập'), ds.length ? nutBangDiem() : null) : null,
    ds.length ? donLuuY() : null,
    ...ds.map(b => {
      const cua = nop.filter(s => s.assignment_id === b.id), cho = cua.filter(s => !s.graded_at).length;
      return h('button', { class: 'item', 'data-bai': b.id, onclick: () => moLop(st.cls.id, 'bt', b.id) },
        h('span', { class: 'two' }, h('b', {}, b.title), h('small', {}, b.due_at ? 'Hạn nộp: ' + fmt(b.due_at) : 'Không đặt hạn nộp')),
        gv ? h('span', { class: 'chip ' + (cho ? 'b' : '') }, `${cua.length} bài nộp` + (cho ? `, ${cho} chưa chấm` : '')) : nhanBai(b, cua[0]));
    }),
    ds.length ? null : h('div', { class: 'empty' }, gv ? 'Chưa giao bài tập nào cho nhóm này.' : 'Giáo viên chưa giao bài tập nào.')].filter(Boolean);
}
const sangLocal = t => { const d = new Date(t); return new Date(d - d.getTimezoneOffset() * 60000).toISOString().slice(0, 16); };
function hopBai(b) {
  const lop = st.cls.id, err = h('p', { class: 'err' }), cf = chonFile(b ? b.files : []);
  const ten = h('input', { class: 'field', id: 'btTen', maxlength: 150, required: true, value: b ? b.title : '' });
  const nd = h('textarea', { class: 'field', id: 'btNoiDung', maxlength: 10000, rows: 6 }); nd.value = b ? b.body : '';
  const han = h('input', { class: 'field', id: 'btHan', type: 'datetime-local', value: b && b.due_at ? sangLocal(b.due_at) : '' });
  const d = hop(b ? 'Sửa bài tập' : 'Giao bài cho ' + st.cls.name, h('form', { onsubmit: act(async () => {
    const moi = await taiLen('de-bai', lop + '/', cf.moi);
    const dl = { title: ten.value.trim(), body: nd.value.trim(), due_at: han.value ? new Date(han.value).toISOString() : null, files: [...cf.giu, ...moi] };
    let id = b && b.id;
    try {
      if (b) await run(sb.from('assignments').update(dl).eq('id', b.id));
      else id = (await run(sb.from('assignments').insert({ class_id: lop, ...dl }).select('id')))[0].id;
    } catch (e) { await xoaFile('de-bai', moi); throw e; }
    await xoaFile('de-bai', cf.bo());
    d.close(); toast(b ? 'Đã lưu bài tập.' : 'Đã giao bài cho cả nhóm.'); await moLop(lop, 'bt', b ? id : null);
  }, err) }, h('label', { class: 'l', for: 'btTen' }, 'Tên bài'), ten,
    h('label', { class: 'l', for: 'btNoiDung' }, 'Nội dung / yêu cầu'), nd,
    h('label', { class: 'l', for: 'btHan' }, 'Hạn nộp (không bắt buộc, nộp sau hạn sẽ ghi "Nộp trễ")'), han,
    h('label', { class: 'l' }, 'File đề bài'), cf.el, err,
    h('div', { class: 'foot' }, nutHuy(), h('button', { class: 'btn primary', type: 'submit' }, b ? 'Lưu' : 'Giao bài'))));
}
async function xoaFileBai(ds) {
  if (!ds.length) return;
  const nop = await run(sb.from('submissions').select('files').in('assignment_id', ds.map(b => b.id)));
  await xoaFile('bai-nop', nop.flatMap(s => s.files));
  await xoaFile('de-bai', ds.flatMap(b => b.files));
}
async function veBai() {
  const [b] = await run(sb.from('assignments').select('*').eq('id', st.bai).eq('class_id', st.cls.id));
  const ve = h('button', { class: 'btn sm', onclick: () => moLop(st.cls.id, 'bt') }, '← Tất cả bài tập');
  if (!b) return [ve, h('div', { class: 'empty', style: 'margin-top:14px' }, 'Bài tập này không còn nữa.')];
  const de = h('div', { class: 'card', style: 'margin-top:14px' }, h('h3', {}, b.title),
    h('p', { class: 'muted' }, b.due_at ? 'Hạn nộp: ' + fmt(b.due_at) : 'Không đặt hạn nộp'),
    b.body ? h('p', { class: 'pre', style: 'margin-top:12px' }, b.body) : null, dsFile('de-bai', b.files),
    laGV() ? h('div', { class: 'row', style: 'margin-top:14px' }, h('button', { class: 'btn sm', onclick: () => hopBai(b) }, 'Sửa bài'),
      h('button', { class: 'btn sm danger', onclick: act(async () => {
        if (!confirm(`Xóa bài "${b.title}"?\nBài nộp và điểm của bài này cũng mất, không khôi phục được. Muốn giữ điểm thì bấm Hủy rồi tải bảng điểm trước.`)) return;
        await xoaFileBai([b]);
        await run(sb.from('assignments').delete().eq('id', b.id));
        await moLop(st.cls.id, 'bt');
      }) }, 'Xóa bài')) : null);
  return [ve, de, ...(laGV() ? await veChamBai(b) : await veNopBai(b))];
}

/* ----- Học sinh nộp bài ----- */
async function veNopBai(b) {
  const [s] = await run(sb.from('submissions').select('*').eq('assignment_id', b.id).eq('student_id', st.me.id));
  if (s && s.graded_at) return [h('div', { class: 'card', id: 'daCham' }, h('p', { class: 'muted' }, 'Điểm của bạn'), h('p', { class: 'grade' }, so(s.grade) + ' / 10'),
    s.feedback ? h('p', { class: 'pre' }, 'Nhận xét: ' + s.feedback) : null),
    h('div', { class: 'card' }, h('h3', {}, 'Bài bạn đã nộp'), h('p', { class: 'muted' }, 'Nộp lúc ' + fmt(s.submitted_at)),
      s.note ? h('p', { class: 'pre', style: 'margin-top:10px' }, s.note) : null, dsFile('bai-nop', s.files))];
  const err = h('p', { class: 'err' }), cf = chonFile(s ? s.files : []);
  const nd = h('textarea', { class: 'field', id: 'baiLam', maxlength: 10000, rows: 7, placeholder: 'Viết bài làm ở đây, hoặc thêm file bên dưới' }); nd.value = s ? s.note : '';
  return [h('form', { class: 'card', id: 'nopBai', onsubmit: act(async () => {
    if (!nd.value.trim() && !cf.giu.length && !cf.moi.length) throw new Error('Viết bài làm hoặc thêm ít nhất một file rồi hãy nộp.');
    const moi = await taiLen('bai-nop', `${b.id}/${st.me.id}/`, cf.moi);
    try {
      const dl = { note: nd.value.trim(), files: [...cf.giu, ...moi] };
      const r = s ? await run(sb.from('submissions').update(dl).eq('id', s.id).select('id'))
        : await run(sb.from('submissions').insert({ assignment_id: b.id, ...dl }).select('id'));
      if (!r.length) throw new Error('Bài đã được chấm nên không nộp lại được. Tải lại trang để xem điểm.');
    } catch (e) { await xoaFile('bai-nop', moi); throw e; }
    await xoaFile('bai-nop', cf.bo());
    toast(s ? 'Đã nộp lại bài.' : 'Đã nộp bài.'); await veLop();
  }, err) }, h('div', { class: 'row' }, h('h3', { class: 'grow' }, 'Bài làm của bạn'), nhanBai(b, s)),
    s ? h('p', { class: 'muted' }, 'Nộp lúc ' + fmt(s.submitted_at) + '. Bạn sửa và nộp lại được cho tới khi giáo viên chấm.') : null,
    s && s.feedback ? h('p', { class: 'pre', style: 'margin-top:8px;color:var(--amber)' }, 'Giáo viên nhắn: ' + s.feedback) : null,
    h('label', { class: 'l', for: 'baiLam' }, 'Bài làm'), nd, h('label', { class: 'l' }, 'File bài làm (ảnh tối đa 10 MB, file khác tối đa 20 MB)'), cf.el, err,
    h('div', { class: 'row', style: 'margin-top:16px' }, h('button', { class: 'btn primary', type: 'submit' }, s ? 'Nộp lại' : 'Nộp bài'),
      h('small', { class: 'muted' }, 'Chỉ bạn và giáo viên xem được bài này.')))];
}

/* ----- Giáo viên chấm bài ----- */
async function veChamBai(b) {
  const [hs, nop] = await Promise.all([taiHocSinh(st.cls.id), run(sb.from('submissions').select('*').eq('assignment_id', b.id))]);
  const dong = hs.map(m => ({ ten: m.ten || m.email, id: m.id, phu: m.ten ? m.email : 'Chưa đăng nhập lần nào', s: m.id && nop.find(s => s.student_id === m.id) }));
  for (const s of nop) if (!hs.some(m => m.id === s.student_id)) dong.push({ ten: 'Học sinh đã rời nhóm', phu: '', s });
  return [h('p', { class: 'sec' }, `Đã nộp ${nop.length}/${dong.length} học sinh`),
    ...dong.map(d => h(d.s ? 'button' : 'div', { class: 'item', 'data-nop': d.phu, onclick: d.s ? () => hopCham(b, d.s, d.ten) : null }, avatar(d.ten, true, st.anh.get(d.id)),
      h('span', { class: 'two' }, h('b', {}, d.ten), h('small', {}, d.s ? 'Nộp lúc ' + fmt(d.s.submitted_at) : d.phu)), nhanBai(b, d.s)))];
}
function hopCham(b, s, ten) {
  const err = h('p', { class: 'err' });
  const diem = h('input', { class: 'field', id: 'diem', inputmode: 'decimal', style: 'max-width:120px', value: s.grade != null ? so(s.grade) : '' });
  const nx = h('textarea', { class: 'field', id: 'nhanXet', maxlength: 5000 }); nx.value = s.feedback;
  const luu = async (xong, g) => {
    await run(sb.rpc('cham_bai', { p_id: s.id, p_grade: g, p_feedback: nx.value.trim(), p_done: xong }));
    d.close(); toast(xong ? 'Đã lưu điểm của ' + ten + '.' : 'Đã trả bài để ' + ten + ' sửa lại.'); await veLop();
  };
  const d = hop('Bài của ' + ten, h('p', { class: 'muted' }, 'Nộp lúc ' + fmt(s.submitted_at) + (treHan(b, s) ? ' (trễ hạn)' : '')),
    s.note ? h('p', { class: 'pre card', style: 'margin:14px 0 0;background:var(--bg2)' }, s.note) : null, dsFile('bai-nop', s.files),
    h('form', { onsubmit: act(async () => {
      const t = diem.value.trim().replace(',', '.'), g = Number(t);
      if (!t || !(g >= 0 && g <= 10)) throw new Error('Điểm phải là số từ 0 đến 10, ví dụ 8,5.');
      await luu(true, Math.round(g * 100) / 100);
    }, err) }, h('label', { class: 'l', for: 'diem' }, 'Điểm (0 đến 10)'), diem, h('label', { class: 'l', for: 'nhanXet' }, 'Nhận xét'), nx, err,
      h('div', { class: 'foot' }, h('button', { type: 'button', class: 'btn', style: 'margin-right:auto', onclick: act(async () => {
        if (!nx.value.trim()) throw new Error('Ghi vào ô Nhận xét điều cần sửa trước khi trả bài.');
        await luu(false, null);
      }, err) }, 'Trả bài để sửa lại'), nutHuy(), h('button', { class: 'btn primary', type: 'submit' }, 'Lưu điểm'))));
}

/* ---------- Tự cập nhật: 10 giây một lần khi đang xem trang ---------- */
async function capNhat() {
  if (!st.me || st.me.is_admin || canTen(st.me) || document.hidden || document.querySelector('dialog')) return;
  try {
    if (st.me.yeu_cau_gv === 'cho' && !st.me.is_teacher) {        // đang chờ duyệt: xem quản trị viên đã trả lời chưa
      const me = await run(sb.rpc('vao_he_thong'));
      if (!st.me) return;
      if (me.is_teacher || me.yeu_cau_gv !== 'cho') {
        st.me = me;
        if (canHoSo(me)) return veHoSoGV();                       // quản trị viên muốn xem thêm bằng cấp
        if (canTen(me)) return veDatTen();                         // bị từ chối làm giáo viên → dùng như học sinh
        veKhung(); await veLop();
        toast(me.is_teacher ? 'Bạn đã được cấp quyền giáo viên. Bấm "+ Tạo nhóm" để bắt đầu.' : 'Yêu cầu làm giáo viên chưa được chấp nhận.');
      }
    }
    if (Date.now() - st.tbLuc > 300000) taiThongBao().catch(e => console.warn('Chưa xem được thông báo:', e));
    const chup = () => JSON.stringify([st.classes, st.live, st.xin, st.choVao]), cu = chup(), lopCu = st.classes;
    await taiLop();
    if (!st.me) return;
    if (cu !== chup()) {
      const vao = st.me.is_teacher ? null : st.classes.find(c => !lopCu.some(x => x.id === c.id));
      if (vao) toast(`Bạn đã được vào lớp ${vao.name}.`);
      const con = st.cls && st.classes.find(c => c.id === st.cls.id);
      if (!con) return moLop((st.classes[0] || {}).id);
      st.cls = con; veNav(); veXinVao();
      if (st.tab === 'hop' && !((document.getElementById('tenHop') || {}).value && !st.live[con.id])) return veLop();
    }
    // Danh sách bài tập và bảng bài nộp cập nhật luôn; trang đang gõ bài làm thì không đụng tới
    if ((st.tab === 'bt' || (st.tab === 'kt' && !st.ktSoan)) && st.cls && (!st.bai || laGV())) await veLopLang();
  } catch (e) { console.warn('Chưa cập nhật được:', e); }
}
async function veLopLang() {
  const seq = st.seq, than = document.getElementById('than');
  const el = await veTab();
  if (seq === st.seq && than && !document.querySelector('dialog')) than.replaceChildren(...[el].flat(Infinity).filter(Boolean));
}
setInterval(capNhat, 10000);
// Yêu cầu làm giáo viên: kiểm tra cả khi quản trị viên đang ở tab khác để còn hiện thông báo
setInterval(() => { if (st.me && st.me.is_admin) taiYeuCau().catch(e => console.warn('Chưa xem được yêu cầu:', e)); }, 15000);
document.addEventListener('visibilitychange', () => { if (!document.hidden) capNhat(); });

// Báo còn đang dùng, mỗi phút một lần khi trang đang hiện. Trong phòng họp thì phong/kiem-tra.js báo
let coNhip = true;                                         // false: database chưa chạy cap-nhat-bieu-do.sql
async function nhipDung() {
  if (!coNhip || !st.me || st.me.is_admin || document.hidden) return;
  try { await run(sb.rpc('con_dung')); } catch (e) {
    if (thieuHam(e)) coNhip = false;
    else if (/đang bị khóa/.test(e.message)) { document.querySelectorAll('dialog').forEach(d => d.close()); await dangXuat(); veDangNhap(e.message); }      // quản trị viên vừa khóa tài khoản này
    else console.warn('Chưa báo được đang dùng:', e);
  }
}
setInterval(nhipDung, 60000);

/* ---------- Khởi động ---------- */
async function vaoTrang() {
  if (canHoSo(st.me)) return veHoSoGV();
  if (canTen(st.me)) return veDatTen();
  if (st.me.is_admin) {                                       // quản trị viên có trang riêng, không có nhóm lớp
    QT.muc = (location.hash.match(/^#qt\/(\w+)/) || [])[1] || 'tong';
    if (QT.muc !== 'tong') {                                  // mục Tổng quan tự tải hai phần này
      taiYeuCau().catch(e => console.warn('Chưa xem được yêu cầu:', e)); taiSo().catch(e => console.warn('Chưa xem được số liệu:', e));
    }
    return veKhungQT();
  }
  veKhung();
  const [lop, tab, bai] = location.hash.slice(1).split('/');
  await Promise.all([taiLop(), ktCoSan()]);
  await moLop((st.classes.find(c => c.id === lop) || st.classes[0] || {}).id, st.classes.some(c => c.id === lop) ? tab : 'hop', st.classes.some(c => c.id === lop) ? bai : null);
}
(async () => {
  const loiVe = new URLSearchParams(location.search).get('error_description');
  try {
    const { session } = await run(sb.auth.getSession());
    const qt = sessionStorage.getItem(VAO_QT); sessionStorage.removeItem(VAO_QT);
    if (!session) return (qt ? veDangNhapQT : veDangNhap)(loiVe ? 'Đăng nhập chưa thành công: ' + loiVe : '');
    st.me = await run(sb.rpc('vao_he_thong'));
    if (qt && !st.me.is_admin) {
      st.me = null; await sb.auth.signOut({ scope: 'local' });
      return veDangNhapQT('Gmail này không phải tài khoản quản trị viên.');
    }
    const hsXin = sessionStorage.getItem(XIN_GV) && st.me.la_hoc_sinh;      // học sinh bấm nhầm lối giáo viên
    if (hsXin) sessionStorage.removeItem(XIN_GV);
    if (sessionStorage.getItem(XIN_GV) && 'ho_so_gv' in st.me) {      // form hồ sơ do vaoTrang mở, chưa gửi xong thì tải lại trang vẫn còn
      if (st.me.is_teacher || st.me.yeu_cau_gv === 'cho') sessionStorage.removeItem(XIN_GV);
      else if (st.me.xin_lai_luc) { sessionStorage.removeItem(XIN_GV); toast(`Yêu cầu trước đã bị từ chối. Bạn đăng ký lại được từ ${fmt(st.me.xin_lai_luc)}.`); }
    } else if (sessionStorage.getItem(XIN_GV)) {
      sessionStorage.removeItem(XIN_GV);
      if (!st.me.is_teacher && st.me.yeu_cau_gv !== 'cho') await xinLamGV().catch(e => { console.warn(e); toast(loi(e)); });
    }
    nhipDung();
    await vaoTrang();
    if (hsXin) hopLaHocSinh();
  } catch (e) { console.warn(e); st.me = null; veDangNhap(loi(e)); }
})();
