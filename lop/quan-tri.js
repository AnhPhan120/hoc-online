'use strict';
/* =========================================================
   TRANG QUẢN TRỊ: tổng quan, giáo viên, học sinh, góp ý, Pro và ủng hộ, doanh thu, thông báo
   Chỉ quản trị viên thấy. Quyền do database kiểm tra, trang này chỉ hiển thị.
   Có số lượng lớp và học sinh, không có bài làm hay điểm.
   ========================================================= */
const QT_MUC = [['tong', 'Tổng quan', 'bang'], ['gv', 'Giáo viên', 'giaovien'], ['hs', 'Học sinh', 'hs'], ['gopy', 'Góp ý', 'chat'], ['pro', 'Pro và ủng hộ', 'tim'], ['thu', 'Doanh thu', 'tien'], ['tb', 'Thông báo', 'loa']];
const QT = { muc: 'tong', seq: 0, so: null, xong: false, hoSo: null, thang: null };
// Hồ sơ theo Gmail; null là database chưa chạy cap-nhat-ho-so-gv.sql
async function taiHoSo() {
  QT.hoSo = await run(sb.rpc('qt_ho_so')).then(ds => new Map(ds.map(x => [x.email, x])), e => { if (!thieuHam(e)) throw e; return null; });
}
async function xemBang(email, ten, daDuyet) {
  const ds = ((await run(sb.rpc('qt_bang_cap', { p_email: email }))) || []).filter(bangHopLe), err = h('p', { class: 'err', role: 'alert' });
  const d = hop('Bằng cấp của ' + ten, h('div', { class: 'xembang' }, ds.length ? ds.map((a, i) => h('img', { src: a, alt: `Ảnh bằng cấp ${i + 1}` })) : h('div', { class: 'empty' }, 'Không có ảnh nào.')), err,
    h('div', { class: 'foot' }, daDuyet && ds.length ? h('button', { type: 'button', class: 'btn danger', id: 'xoaBang', onclick: act(async () => {
      if (!confirm('Xóa ảnh bằng cấp của ' + ten + '? Xóa rồi không lấy lại được.')) return;
      await run(sb.rpc('qt_xoa_bang_cap', { p_email: email })); d.close(); toast('Đã xóa ảnh bằng cấp.'); await veMuc();
    }, err) }, 'Xóa ảnh') : null, h('button', { type: 'button', class: 'btn', onclick: () => d.close() }, 'Đóng')));
}
const nutBang = (x, ten, daDuyet) => x && x.so_anh ? h('button', { class: 'btn sm', 'data-bang': '', onclick: act(() => xemBang(x.email, ten, daDuyet)) }, `Xem bằng cấp (${x.so_anh})`) : null;
const dongHoSo = x => x && x.ho_ten ? h('small', { class: 'hs' }, `${x.sdt}, dạy ${x.mon.join(', ')}`) : null;
// Database chưa chạy cap-nhat-quan-tri.sql
const thieuHam = e => ['PGRST202', '42883'].includes(e && e.code) || /Could not find the function|function .* does not exist/i.test((e && e.message) || '');
const nhacSQL = (file = 'cap-nhat-quan-tri') => h('div', { class: 'card don', id: 'canSQL' }, h('b', {}, 'Cần cập nhật database'), h('p', {}, 'Mở Supabase → SQL Editor, dán file supabase/' + file + '.sql rồi bấm Run. Sau đó tải lại trang này.'));
const lanCuoi = t => {
  if (!t) return 'chưa ghi nhận lần dùng nào';
  const dau = x => new Date(x).setHours(0, 0, 0, 0), n = Math.round((dau(Date.now()) - dau(t)) / 864e5);
  return n < 1 ? 'dùng hôm nay' : n === 1 ? 'dùng hôm qua' : n < 31 ? `dùng ${n} ngày trước` : 'dùng lần cuối ' + new Date(t).toLocaleDateString('vi-VN');
};
const qtDau = (ten, phu) => [h('h1', {}, ten), h('p', { class: 'muted qt-phu' }, phu)];

function veKhungQT() {
  app.replaceChildren(h('div', { class: 'shell qt' },
    h('nav', { class: 'nav', 'aria-label': 'Quản trị' }, logo(),
      h('div', { class: 'row' }, h('h2', {}, 'Quản trị')),
      h('div', { class: 'list' }, QT_MUC.map(([ma, ten, hinh]) => h('button', { class: 'cls', 'data-muc': ma, onclick: () => moMuc(ma) }, h('span', { class: 'av' }, ic(hinh)), h('b', { class: 'grow' }, ten),
        ma === 'gv' ? h('span', { class: 'num hidden', id: 'soYeuCau', title: 'Đang chờ duyệt' }) : ma === 'gopy' ? h('span', { class: 'num hidden', id: 'soGopY', title: 'Chưa xử lý' }) : null))),
      khoiMe(), tacGia()),
    h('main', { class: 'main' }, h('div', { class: 'wrap', id: 'noiDung' }), tacGia())));
  veSoYeuCau(); veSoGopY();
  return moMuc(QT.muc);
}
function moMuc(ma) {
  QT.muc = QT_MUC.some(m => m[0] === ma) ? ma : 'tong';
  history.replaceState(null, '', location.pathname + '#qt/' + QT.muc);
  for (const b of document.querySelectorAll('[data-muc]')) { const chon = b.dataset.muc === QT.muc; b.classList.toggle('sel', chon); if (chon) { b.setAttribute('aria-current', 'page'); b.scrollIntoView({ block: 'nearest', inline: 'nearest' }); } else b.removeAttribute('aria-current'); }
  noiDung().replaceChildren(h('p', { class: 'center muted' }, 'Đang tải…'));
  return veMuc();
}
async function veMuc() {
  const seq = ++QT.seq, ma = QT.muc; let el;
  try { el = await ({ tong: qtTongQuan, gv: qtGiaoVien, hs: qtHocSinh, gopy: qtGopY, pro: qtPro, thu: qtDoanhThu, tb: qtThongBao })[ma](); }
  catch (e) {
    console.warn(e);
    el = thieuHam(e) ? [qtDau(QT_MUC.find(m => m[0] === ma)[1], ''), nhacSQL({ thu: 'cap-nhat-doanh-thu', hs: 'cap-nhat-quan-ly-hoc-sinh' }[ma])] : [h('div', { class: 'empty' }, h('p', { style: 'margin-bottom:14px' }, loi(e)), h('button', { class: 'btn', onclick: () => moMuc(ma) }, 'Thử lại'))];
  }
  if (seq !== QT.seq || !st.me || !noiDung()) return;
  noiDung().replaceChildren(...[el].flat(Infinity).filter(Boolean));
}
function veSoGopY() {
  const n = QT.so ? QT.so.gop_y : 0, el = document.getElementById('soGopY');
  if (el) { el.textContent = n; el.classList.toggle('hidden', !n); }
}
async function taiSo() { const s = await run(sb.rpc('qt_tong_quan')); if (st.me) { QT.so = s; veSoGopY(); } return s; }
// Mỗi phút xem lại số liệu. Mục đang có ô nhập thì không vẽ lại, để không mất chữ đang gõ
setInterval(() => {
  if (!st.me || !st.me.is_admin || document.hidden || document.querySelector('dialog')) return;
  (QT.muc === 'tong' ? veMuc() : taiSo()).catch(e => { if (!thieuHam(e)) console.warn('Chưa cập nhật được số liệu:', e); });
}, 60000);

/* ---------- Tổng quan ---------- */
const oSo = (nhan, n, phu) => h('div', { class: 'card so' }, h('span', { class: 'muted' }, nhan), h('b', {}, Number(n).toLocaleString('vi-VN')), h('small', { class: 'muted' }, phu));
const taiLucNay = () => run(sb.rpc('qt_luc_nay')).catch(e => { if (!thieuHam(e)) throw e; return null; });       // null: chưa chạy cap-nhat-bieu-do.sql

