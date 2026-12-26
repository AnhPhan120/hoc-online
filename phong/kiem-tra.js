'use strict';
/* =========================================================
   KIỂM TRA TRONG PHÒNG HỌP (nạp sau app.js, dùng chung $, H, S, FX, toast, sendTo, broadcast... của app.js)
   - Đề, giờ làm bài, câu trả lời: lưu thẳng ở Supabase, giờ tính theo đồng hồ máy chủ. Đáp án đúng không bao giờ gửi cho học sinh.
   - Mở đề, tiến độ, cảnh báo: đi qua kênh dữ liệu của phòng họp, chỉ giữa máy học sinh và máy giáo viên.
   - Giám sát chạy ngay trên máy học sinh bằng mô hình có sẵn, không gửi hay lưu hình. Cảnh báo chỉ hiện cho giáo viên
     và chỉ là dấu hiệu cần xem lại, không tự kết luận gian lận.
   ========================================================= */
const KT = (() => {
  function h(tag, props, ...kids) {
    const el = document.createElement(tag);
    for (const [k, v] of Object.entries(props || {})) {
      if (v == null || v === false) continue;
      if (k === 'class') el.className = v;
      else if (k.startsWith('on')) el[k] = v;
      else if (k === 'value') el.value = v;
      else el.setAttribute(k, v === true ? '' : v);
    }
    for (const c of kids.flat(Infinity)) if (c != null && c !== false) el.append(c);
    return el;
  }
  const ic = ten => { const s = document.createElement('span'); s.innerHTML = icon(ten); return s.firstChild; };
  const run = async p => { const { data, error } = await p; if (error) throw error; return data; };
  const so = g => String(Math.round(Number(g) * 100) / 100).replace('.', ',');
  const gio = t => new Date(t).toLocaleTimeString('vi-VN', { hour: '2-digit', minute: '2-digit' });
  const demNguoc = ms => { const s = Math.max(0, Math.ceil(ms / 1000)); return String(Math.floor(s / 60)).padStart(2, '0') + ':' + String(s % 60).padStart(2, '0'); };
  const cho = ms => new Promise(r => setTimeout(r, ms));
  const matMang = e => /Failed to fetch|NetworkError|Load failed/i.test(String((e && e.message) || e));
  const loi = e => matMang(e) ? 'Không kết nối được. Kiểm tra Internet rồi thử lại.' : String((e && e.message) || e);
  // Khóa nút trong lúc chạy, có lỗi thì báo
  const bam = fn => async ev => { const b = ev.currentTarget; if (b.disabled) return; b.disabled = true; try { await fn(); } catch (e) { console.warn(e); toast(loi(e), 6000); } finally { b.disabled = false; } };
  function hoi(tieuDe, noiDung, nut, lam) {
    const dong = () => m.remove();
    const m = h('div', { class: 'modal', role: 'dialog', 'aria-modal': 'true', 'aria-label': tieuDe, onkeydown: e => e.key === 'Escape' && dong() }, h('div', { class: 'card modal-card' }, h('h2', {}, tieuDe), h('p', { class: 'sub kt-hoi' }, noiDung),
      h('div', { class: 'modal-actions' }, h('button', { class: 'btn', onclick: dong }, 'Quay lại'), h('button', { class: 'btn primary', id: 'ktDongY', onclick: bam(async () => { await lam(); dong(); }) }, nut))));
    document.body.append(m); m.querySelector('#ktDongY').focus();
  }
  function veGio(ms) {
    const o = $(state.role === 'host' ? 'hKtGio' : 'sKtGio');
    o.classList.toggle('hidden', ms == null); if (ms == null) return;
    o.querySelector('b').textContent = demNguoc(ms); o.classList.toggle('gap', ms < 60000);
  }

  /* =========================================================
     GIÁO VIÊN
     ========================================================= */
  const G = { sb: null, lop: null, de: [], chay: null, xong: null, bang: [], canh: [], daBaoToc: new Set(), nguoi: new Map(), nhip: null, bangLuc: 0, dangThu: null, stt: 0, ma: null, coMa: null, tu: 0, coHen: null, henLuc: 0, dangHen: false, boHen: new Set(), nhacHen: new Set() };
  const dangChay = () => !!G.chay;
  const conLai = () => G.chay.het - (Date.now() + G.chay.lech);
  const rpc = (ten, p) => run(G.sb.rpc(ten, p));

  async function hostSan() {
    if (typeof LopHop === 'undefined' || !LopHop.sb) return;
    G.sb = LopHop.sb; G.lop = LopHop.lop;
    try { await taiDe(); } catch (e) { return console.warn('Chưa dùng được phần kiểm tra:', e); }        // database chưa có phần kiểm tra → ẩn nút
    $('hKt').classList.remove('hidden'); $('tabKt').classList.remove('hidden');
    const dang = G.de.find(e => e.started_at && !e.closed_at && new Date(e.ends_at) > Date.now() - 5000);   // lỡ thoát phòng giữa giờ → mở lại là theo dõi tiếp
    if (dang) { const g = await rpc('kt_them_gio', { p_exam: dang.id, p_phut: 0 }).catch(() => null); batDauTheoDoi(dang, g || { het_luc: dang.ends_at, bay_gio: new Date() }).catch(e => console.warn(e)); moTab(); }
    else if (new URLSearchParams(location.search).has('kt')) moTab();
    G.tu = Date.now(); setInterval(() => nhipHen().catch(e => console.warn(e)), 1000); vePane();
  }
  /* Đề hẹn giờ: tới giờ mà phòng đang mở thì tự bắt đầu. Mở phòng sau giờ hẹn thì giáo viên tự bấm, vì lúc đó chưa có em nào trong phòng */
  async function docHen() {                                               // giờ hẹn có thể vừa sửa ở tab khác
    G.henLuc = Date.now(); const ds = await run(G.sb.from('exams').select('id,mo_luc').eq('class_id', G.lop).is('started_at', null)), gon = x => x.map(e => e.id + (e.mo_luc ? +new Date(e.mo_luc) : '')).sort().join();
    if (gon(ds) !== gon(G.de.filter(e => !e.started_at))) { await taiDe(); vePane(); }
  }
  async function nhipHen() {
    if (!G.coHen || G.dangHen) return;
    G.dangHen = true;
    try {
      if (!G.chay && Date.now() - G.henLuc > 20000) await docHen();
      vePane();
      const nay = Date.now(), khoa = e => e.id + e.mo_luc, cho1 = G.de.filter(e => !e.started_at && e.mo_luc && !G.boHen.has(khoa(e)) && +new Date(e.mo_luc) > G.tu);
      for (const e of cho1) { const con = new Date(e.mo_luc) - nay; if (con > 0 && con <= 300000 && !G.nhacHen.has(khoa(e))) { G.nhacHen.add(khoa(e)); toast(`${e.title}: đề tự mở lúc ${gio(e.mo_luc)}.`, 6000); } }
      const e = cho1.find(e => new Date(e.mo_luc) <= nay); if (!e) return;
      if (G.chay || G.dangThu) { G.boHen.add(khoa(e)); return toast(`Đã tới giờ mở ${e.title}, nhưng lớp đang làm bài khác. Thu bài xong bạn bấm Bắt đầu.`, 10000); }
      const cu = khoa(e); await docHen(); const x = G.de.find(x => khoa(x) === cu && !x.started_at); if (!x) return;      // giờ vừa đổi, hoặc đề vừa xóa
      try { await batDauTheoDoi(x, await rpc('kt_bat_dau', { p_exam: x.id })); moTab(); toast(`Tới giờ hẹn, đã mở đề ${x.title}.`, 6000); }
      catch (err) { if (!matMang(err)) { G.boHen.add(cu); toast(`Chưa tự mở được đề ${x.title}: ${loi(err)}`, 10000); } }       // mất mạng thì giây sau thử lại
    } finally { G.dangHen = false; }
  }
  /* Mã mở đề: máy chủ tạo, đổi mỗi 2 phút. Chỉ hiện ở máy giáo viên */
  async function layMa() {
    if (G.coMa === false || G.dangLayMa || !G.chay) return;
    const e = G.chay; G.dangLayMa = true;
    try { const k = await rpc('kt_ma', { p_exam: e.id }); if (G.chay === e) { G.ma = { chu: k.ma, het: Date.now() + k.con * 1000 }; G.coMa = true; } }
    catch (err) { if (err.code === 'PGRST202') G.coMa = false; else { console.warn('Chưa lấy được mã:', err); G.ma = { chu: G.ma ? G.ma.chu : '', het: Date.now() + 3000 }; } }
    finally { G.dangLayMa = false; }
    veMa();
  }
  const veMa = () => { const o = $('ktMa'); if (!o || !G.ma) return; o.textContent = G.ma.chu.replace(/(\d{3})(\d{3})/, '$1 $2') || '…'; const s = Math.max(0, Math.ceil((G.ma.het - Date.now()) / 1000)); $('ktMaCon').textContent = `Đổi mã sau ${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`; };
  async function taiDe() {
    const doc = cot => run(G.sb.from('exams').select('id,title,minutes,monitor,questions,started_at,ends_at,closed_at' + cot).eq('class_id', G.lop).order('created_at', { ascending: false }));
    if (G.coHen !== false) try { G.de = await doc(',mo_luc'); G.coHen = true; return; } catch (e) { if (e.code !== '42703' && !/mo_luc/.test(e.message || '')) throw e; G.coHen = false; }      // database chưa có phần hẹn giờ
    G.de = await doc('');
  }
  function moTab() { if (chatPanelHidden()) $('hChatToggle').click(); setSideTab('kt'); }
  function mayMoi() { taiDe().then(vePane).catch(e => console.warn(e)); }                                  // vừa soạn đề ở tab khác thì thấy ngay

  async function batDauTheoDoi(e, g) {
    G.chay = { id: e.id, ten: e.title, phut: e.minutes, gs: e.monitor, cau: e.questions, het: new Date(g.het_luc).getTime(), lech: new Date(g.bay_gio).getTime() - Date.now() };
    G.xong = null; G.canh = []; G.nguoi.clear(); G.bang = []; G.daBaoToc.clear();
    G.ma = null; const chay = G.chay; await layMa(); if (G.chay !== chay) return;
    broadcast(tinMo()); broadcast({ type: 'mute' });
    $('hChatInput').placeholder = 'Nhắn cho cả lớp, ai cũng thấy…';
    clearInterval(G.nhip); G.nhip = setInterval(nhip, 500); G.bangLuc = 0; nhip(); vePane(); for (const p of H.participants.values()) renderTile(p);
  }
  const tinMo = () => ({ type: 'kt', v: 'mo', id: G.chay.id, lop: G.lop, ten: G.chay.ten, so: G.chay.cau.length, gs: G.chay.gs, ma: !!G.coMa, con: conLai() });
  const henChu = e => { const t = new Date(e.mo_luc), so2 = n => String(n).padStart(2, '0'); return `${so2(t.getHours())}:${so2(t.getMinutes())} ${so2(t.getDate())}/${so2(t.getMonth() + 1)}`; };
  const henTT = e => !e.mo_luc ? '' : new Date(e.mo_luc) <= Date.now() ? `Đã qua giờ hẹn ${henChu(e)}, bấm Bắt đầu để mở.` : `Tự mở lúc ${henChu(e)}`;
  function hoiBatDau(e) {
    const n = H.participants.size;
    hoi('Bắt đầu kiểm tra', (e.mo_luc && new Date(e.mo_luc) > Date.now() ? `Đề này hẹn mở lúc ${henChu(e)}, bấm Bắt đầu là mở luôn bây giờ. ` : '') + `${e.title}: ${e.questions.length} câu, ${e.minutes} phút. Đề hiện ngay trên màn hình của ${n} học sinh đang trong phòng. Em vào sau vẫn làm được nhưng hết giờ cùng cả lớp.`, 'Bắt đầu tính giờ', async () => {
      await batDauTheoDoi(e, await rpc('kt_bat_dau', { p_exam: e.id }));
    });
  }
  function nhip() {
    if (!G.chay) return;
    const con = conLai(); veGio(con);
    const o = $('ktConLai'); if (o) o.textContent = demNguoc(con);
    if (G.coMa !== false && (!G.ma || Date.now() >= G.ma.het)) layMa(); veMa();
    for (const o of document.querySelectorAll('.kt-dadi')) { const c = G.canh.find(c => c.stt === Number(o.dataset.stt)); if (c && c.dang) o.textContent = 'Đã rời ' + daDi(c); }
    if (con < -6000) return thuBai(true);
    if (Date.now() - G.bangLuc > 8000) { G.bangLuc = Date.now(); taiBang(); }
    if (G.chay.gs) for (const [id, x] of G.nguoi) {                         // máy học sinh im lặng quá lâu = giám sát đã dừng
      if (x.nop || !x.song || !H.participants.has(id) || Date.now() - x.song < 35000) continue;
      x.song = 0; if (!conNoiKhac(id)) them(id, 'mat');
    }
  }
  async function taiBang() {
    const e = G.chay; if (!e) return;
    try {
      const bang = await rpc('kt_bang', { p_exam: e.id }); if (G.chay !== e) return;
      G.bang = bang;
      for (const x of G.nguoi.values()) { const d = cua(x.ticket); if (d) { x.n = d.answered; x.nop = !!d.submitted_at; } }
      if (e.gs) for (const [ai, ds] of tocDoLamBai(e.cau, bang.filter(x => x.started_at))) for (const n of ds) {
        const khoa = ai + n.loai + n.cau.join(); if (G.daBaoToc.has(khoa)) continue; G.daBaoToc.add(khoa);
        G.canh = G.canh.filter(c => !(c.ai === ai && c.loai === n.loai)); baoCanh({ ai, loai: n.loai, toc: n.chu });
      }
      vePane(); veTatCaO();
    } catch (err) { console.warn('Chưa tải được tiến độ:', err); }
  }
  const cua = ticket => G.bang.find(x => x.ticket === ticket);

  /* ----- Cảnh báo: máy học sinh chỉ gửi mã, chữ hiển thị do máy giáo viên viết ----- */
  const daDi = c => phutGiay(Math.max(0, Math.round((Date.now() - c.di) / 1000)));
  const VIEC = {
    tab: c => c.dang ? 'Vừa rời tab làm bài, chưa quay lại' : `Rời tab làm bài ${c.lan > 1 ? c.lan + ' lần, tổng ' : ''}${phutGiay(c.giay)}`,
    cuaso: c => c.dang ? 'Vừa bấm sang cửa sổ khác, chưa quay lại' : `Bấm sang cửa sổ khác ${c.lan > 1 ? c.lan + ' lần, tổng ' : ''}${phutGiay(c.giay)}`,
    khong: () => 'Không thấy ai trước camera', nhieu: () => 'Có nhiều người trước camera', quay: () => 'Quay mặt đi lâu',
    cui: () => 'Hay nhìn xuống, có thể đang dùng điện thoại hoặc tài liệu', dt: () => 'Có thể đang cầm điện thoại',
    dan: c => `Dán một đoạn ${c.giay} ký tự vào bài tự luận`, tatcam: () => 'Tắt camera', roi: () => 'Rời phòng họp khi đang làm bài',
    mat: () => 'Mất tín hiệu giám sát', loi: () => 'Máy của em không chạy được giám sát camera', loidt: () => 'Máy của em không chạy được phần nhận ra điện thoại',
    nhanh: c => c.toc, don: c => c.toc,
  };
  const chuCanh = c => VIEC[c.loai](c) + (c.lan > 1 && (c.dang || !['tab', 'cuaso'].includes(c.loai)) ? ` (${c.lan} lần)` : '');
  const chuGhi = c => chuCanh(c) + (c.dang ? `, đã rời ${daDi(c)}` : '');      // lưu lại khi em còn chưa quay về
  function baoCanh(m) {
    let c = G.canh.find(x => x.ai === m.ai && x.loai === m.loai);
    if (c) { c.lan++; c.luc = Date.now(); c.dang = !!m.dang; G.canh = [c, ...G.canh.filter(x => x !== c)]; }      // vừa xảy ra thì lên đầu
    else G.canh.unshift(c = { stt: ++G.stt, lan: 1, luc: Date.now(), giay: 0, ...m });
    if (m.giay) c.giay = m.giay;
    if (m.dang) c.di = Date.now();
    if (m.dang || $('ktPane').classList.contains('hidden') || chatPanelHidden()) toast(`${tenCua(c.ai)}: ${chuCanh(c)}`, 5000);
    keu('canh'); vePane(); veTatCaO(); return c;
  }
  const tenCua = ai => { const d = G.bang.find(x => x.student_id === ai); if (d) return d.full_name; for (const x of G.nguoi.values()) if (x.ticket === ai) return x.ten; return 'Học sinh'; };
  // Khóa của học sinh: mã tài khoản khi đã biết, chưa biết thì tạm dùng mã phiếu
  const aiCua = id => { const x = G.nguoi.get(id); if (!x) return null; const d = cua(x.ticket); return d ? d.student_id : x.ticket; };
  function them(id, loai, kem) { const ai = aiCua(id); if (ai && G.chay && G.chay.gs && !G.nguoi.get(id).nop) baoCanh({ ai, loai, ...kem }); }

  function hostNhan(p, d) {
    if (!G.chay) return;
    const x = G.nguoi.get(p.id), n = Math.max(0, Math.min(99999, Math.round(Number(d.n)) || 0));
    if (d.v === 'toi') {
      if (typeof d.ticket !== 'string') return;                                          // vào lại khi kết nối cũ còn treo: nhận cả hai, cảnh báo ghi chung cho một em
      G.nguoi.set(p.id, { ticket: d.ticket, ten: p.name, n: 0, nop: false, song: Date.now() + 60000 }); G.bangLuc = 0; veO(p); return;
    }
    if (!x) return;
    if (d.k === 'loi') x.song = 0;                                                       // máy không chạy được giám sát: đã báo riêng
    if (d.v === 'song') x.song = Date.now();
    else if (d.v === 'tien') { x.n = Math.min(n, G.chay.cau.length); veO(p); }
    else if (d.v === 'nop') { x.nop = true; G.bangLuc = 0; veO(p); vePane(); }
    else if (d.v === 'roi') them(p.id, d.k === 'cuaso' ? 'cuaso' : 'tab', { dang: true });
    else if (d.v === 've') { const c = G.canh.find(c => c.ai === aiCua(p.id) && c.dang); if (c) { c.dang = false; c.giay += Math.max(1, n); vePane(); } }
    else if (d.v === 'bao' && ['khong', 'nhieu', 'quay', 'cui', 'dt', 'dan', 'loi', 'loidt'].includes(d.k)) them(p.id, d.k, d.k === 'dan' ? { giay: n } : {});
  }
  function hostNguoiMoi(p) { if (G.chay) sendTo(p, tinMo()); }
  function hostCam(p) { const x = G.nguoi.get(p.id); if (x && x.cam !== false && !p.cam) them(p.id, 'tatcam'); if (x) x.cam = p.cam; }
  const conNoiKhac = id => { const x = G.nguoi.get(id); return !!x && [...G.nguoi].some(([k, y]) => k !== id && y.ticket === x.ticket && H.participants.has(k)); };      // em đó đang có mặt bằng kết nối khác
  function hostRoi(p) { if (G.nguoi.has(p.id)) { if (!conNoiKhac(p.id)) them(p.id, 'roi'); G.nguoi.delete(p.id); } }

  function veO(p) {
    if (!p.tile) return;
    const x = G.chay && G.nguoi.get(p.id), nghi = !!x && G.canh.some(c => c.ai === aiCua(p.id));
    let t = p.tile.querySelector('.kt-tt'), b = p.tile.querySelector('.kt-cb');
    if (!t) { t = h('span', { class: 'kt-tt' }); b = h('span', { class: 'kt-cb' }, 'Cần xem lại'); p.tile.append(t, b); }
    t.classList.toggle('hidden', !G.chay); b.classList.toggle('hidden', !nghi); p.tile.classList.toggle('nghi', nghi);
    t.classList.toggle('nop', !!x && x.nop); if (G.chay) t.textContent = !x ? 'Chưa làm' : x.nop ? 'Đã nộp' : `${x.n}/${G.chay.cau.length} câu`;
  }
  const veTatCaO = () => { for (const p of H.participants.values()) veO(p); };

  function xuLy(c, ghi) {
    return bam(async () => {
      if (ghi) await rpc('kt_ghi_nhan', { p_exam: G.chay.id, p_student: idThat(c), p_viec: chuGhi(c), p_da_xem: true });
      G.canh = G.canh.filter(x => x !== c); vePane(); veTatCaO();
      if (ghi) toast('Đã ghi nhận, xem lại được khi chấm bài.');
    });
  }
  const idThat = c => { const d = G.bang.find(x => x.student_id === c.ai || x.ticket === c.ai); if (!d) throw new Error('Chưa tải xong danh sách, thử lại sau vài giây.'); return d.student_id; };
  let khoaPane = '';
  function vePane() {
    if (state.role !== 'host' || !G.sb) return;
    for (const c of G.canh) { const d = cua(c.ai); if (d) c.ai = d.student_id; }
    const nCanh = G.chay ? G.canh.length : 0;
    for (const id of ['ktSo', 'hKtSo']) { $(id).textContent = nCanh; $(id).classList.toggle('hidden', !nCanh); }
    const lam = G.bang.filter(x => x.started_at), nop = lam.filter(x => x.submitted_at).length, tong = Math.max(G.bang.length, 1), chua = G.de.filter(e => !e.started_at);
    const khoa = JSON.stringify([G.chay && G.chay.id, G.xong, !!G.dangThu, G.canh.map(c => [c.stt, chuCanh(c), c.luc, tenCua(c.ai)]), lam.length, nop, tong, chua.map(e => [e.id, e.title, e.minutes, e.questions.length, henTT(e)]), G.coMa, !!G.ma]);
    if (khoa === khoaPane) return; khoaPane = khoa;
    const soan = h('a', { class: 'btn sm', href: `../#${G.lop}/kt`, target: '_blank' }, 'Soạn đề, sửa giờ ở tab mới');
    $('ktPane').replaceChildren(...(G.chay ? [
      h('p', { class: 'kt-mo' }, G.chay.ten), h('div', { class: 'kt-dem', id: 'ktConLai', role: 'timer' }, demNguoc(conLai())),
      G.coMa && h('div', { class: 'kt-ma' }, h('span', { class: 'kt-mo' }, 'Mã mở đề, chỉ bạn thấy'), h('b', { id: 'ktMa' }, '…'), h('span', { class: 'kt-mo', id: 'ktMaCon' }, '')),
      h('p', { id: 'ktDaNop' }, `Đã nộp ${nop}/${tong} em` + (lam.length < G.bang.length ? `, ${G.bang.length - lam.length} em chưa vào làm` : '')), h('div', { class: 'kt-thanh' }, h('i', { style: `width:${nop / tong * 100}%` })),
      h('div', { class: 'kt-row' }, h('button', { class: 'btn sm', id: 'ktThem5', onclick: bam(async () => {
        const g = await rpc('kt_them_gio', { p_exam: G.chay.id, p_phut: 5 }); G.chay.het = new Date(g.het_luc).getTime(); G.chay.lech = new Date(g.bay_gio).getTime() - Date.now();
        broadcast({ type: 'kt', v: 'gio', con: conLai(), them: 5 }); nhip(); toast('Đã thêm 5 phút cho cả lớp.');
      }) }, '+ 5 phút'), h('button', { class: 'btn sm off', id: 'ktThu', disabled: !!G.dangThu, onclick: () => hoi('Thu bài ngay?', `${lam.length - nop} em đang làm. Bài đang làm sẽ được nộp luôn.`, 'Thu bài', () => thuBai()) }, G.dangThu ? 'Đang thu bài…' : 'Thu bài ngay')),
      G.chay.gs ? h('h3', {}, 'Cần xem lại') : h('p', { class: 'kt-mo' }, 'Bài này không bật giám sát.'),
      ...(G.chay.gs ? G.canh.length ? G.canh.map(c => h('div', { class: 'kt-canh', 'data-loai': c.loai }, h('b', {}, tenCua(c.ai)), h('p', {}, chuCanh(c) + ', lúc ' + gio(c.luc), c.dang && h('b', { class: 'kt-dadi', 'data-stt': c.stt }, 'Đã rời ' + daDi(c))),
        h('div', { class: 'kt-row' }, c.toc ? h('button', { class: 'btn sm', onclick: xuLy(c, false) }, 'Đã xem') : [h('button', { class: 'btn sm', onclick: xuLy(c, false) }, 'Bỏ qua'), h('button', { class: 'btn sm', onclick: xuLy(c, true) }, 'Ghi nhận')])))
        : [h('p', { class: 'kt-mo' }, 'Chưa có cảnh báo nào.')] : []),
    ] : [
      G.xong && h('div', { class: 'kt-the', id: 'ktXong' }, h('b', {}, 'Đã thu bài: ' + G.xong.ten), h('p', { class: 'kt-mo' }, 'Trắc nghiệm đã chấm xong. Bạn có thể họp tiếp, rồi chấm tự luận và công bố điểm ở tab Kiểm tra của lớp.'),
        h('a', { class: 'btn sm', href: `../#${G.lop}/kt/${G.xong.id}`, target: '_blank' }, 'Chấm bài ở tab mới')),
      h('h3', {}, 'Đề chưa mở'), ...(chua.length ? chua.map(e => h('div', { class: 'kt-the', 'data-de': e.id }, h('b', {}, e.title), h('p', { class: 'kt-mo' }, `${e.questions.length} câu, ${e.minutes} phút` + (e.monitor ? ', có giám sát' : '')), e.mo_luc && h('p', { class: 'kt-hen' }, henTT(e)),
        h('button', { class: 'btn primary sm', onclick: () => hoiBatDau(e) }, 'Bắt đầu'))) : [h('p', { class: 'kt-mo' }, 'Chưa có đề nào sẵn sàng.')]), soan]).filter(Boolean));
  }
  function thuBai(hetGio) {
    if (!G.chay || G.dangThu) return G.dangThu;
    return (G.dangThu = (async () => {
      const e = G.chay; vePane();
      if (!hetGio) { broadcast({ type: 'kt', v: 'sapthu' }); await cho(2000); }           // để máy học sinh lưu nốt chữ đang gõ
      await rpc('kt_thu_bai', { p_exam: e.id });
      broadcast({ type: 'kt', v: 'thu' });
      const con = G.canh.filter(c => !c.toc); G.canh = [];
      G.bang = await rpc('kt_bang', { p_exam: e.id }).catch(() => G.bang);
      for (const c of con.reverse()) await Promise.resolve().then(() => rpc('kt_ghi_nhan', { p_exam: e.id, p_student: idThat(c), p_viec: chuGhi(c), p_da_xem: false })).catch(x => console.warn(x));
      clearInterval(G.nhip); G.chay = null; G.xong = { id: e.id, ten: e.ten }; veGio(null); for (const p of H.participants.values()) renderTile(p);
      $('hChatInput').placeholder = 'Nhắn cho cả lớp…'; toast('Đã thu bài.');
      await taiDe().catch(() => {});
    })().catch(err => { console.warn(err); toast('Chưa thu được bài: ' + loi(err), 6000); throw err; }).finally(() => { G.dangThu = null; vePane(); }));
  }

  /* =========================================================
     HỌC SINH
     ========================================================= */
  const T = { mo: null, sb: null, dang: false, xong: false, cau: [], o: 0, dau: new Set(), xem: {}, cho: new Map(), het: 0, lech: 0, ketNoiMat: '', nhip: null, hoiLuc: 0, nhac: 0, dangLuu: null, gsBat: false, di: null };
  const gui = m => { try { if (S.conn && S.conn.open) { S.conn.send({ type: 'kt', ...m }); return true; } } catch (e) {} return false; };
  const conT = () => T.het - (Date.now() + T.lech);
  const co = c => c.tra_loi != null && c.tra_loi !== '';
  const daLam = () => T.cau.filter(co).length;

  function hienKhung(on) {
    $('ktLam').classList.toggle('hidden', !on); $('stuStage').classList.toggle('hidden', on); $('sFull').classList.toggle('hidden', on);
    if (on) $('sSide').prepend($('selfBox')); else $('stuStage').append($('selfBox'));
    $('selfBox').classList.toggle('kt-minh', on); $('selfView').play().catch(() => {}); if (!on) $('remoteVideo').play().catch(() => {});
    if (on && document.fullscreenElement) document.exitFullscreen().catch(() => {});
  }
  // Đang kiểm tra mà camera tắt: tự bật lại, không được thì che đề tới khi bật được. Đồng hồ vẫn chạy, chữ đã gõ còn nguyên.
  // Chờ 1,5 giây mới che, để camera chập chờn một nhịp không làm mất đề
  function khoaCam() {
    const tot = camIsOk(), khung = $('ktLam'), can = !!T.mo && !T.xong; T.camTat = tot ? 0 : T.camTat || Date.now();
    if (tot) T.thuCam = false;
    else if (can && !T.thuCam && S.camTrack && S.camTrack.readyState === 'ended') { T.thuCam = true; batCam(true); }      // tự bật một lần, không được thì hiện nút
    const chan = can && !tot && (T.chan || Date.now() - T.camTat > 1500);
    if (chan && !T.chan) tatNghe();
    if (chan !== T.chan) { tinhXem(); T.chan = chan; }
    khung.classList.toggle('chan-cam', chan);
    if (!chan) $('ktCam')?.remove();
    else if (!$('ktCam')) khung.append(h('div', { class: 'kt-giua', id: 'ktCam', role: 'alert' }, h('div', { class: 'card' }, h('h2', {}, 'Bật camera để làm bài'),
      h('p', { class: 'sub' }, T.dang ? 'Bài đã làm vẫn còn. Đồng hồ vẫn chạy.' : 'Khi kiểm tra, camera cần bật suốt giờ làm bài.'), h('button', { class: 'btn primary block', onclick: bam(() => batCam()) }, 'Bật camera'))));
  }
  const datChat = () => veKhoaChat();
  async function noi() {
    if (PAGE === 'host') { await hopReady; return LopHop.sb; }
    if (T.sb) return T.sb;
    await napSupabase();
    if (T.sb) return T.sb;                                 // nơi khác vừa nối xong trong lúc chờ
    T.sb = supabase.createClient(LOP_CONFIG.url, LOP_CONFIG.key, { auth: { flowType: 'pkce', detectSessionInUrl: false } });
    return T.sb;
  }

  // Học sinh vào phòng thì ghi tên vào danh sách của buổi học, rồi mỗi phút ghi tiếp để tính thời gian có mặt
  let coDanhSach = true;
  async function diemDanh() {
    if (!coDanhSach || state.role !== 'student' || !S.joined || S.ended) return;
    try { const { error } = await (await noi()).rpc('diem_danh', { p_ma: state.code }); if (error && error.code === 'PGRST202') coDanhSach = false; }      // database chưa chạy cap-nhat-diem-danh.sql
    catch (e) { console.warn('Chưa ghi được danh sách tham gia:', e); }
  }

  // Trong phòng họp thì trang lớp đã đóng, nên phòng họp tự báo còn đang dùng, mỗi phút một lần
  async function nhipDung() {
    try {
      diemDanh();
      const { error } = await (await noi()).rpc('con_dung');
      if (error && error.code === 'PGRST202') clearInterval(nhipTimer);        // database chưa chạy cap-nhat-bieu-do.sql
      else if (error && /đang bị khóa/.test(error.message)) studentEnded(error.message);      // quản trị viên vừa khóa tài khoản này
    } catch (e) { console.warn('Chưa báo được đang dùng:', e); }
  }
  const nhipTimer = daDangNhap ? setInterval(nhipDung, 60000) : 0;

  async function hsNhan(d) {
    const con = Number(d.con);
    if (d.v === 'mo') {
      if (T.mo && T.mo.id === d.id) return;
      Object.assign(T, { mo: { id: String(d.id), lop: String(d.lop), ten: String(d.ten || ''), so: Number(d.so) || 0, gs: !!d.gs, ma: !!d.ma, daVao: false }, dang: false, xong: false, het: Date.now() + con, lech: 0, nhac: 0, hoiLuc: 0, camTat: 0, thuCam: false });
      T.cho.clear(); T.dau.clear(); T.cau = [];
      clearInterval(T.nhip); T.nhip = setInterval(nhipT, 500);
      hienKhung(true); veChao(); applyCamGate(); datChat(); toggleBgPanel(false);
      if (matchMedia('(max-width:800px)').matches && !sChatHidden()) $('sChatToggle').click();
      renderChatMsg('sChatLog', { role: 'system', text: 'Đang kiểm tra: chỉ giáo viên nhắn được. Cần hỏi thì bạn bật mic.' });
      const mo = T.mo;                                                     // em vào lại giữa giờ thì không cần nhập mã lần nữa
      noi().then(sb => mo.ma && run(sb.rpc('kt_cua_toi', { p_class: mo.lop }))).then(ds => { if (ds && T.mo === mo && ds.some(x => x.id === mo.id && x.vao_luc)) { mo.daVao = true; if ($('ktNhapMa')) veChao(); } }).catch(e => console.warn(e));
      return;
    }
    if (!T.mo) return;
    if (d.v === 'gio' && con > 0) { T.het = Date.now() + con; T.lech = 0; T.nhac = 0; toast('Giáo viên thêm 5 phút.'); nhipT(); }
    else if (d.v === 'sapthu') { if (T.dang) { toast('Giáo viên đang thu bài.'); luuHet(); } }
    else if (d.v === 'thu') { await ketThuc('Giáo viên đã thu bài'); dongDe(); }
  }
  function veChao(loiChu) {
    const vao = h('button', { class: 'btn primary block', id: 'ktLamBai', onclick: bam(vaoLam) }, T.mo.daVao ? 'Làm tiếp' : 'Làm bài');
    const o = T.mo.ma && !T.mo.daVao && h('input', { class: 'field', id: 'ktNhapMa', inputmode: 'numeric', autocomplete: 'off', maxlength: 7, placeholder: '6 số', onkeydown: e => { if (e.key === 'Enter') vao.click(); } });
    $('ktLam').replaceChildren(h('div', { class: 'kt-giua' }, h('div', { class: 'card', id: 'ktChao' }, h('h2', {}, T.mo.ten), h('p', { class: 'sub' }, `${T.mo.so} câu, còn `, h('b', { id: 'ktChaoGio' }, demNguoc(conT())), '. Đồng hồ đang chạy.'),
      T.mo.gs && h('p', { class: 'kt-dong', id: 'ktBaoGS' }, 'Bài kiểm tra này có giám sát qua camera.'), o && h('label', { class: 'kt-nhapma' }, h('b', {}, 'Mã mở đề'), h('span', { class: 'kt-mo' }, 'Giáo viên cấp mã, mỗi mã dùng được 2 phút.'), o),
      loiChu && h('p', { class: 'kt-loi', role: 'alert' }, loiChu), vao)));
    khoaCam(); (o || vao).focus();
  }
  async function vaoLam() {
    try {
      const sb = await noi(), { data } = await sb.auth.getSession();
      if (!data.session) return veChao('Bạn chưa đăng nhập. Hãy rời phòng, đăng nhập Gmail ở trang lớp rồi vào lại phòng họp.');
      if (T.mo.ma && !T.mo.daVao) {
        const ma = $('ktNhapMa').value.replace(/\D/g, ''); if (ma.length !== 6) return veChao('Nhập mã 6 số giáo viên cấp.');
        const m = await run(sb.rpc('kt_mo_de', { p_exam: T.mo.id, p_ma: ma })); if (!m.ok) return veChao(m.loi);
      }
      const k = await run(sb.rpc('kt_vao', { p_exam: T.mo.id })); T.mo.daVao = true;
      if (k.nop_luc) { T.xong = true; return veXong('Bạn đã nộp bài này', k.nop_luc); }
      HinhDe.cua(k.cau).filter(p => /\.(?:webp|png)$/.test(p)).forEach(p => HinhDe.link(sb, p).then(u => { new Image().src = u; }, () => {}));      // tải sẵn hình để chuyển câu là thấy ngay
      T.cau = k.cau; T.het = new Date(k.het_luc).getTime(); T.lech = new Date(k.bay_gio).getTime() - Date.now(); T.dang = true; T.ticket = k.ticket; T.mo.gs = k.giam_sat;
      try { T.xem = JSON.parse(sessionStorage.getItem('kt-xem-' + T.mo.id)) || {}; } catch (e) { T.xem = {}; }
      // Đề chia phần: mỗi phần một tab, giữ đúng thứ tự phần của đề
      boNghe(); T.tab = T.cau.some(c => HinhDe.tach(c.hoi).phan) ? HinhDe.chiaTab(T.cau) : null; if (T.tab) { T.cau = T.tab.flatMap(t => t.cau); T.t = Math.max(0, T.tab.findIndex(t => t.cau.some(c => !co(c)))); }
      T.o = Math.max(0, T.cau.findIndex(c => !co(c))); T.xemTu = Date.now(); T.luuLuc = null; T.loiLuu = '';
      gui({ v: 'toi', ticket: T.ticket }); gui({ v: 'tien', n: daLam() }); baoBu();
      if (T.mo.gs) GS.bat();
      veDe();
    } catch (e) { console.warn(e); if (/mã mở đề/.test(e.message || '')) T.mo.ma = true; veChao(loi(e)); }
  }
  function tinhXem() {                                                    // số giây từng câu hiện trên màn hình, chỉ tính lúc tab hiện
    const dang = T.tab ? T.tab[T.t].cau : [T.cau[T.o]], t = Date.now(); if (!T.dang || !dang[0]) return;
    if (!document.hidden && !T.chan) for (const c of dang) T.xem[c.id] = (T.xem[c.id] || 0) + Math.min(5000, t - T.xemTu);
    T.xemTu = t;
  }
  function nhipT() {
    if (!T.mo) return;
    const con = conT(); veGio(T.xong ? null : con); tinhXem(); khoaCam();
    const o = $('ktChaoGio'); if (o) o.textContent = demNguoc(con);
    if (T.dang) {
      for (const [m, chu] of [[60000, 'Còn 1 phút.'], [300000, 'Còn 5 phút.']]) if (con <= m && con > m - 5000 && T.nhac !== m) { T.nhac = m; toast(chu, 5000); }
      if (con <= 0) return ketThuc('Hết giờ làm bài');
    }
    if ((T.dang || T.ketNoiMat) && Date.now() - (T.hoiLuc || (T.hoiLuc = Date.now())) > 20000) { T.hoiLuc = Date.now(); hoiGio(); }
    if (!T.dang && !T.xong && con < -6000) dongDe();
  }
  // Hỏi lại máy chủ mỗi 20 giây: phòng khi tin "thêm giờ" hoặc "thu bài" bị lạc
  async function hoiGio() {
    try {
      const e = (await run(T.sb.rpc('kt_cua_toi', { p_class: T.mo.lop }))).find(x => x.id === T.mo.id); if (!e || !T.dang) return;
      T.het = new Date(e.het_luc).getTime(); T.lech = new Date(e.bay_gio).getTime() - Date.now();
      if (!e.dang_mo || e.nop_luc) ketThuc('Giáo viên đã thu bài');
    } catch (e) { console.warn(e); }
  }

  /* ----- Lưu câu trả lời: từng câu một, mất mạng thì thử lại ----- */
  function ghi(c, v, treo) {
    tinhXem(); c.tra_loi = v; T.cho.set(c.id, { v, g: Math.round((T.xem[c.id] || 0) / 1000) });
    try { sessionStorage.setItem('kt-xem-' + T.mo.id, JSON.stringify(T.xem)); } catch (e) {}
    clearTimeout(T.hen); T.hen = setTimeout(luuHet, treo ? 1000 : 0); veLuu();
  }
  function luuHet() {
    clearTimeout(T.hen);
    return T.dangLuu || (T.dangLuu = (async () => {
      while (T.cho.size) {
        const [id, x] = T.cho.entries().next().value;
        try { await run(T.sb.rpc('kt_luu', { p_exam: T.mo.id, p_cau: id, p_tra_loi: x.v, p_giay: x.g })); T.loiLuu = ''; T.luuLuc = Date.now(); if (T.cho.get(id) === x) T.cho.delete(id); gui({ v: 'tien', n: daLam() }); }
        catch (e) {
          if (/đã đóng|đã nộp/.test(e.message)) { T.cho.clear(); setTimeout(() => T.dang && ketThuc('Bài kiểm tra đã đóng')); break; }
          T.loiLuu = matMang(e) ? 'Chưa lưu được, đang thử lại' : loi(e); console.warn(e);
          if (!matMang(e) && T.cho.get(id) === x) T.cho.delete(id); else { T.hen = setTimeout(luuHet, 3000); break; }
        }
        veLuu();
      }
    })().finally(() => { T.dangLuu = null; veLuu(); }));
  }
  function veLuu() {
    const o = $('ktLuu'); if (!o) return;
    o.textContent = T.loiLuu || (T.cho.size ? 'Đang lưu…' : T.luuLuc ? 'Đã lưu lúc ' + gio(T.luuLuc) : 'Bài tự lưu khi bạn trả lời'); o.classList.toggle('kt-loi', !!T.loiLuu);
  }

  /* ----- Phần nghe: mỗi em nghe trên máy mình, lượt nghe do máy chủ đếm riêng từng em ----- */
  const NGHE = new Map();                                                 // file → khung nghe, giữ nguyên khi đổi tab để tiếng không bị ngắt
  const dangNghe = () => [...NGHE.values()].some(o => !o.am.paused);
  function tatNghe() { for (const o of NGHE.values()) o.am.pause(); }
  function boNghe() { tatNghe(); for (const o of NGHE.values()) if (o.url) URL.revokeObjectURL(o.url); NGHE.clear(); }
  function theNghe(file, lan) {
    if (NGHE.has(file)) return NGHE.get(file).el;
    const khoa = `kt-nghe-${T.mo.id}-${T.ticket}-${file.split('/')[1]}`, am = new Audio(), o = { am, url: '', da: 0, toiDa: lan, dang: false, vt: 0, san: false, loi: '' };      // dang: lượt đang nghe dở, vt: nghe tới giây nào
    try { Object.assign(o, JSON.parse(localStorage.getItem(khoa)) || {}); } catch (e) {}
    const nho = () => { try { localStorage.setItem(khoa, JSON.stringify({ da: o.da, dang: o.dang, vt: o.vt })); } catch (e) {} };
    const nut = h('button', { class: 'btn primary', 'data-nghe': '', onclick: bam(bamNghe) }), chu = h('span', { class: 'kt-luot', role: 'status' }), thanh = h('i'), giay = h('span', { class: 'kt-mo' });
    const phut = t => isFinite(t) ? `${Math.floor(t / 60)}:${String(Math.floor(t % 60)).padStart(2, '0')}` : '';
    const veN = () => {
      const chay = !am.paused && !am.ended, het = !o.dang && o.toiDa > 0 && o.da >= o.toiDa;
      nut.textContent = chay ? 'Tạm dừng' : o.dang ? 'Nghe tiếp' : o.da ? 'Nghe lại' : 'Nghe'; nut.disabled = !o.san || het;
      chu.textContent = o.loi || (!o.san ? 'Đang tải âm thanh…' : o.toiDa === 0 ? 'Nghe không giới hạn' : het ? 'Đã hết lượt nghe' : o.dang ? `Đang nghe lượt ${o.da}/${o.toiDa}` : `Còn ${o.toiDa - o.da} lượt nghe`);
      thanh.style.width = (am.duration ? Math.min(100, (am.currentTime || o.vt) / am.duration * 100) : 0) + '%'; giay.textContent = am.duration ? `${phut(am.currentTime || o.vt)} / ${phut(am.duration)}` : '';
    };
    // Chưa cập nhật database thì vẫn nghe được, lượt nghe chỉ đếm trên máy này
    const hoi = async them => { try { return await run(T.sb.rpc('kt_nghe', { p_exam: T.mo.id, p_file: file, p_them: them })); } catch (e) { if (e.code === 'PGRST202' || /kt_nghe.*(?:not exist|schema cache)|Could not find the function/i.test(e.message || '')) { console.warn('Database chưa có kt_nghe:', e.message); return null; } throw e; } };
    async function bamNghe() {
      if (!am.paused) return am.pause();
      if (!o.dang) {
        const k = await hoi(true); if (!k && o.toiDa > 0 && o.da >= o.toiDa) return veN();
        o.da = k ? k.da : o.da + 1; if (k) o.toiDa = k.toi_da; o.dang = true; o.vt = 0; nho();
      }
      for (const x of NGHE.values()) if (x !== o) x.am.pause();
      if (S.micTrack && S.micTrack.enabled) { setMic(false); toast('Đã tắt mic để tiếng phần nghe không lọt vào phòng.'); }
      if (Math.abs(am.currentTime - o.vt) > 1) am.currentTime = o.vt;
      try { await am.play(); } catch (e) { console.warn(e); } veN();      // trình duyệt chặn thì nút thành "Nghe tiếp", bấm lại không mất lượt
    }
    let luuLuc = 0;
    am.ontimeupdate = () => { if (am.seeking) return; o.vt = am.currentTime; if (S.micTrack && S.micTrack.enabled && !am.paused) setMic(false); if (Date.now() - luuLuc > 1000) { luuLuc = Date.now(); nho(); } veN(); };
    am.onplay = am.onpause = am.onloadedmetadata = veN; am.onended = () => { o.dang = false; o.vt = 0; nho(); veN(); };
    const nap = async (n = 0) => {                                        // tải trọn file trước rồi mới cho nghe: mạng chập chờn không làm mất lượt
      try {
        const [r, k] = await Promise.all([HinhDe.link(T.sb, file).then(u => fetch(u)), hoi(false)]); if (!r.ok) throw new Error('HTTP ' + r.status);
        if (k) { if (k.da !== o.da) { o.dang = false; o.vt = 0; } o.da = k.da; o.toiDa = k.toi_da; }                  // đã nghe thêm trên máy khác
        o.url = URL.createObjectURL(await r.blob()); am.src = o.url; o.san = true; o.loi = ''; veN();
      } catch (e) { console.warn('Chưa tải được âm thanh:', e); o.loi = 'Chưa tải được âm thanh, đang thử lại…'; veN(); if (T.dang && NGHE.get(file) === o) setTimeout(() => nap(n + 1), Math.min(15000, 2000 * (n + 1))); }
    };
    o.el = h('div', { class: 'kt-nghe', 'data-file': file }, nut, h('div', { class: 'kt-nghe-giua' }, h('div', { class: 'kt-row' }, chu, giay), h('div', { class: 'kt-thanh' }, thanh)));
    NGHE.set(file, o); veN(); nap(); return o.el;
  }

  /* ----- Một câu: đề, chỗ trả lời. Đổi đáp án thì sửa tại chỗ, không vẽ lại trang ----- */
  function capNhatSo(i) {
    const q = T.cau[i], b = $('ktLam').querySelector(`[data-so="${i}"]`); if (b) { b.classList.toggle('co', co(q)); b.classList.toggle('dau', T.dau.has(q.id)); b.setAttribute('aria-label', nhanSo(i)); }
    if (T.tab) $('ktLam').querySelectorAll('[data-tabkt]').forEach((o, k) => { const t = T.tab[k], n = t.cau.filter(co).length; o.querySelector('small').textContent = `${n}/${t.cau.length}`; o.classList.toggle('du', n === t.cau.length); });
  }
  const nhanSo = i => 'Câu ' + (i + 1) + (co(T.cau[i]) ? ', đã trả lời' : '') + (T.dau.has(T.cau[i].id) ? ', cần xem lại' : '');
  function veCau(c, i) {
    const chuDau = () => T.dau.has(c.id) ? 'Bỏ đánh dấu' : 'Xem lại sau', nutDau = h('button', { class: 'btn sm' + (T.dau.has(c.id) ? ' dang' : ''), id: T.tab ? null : 'ktDanhDau', 'data-dau': '', 'aria-pressed': String(T.dau.has(c.id)), onclick: () => { T.dau.has(c.id) ? T.dau.delete(c.id) : T.dau.add(c.id); nutDau.textContent = chuDau(); nutDau.classList.toggle('dang', T.dau.has(c.id)); nutDau.setAttribute('aria-pressed', String(T.dau.has(c.id))); capNhatSo(i); } }, chuDau());
    const nutDa = c.loai === 'tn' ? c.da.map((chu, k) => h('button', { class: 'kt-da' + (c.tra_loi === String(k) ? ' sel' : ''), 'aria-pressed': String(c.tra_loi === String(k)), onclick: () => { ghi(c, String(k)); nutDa.forEach((b, n) => { b.classList.toggle('sel', n === k); b.setAttribute('aria-pressed', String(n === k)); }); capNhatSo(i); } }, h('i', {}, 'ABCDEFGH'[k]), h('span', {}, HinhDe.ve(T.sb, chu, 'Hình đáp án ' + 'ABCDEFGH'[k])))) : null;
    const hoi = HinhDe.ve(T.sb, c.hoi);
    return h('div', { class: 'kt-cau', 'data-cau': i }, h('div', { class: 'kt-cau-dau' }, h('p', { class: 'kt-mo' }, `Câu ${i + 1}, ${so(c.diem)} điểm`), nutDau), hoi.some(x => x.textContent || x.nodeType === 1 || typeof x === 'string' && x) && h('p', { class: 'kt-cauhoi' }, hoi),
      nutDa || h('textarea', { class: 'field kt-tuluan', id: T.tab ? null : 'ktTuLuan', maxlength: 10000, placeholder: 'Nhập bài làm của bạn', 'aria-label': 'Bài làm câu ' + (i + 1), value: c.tra_loi || '',
        oninput: e => { GS.goLuc = Date.now(); ghi(c, e.target.value, true); capNhatSo(i); },
        onpaste: e => { const l = (e.clipboardData.getData('text') || '').length; if (T.mo.gs && l >= 80) gui({ v: 'bao', k: 'dan', n: l }); } }));
  }
  function veDe() {
    if (!T.dang) return;
    const theoTab = !!T.tab, tab = theoTab ? T.tab[T.t] : null, nay = theoTab ? tab.cau.map(c => T.cau.indexOf(c)) : T.cau.map((_, i) => i), n = theoTab ? T.tab.length : T.cau.length, vt = theoTab ? T.t : T.o;
    const sang = i => () => { tinhXem(); if (theoTab) T.t = i; else T.o = i; T.xemTu = Date.now(); veDe(); $('ktLam').querySelector('.kt-than').scrollTop = 0; };
    const toi = i => () => { if (!theoTab) return sang(i)(); $('ktLam').querySelector(`[data-cau="${i}"]`).scrollIntoView({ block: 'start', behavior: 'smooth' }); };
    const cham = nay.map(i => h('button', { class: 'kt-so' + (T.dau.has(T.cau[i].id) ? ' dau' : '') + (co(T.cau[i]) ? ' co' : '') + (!theoTab && i === T.o ? ' nay' : ''), 'data-so': i, 'aria-label': nhanSo(i), 'aria-current': !theoTab && i === T.o ? 'true' : null, onclick: toi(i) }, i + 1));
    const tenTab = (t, i) => t.ten || `Phần ${i + 1}`;
    const daVe = new Set(), nghe1 = g => g.nghe && !daVe.has(g.nghe) && (daVe.add(g.nghe), theNghe(g.nghe, g.lan));      // hai nhóm câu chung một file thì nút nghe hiện một lần, ở trên cùng
    const nhomEl = g => [nghe1(g), HinhDe.theDan('', g.dan), ...g.cau.map(c => veCau(c, T.cau.indexOf(c)))];
    // Bài đọc dài: máy tính rộng thì để bài đọc bên trái, câu hỏi bên phải
    const khungEl = k => { const doc = k.chung || (k.nhom[0].dan.length > 450 && !k.nhom[0].nghe ? k.nhom[0].dan : ''); if (!doc) return h('section', { class: 'kt-khung' }, k.nhom.map(nhomEl));
      return h('section', { class: 'kt-khung dai' }, HinhDe.theDan('', doc), h('div', {}, k.nhom.map(g => nhomEl(k.chung ? g : { ...g, dan: '' })))); };
    $('ktLam').replaceChildren(...[
      h('p', { class: 'kt-bao' + (T.ketNoiMat ? '' : ' hidden'), id: 'ktMat', role: 'status' }, 'Mất kết nối với phòng họp. Bài vẫn làm và lưu bình thường.', h('button', { class: 'btn sm', onclick: bam(vaoLai) }, 'Vào lại phòng họp')),
      theoTab && h('div', { class: 'kt-tab', role: 'tablist', 'aria-label': 'Các phần của đề' }, T.tab.map((t, i) => { const lam = t.cau.filter(co).length; return h('button', { role: 'tab', 'data-tabkt': i, class: (i === T.t ? 'nay' : '') + (lam === t.cau.length ? ' du' : ''), 'aria-selected': String(i === T.t), title: tenTab(t, i), onclick: sang(i) }, h('span', {}, tenTab(t, i)), h('small', {}, `${lam}/${t.cau.length}`)); })),
      h('div', { class: 'kt-dau' }, cham, h('span', { class: 'kt-luu', id: 'ktLuu', role: 'status' })),
      h('div', { class: 'kt-than' + (theoTab ? ' theo-tab' : '') }, theoTab ? tab.khung.map(khungEl) : veCau(T.cau[T.o], T.o)),
      h('div', { class: 'kt-cuoi' }, h('button', { class: 'btn', disabled: vt === 0, onclick: sang(vt - 1) }, theoTab ? 'Phần trước' : 'Câu trước'),
        vt < n - 1 ? h('button', { class: 'btn primary', id: 'ktSau', onclick: sang(vt + 1) }, theoTab ? 'Phần sau' : 'Câu sau') : h('button', { class: 'btn primary', id: 'ktNop', onclick: hoiNop }, 'Nộp bài'))].filter(Boolean));
    $('ktLam').querySelector('.kt-tab .nay')?.scrollIntoView({ block: 'nearest', inline: 'nearest' }); veLuu(); khoaCam();
  }
  function hoiNop() {
    const ke = f => T.cau.map((q, i) => f(q) ? i + 1 : 0).filter(Boolean).join(', '), trong = ke(q => !co(q)), lai = ke(q => T.dau.has(q.id));
    hoi('Nộp bài?', (trong ? `Chưa trả lời: câu ${trong}. ` : 'Bạn đã trả lời hết. ') + (lai ? `Đang đánh dấu xem lại: câu ${lai}. ` : '') + 'Nộp rồi thì không sửa được.', 'Nộp bài', async () => {
      await luuHet(); if (T.cho.size) throw new Error('Còn câu chưa lưu được vì mất mạng. Chờ kết nối lại rồi nộp.');
      if (T.dang) await nop('Đã nộp bài');
    });
  }
  async function nop(tieuDe) {
    const luc = await run(T.sb.rpc('kt_nop', { p_exam: T.mo.id }));
    gui({ v: 'nop' }); dungLam(); veXong(tieuDe, luc);
  }
  function dungLam() { T.dang = false; T.xong = true; GS.tat(); boNghe(); veGio(null); document.querySelectorAll('.modal .modal-card #ktDongY').forEach(b => b.closest('.modal').remove()); }
  async function ketThuc(tieuDe) {                                        // hết giờ hoặc giáo viên thu bài
    if (T.ket || !T.dang) return T.ket;
    tatNghe(); $('ktLam').querySelectorAll('.kt-tuluan').forEach(o => { o.disabled = true; });
    return (T.ket = (async () => {
      await Promise.race([luuHet(), cho(4000)]).catch(() => {});
      try { await nop(tieuDe); } catch (e) { console.warn(e); dungLam(); veXong(tieuDe, null); }      // máy chủ tự nộp bài khi thu
    })().finally(() => { T.ket = null; }));
  }
  function veXong(tieuDe, luc) {
    if (T.ketNoiMat) return studentEnded(tieuDe + '. Điểm hiện ở tab Kiểm tra của lớp khi giáo viên công bố.');
    $('ktLam').replaceChildren(h('div', { class: 'kt-giua' }, h('div', { class: 'card', id: 'ktXongHS' }, h('h2', {}, tieuDe),
      h('p', { class: 'sub' }, (T.cau.length ? `Bạn trả lời ${daLam()}/${T.cau.length} câu` + (luc ? `, nộp lúc ${gio(luc)}. ` : '. ') : '') + 'Điểm hiện ở tab Kiểm tra của lớp khi giáo viên công bố.'),
      h('button', { class: 'btn primary block', id: 'ktVeLop', onclick: () => hienKhung(false) }, 'Về màn hình lớp học')))); applyCamGate();
  }
  function dongDe() {                                                     // cả lớp đã xong: chat trở lại bình thường
    if (!T.mo) return;
    clearInterval(T.nhip); veGio(null);
    if (!T.xong) { hienKhung(false); toast('Bài kiểm tra đã kết thúc.'); }
    T.mo = null; T.xong = false; datChat(); applyCamGate();
    if (T.ketNoiMat) studentEnded(T.ketNoiMat);
  }
  async function vaoLai() {
    await luuHet(); if (T.cho.size) throw new Error('Còn câu chưa lưu được. Kiểm tra Internet rồi thử lại.');
    // Giáo viên mở lại phòng thì mã phòng đã đổi: hỏi mã mới từ lớp
    const m = (await run(T.sb.from('meetings').select('code,dang_mo').eq('class_id', T.mo.lop).is('ended_at', null).order('started_at', { ascending: false }).limit(5))).find(x => x.dang_mo);
    if (!m) return toast('Giáo viên chưa mở lại phòng họp. Bạn cứ làm bài tiếp, bài vẫn được lưu.', 6000);
    T.dang = false; location.href = location.pathname + '?ngay&t=' + Date.now() + '#' + m.code;
  }
  function thoi() { T.dang = false; clearInterval(T.nhip); GS.tat(); boNghe(); veGio(null); }                       // rời phòng
  // Mất phòng họp giữa giờ: vẫn cho làm tiếp, bài lưu thẳng lên máy chủ
  function giuLai(msg) {
    if (!T.dang) return false;
    if (!T.ketNoiMat) { T.ketNoiMat = msg; const o = $('ktMat'); if (o) o.classList.remove('hidden'); }
    return true;
  }
  window.addEventListener('beforeunload', e => { if (T.dang) { luuHet(); e.preventDefault(); e.returnValue = ''; } });
  // Rời tab hoặc bấm sang cửa sổ khác: báo giáo viên ngay, quay lại thì báo thêm đã đi bao lâu.
  // Trình duyệt không cho trang web biết tab kia là gì, nên chỉ có "đã rời" và "bao lâu".
  function roi(k) { if (T.dang && T.mo.gs && !T.di) { T.di = Date.now(); T.kieuDi = k; T.daBaoDi = gui({ v: 'roi', k }); } }
  function ve(ep) {
    if (!T.di || (!ep && (document.hidden || (T.kieuDi === 'cuaso' && !document.hasFocus())))) return;      // tab hiện lại là đã về, không đợi em bấm vào trang
    const n = Math.round((Date.now() - T.di) / 1000), k = T.kieuDi, daBao = T.daBaoDi; T.di = null;
    if (!daBao || !gui({ v: 've', n })) ghiNo([...docNo(), { k, n }]);
  }
  // Rời tab lúc đang mất kết nối với phòng: ghi lại, vào lại phòng thì báo bù
  const khoaNo = () => 'kt-roi-' + T.mo.id, docNo = () => { try { return JSON.parse(sessionStorage.getItem(khoaNo())) || []; } catch (e) { return []; } };
  const ghiNo = ds => { try { if (ds.length) sessionStorage.setItem(khoaNo(), JSON.stringify(ds.slice(-50))); else sessionStorage.removeItem(khoaNo()); } catch (e) {} };
  function baoBu() { if (!T.mo.gs) return; const con = docNo(); while (con.length && gui({ v: 'roi', k: con[0].k }) && gui({ v: 've', n: con[0].n })) con.shift(); ghiNo(con); }
  let choBlur = null;
  document.addEventListener('visibilitychange', () => {
    clearTimeout(choBlur); tinhXem(); if (!document.hidden) return setTimeout(ve, 200);
    if (T.kieuDi === 'cuaso') ve(true);                                   // đang ở cửa sổ khác rồi rời luôn tab: tính là một lần mới
    roi('tab');
  });
  window.addEventListener('blur', () => { clearTimeout(choBlur); choBlur = setTimeout(() => { if (!document.hasFocus() && !document.hidden) roi('cuaso'); }, 1500); });
  window.addEventListener('focus', () => setTimeout(ve, 200));

  /* =========================================================
     GIÁM SÁT CAMERA (máy học sinh, trong lúc làm bài)
     MediaPipe: FaceLandmarker đếm khuôn mặt và cho hướng đầu; ObjectDetector tìm điện thoại lọt vào khung hình.
     ========================================================= */
  const KHO = 'https://storage.googleapis.com/mediapipe-models/';
  const GS = { chay: false, goLuc: 0, dau: {}, cuiLan: [], goc: [], lan: 0, ms: { mat: [], dt: [] } };
  // Báo một lần khi dấu hiệu kéo dài đủ lâu; hết dấu hiệu 3 giây mới tính lần mới
  GS.xet = (k, dung, du, luc) => {
    const d = GS.dau[k] || (GS.dau[k] = { tu: 0, het: 0, da: false });
    if (!dung) { if (!d.het) d.het = luc; if (luc - d.het > (d.da ? 3000 : 1000)) { d.tu = 0; d.da = false; } return; }
    d.het = 0; if (!d.tu) d.tu = luc;
    if (!d.da && luc - d.tu >= du) { d.da = true; gui({ v: 'bao', k }); }
  };
  // Ma trận 4x4 xếp theo cột: cột 3 là hướng mặt đang nhìn. Độ: ngang > 0 là quay sang bên, xuong > 0 là cúi
  GS.huong = m => { const x = m.data[8], y = m.data[9], z = m.data[10]; return { ngang: Math.abs(Math.atan2(x, z)) * 180 / Math.PI, xuong: -Math.atan2(y, Math.hypot(x, z)) * 180 / Math.PI }; };
  GS.xetMat = (kq, luc) => {
    const n = kq.faceLandmarks.length, g = n === 1 && kq.facialTransformationMatrixes[0] ? GS.huong(kq.facialTransformationMatrixes[0]) : null;
    GS.cuoi = { n, ...g };
    GS.xet('khong', n === 0, 4000, luc); GS.xet('nhieu', n > 1, 1500, luc); GS.xet('quay', !!g && g.ngang > 35, 5000, luc);
    // Cúi: so với tư thế thường ngày của em (camera mỗi nhà đặt một kiểu); đang gõ bài thì không tính
    const nen = GS.goc.length >= 5 ? Math.max(-5, Math.min(20, [...GS.goc].sort((a, b) => a - b)[GS.goc.length >> 1])) : 5;
    const cui = !!g && g.ngang <= 35 && g.xuong > Math.max(25, nen + 15) && Date.now() - GS.goLuc > 3000;
    if (g && g.ngang <= 35 && !cui) { GS.goc.push(g.xuong); if (GS.goc.length > 60) GS.goc.shift(); }
    if (cui && !GS.cuiTu) GS.cuiTu = luc;
    if (!cui && GS.cuiTu) { if (luc - GS.cuiTu >= 1400) GS.cuiLan.push(luc); GS.cuiTu = 0; }
    GS.cuiLan = GS.cuiLan.filter(t => luc - t < 120000);
    if (GS.cuiLan.length >= 6) { GS.cuiLan = []; gui({ v: 'bao', k: 'cui' }); }                       // cúi xuống 6 lần trong 2 phút
    GS.xet('cui', cui, 8000, luc);
  };
  GS.nap = () => GS.dangNap || (GS.dangNap = (async () => {
    const mp = await import(MP_BASE + '/vision_bundle.mjs'), files = await mp.FilesetResolver.forVisionTasks(MP_BASE + '/wasm');
    const mat = delegate => mp.FaceLandmarker.createFromOptions(files, { baseOptions: { modelAssetPath: KHO + 'face_landmarker/face_landmarker/float16/1/face_landmarker.task', delegate }, runningMode: 'VIDEO', numFaces: 3, outputFacialTransformationMatrixes: true });
    GS.mat = await mat('GPU').catch(() => mat('CPU'));
    GS.dt = await mp.ObjectDetector.createFromOptions(files, { baseOptions: { modelAssetPath: KHO + 'object_detector/efficientdet_lite0/int8/1/efficientdet_lite0.tflite', delegate: 'CPU' }, runningMode: 'VIDEO', scoreThreshold: 0.3, maxResults: 3, categoryAllowlist: ['cell phone'] })
      .catch(e => { console.warn('Không nạp được phần nhận ra điện thoại:', e); gui({ v: 'bao', k: 'loidt' }); return null; });
  })().catch(e => { GS.dangNap = null; throw e; }));
  GS.bat = async () => {
    if (GS.chay) return; GS.chay = true; GS.dau = {}; GS.cuiLan = []; GS.goc = []; GS.cuiTu = 0; GS.loi = 0; GS.songLuc = 0;
    const lan = ++GS.lan;
    try { await GS.nap(); } catch (e) { console.warn('Không chạy được giám sát camera:', e); if (GS.lan === lan && GS.chay) gui({ v: 'bao', k: 'loi' }); return; }
    if (!GS.chay || GS.lan !== lan) return;
    GS.video = GS.video || Object.assign(document.createElement('video'), { muted: true, playsInline: true });
    GS.vong(lan, 0);
  };
  GS.vong = (lan, dem) => {
    if (!GS.chay || GS.lan !== lan) return;
    const v = GS.video, luc = performance.now();
    try {
      if (v.track !== S.camTrack) { v.track = S.camTrack; v.srcObject = new MediaStream([S.camTrack]); v.play().catch(() => {}); }   // camera gốc, chưa qua phông nền
      if (!document.hidden && camIsOk() && v.readyState >= 2 && v.videoWidth) {
        GS.xetMat(GS.mat.detectForVideo(v, luc), luc); const t = performance.now(); GS.ms.mat.push(t - luc);
        if (GS.dt && dem % 3 === 0) { const co = GS.dt.detectForVideo(v, t).detections.length > 0; GS.xet('dt', co, 1500, t); GS.ms.dt.push(performance.now() - t); }
      } else { GS.dau = {}; GS.cuiTu = 0; }
      if (Date.now() - GS.songLuc > 10000) { GS.songLuc = Date.now(); gui({ v: 'song' }); }
    } catch (e) { console.warn('Giám sát lỗi:', e); if (++GS.loi === 5) { gui({ v: 'bao', k: 'loi' }); return; } }
    for (const k of ['mat', 'dt']) if (GS.ms[k].length > 200) GS.ms[k].shift();
    setTimeout(() => GS.vong(lan, dem + 1), 700);
  };
  GS.tat = () => { GS.chay = false; GS.lan++; T.di = null; if (GS.video) { GS.video.srcObject = null; GS.video.track = null; } };

  /* ---------- Nối vào phòng họp ---------- */
  $('hKt').onclick = () => { if (H.sideTab === 'kt' && !chatPanelHidden()) return $('hChatToggle').click(); moTab(); };
  $('tabKt').onclick = () => setSideTab('kt');
  window.addEventListener('focus', () => { if (state.role === 'host' && G.sb && !G.chay) mayMoi(); });
  return { noi, diemDanh, hostSan, hostNhan, hostNguoiMoi, hostCam, hostRoi, veO, vePane, dangChay, thuBai, hsNhan, giuLai, dangLam: () => T.dang, moDe: () => !!T.mo, canCam: p => p ? !!G.chay && !G.nguoi.get(p.id)?.nop : !!T.mo && !T.xong, khoaCam, dangNghe, hoi, luuHet, thoi, G, T, GS };
})();
