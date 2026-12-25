'use strict';
/* =========================================================
   HỒ SƠ GIÁO VIÊN: thông tin bắt buộc trước khi quản trị viên duyệt
   Email do Google xác minh. Database kiểm tra lại mọi ô, thiếu thì không nhận.
   ========================================================= */
const MON = ['Toán', 'Ngữ văn', 'Tiếng Anh', 'Vật lý', 'Hóa học', 'Sinh học', 'Lịch sử', 'Địa lý', 'Tin học', 'Công nghệ', 'GDCD', 'Tiểu học', 'Âm nhạc', 'Mỹ thuật', 'Thể dục'];
const bangHopLe = a => typeof a === 'string' && a.length <= 500000 && /^data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+/]+=*$/.test(a);
const nenBang = f => nenAnhVua(f, bangHopLe, [1600, 1300, 1000, 800], 'Không nén được ảnh này. Hãy chụp lại gần hơn rồi chọn lại.');

// Database cũ chưa có hồ sơ (không trả về ho_so_gv) thì giữ cách gửi yêu cầu như trước
function canHoSo(m) {
  if (!('ho_so_gv' in m) || m.is_teacher || m.la_hoc_sinh) return false;
  if (m.yeu_cau_gv === 'bo_sung') return !st.boQuaHoSo;
  if (m.yeu_cau_gv === 'cho') return !m.ho_so_gv;
  return !!sessionStorage.getItem(XIN_GV) && !m.xin_lai_luc;
}
async function veHoSoGV() {
  const boSung = st.me.yeu_cau_gv === 'bo_sung', laCu = st.me.is_teacher;       // laCu: đã có quyền từ trước, chỉ điền thêm
  const cu = await run(sb.rpc('ho_so_cua_toi')).catch(e => { console.warn('Chưa lấy được phần đã điền:', e); return null; }) || {};
  const err = h('p', { class: 'err', role: 'alert' }), daChon = new Set(cu.mon || []);
  const ten = h('input', { class: 'field', id: 'gvTen', maxlength: 50, required: true, autocomplete: 'name', value: cu.ho_ten || (laCu || st.me.da_dat_ten ? st.me.full_name : ''), placeholder: 'VD: Nguyễn Thị Lan' });
  const sdt = h('input', { class: 'field', id: 'gvSDT', type: 'tel', maxlength: 20, required: true, autocomplete: 'tel', value: cu.sdt || '', placeholder: 'VD: 0912 345 678' });
  const khac = h('input', { class: 'field', id: 'gvMonKhac', maxlength: 40, value: [...daChon].filter(m => !MON.includes(m)).join(', '), placeholder: 'Môn khác (không bắt buộc)', 'aria-label': 'Môn khác' });
  const mon = h('div', { class: 'chonmon', role: 'group', 'aria-label': 'Môn bạn dạy' }, MON.map(m => {
    const o = h('input', { type: 'checkbox', value: m }); o.checked = daChon.has(m);
    return h('label', {}, o, h('span', {}, m));
  }));
  const anh = [], xem = h('div', { class: 'bangcap' });
  const veAnh = () => { xem.replaceChildren(...anh.map((a, i) => h('span', {}, h('img', { src: a, alt: 'Ảnh bằng cấp ' + (i + 1) }), h('button', { type: 'button', 'aria-label': 'Bỏ ảnh ' + (i + 1), onclick: () => { anh.splice(i, 1); veAnh(); } }, '✕')))); them.classList.toggle('hidden', anh.length > 1); };
  const inp = h('input', { type: 'file', id: 'gvBang', accept: 'image/*', multiple: true, class: 'hidden', onchange: act(async () => {
    const ds = [...inp.files]; inp.value = '';
    for (const f of ds) { if (anh.length > 1) throw new Error('Chỉ gửi tối đa 2 ảnh.'); anh.push(await nenBang(f)); veAnh(); }
  }, err) });
  const them = h('button', { type: 'button', class: 'btn sm', id: 'themBang', onclick: () => inp.click() }, 'Chọn ảnh bằng cấp');
  const thoat = (chu, viec, id) => h('a', { href: '#', id, onclick: e => { e.preventDefault(); act(viec, err)(); } }, chu);
  app.replaceChildren(h('div', { class: 'login' }, h('form', { class: 'box hoso', id: 'hoSoGV', novalidate: true, onsubmit: act(async () => {
    const t = ten.value.replace(/\s+/g, ' ').trim(), so = sdt.value.replace(/[^\d+]/g, '').replace(/^(\+84|84)0?/, '0');
    const m = [...mon.querySelectorAll('input:checked')].map(o => o.value).concat(khac.value.split(',').map(x => x.trim()).filter(Boolean));
    const sai = (o, chu) => { o.focus(); throw new Error(chu); };
    if (!/^\S+( \S+)+$/.test(t) || /[0-9<>@]/.test(t)) sai(ten, 'Hãy nhập đủ họ và tên thật.');
    if (!/^0[35789]\d{8}$/.test(so)) sai(sdt, 'Số điện thoại chưa đúng. Hãy nhập số di động 10 chữ số.');
    if (!m.length) sai(mon.querySelector('input'), 'Hãy chọn ít nhất một môn bạn dạy.');
    if (boSung && !anh.length) sai(them, 'Quản trị viên cần xem bằng cấp. Hãy chọn ảnh.');
    await run(sb.rpc('gui_ho_so_gv', { p_ho_ten: t, p_sdt: so, p_mon: m, p_bang: anh }));
    sessionStorage.removeItem(XIN_GV);
    st.me = await run(sb.rpc('vao_he_thong')); await vaoTrang();
    if (laCu) toast('Đã lưu thông tin giáo viên.'); else if (st.me.yeu_cau_gv === 'cho') hopHoanTat();
  }, err) },
    logo(), h('h1', {}, boSung ? 'Bổ sung bằng cấp' : laCu ? 'Thông tin giáo viên' : 'Đăng ký giáo viên'),
    h('p', { class: 'muted' }, boSung ? 'Quản trị viên cần xem bằng cấp của bạn trước khi duyệt.' : laCu ? 'Điền một lần. Bạn vẫn dùng web như bình thường.' : 'Điền đủ thông tin, quản trị viên xem rồi duyệt.'),
    h('p', { class: 'l' }, 'Gmail'), h('p', { class: 'emailgv' }, h('span', {}, st.me.email), h('small', {}, '✓ Google đã xác minh')),
    h('label', { class: 'l', for: 'gvTen' }, 'Họ và tên thật'), ten,
    h('label', { class: 'l', for: 'gvSDT' }, 'Số điện thoại'), sdt,
    h('p', { class: 'l' }, 'Môn bạn dạy'), mon, khac,
    h('p', { class: 'l' }, 'Ảnh bằng cấp' + (boSung ? '' : ' (không bắt buộc)')), xem, them, inp,
    h('small', {}, boSung ? 'Tối đa 2 ảnh, chụp rõ tên và chuyên ngành.' : 'Tối đa 2 ảnh. Quản trị viên có thể yêu cầu gửi thêm nếu cần.'),
    err, h('button', { class: 'btn primary', type: 'submit', id: 'guiHoSo' }, laCu ? 'Lưu' : 'Gửi đăng ký'),
    h('small', {}, 'Chỉ quản trị viên xem được số điện thoại và bằng cấp. Không được duyệt thì các thông tin này bị xóa.'),
    h('small', { class: 'loira' }, laCu ? thoat('Để sau', vaoTrang, 'hoSoSau') : thoat('Tôi là học sinh', () => { sessionStorage.removeItem(XIN_GV); st.boQuaHoSo = true; return vaoTrang(); }, 'laHocSinh'), ' · ', thoat('Dùng Gmail khác', dangXuat)))));
  if (!boSung) ten.focus();
}
// Database quyết định ai là học sinh, trang chỉ báo lý do và cho đổi Gmail
function hopLaHocSinh() {
  const err = h('p', { class: 'err', role: 'alert' });
  hop('Không đăng ký giáo viên được', h('p', { id: 'laHS', style: 'margin:10px 0 8px' }, 'Gmail này đã đăng ký là học sinh.'),
    h('p', { class: 'muted' }, `${st.me.email} vẫn dùng như học sinh bình thường. Muốn đăng ký giáo viên, hãy dùng Gmail khác.`), err,
    h('div', { class: 'foot' }, h('button', { type: 'button', class: 'btn', id: 'gmailKhac', onclick: act(async e => { const d = document.querySelector('dialog'); await dangXuat(); if (d) d.close(); }, err) }, 'Dùng Gmail khác'),
      h('button', { type: 'button', class: 'btn primary', onclick: e => e.currentTarget.closest('dialog').close() }, 'Đã hiểu')));
}
function hopHoanTat() {
  hop('Đăng ký hoàn tất', h('p', { id: 'hoanTat', style: 'margin:10px 0 8px' }, 'Vui lòng chờ admin phê duyệt.'),
    h('p', { class: 'muted' }, `Gmail của bạn: ${st.me.email}. Khi được duyệt, trang này tự mở phần giáo viên. Bạn có thể đóng trang và quay lại sau.`),
    h('div', { class: 'foot' }, h('button', { type: 'button', class: 'btn primary', onclick: e => e.currentTarget.closest('dialog').close() }, 'Đã hiểu')));
}
// Giáo viên có quyền từ trước mà chưa có hồ sơ: nhắc ở đầu trang, không chặn
const nhacHoSo = () => st.me.is_teacher && !st.me.is_admin && st.me.ho_so_gv === false ? h('div', { class: 'card tbao', id: 'nhacHoSo' }, ic('giaovien'),
  h('div', { class: 'grow' }, h('b', {}, 'Bổ sung thông tin giáo viên'), h('p', {}, 'Cần họ tên thật, số điện thoại và môn bạn dạy.')),
  h('button', { class: 'btn sm primary', onclick: act(veHoSoGV) }, 'Điền thông tin')) : null;