/* Hàng "Lúc này": mỗi ô có số và biểu đồ riêng, vì số học sinh lớn hơn nhiều, vẽ chung thì hai đường kia dính đáy.
   Số mới lấy mỗi 5 giây. Đường vẽ trôi liên tục, có số mới thì uốn dần sang vị trí mới chứ không nhảy. Số trước lúc mở trang lấy từ database. */
const SONG_O = [['Giáo viên đang dùng', 'giao_vien', 'giáo viên'], ['Học sinh đang dùng', 'hoc_sinh', 'học sinh'], ['Lớp đang học', 'lop', 'lớp']];
const SONG_KHUNG = [[10, '10 phút'], [60, '1 giờ'], [1440, '24 giờ']], GIU = 150000;       // không có số mới quá 150 giây thì coi như không còn ai
const SONG = { khung: 10, chon: 10, ls: [], moi: [], tu: 0, lech: 0, coLS: true, tro: null, o: null, ve: null, y: [], yen: false, chay: false, luc: 0 };
const gioSo = t => new Date(t).toLocaleTimeString('vi-VN', { hour: '2-digit', minute: '2-digit' });
// Các lần đổi số [lúc, số] của ô thứ i, từ a tới b
function songBac(i, a, b) {
  const ngay = SONG.khung === 1440, cu = ngay ? 600000 : GIU, ds = [];
  const nguon = ngay ? [...SONG.ls.map(x => [...x, cu]), ...SONG.moi.slice(-1).map(x => [...x, GIU])] : [...SONG.ls, ...SONG.moi].map(x => [...x, cu]).sort((x, y) => x[0] - y[0]);
  let het = -Infinity;
  for (const x of nguon) { if (x[0] > het && ds.length) ds.push([het, 0]); ds.push([x[0], x[i + 1]]); het = x[0] + x[4]; }
  if (ds.length && het < b) ds.push([het, 0]);
  const doi = ds.filter((x, j) => !j || x[1] !== ds[j - 1][1]), dau = doi.filter(x => x[0] <= a).pop();      // chỉ giữ lúc số thay đổi
  return [dau || [a, 0], ...doi.filter(x => x[0] > a && x[0] <= b)];
}
const songDinh = n => { for (let m = 1; ; m *= 10) for (const k of [2, 4, 6, 8, 10]) if (k * m >= n) return k * m; };
const S_CAO = 104, S_TREN = 10, S_DAY = 82, S_TRAI = 26, S_PHAI = 8, itDong = matchMedia('(prefers-reduced-motion:reduce)');
// Tính lại số liệu và chữ của ba ô. Hình thì songKhung vẽ
function veSong() {
  if (!SONG.o || !SONG.o.isConnected || !SONG.moi.length) return;
  const b = Date.now() + SONG.lech, a = b - SONG.khung * 60000, tu = Math.min(b, Math.max(a, SONG.tu)), ten = SONG_KHUNG.find(k => k[0] === SONG.khung)[1];
  SONG.ve = [...SONG.o.querySelectorAll('.song')].map((o, i) => {
    const w = o.clientWidth, svg = o.firstChild, bac = songBac(i, tu, b), cao = Math.max(...bac.map(x => x[1])), dinh = songDinh(cao), nay = bac[bac.length - 1][1], R = w - S_PHAI, giua = (S_TREN + S_DAY) / 2;
    const chu = [dinh, dinh / 2, 0, gioSo(a) + (SONG.khung === 1440 ? ' hôm qua' : ''), 'bây giờ'], khoa = w + '|' + chu.join('|');
    if (o.dataset.khoa !== khoa) {                                                      // khung, vạch và chữ chỉ dựng lại khi đổi
      o.dataset.khoa = khoa; svg.setAttribute('viewBox', `0 0 ${w} ${S_CAO}`);
      svg.querySelector('.luoi-net').setAttribute('d', `M${S_TRAI} ${S_TREN}H${R}M${S_TRAI} ${giua}H${R}`); svg.querySelector('.day-net').setAttribute('d', `M${S_TRAI} ${S_DAY}H${R}`);
      const cho = [[S_TRAI - 6, S_TREN + 4], [S_TRAI - 6, giua + 4], [S_TRAI - 6, S_DAY + 4], [S_TRAI, S_CAO - 4], [R, S_CAO - 4]];
      svg.querySelectorAll('text').forEach((t, j) => { t.textContent = chu[j]; t.setAttribute('x', cho[j][0]); t.setAttribute('y', cho[j][1]); });
    }
    svg.setAttribute('aria-label', `Biểu đồ ${SONG_O[i][0].toLowerCase()} trong ${ten} qua: lúc này ${nay}, cao nhất ${cao}`);
    const the = o.parentNode; the.querySelector('b').textContent = nay.toLocaleString('vi-VN'); the.querySelector('small').textContent = `cao nhất ${cao.toLocaleString('vi-VN')} trong ${ten} qua`;
    return { o, svg, w, bac, dinh, net: svg.querySelector('.net'), nen: svg.querySelector('.nen'), doc: svg.querySelector('.doc'), cham: svg.querySelector('.cham'), nhan: o.lastChild };
  });
}
// Vẽ một khung hình. Mỗi lần đổi số thành một đoạn cong ngay trước lúc đổi, nên đường luôn chạm đúng số thật
function songVe(qua) {
  const b = Date.now() + SONG.lech, dai = SONG.khung * 60000, a = b - dai, tu = Math.min(b, Math.max(a, SONG.tu)), k = itDong.matches ? 1 : 1 - Math.exp(-qua / 220); let lech = 0;
  SONG.ve.forEach((v, i) => {
    const rong = v.w - S_TRAI - S_PHAI, N = Math.round(rong / 2), cong = 16 / rong * dai, { bac } = v; if (rong < 40) return;
    const cu = SONG.y[i] && SONG.y[i].length === N + 1 ? SONG.y[i] : null, ys = new Array(N + 1); let j = 0;
    for (let n = 0; n <= N; n++) {
      const t = tu + (b - tu) * n / N; while (j + 1 < bac.length && bac[j + 1][0] <= t) j++;
      let so = bac[j][1]; const sau = bac[j + 1];
      if (sau) { const r = Math.min(cong, sau[0] - bac[j][0]), u = (t - sau[0] + r) / r; if (u > 0) so += (sau[1] - so) * u * u * (3 - 2 * u); }
      const dich = S_DAY - so / v.dinh * (S_DAY - S_TREN), y = cu ? cu[n] + (dich - cu[n]) * k : dich;
      ys[n] = y; lech = Math.max(lech, Math.abs(dich - y));
    }
    SONG.y[i] = ys; const x0 = S_TRAI + (tu - a) / dai * rong, x = n => x0 + (S_TRAI + rong - x0) * n / N, net = 'M' + ys.map((y, n) => x(n).toFixed(1) + ' ' + y.toFixed(2)).join('L');
    v.net.setAttribute('d', net); v.nen.setAttribute('d', net + `V${S_DAY}H${x0.toFixed(1)}Z`);
    const tTro = SONG.tro == null ? null : a + SONG.tro * dai, tro = tTro != null && tTro >= tu, p = tro ? (tTro - tu) / (b - tu || 1) * N : N, p0 = Math.min(N, Math.floor(p)), p1 = Math.min(N, p0 + 1), cx = x(p);
    v.cham.setAttribute('cx', cx.toFixed(1)); v.cham.setAttribute('cy', (ys[p0] + (ys[p1] - ys[p0]) * (p - p0)).toFixed(2)); v.doc.setAttribute('d', tro ? `M${cx.toFixed(1)} ${S_TREN}V${S_DAY}` : ''); v.nhan.hidden = !tro;
    if (tro) {
      const chu = `${gioSo(tTro)}: ${bac.filter(z => z[0] <= tTro).pop()[1].toLocaleString('vi-VN')} ${SONG_O[i][2]}`; if (v.nhan.textContent !== chu) v.nhan.textContent = chu;
      const n = v.nhan.offsetWidth; v.nhan.style.left = Math.max(0, Math.min(v.w - n, cx - n / 2)) + 'px';
    }
  });
  return lech;
}
// Đang uốn thì vẽ mọi khung hình; đứng yên thì 10 lần mỗi giây là đủ để đường trôi, đỡ tốn pin
function songKhung(luc) {
  if (!SONG.o || !SONG.o.isConnected || !songDangXem()) { SONG.chay = false; return; }
  requestAnimationFrame(songKhung);
  if (!SONG.ve || !SONG.ve.length || (SONG.yen && luc - SONG.luc < 100 && SONG.tro === SONG.troCu)) return;
  SONG.yen = songVe(Math.max(0, luc - (SONG.luc || 0))) < .1; SONG.luc = luc; SONG.troCu = SONG.tro;
}
function songChay() { veSong(); SONG.yen = false; if (!SONG.chay && SONG.ve && songDangXem()) { SONG.chay = true; requestAnimationFrame(songKhung); } }
function songThem(x) {
  const t = Date.now() + SONG.lech, cuoi = SONG.moi[SONG.moi.length - 1];
  if (!SONG.coLS && cuoi && t - cuoi[0] > 30000) SONG.moi = [];                          // chưa có database để lấp quãng trống thì vẽ lại từ đầu
  if (!SONG.moi.length && !SONG.coLS) SONG.tu = t;
  SONG.moi.push([t, x.giao_vien, x.hoc_sinh, x.lop]); while (SONG.moi[0][0] < t - 3900000) SONG.moi.shift();
}
// Tải xong mới đổi khung, để đường cũ uốn thẳng sang đường mới
async function taiSong(khung = SONG.chon) {
  SONG.chon = khung;
  try {
    const d = await run(sb.rpc('qt_bieu_do', { p_ngay: khung === 1440 })); if (khung !== SONG.chon) return;
    SONG.khung = khung; SONG.lech = new Date(d.bay_gio) - Date.now(); SONG.ls = d.so; SONG.tu = new Date(d.tu).getTime(); SONG.coLS = true;
  } catch (e) { if (!thieuHam(e)) throw e; SONG.coLS = false; }
}
function khoiSong() {
  if (!SONG.o) {
    const tro = v => { SONG.tro = v; };
    SONG.o = h('div', {}, h('div', { class: 'row songdau' }, h('p', { class: 'sec grow' }, 'Lúc này'), h('div', { class: 'khung', role: 'group', 'aria-label': 'Khoảng thời gian của biểu đồ' },
      SONG_KHUNG.map(([k, ten]) => h('button', { type: 'button', 'data-khung': k, onclick: act(async () => { const cu = SONG.khung; SONG.chon = k; SONG.tro = null; nutKhung(); try { await taiSong(k); } catch (e) { if (SONG.chon === k) { SONG.chon = cu; nutKhung(); } throw e; } songChay(); }) }, ten)))),
      h('div', { class: 'luoi songluoi', id: 'lucNay' }, SONG_O.map(([nhan]) => {
        const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg'); svg.setAttribute('role', 'img'); svg.setAttribute('tabindex', '0');
        svg.innerHTML = '<path class="luoi-net"/><path class="day-net"/><text text-anchor="end"/><text text-anchor="end"/><text text-anchor="end"/><text/><text text-anchor="end"/><path class="nen"/><path class="net"/><path class="doc"/><circle class="cham" r="4.5"/>';
        const o = h('div', { class: 'song' }, svg, h('div', { class: 'nhan', hidden: true })), theo = e => { const r = o.getBoundingClientRect(); tro(Math.max(0, Math.min(1, (e.clientX - r.left - 26) / (r.width - 34)))); };
        o.onpointermove = o.onpointerdown = theo; o.onpointerleave = () => tro(null); svg.onblur = () => tro(null);
        svg.onkeydown = e => { const d = { ArrowLeft: -.02, ArrowRight: .02 }[e.key]; if (d) { e.preventDefault(); tro(Math.max(0, Math.min(1, (SONG.tro == null ? 1 : SONG.tro) + d))); } else if (e.key === 'Escape') tro(null); };
        return h('div', { class: 'card so' }, h('span', { class: 'muted' }, nhan), h('b', {}, '0'), h('small', { class: 'muted' }, ''), o);
      })), h('p', { class: 'muted ghichu', id: 'songSQL' }, 'Biểu đồ đang tính từ lúc bạn mở trang này. Muốn xem cả lúc trước thì chạy file supabase/cap-nhat-bieu-do.sql trong Supabase.'));
  }
  nutKhung(); return SONG.o;
}
function nutKhung() {
  for (const n of SONG.o.querySelectorAll('[data-khung]')) { n.setAttribute('aria-pressed', String(+n.dataset.khung === SONG.chon)); n.hidden = !SONG.coLS; }
  SONG.o.querySelector('#songSQL').hidden = SONG.coLS;
}
const songDangXem = () => st.me && st.me.is_admin && !document.hidden && document.getElementById('lucNay');
setInterval(async () => {
  if (!songDangXem()) return;
  try { const x = await taiLucNay(); if (x) { songThem(x); songChay(); } } catch (e) { console.warn('Chưa cập nhật được số người đang dùng:', e); }
}, 5000);
setInterval(() => { if (songDangXem()) songChay(); }, 1000);
addEventListener('resize', () => { if (songDangXem()) songChay(); });
document.addEventListener('visibilitychange', () => { if (songDangXem()) taiSong().then(songChay).catch(e => console.warn(e)); });
// Trạm chuyển tiếp của phòng họp: số GB đã dùng và mức tự ngắt. Chưa chạy tram-chuyen-tiep.sql thì không hiện
const taiTram = () => run(sb.rpc('qt_tram')).catch(e => { if (!thieuHam(e)) console.warn('Chưa xem được trạm chuyển tiếp:', e); return null; });
function veTram(t, day) {
  if (!t) return null;
  const o = t.han ? day('Data đã đi qua trạm', t.gb, t.han, 'GB', 'Web tự đếm gần đúng, tính trong 31 ngày gần nhất.') : h('div', { class: 'card day' }, h('b', {}, 'Trạm đang tắt'), h('small', { class: 'muted' }, `Đã đi qua ${so(t.gb)} GB trong 31 ngày gần nhất.`));
  const tt = t.thieu ? ['vang', 'Còn thiếu mã trong Vault: ' + t.thieu] : !t.han ? ['', 'Học sinh ở mạng chặn kết nối phải đổi mạng khác'] : t.ngat ? ['do', 'Đã tới mức nên tự ngắt'] : ['', `Trạm đang mở, tự ngắt khi tới ${t.han} GB`];
  const kq = h('small', { class: 'muted', id: 'kqThuTram', role: 'status' });
  return [h('p', { class: 'sec' }, 'Trạm chuyển tiếp cho phòng họp'), h('div', { class: 'luoi rong', id: 'oTram' }, o,
    h('div', { class: 'card day ' + tt[0], id: 'tramTT' }, h('div', { class: 'row' }, h('b', { class: 'grow' }, 'Mức tự ngắt'), h('button', { class: 'btn sm', id: 'doiTram', onclick: () => hopTram(t) }, 'Đổi mức')), h('small', { class: 'muted' }, tt[1]),
      !t.thieu && h('div', { class: 'row' }, h('button', { class: 'btn sm', id: 'thuTram', onclick: act(async () => { kq.textContent = 'Đang thử…'; try { kq.textContent = await thuTram(await run(sb.rpc('qt_tram_thu'))); } catch (e) { kq.textContent = ''; throw e; } }) }, 'Thử trạm'), kq)))];
}
// Nối thử vào trạm: trạm cấp được địa chỉ chuyển tiếp nghĩa là tên và mật khẩu đúng
function thuTram(ice) {
  return new Promise(xong => {
    const pc = new RTCPeerConnection({ iceServers: ice, iceTransportPolicy: 'relay' }), t0 = Date.now(); let sai = false;
    const het = chu => { clearTimeout(hen); pc.close(); xong(chu); };
    const hen = setTimeout(() => het(sai ? 'Trạm từ chối: tên hoặc mật khẩu trong Vault chưa đúng, hoặc trạm đã hết phần miễn phí.' : 'Trạm không trả lời. Thử lại sau, hoặc đổi mạng rồi thử lại.'), 10000);
    pc.onicecandidate = e => { if (e.candidate && / typ relay /.test(e.candidate.candidate)) het(`Trạm chạy tốt, trả lời sau ${so((Date.now() - t0) / 1000)} giây.`); };
    pc.onicecandidateerror = e => { if (e.errorCode >= 400 && e.errorCode < 500) sai = true; };
    pc.createDataChannel('thu'); pc.createOffer().then(o => pc.setLocalDescription(o)).catch(() => het('Trình duyệt này không thử được. Hãy dùng Chrome hoặc Edge.'));
  });
}
function hopTram(t) {
  const o = h('input', { class: 'field', id: 'mucTram', type: 'number', min: 0, max: 950, step: 1, required: true, value: t.han, 'aria-label': 'Mức tự ngắt, tính bằng GB' }), err = h('p', { class: 'err', role: 'alert' });
  const d = hop('Mức tự ngắt', h('form', { onsubmit: act(async () => {
    await run(sb.rpc('qt_tram_dat', { p_gb: Number(o.value) })); d.close(); toast(Number(o.value) ? `Trạm sẽ tự ngắt khi tới ${Number(o.value)} GB.` : 'Đã tắt trạm.'); await veMuc();
  }, err) }, h('label', { class: 'l', for: 'mucTram' }, 'Ngắt khi dùng tới (GB)'), o,
    h('p', { class: 'muted', style: 'margin-top:10px' }, 'Từ 0 đến 950. Trạm miễn phí 1.000 GB mỗi tháng. Để 0 là tắt trạm. Khi ngắt, em đang học vẫn học tiếp, em vào sau không đi qua trạm được nữa.'), err,
    h('div', { class: 'foot' }, nutHuy(), h('button', { type: 'submit', class: 'btn primary' }, 'Lưu'))));
}
async function qtTongQuan() {
  const [s, nay, , , tram] = await Promise.all([taiSo(), taiLucNay(), taiYeuCau(), taiSong(), taiTram()]);
  if (nay) { songThem(nay); setTimeout(songChay); }
  const viec = (n, chu, phu, ma) => n > 0 && h('button', { class: 'item', 'data-viec': ma, onclick: () => moMuc(ma) }, h('span', { class: 'num' }, n), h('span', { class: 'two' }, h('b', {}, chu), h('small', {}, phu)), ic('toi'));
  const day = (ten, co, han, don = 'MB', phu = '') => { const p = Math.min(100, co / han * 100), muc = p >= 90 ? ['do', 'Gần đầy'] : p >= 70 ? ['vang', 'Sắp đầy'] : ['', 'Còn rộng'];
    return h('div', { class: 'card day ' + muc[0] }, h('div', { class: 'row' }, h('b', { class: 'grow' }, ten), h('span', { class: 'muted' }, `${so(co)} / ${han} ${don}`)),
      h('div', { class: 'thanh', role: 'meter', 'aria-label': ten, 'aria-valuemin': 0, 'aria-valuemax': 100, 'aria-valuenow': Math.round(p) }, h('i', { style: `width:${p > 0 ? Math.max(1, p) : 0}%` })), h('small', { class: 'muted' }, `${muc[1]}, đã dùng ${p > 0 && p < 1 ? 'dưới 1' : Math.round(p)}%${phu ? '. ' + phu : ''}`)); };
  const ds = [viec(s.cho_duyet, 'Giáo viên chờ duyệt', 'Xem và duyệt yêu cầu', 'gv'), viec(s.gop_y, 'Góp ý chưa xử lý', 'Đọc ý kiến của người dùng', 'gopy')].filter(Boolean);
  return [qtDau('Tổng quan', 'Cập nhật lúc ' + new Date().toLocaleTimeString('vi-VN', { hour: '2-digit', minute: '2-digit' }) + ', tự làm mới mỗi phút.'),
    h('p', { class: 'sec' }, 'Việc cần xử lý'), ds.length ? ds : h('div', { class: 'card muted', id: 'hetViec' }, 'Không có việc nào đang chờ bạn.'),
    nay ? khoiSong() : null,
    h('p', { class: 'sec' }, nay ? 'Tổng cộng' : 'Đang sử dụng'), h('div', { class: 'luoi', id: 'soLieu' }, oSo('Giáo viên', s.giao_vien, `${s.giao_vien_dung} người dùng trong 7 ngày qua`), oSo('Học sinh', s.hoc_sinh, `${s.hoc_sinh_dung} em dùng trong 7 ngày qua`),
      oSo('Nhóm lớp', s.lop, 'của mọi giáo viên'), nay ? null : oSo('Đang họp', s.dang_hop, 'cuộc họp lúc này'), oSo('Đăng ký Pro', s.pro, s.pro_mo ? 'đã mở đăng ký' : 'chưa thu tiền'), s.pro_mo ? oSo('Doanh thu tháng này', s.thu_thang, 'đồng, theo ngày nhận tiền') : null),
    h('p', { class: 'sec' }, 'Dung lượng Supabase'), h('div', { class: 'luoi rong' }, day('Database', s.db_mb, s.han_db), day('Kho file', s.kho_mb, s.han_file)),
    veTram(tram, day),
    h('p', { class: 'sec' }, 'Reset database'), h('div', { class: 'card row', id: 'oReset' }, h('span', { class: 'two grow' }, h('b', {}, 'Xóa đề để lấy lại chỗ trống'), h('small', {}, 'Tài khoản, ảnh đại diện, nhóm lớp và danh sách học sinh giữ nguyên.')),
      h('button', { class: 'btn danger', id: 'nutReset', onclick: act(hopReset) }, 'Reset database'))];
}
// Xóa file của đề đã xóa, 100 file một lần. Đóng trang giữa chừng thì lần sau mở hộp này dọn nốt
async function xoaFileReset(bao) {
  for (let truoc = Infinity; ;) {
    const { con, ds } = await run(sb.rpc('qt_file_xoa')); if (!con) return;
    if (con >= truoc) throw new Error('Đề đã xóa xong, còn ' + con + ' file chưa xóa được. Hãy mở lại hộp Reset để dọn nốt.');
    truoc = con; bao('Đang xóa file, còn ' + con + '…');
    for (const kho of new Set(ds.map(x => x[0]))) await run(sb.storage.from(kho).remove(ds.filter(x => x[0] === kho).map(x => x[1])));
  }
}
async function hopReset() {
  const x = await run(sb.rpc('qt_reset_xem')).catch(e => { if (!thieuHam(e)) throw e; return null; });
  if (!x) return hop('Reset database', nhacSQL('cap-nhat-reset'), h('div', { class: 'foot' }, nutHuy()));
  const n = v => Number(v).toLocaleString('vi-VN'), err = h('p', { class: 'err', role: 'alert' }), bao = h('p', { class: 'muted', role: 'status' });
  const o = (id, chon, ten, phu) => h('label', { class: 'chonxoa' }, h('input', { type: 'checkbox', id, checked: chon }), h('span', { class: 'two' }, h('b', {}, ten), h('small', {}, phu)));
  const kt = o('xoaKT', x.de > 0, `Đề kiểm tra: ${n(x.de)} đề, ${n(x.bai_lam)} bài làm`, 'Gồm câu hỏi, hình, file nghe, câu trả lời và điểm.' + (x.de_chua_xong ? ` Có ${n(x.de_chua_xong)} đề chưa công bố điểm.` : '')),
    bt = o('xoaBT', false, `Bài tập về nhà: ${n(x.bai_tap)} bài, ${n(x.bai_nop)} bài nộp`, 'Gồm file đề, file học sinh nộp, điểm và nhận xét.' + (x.con_han ? ` Có ${n(x.con_han)} bài còn hạn nộp.` : ''));
  const go = h('input', { class: 'field', id: 'goReset', autocomplete: 'off', placeholder: 'RESET', 'aria-label': 'Gõ RESET để xác nhận' }), nut = h('button', { type: 'submit', class: 'btn danger', id: 'xoaHet', disabled: true }, 'Xóa vĩnh viễn');
  const [oKT, oBT] = [kt, bt].map(e => e.querySelector('input')), xet = () => { nut.disabled = go.value.trim().toUpperCase() !== 'RESET' || !(oKT.checked || oBT.checked); };
  oKT.disabled = !x.de; oBT.disabled = !x.bai_tap; go.oninput = oKT.onchange = oBT.onchange = xet;
  const form = h('form', { onsubmit: act(async () => {
    if (go.value.trim().toUpperCase() !== 'RESET') throw new Error('Hãy gõ RESET để xác nhận.');
    const chon = [oKT.checked, oBT.checked]; nut.disabled = go.disabled = oKT.disabled = oBT.disabled = true;
    try {
      bao.textContent = 'Đang xóa…'; const r = await run(sb.rpc('qt_reset', { p_kiem_tra: chon[0], p_bai_tap: chon[1] })); go.value = '';
      await xoaFileReset(t => { bao.textContent = t; }); d.close();
      toast('Đã xóa ' + [chon[0] && n(r.de) + ' đề kiểm tra', chon[1] && n(r.bai_tap) + ' bài tập'].filter(Boolean).join(' và ') + '.');
    } finally { bao.textContent = ''; go.disabled = false; oKT.disabled = !x.de; oBT.disabled = !x.bai_tap; }
    await veMuc();
  }, err) }, h('p', { class: 'muted' }, 'Chọn những gì cần xóa, của mọi giáo viên:'), kt, bt,
    h('p', {}, h('b', {}, 'Giữ nguyên: '), 'tài khoản, ảnh đại diện, nhóm lớp, danh sách học sinh, quyền giáo viên, góp ý và doanh thu.' + (x.de_giu ? ` ${n(x.de_giu)} đề đang làm hoặc đã hẹn giờ mở cũng được giữ.` : '')),
    h('div', { class: 'card don' }, h('b', {}, 'Xóa rồi không lấy lại được'), h('p', {}, 'Giáo viên nào chưa tải bảng điểm về máy sẽ mất điểm. Nên đăng thông báo trước vài ngày ở mục Thông báo.')),
    h('label', { class: 'goxn' }, 'Gõ RESET để xác nhận', go), bao, err,
    h('div', { class: 'foot' }, x.file_sot ? h('button', { type: 'button', class: 'btn', id: 'donNot', onclick: act(async () => { await xoaFileReset(t => { bao.textContent = t; }); d.close(); toast('Đã dọn xong file còn sót.'); await veMuc(); }, err) }, `Dọn nốt ${n(x.file_sot)} file`) : null, nutHuy(), nut));
  const d = hop('Reset database', form);
}

/* ---------- Giáo viên: duyệt, cấp, thu hồi quyền ---------- */
/* ---------- Học sinh ---------- */
const HS_LOC = [['tat', 'Tất cả', 'tong'], ['chua_lop', 'Chưa vào lớp', 'chua_lop'], ['khoa', 'Đang khóa', 'khoa']];
async function qtHocSinh() {
  const ds = h('div', { id: 'dsHocSinh' }), err = h('p', { class: 'err', role: 'alert' }), dem = h('p', { class: 'sec', role: 'status' }), them = h('button', { class: 'btn', id: 'themHS' }, 'Xem thêm');
  const o = h('input', { class: 'field', id: 'timHS', type: 'search', maxlength: 100, placeholder: 'Gõ tên hoặc Gmail, không cần dấu', autocomplete: 'off' });
  const nut = HS_LOC.map(([ma, ten]) => h('button', { type: 'button', 'data-loc': ma, onclick: act(() => { loc = ma; return tai(); }, err) }, ten));
  let loc = 'tat', lan = 0, hen, co = [];
  const dong = x => h('div', { class: 'item', 'data-hs': x.email }, avatar(x.da_vao ? x.ten : x.email, true),
    h('span', { class: 'two' }, h('b', {}, x.ten), x.da_vao ? h('small', {}, x.email) : null,
      h('small', {}, (x.so_lop ? x.so_lop + ' lớp, ' : 'Chưa vào lớp nào, ') + (x.da_vao ? lanCuoi(x.lan_cuoi) : 'chưa đăng nhập lần nào')),
      x.khoa_luc ? h('span', { class: 'dau do' }, 'Đang khóa từ ' + new Date(x.khoa_luc).toLocaleDateString('vi-VN')) : null),
    h('span', { class: 'nutyc' }, x.so_lop ? h('button', { class: 'btn sm', 'data-xemlop': '', onclick: act(() => hopLopHS(x), err) }, 'Xem lớp') : null,
      x.da_vao ? h('button', { class: 'btn sm', 'data-suaten': '', onclick: () => hopTenHS(x, tai) }, 'Sửa tên') : null,
      h('button', { class: 'btn sm' + (x.khoa_luc ? ' primary' : ''), 'data-khoa': '', onclick: act(async () => {
        if (!x.khoa_luc && !confirm(`Khóa tài khoản của ${x.ten}${x.da_vao ? ' (' + x.email + ')' : ''}?\nEm này không đăng nhập, vào lớp hay làm bài được cho tới khi bạn mở khóa. Bài và điểm đã có vẫn giữ nguyên.`)) return;
        await run(sb.rpc('qt_hs_khoa', { p_email: x.email, p_khoa: !x.khoa_luc })); toast((x.khoa_luc ? 'Đã mở khóa cho ' : 'Đã khóa tài khoản của ') + x.ten + '.'); await tai();
      }, err) }, x.khoa_luc ? 'Mở khóa' : 'Khóa')));
  // noi = true: tải thêm 50 em nữa vào cuối danh sách
  async function tai(noi) {
    const so = ++lan, k = await run(sb.rpc('qt_hoc_sinh', { p_tim: o.value, p_loc: loc, p_bo: noi === true ? co.length : 0 })); if (so !== lan) return;        // đã gõ chữ khác trong lúc chờ
    co = noi === true ? co.concat(k.ds.filter(x => !co.some(y => y.email === x.email))) : k.ds;
    nut.forEach((b, i) => { b.setAttribute('aria-pressed', String(b.dataset.loc === loc)); b.textContent = `${HS_LOC[i][1]} (${k[HS_LOC[i][2]].toLocaleString('vi-VN')})`; });
    dem.textContent = o.value.trim() ? `Tìm thấy ${k.hien.toLocaleString('vi-VN')} em` : `${k.hien.toLocaleString('vi-VN')} học sinh`;
    ds.replaceChildren(...(co.length ? co.map(dong) : [h('div', { class: 'empty' }, o.value.trim() ? 'Không có em nào khớp. Thử gõ ngắn hơn hoặc chọn Tất cả.' : loc === 'khoa' ? 'Không có tài khoản nào đang bị khóa.' : loc === 'chua_lop' ? 'Em nào cũng đã vào lớp.' : 'Chưa có học sinh nào.')]));
    them.classList.toggle('hidden', !k.ds.length || co.length >= k.hien);
  }
  them.onclick = act(() => tai(true), err);
  o.oninput = () => { clearTimeout(hen); hen = setTimeout(act(() => tai(), err), 300); };
  await tai();
  return [qtDau('Học sinh', 'Tìm học sinh, sửa tên và khóa tài khoản. Trang này không có bài làm hay điểm.'),
    h('div', { class: 'row timhs' }, h('div', { class: 'grow' }, h('label', { class: 'an', for: 'timHS' }, 'Tìm học sinh'), o), h('div', { class: 'khung', role: 'group', 'aria-label': 'Lọc học sinh' }, nut)), err, dem, ds, them];
}
async function hopLopHS(x) {
  const ds = await run(sb.rpc('qt_hs_lop', { p_email: x.email }));
  hop('Lớp của ' + x.ten, h('div', { id: 'lopHS' }, ds.length ? ds.map(l => h('div', { class: 'item' }, h('span', { class: 'two' }, h('b', {}, l.ten), h('small', {}, 'Giáo viên: ' + (l.giao_vien || 'chưa có tên')), h('small', {}, 'Vào lớp ' + new Date(l.vao_luc).toLocaleDateString('vi-VN'))))) : h('div', { class: 'empty' }, 'Em này không còn ở lớp nào.')),
    h('div', { class: 'foot' }, h('button', { type: 'button', class: 'btn', onclick: e => e.currentTarget.closest('dialog').close() }, 'Đóng')));
}
function hopTenHS(x, xong) {
  const o = h('input', { class: 'field', id: 'tenHS', maxlength: 50, required: true, value: x.ten, autocomplete: 'off' }), err = h('p', { class: 'err', role: 'alert' });
  const d = hop('Sửa tên học sinh', h('form', { onsubmit: act(async () => { const n = await run(sb.rpc('qt_hs_ten', { p_email: x.email, p_ten: o.value })); d.close(); toast('Đã đổi tên thành ' + n + '.'); await xong(); }, err) },
    h('label', { class: 'l', for: 'tenHS' }, 'Họ và tên'), o, h('p', { class: 'muted', style: 'margin-top:10px' }, x.email + '. Giáo viên sẽ thấy tên mới ở mọi lớp của em.'), err,
    h('div', { class: 'foot' }, nutHuy(), h('button', { type: 'submit', class: 'btn primary' }, 'Lưu'))));
}

async function qtGiaoVien() {
  const ds = h('div', { id: 'dsGiaoVien' }), err = h('p', { class: 'err', role: 'alert' }), dem = h('p', { class: 'sec' });
  const o = h('input', { class: 'field', id: 'emailGV', type: 'email', required: true, placeholder: 'giaovien@gmail.com' });
  const ve = async () => {
    await taiHoSo();
    const gv = await run(sb.rpc('qt_giao_vien')).catch(e => { if (!thieuHam(e)) throw e; return run(sb.rpc('ds_giao_vien')); });
    dem.textContent = `Giáo viên đang có quyền (${gv.length})`;
    ds.replaceChildren(...(gv.length ? gv.map(g => { const x = QT.hoSo?.get(g.email); return h('div', { class: 'item', 'data-gv': g.email }, avatar(g.full_name || g.email, true),
      h('span', { class: 'two' }, h('b', {}, g.full_name || g.email), h('small', {}, g.full_name ? g.email : 'Chưa đăng nhập lần nào'),
        g.full_name && 'so_lop' in g ? h('small', {}, `${g.so_lop} lớp, ${g.so_hs} học sinh, ${lanCuoi(g.lan_cuoi)}`) : null,
        QT.hoSo && g.full_name ? dongHoSo(x) || h('small', { class: 'hs' }, 'Chưa điền số điện thoại và môn dạy') : null, x?.xac_minh_luc ? h('span', { class: 'dau' }, 'Đã xem bằng cấp') : null),
      nutBang(x, g.full_name || g.email, true),
      h('button', { class: 'btn sm', onclick: act(async () => {
        if (!confirm(`Thu hồi quyền giáo viên của ${g.full_name || g.email}?\nNgười này không vào được các nhóm đã tạo nữa. Dữ liệu vẫn giữ, cấp lại quyền là dùng tiếp được.`)) return;
        await run(sb.rpc('thu_hoi_giao_vien', { p_email: g.email })); await ve();
      }, err) }, 'Thu hồi quyền')); }) : [h('div', { class: 'empty' }, 'Chưa cấp quyền cho giáo viên nào.')]));
  };
  const cho = h('div', { id: 'dsYeuCau' }), tb = h('div', {});
  const traLoi = (y, dongY) => act(async () => {
    if (!dongY && !confirm(`Từ chối yêu cầu của ${y.full_name} (${y.email})?${y.x?.ho_ten ? '\nSố điện thoại và bằng cấp đã gửi sẽ bị xóa.' : ''}`)) return;
    try { await run(sb.rpc('tra_loi_yeu_cau', { p_email: y.email, p_dong_y: dongY })); }
    finally { await taiYeuCau(); veCho(); await ve(); }
    toast(dongY ? `Đã cấp quyền giáo viên cho ${y.full_name}.` : `Đã từ chối yêu cầu của ${y.full_name}.`);
  }, err);
  const xinBang = y => act(async () => {
    await run(sb.rpc('qt_xin_bang_cap', { p_email: y.email })); await Promise.all([taiYeuCau(), taiHoSo()]); veCho(); toast(`Đã nhắn ${y.full_name} gửi ảnh bằng cấp.`);
  }, err);
  const veCho = () => {
    // đang chờ duyệt trước, rồi tới người đang được chờ gửi thêm bằng cấp
    const ds = st.yc.map(y => ({ ...y, x: QT.hoSo?.get(y.email) })).concat([...(QT.hoSo?.values() || [])].filter(x => x.trang_thai === 'bo_sung').map(x => ({ email: x.email, full_name: x.ho_ten || x.email, requested_at: x.xin_luc, x, thieu: true })));
    cho.replaceChildren(...(ds.length ? ds.map(y => { const du = !QT.hoSo || y.x?.ho_ten; return h('div', { class: 'item yc', 'data-yc': y.email }, avatar(y.full_name, true),
      h('span', { class: 'two' }, h('b', {}, y.full_name), h('small', {}, y.email + (QT.hoSo ? ', Google đã xác minh' : '')), dongHoSo(y.x), h('small', {}, 'Gửi lúc ' + fmt(y.requested_at)),
        !du ? h('small', { class: 'thieu' }, 'Chưa điền thông tin. Người này sẽ thấy form khi mở lại web.') : y.thieu ? h('small', { class: 'thieu' }, 'Đang chờ người này gửi ảnh bằng cấp') : QT.hoSo && !y.x.so_anh ? h('small', { class: 'thieu' }, 'Không gửi kèm bằng cấp') : null),
      h('span', { class: 'nutyc' }, nutBang(y.x, y.full_name), h('button', { class: 'btn sm', 'data-tuchoi': '', onclick: traLoi(y, false) }, 'Từ chối'),
        QT.hoSo && du && !y.thieu && !y.x.so_anh ? h('button', { class: 'btn sm', 'data-xinbang': '', onclick: xinBang(y) }, 'Yêu cầu bằng cấp') : null,
        du ? h('button', { class: 'btn sm primary', onclick: traLoi(y, true) }, 'Duyệt') : null)); }) : [h('div', { class: 'card muted' }, 'Không có yêu cầu nào đang chờ.')]));
  };
  const veTB = () => tb.replaceChildren(...(!('Notification' in window) ? [] : Notification.permission === 'default'
    ? [h('button', { type: 'button', class: 'btn sm', id: 'batTB', onclick: act(async () => { await Notification.requestPermission(); veTB(); }) }, 'Bật thông báo trên máy này')]
    : [h('small', { class: 'muted' }, Notification.permission === 'granted'
      ? 'Máy này sẽ hiện thông báo khi có yêu cầu mới, miễn là trang này đang mở.' : 'Trình duyệt đang chặn thông báo của trang này. Bấm biểu tượng bên trái thanh địa chỉ để cho phép.')]));
  await Promise.all([ve(), taiYeuCau()]);
  st.veCho = () => taiHoSo().then(veCho).catch(e => console.warn('Chưa xem được hồ sơ:', e)); veCho(); veTB();
  return [qtDau('Giáo viên', 'Người được cấp quyền sẽ tạo được nhóm lớp.'), h('p', { class: 'sec' }, 'Yêu cầu chờ duyệt'), cho, tb,
    h('p', { class: 'sec' }, 'Cấp quyền cho người chưa gửi yêu cầu'),
    h('form', { onsubmit: act(async () => {
      const e = o.value.trim(); await run(sb.rpc('cap_giao_vien', { p_email: e })); toast('Đã cấp quyền giáo viên cho ' + e + '.'); o.value = ''; await taiYeuCau(); veCho(); await ve();
    }, err) }, h('div', { class: 'row' }, h('div', { class: 'grow' }, h('label', { class: 'an', for: 'emailGV' }, 'Gmail của giáo viên'), o), h('button', { class: 'btn primary', type: 'submit' }, 'Cấp quyền')), err),
    dem, ds];
}

/* ---------- Góp ý ---------- */
async function qtGopY() {
  const ds = h('div', { id: 'dsGopY' }), err = h('p', { class: 'err', role: 'alert' }), loc = h('div', { class: 'tabs', role: 'tablist' });
  let g = [];
  const tai = async () => {
    g = await run(sb.rpc('qt_gop_y')).catch(e => { if (!thieuHam(e)) throw e; return run(sb.rpc('ds_gop_y')); });
    if (QT.so) { QT.so.gop_y = g.filter(x => !x.xu_ly_luc).length; veSoGopY(); }
  };
  const the = x => h('div', { class: 'card', 'data-gop-y': x.id }, h('p', { class: 'pre' }, x.noi_dung),
    h('div', { class: 'row', style: 'margin-top:12px;flex-wrap:wrap' }, h('small', { class: 'muted grow' }, `${x.vai}: ${x.ten}, ${x.email}, ${fmt(x.luc)}`),
      'xu_ly_luc' in x ? h('button', { class: 'btn sm' + (x.xu_ly_luc ? '' : ' primary'), 'data-xong': '', onclick: act(async () => { await run(sb.rpc('qt_xu_ly_gop_y', { p_id: x.id, p_xong: !x.xu_ly_luc })); await tai(); ve(); }, err) }, x.xu_ly_luc ? 'Chưa xử lý xong' : 'Đã xử lý') : null,
      h('button', { class: 'btn sm', 'data-xoa': '', onclick: act(async () => { if (!confirm('Xóa ý kiến này? Xóa rồi không lấy lại được.')) return; await run(sb.rpc('xoa_gop_y', { p_id: x.id })); await tai(); ve(); }, err) }, 'Xóa')));
  const ve = () => {
    const chia = [g.filter(x => !x.xu_ly_luc), g.filter(x => x.xu_ly_luc)], nay = chia[QT.xong ? 1 : 0];
    loc.replaceChildren(...['Chưa xử lý', 'Đã xử lý'].map((t, i) => h('button', { class: 'tab' + (QT.xong === !!i ? ' sel' : ''), role: 'tab', 'aria-selected': String(QT.xong === !!i), 'data-loc': i, onclick: () => { QT.xong = !!i; ve(); } }, `${t} (${chia[i].length})`)));
    ds.replaceChildren(...(nay.length ? nay.map(the) : [h('div', { class: 'empty' }, QT.xong ? 'Chưa có ý kiến nào được đánh dấu đã xử lý.' : 'Không có ý kiến nào đang chờ.')]));
  };
  await tai(); ve();
  return [qtDau('Góp ý', 'Ý kiến của giáo viên và học sinh. Ý kiến mới vẫn được gửi sang Telegram.'), loc, err, ds];
}

/* ---------- Pro và ủng hộ ---------- */
async function qtPro() {
  const [ds, u] = await Promise.all([run(sb.rpc('ds_pro')), run(sb.rpc('ma_qr'))]), xem = h('div', { class: 'maqr', id: 'xemQR' });
  let qr = qrHopLe(u.qr) ? u.qr : null;
  const err = h('p', { class: 'err', role: 'alert' }), co = 'so_tk' in u;       // false: database chưa có chỗ lưu tài khoản
  const oNH = h('input', { class: 'field', id: 'nganHang', maxlength: 60, value: u.ngan_hang || '', placeholder: 'VD: Vietcombank', autocomplete: 'off' });
  const oTen = h('input', { class: 'field', id: 'tenTK', maxlength: 60, value: u.ten_tk || '', placeholder: 'VD: NGUYEN VAN A', autocomplete: 'off' });
  const oSo = h('input', { class: 'field', id: 'soTK', maxlength: 40, value: u.so_tk || '', placeholder: 'VD: 0123456789', autocomplete: 'off', spellcheck: 'false' });
  const xoa = h('button', { type: 'button', class: 'btn sm', id: 'xoaQR', onclick: () => { qr = null; ve(); } }, 'Xóa mã QR');
  const ve = () => { xem.replaceChildren(qr ? h('img', { src: qr, alt: 'Mã QR ủng hộ nhà phát triển' }) : h('div', { class: 'empty' }, 'Chưa có mã QR. Bấm Chọn ảnh QR để tải lên.')); xoa.classList.toggle('hidden', !qr); };
  const inp = h('input', { type: 'file', id: 'fileQR', accept: 'image/*', class: 'hidden', onchange: act(async () => {
    const f = inp.files[0]; inp.value = ''; if (!f) return;
    qr = await nenQR(f); err.textContent = ''; ve();
  }, err) });
  ve();
  return [qtDau('Pro và ủng hộ', (QT.so && QT.so.pro_mo ? '' : 'Hiện chưa thu tiền. ') + 'Chỉ bạn thấy danh sách đăng ký.'),
    h('p', { class: 'sec', id: 'soPro' }, `Tài khoản đăng ký Pro (${ds.length})`),
    h('div', { id: 'dsPro' }, ds.length ? ds.map(p => h('div', { class: 'item', 'data-pro': p.email }, avatar(p.ten, true),
      h('span', { class: 'two' }, h('b', {}, p.ten), h('small', {}, p.email), h('small', {}, 'Đăng ký lúc ' + fmt(p.luc))))) : h('div', { class: 'card muted' }, 'Chưa có tài khoản nào đăng ký.')),
    h('p', { class: 'sec' }, 'Ủng hộ nhà phát triển'),
    !co ? nhacSQL() : h('form', { class: 'card', id: 'formQR', onsubmit: act(async () => {
      await run(sb.rpc('qt_dat_ung_ho', { p_qr: qr || '', p_ngan_hang: oNH.value, p_ten: oTen.value, p_so: oSo.value })); toast('Đã lưu.');
    }, err) }, h('p', { class: 'muted' }, 'Giáo viên thấy mã QR và tài khoản này, sao chép được số tài khoản. Chỉ bạn đổi được.'), xem,
      h('div', { class: 'row', style: 'justify-content:center' }, h('button', { type: 'button', class: 'btn sm', id: 'chonQR', onclick: () => inp.click() }, 'Chọn ảnh QR'), xoa), inp,
      h('label', { class: 'l', for: 'nganHang' }, 'Ngân hàng'), oNH, h('label', { class: 'l', for: 'tenTK' }, 'Tên tài khoản'), oTen, h('label', { class: 'l', for: 'soTK' }, 'Số tài khoản'), oSo,
      h('small', { class: 'muted' }, 'Trước khi lưu, hãy quét thử mã QR và xem lại số tài khoản.'), err,
      h('div', { class: 'foot' }, h('button', { class: 'btn primary', type: 'submit' }, 'Lưu')))];
}

/* ---------- Doanh thu Pro: chỉ hoạt động khi đã mở đăng ký Pro. Web không nối ngân hàng, bạn tự ghi khoản đã nhận ---------- */
const dong = n => Number(n).toLocaleString('vi-VN') + 'đ', tenThang = t => `Tháng ${Number(t.slice(5))}/${t.slice(0, 4)}`, ngayVN = d => d.split('-').reverse().join('/');
async function qtDoanhThu() {
  const d = await run(sb.rpc('qt_doanh_thu', { p_thang: QT.thang ? QT.thang + '-01' : null })), err = h('p', { class: 'err', role: 'alert' });
  const doiMo = mo => act(async () => {
    if (!confirm(mo ? 'Mở đăng ký Pro và bắt đầu ghi doanh thu?\nWeb không tự thu tiền. Trang giá cho giáo viên chưa có, giáo viên vẫn thấy dòng "Hiện chưa thu tiền".' : 'Đóng đăng ký Pro? Mục Doanh thu sẽ ngừng hoạt động. Các khoản đã ghi vẫn giữ, mở lại là thấy.')) return;
    await run(sb.rpc('qt_mo_pro', { p_mo: mo })); QT.thang = null; await taiSo().catch(e => console.warn('Chưa cập nhật được số liệu:', e)); await veMuc();
  }, err);
  if (!d.mo) return [qtDau('Doanh thu', 'Tiền gói Pro nhận được theo từng tháng.'),
    h('div', { class: 'empty', id: 'thuDong', style: 'margin-top:18px' }, h('span', { class: 'hinh' }, ic('tien')), h('p', {}, h('b', {}, 'Chưa hoạt động')),
      h('p', { style: 'margin:6px 0 16px' }, 'Mục này bắt đầu chạy khi bạn mở đăng ký Pro.' + (d.da_ghi ? ` Đang giữ ${d.da_ghi} khoản đã ghi trước đây.` : '')),
      h('button', { class: 'btn primary', id: 'moPro', onclick: doiMo(true) }, 'Mở đăng ký Pro'), err)];
  const ds = await run(sb.rpc('ds_pro')), nay = new Date(), homNay = [nay.getFullYear(), nay.getMonth() + 1, nay.getDate()].map(x => String(x).padStart(2, '0')).join('-');
  const o = (nhan, n, phu) => h('div', { class: 'card so' }, h('span', { class: 'muted' }, nhan), h('b', {}, n), h('small', { class: 'muted' }, phu));
  // bỏ các tháng trống trước khi bắt đầu thu
  const moTu = new Date(d.mo), tu = `${moTu.getFullYear()}-${String(moTu.getMonth() + 1).padStart(2, '0')}`, dau = d.cac_thang.filter(t => t.tong > 0).map(t => t.thang).concat(tu, d.thang).sort()[0];
  const thang = d.cac_thang.filter(t => t.thang >= dau), max = Math.max(1, ...thang.map(t => t.tong));
  const nguoi = h('select', { class: 'field', id: 'thuAi', required: true }, h('option', { value: '' }, 'Chọn tài khoản'), ds.map(p => h('option', { value: p.email }, `${p.ten} (${p.email})`)));
  const tien = h('input', { class: 'field', id: 'thuTien', inputmode: 'numeric', autocomplete: 'off', required: true, maxlength: 14, placeholder: 'VD: 30.000', oninput: () => { const c = tien.value.replace(/\D/g, ''); tien.value = c ? Number(c).toLocaleString('vi-VN') : ''; } });
  const ngay = h('input', { class: 'field', id: 'thuNgay', type: 'date', required: true, value: homNay, max: homNay });
  return [qtDau('Doanh thu', 'Tính theo ngày bạn nhận tiền. Web không nối với ngân hàng, bạn tự ghi từng khoản.'),
    h('p', { class: 'sec', id: 'thuThang' }, tenThang(d.thang)),
    h('div', { class: 'luoi tien', id: 'thuSo' }, o('Doanh thu', dong(d.tong), `${d.khoan.length} khoản đã nhận`), o('Tài khoản đã trả', d.nguoi, 'trong tháng'), o('So với tháng trước', (d.tong > d.truoc ? '+' : d.tong < d.truoc ? '−' : '') + dong(Math.abs(d.tong - d.truoc)), 'tháng trước ' + dong(d.truoc))),
    h('p', { class: 'sec' }, 'Các tháng'),
    h('div', { class: 'card cacthang' }, thang.map(t => h('button', { type: 'button', 'data-thang': t.thang, 'aria-pressed': String(t.thang === d.thang), onclick: act(() => { QT.thang = t.thang; return veMuc(); }, err) },
      h('span', {}, tenThang(t.thang)), h('span', { class: 'thanh' }, h('i', { style: `width:${t.tong ? Math.max(1, t.tong / max * 100) : 0}%` })), h('b', {}, dong(t.tong))))),
    h('p', { class: 'sec' }, 'Ghi khoản đã nhận'),
    ds.length ? h('form', { class: 'card', id: 'formThu', onsubmit: act(async () => {
      const n = Number(tien.value.replace(/\D/g, '')); if (!nguoi.value) throw new Error('Hãy chọn tài khoản đã trả tiền.'); if (!(n >= 1000)) throw new Error('Số tiền cần từ 1.000đ.');
      await run(sb.rpc('qt_ghi_thu', { p_email: nguoi.value, p_so_tien: n, p_ngay: ngay.value })); toast('Đã ghi ' + dong(n) + '.'); QT.thang = ngay.value.slice(0, 7); await veMuc();
    }, err) }, h('label', { class: 'l', for: 'thuAi', style: 'margin-top:0' }, 'Tài khoản Pro'), nguoi, h('label', { class: 'l', for: 'thuTien' }, 'Số tiền (đồng)'), tien, h('label', { class: 'l', for: 'thuNgay' }, 'Ngày nhận'), ngay,
      h('div', { class: 'foot' }, h('button', { class: 'btn primary', type: 'submit' }, 'Ghi đã nhận'))) : h('div', { class: 'card muted' }, 'Chưa có tài khoản nào đăng ký Pro.'), err,
    h('p', { class: 'sec' }, 'Đã nhận trong ' + tenThang(d.thang).toLowerCase()),
    h('div', { id: 'dsThu' }, d.khoan.length ? d.khoan.map(k => h('div', { class: 'item', 'data-thu': k.id }, avatar(k.ten, true), h('span', { class: 'two' }, h('b', {}, k.ten), h('small', {}, k.email), h('small', {}, 'Ngày ' + ngayVN(k.ngay))), h('b', {}, dong(k.so_tien)),
      h('button', { class: 'btn sm', 'data-xoathu': '', onclick: act(async () => { if (!confirm(`Xóa khoản ${dong(k.so_tien)} của ${k.ten}? Xóa rồi không lấy lại được.`)) return; await run(sb.rpc('qt_xoa_thu', { p_id: k.id })); toast('Đã xóa khoản này.'); await veMuc(); }, err) }, 'Xóa'))) : h('div', { class: 'card muted' }, 'Chưa ghi khoản nào.')),
    h('div', { class: 'row', style: 'margin-top:22px' }, h('button', { class: 'btn sm', id: 'dongPro', onclick: doiMo(false) }, 'Đóng đăng ký Pro'))];
}

/* ---------- Thông báo cho giáo viên ---------- */
async function qtThongBao() {
  const t = await run(sb.rpc('thong_bao')), err = h('p', { class: 'err', role: 'alert' });
  const o = h('textarea', { class: 'field', id: 'chuTB', rows: 4, maxlength: 500, required: true, placeholder: 'VD: Tối nay web bảo trì từ 22 giờ đến 23 giờ.' });
  const han = h('select', { class: 'field', id: 'hanTB' }, [['24', '1 ngày'], ['72', '3 ngày'], ['168', '7 ngày'], ['', 'Tới khi bạn gỡ']].map(([v, c]) => h('option', { value: v }, c)));
  return [qtDau('Thông báo', 'Mọi giáo viên thấy tin này ở đầu trang. Học sinh không thấy.'),
    h('p', { class: 'sec' }, 'Đang hiện'),
    t ? h('div', { class: 'card', id: 'tbHienTai' }, h('p', { class: 'pre' }, t.noi_dung), h('div', { class: 'row', style: 'margin-top:12px' },
      h('small', { class: 'muted grow' }, `Gửi lúc ${fmt(t.luc)}. ` + (t.het_luc ? `Tự ẩn lúc ${fmt(t.het_luc)}.` : 'Hiện tới khi bạn gỡ.')),
      h('button', { class: 'btn sm', id: 'goTB', onclick: act(async () => { if (!confirm('Gỡ thông báo này?')) return; await run(sb.rpc('qt_dat_thong_bao', { p_noi_dung: '', p_gio: null })); toast('Đã gỡ thông báo.'); await veMuc(); }, err) }, 'Gỡ thông báo')))
      : h('div', { class: 'card muted' }, 'Không có thông báo nào.'),
    h('p', { class: 'sec' }, t ? 'Gửi tin mới thay tin đang hiện' : 'Gửi thông báo'),
    h('form', { class: 'card', id: 'formTB', onsubmit: act(async () => {
      const chu = o.value.trim(); if (!chu) throw new Error('Nhập nội dung thông báo.');
      await run(sb.rpc('qt_dat_thong_bao', { p_noi_dung: chu, p_gio: han.value ? Number(han.value) : null })); toast('Đã gửi thông báo cho giáo viên.'); await veMuc();
    }, err) }, h('label', { class: 'l', for: 'chuTB', style: 'margin-top:0' }, 'Nội dung'), o, h('label', { class: 'l', for: 'hanTB' }, 'Hiện trong'), han, err,
      h('div', { class: 'foot' }, h('button', { class: 'btn primary', type: 'submit' }, 'Gửi cho giáo viên')))];
}
