'use strict';
/* =========================================================
   TAB KIỂM TRA (trang nhóm lớp): soạn đề, xem bảng điểm, chấm tự luận, công bố điểm; học sinh xem điểm.
   Làm bài và giám sát nằm trong phòng họp: phong/kiem-tra.js
   Nạp trước lop.js, dùng chung các hàm h, run, act, hop, toast... của lop.js.
   Đáp án đúng chỉ giáo viên của lớp đọc được cho tới khi công bố điểm (supabase/schema.sql).
   ========================================================= */
const CHU = 'ABCDEFGH';
const ktMo = e => !!e.started_at && !e.closed_at && new Date(e.ends_at) > Date.now();
const ktTong = cau => cau.reduce((t, c) => t + Number(c.diem), 0);
const ktGio = t => new Date(t).toLocaleTimeString('vi-VN', { hour: '2-digit', minute: '2-digit' });
const ktMa = () => 'c' + crypto.getRandomValues(new Uint32Array(1))[0].toString(36).padStart(7, '0');
const ktGopSo = ds => { const ra = []; ds.forEach((n, i) => { if (i && n === ds[i - 1] + 1) ra.at(-1)[1] = n; else ra.push([n, n]); }); return ra.map(([a, b]) => a === b ? a : b === a + 1 ? `${a}, ${b}` : `${a}–${b}`).join(', '); };      // 1, 2, 3, 7 → 1–3, 7
const ktMoi = loai => ({ id: ktMa(), loai, hoi: '', diem: 1, ...(loai === 'tn' ? { da: ['', '', '', ''], dung: 0 } : {}) });

// Database chưa chạy phần SQL của bài kiểm tra → ẩn tab, mọi thứ khác vẫn dùng bình thường
async function ktCoSan() {
  if (st.coKT == null) try { await run(sb.from('exams').select('id').limit(1)); st.coKT = true; }
  catch (e) { if (!/Failed to fetch|NetworkError|Load failed/i.test(e.message)) st.coKT = false; }
  if (st.coKT && st.coHen == null) try { await run(sb.from('exams').select('mo_luc').limit(1)); st.coHen = true; }      // database chưa có phần hẹn giờ → ẩn ô chọn giờ
  catch (e) { if (!/Failed to fetch|NetworkError|Load failed/i.test(e.message)) st.coHen = false; }
}
function ktNhan(e) {
  if (!e.started_at && e.mo_luc) return new Date(e.mo_luc) > Date.now() ? h('span', { class: 'chip b' }, 'Hẹn mở ' + fmt(e.mo_luc)) : h('span', { class: 'chip a' }, 'Quá giờ hẹn');
  if (!e.started_at) return h('span', { class: 'chip' }, 'Chưa mở');
  if (ktMo(e)) return h('span', { class: 'chip b' }, 'Đang làm');
  return e.published_at ? h('span', { class: 'chip g' }, 'Đã công bố điểm') : h('span', { class: 'chip a' }, 'Đang chấm');
}
function veKiemTra() {
  st.ktSoan = false;
  if (!laGV()) return st.bai ? ktKetQua() : ktCuaToi();
  return st.bai ? ktChiTiet() : ktDanhSach();
}
const ktVe = () => h('button', { class: 'btn sm', id: 'ktVe', style: 'margin-bottom:14px', onclick: () => moLop(st.cls.id, 'kt') }, '← Tất cả bài kiểm tra');

/* ---------- Giáo viên ---------- */
async function ktDanhSach() {
  const ds = await run(sb.from('exams').select('id,title,minutes,questions,started_at,ends_at,closed_at,published_at' + (st.coHen ? ',mo_luc' : '')).eq('class_id', st.cls.id).order('created_at', { ascending: false }));
  return [h('div', { class: 'row', style: 'margin-bottom:16px' }, h('button', { class: 'btn primary', id: 'ktThem', onclick: () => moLop(st.cls.id, 'kt', 'moi') }, '+ Soạn đề'), ds.some(e => e.started_at) ? nutBangDiem() : null), ds.some(e => e.started_at) ? donLuuY() : null,
    ...ds.map(e => h('button', { class: 'item', 'data-kt': e.id, onclick: () => moLop(st.cls.id, 'kt', e.id) },
      h('span', { class: 'two' }, h('b', {}, e.title), h('small', {}, `${e.questions.length} câu, ${e.minutes} phút, ${so(ktTong(e.questions))} điểm` + (e.started_at ? ', làm lúc ' + fmt(e.started_at) : ''))), ktNhan(e))),
    ds.length ? null : h('div', { class: 'empty' }, h('span', { class: 'hinh' }, ic('kt')), 'Chưa có bài kiểm tra nào. Soạn đề trước, tới giờ thì bắt đầu ngay trong phòng họp.')];
}
async function ktChiTiet() {
  if (st.bai === 'moi') return ktSoanDe({ title: '', minutes: 15, shuffle: true, monitor: true, questions: [ktMoi('tn')] });
  const [e] = await run(sb.from('exams').select('*').eq('id', st.bai).eq('class_id', st.cls.id));
  if (!e) return [ktVe(), h('div', { class: 'empty' }, 'Bài kiểm tra này không còn nữa.')];
  return e.started_at ? ktBangDiem(e) : ktSoanDe(e);
}
const ktNutXoa = e => h('button', { type: 'button', class: 'btn danger', id: 'ktXoa', onclick: act(async () => {
  if (!confirm(`Xóa bài kiểm tra "${e.title}"?` + (e.started_at ? '\nBài làm và điểm của bài này cũng mất, không khôi phục được. Muốn giữ điểm thì bấm Hủy rồi tải bảng điểm trước.' : ''))) return;
  await run(sb.from('exams').delete().eq('id', e.id));
  await xoaFile('de-bai', HinhDe.cua(e.questions).map(path => ({ path })));
  st.ktDo = false; await moLop(st.cls.id, 'kt');
}) }, e.started_at ? 'Xóa bài kiểm tra' : 'Xóa đề');

// Trong lúc soạn, hình tách riêng khỏi chữ: hinh = [{ path } hoặc { blob, url }], hinhDa = hình của từng đáp án
// Phần nghe: đề ghi "twice" thì đặt sẵn 2 lượt
const ktLaNghe = p => /\blisten(?:ing)?\b|(?<!\p{L})(?:phần|bài|câu)?\s*nghe(?!\p{L})/iu.test(p.ten + '\n' + p.dan.split('\n')[0].slice(0, 300)), ktLanNghe = p => /\bonce\b|(?:một|1)\s*lần/iu.test(p.dan) ? 1 : /three times|(?:ba|3)\s*lần/iu.test(p.dan) ? 3 : 2;
const KT_AM = { mp3: 'audio/mpeg', m4a: 'audio/mp4', mp4: 'audio/mp4', aac: 'audio/aac', ogg: 'audio/ogg', oga: 'audio/ogg', opus: 'audio/ogg', wav: 'audio/wav', webm: 'audio/webm' };
// Các câu liền nhau có cùng tên phần và lời dẫn thì dùng chung một khung: sửa một lần, đổi cho cả nhóm
const ktChungPhan = ds => { ds.forEach((c, i) => { const p = c.phan, t = ds[i - 1]?.phan; if (p && !p.ten && !p.dan && !p.nghe) c.phan = null; else if (p && t && p !== t && p.ten === t.ten && p.dan === t.dan && (p.nghe || null) === (t.nghe || null)) c.phan = t; }); return ds; };
const ktTachHinh = c => { const q = HinhDe.tach(c.hoi), da = (c.da || []).map(HinhDe.tach); return { ...c, hoi: q.chu, phan: q.phan, hinh: q.hinh.map(path => ({ path })), ...(c.da ? { da: da.map(x => x.chu), hinhDa: da.map(x => x.hinh[0] ? { path: x.hinh[0] } : null) } : {}) }; };
const ktHinhMoi = blob => blob ? { blob, url: URL.createObjectURL(blob) } : null;
const ktAnh = (g, mota) => g.url ? h('img', { class: 'hinh-de', src: g.url, alt: mota }) : HinhDe.the(sb, g.path, mota);
async function ktThuNho(f) {                                       // ảnh giáo viên chọn: thu nhỏ tối đa 1200 điểm ảnh rồi mới lưu
  if (anhQuaTo(f)) throw new Error(chuQuaTo([f]));
  let a; try { a = await createImageBitmap(f); } catch { throw new Error('Không mở được ảnh này. Hãy dùng ảnh JPG hoặc PNG.'); }
  const z = Math.min(1, 1200 / Math.max(a.width, a.height)), k = h('canvas'); k.width = Math.max(1, Math.round(a.width * z)); k.height = Math.max(1, Math.round(a.height * z)); const g = k.getContext('2d'); g.imageSmoothingQuality = 'high'; g.drawImage(a, 0, 0, k.width, k.height); a.close();
  return ktHinhMoi(await new Promise(r => k.toBlob(r, 'image/webp', .88)));
}
async function ktTaiHinh(lop, ds) {                                // tải các hình và âm thanh mới lên kho riêng của lớp, 6 file một lượt
  const cho = ds.filter(g => !g.path), xong = [];
  const lam = async () => { for (let g; (g = cho.shift());) { const path = `${lop}/kt-${crypto.randomUUID()}.${g.duoi || (g.blob.type === 'image/webp' ? 'webp' : 'png')}`; await run(sb.storage.from('de-bai').upload(path, g.blob, { contentType: g.blob.type })); g.path = path; xong.push(g); } };
  const kq = await Promise.allSettled(Array.from({ length: 6 }, lam)), hong = kq.find(k => k.status === 'rejected');
  const bo = async () => { await xoaFile('de-bai', xong); xong.forEach(g => { delete g.path; }); };
  if (hong) { await bo(); throw hong.reason; }
  return bo;
}
function ktSoanDe(e) {
  const lop = st.cls.id, d = { ...e, questions: ktChungPhan(structuredClone(e.questions).map(ktTachHinh)) }, err = h('p', { class: 'err', role: 'alert' });
  st.ktSoan = true;                                              // đang soạn: trang không tự tải lại
  const doi = () => { st.ktDo = true; }, tong = h('b', { id: 'ktTong' }), dsCau = h('div', { id: 'ktCau' });
  const tinh = () => { tong.textContent = so(Math.round(ktTong(d.questions) * 100) / 100) + ' điểm'; };
  const veLai = c => { const o = dsCau.querySelector(`[data-cau="${c.id}"]`); doi(); if (o) o.replaceWith(cauEl(c, d.questions.indexOf(c))); };
  // Chèn ảnh cho câu hỏi (k = null) hoặc cho đáp án thứ k; dán ảnh chụp màn hình cũng được
  const chenAnh = async (c, k, files) => { const ds = [...files].filter(f => !f.type || f.type.startsWith('image/')); if (!ds.length) return;
    if (k == null) { c.hinh = c.hinh || []; for (const f of ds) { if (c.hinh.length >= 4) { toast('Mỗi câu tối đa 4 ảnh.'); break; } c.hinh.push(await ktThuNho(f)); } }
    else { c.hinhDa = c.hinhDa || c.da.map(() => null); c.hinhDa[k] = await ktThuNho(ds[0]); } veLai(c); };
  const nutAnh = (c, k, ten) => { const o = h('input', { type: 'file', accept: 'image/*', multiple: k == null, class: 'hidden', onchange: act(async () => { const ds = [...o.files]; o.value = ''; await chenAnh(c, k, ds); }) }); return [h('button', { type: 'button', class: 'btn sm', 'aria-label': 'Chèn ảnh ' + ten, onclick: () => o.click() }, 'Ảnh'), o]; };
  // Công thức: chèn vào chỗ con trỏ; bên dưới có dòng xem trước, bấm vào công thức để sửa
  const oToan = (oChu, ten) => {
    const xem = h('div', { class: 'xem-truoc hidden' }), ghiVao = t => { oChu.value = t; oChu.dispatchEvent(new Event('input')); };
    const thay = (a, dai, tex) => { const t = `\\(${tex}\\)`, moi = oChu.value.slice(0, a) + t + oChu.value.slice(a + dai); if (oChu.maxLength > 0 && moi.length > oChu.maxLength) return toast('Câu này đã dài quá, không chèn thêm được.'); ghiVao(moi); oChu.focus(); oChu.setSelectionRange(a + t.length, a + t.length); };
    const veXem = () => { const coCT = CongThuc.co(oChu.value); xem.classList.toggle('hidden', !coCT); if (coCT) xem.replaceChildren(...CongThuc.ve(oChu.value, (a, dai, tex) => CongThuc.hopGo(tex, t => thay(a, dai, t)))); };
    const cu = oChu.oninput; oChu.oninput = ev => { cu(ev); veXem(); }; veXem();
    return { xem, nut: h('button', { type: 'button', class: 'btn sm', 'aria-label': 'Chèn công thức ' + ten, onclick: () => { const a = oChu.selectionStart ?? oChu.value.length, b = oChu.selectionEnd ?? a; CongThuc.hopGo('', t => thay(a, b - a, t)); } }, 'Công thức') };
  };
  let veBao = () => {};                                                     // lời nhắc của lần tải đề gần nhất
  const cauEl = (c, i) => { const ten = 'câu ' + (i + 1), oHoi = h('textarea', { class: 'field hoi', maxlength: 2700, placeholder: c.phan?.dan ? 'Lời dẫn đã đủ thì để trống ô này' : 'Nhập câu hỏi', 'aria-label': 'Nội dung ' + ten, value: c.hoi, oninput: ev => { c.hoi = ev.target.value; doi(); }, onpaste: ev => { const f = [...ev.clipboardData.files]; if (f.length) { ev.preventDefault(); act(() => chenAnh(c, null, f))(ev); } } }), tHoi = oToan(oHoi, ten);
    return h('div', { class: 'card' + (c.lo ? ' nghi' : ''), 'data-cau': c.id },
    h('div', { class: 'row' }, h('h3', { class: 'grow' }, 'Câu ' + (i + 1)), h('span', { class: 'chip b' }, c.loai === 'tn' ? 'Trắc nghiệm' : 'Tự luận'),
      h('input', { class: 'field nho', type: 'number', min: 0.01, max: 100, step: 'any', 'aria-label': 'Điểm câu ' + (i + 1), value: c.diem, oninput: ev => { c.diem = Number(ev.target.value) || 0; tinh(); doi(); } }), 'điểm',
      h('button', { type: 'button', class: 'btn sm danger', 'aria-label': 'Xóa câu ' + (i + 1), onclick: () => { d.questions.splice(i, 1); doi(); ve(); veBao(); } }, 'Xóa')),
    c.lo ? h('div', { class: 'canh lo' }, h('div', { class: 'row' }, h('span', { class: 'grow' }, 'Câu này có vẻ là lời giải, không phải câu hỏi. Để lại thì học sinh sẽ đọc được.'),
      h('button', { type: 'button', class: 'btn sm', 'aria-label': 'Giữ lại câu ' + (i + 1), onclick: () => { delete c.lo; veLai(c); veBao(); } }, 'Giữ lại'))) : null,
    (c.canh || []).map(t => h('div', { class: 'canh' }, t)),
    (c.hinh || []).map((g, k) => h('div', { class: 'co-hinh' }, ktAnh(g, 'Hình của câu ' + (i + 1)), h('button', { type: 'button', class: 'btn sm', 'aria-label': `Bỏ hình câu ${i + 1}`, onclick: () => { c.hinh.splice(k, 1); veLai(c); } }, 'Bỏ ảnh'))),
    oHoi, tHoi.xem, h('div', { class: 'row cong-cu' }, nutAnh(c, null, ten), tHoi.nut),
    c.loai === 'tn' ? [h('p', { class: c.dung == null ? 'nhac thieu' : 'muted nhac' }, c.dung == null ? 'Chưa rõ đáp án đúng. Chọn chấm tròn ở đáp án đúng.' : 'Chọn chấm tròn ở đáp án đúng.'), c.da.map((v, k) => { const tenDa = `đáp án ${CHU[k]} ${ten}`, oDa = h('input', { class: 'field', maxlength: 850, placeholder: c.hinhDa?.[k] ? 'Đáp án là ảnh, có thể ghi thêm chữ' : null, 'aria-label': `Câu ${i + 1}: đáp án ${CHU[k]}`, value: v, oninput: ev => { c.da[k] = ev.target.value; doi(); }, onpaste: ev => { const f = [...ev.clipboardData.files]; if (f.length) { ev.preventDefault(); act(() => chenAnh(c, k, f))(ev); } } }), tDa = oToan(oDa, tenDa); return [h('div', { class: 'dong' },
      h('input', { type: 'radio', name: c.id, checked: c.dung === k, 'aria-label': `Câu ${i + 1}: đáp án ${CHU[k]} đúng`, onchange: ev => { c.dung = k; doi(); veBao(); const n = ev.target.closest('.card').querySelector('.nhac'); n.className = 'muted nhac'; n.textContent = 'Chọn chấm tròn ở đáp án đúng.'; } }), h('b', {}, CHU[k]), c.hinhDa?.[k] ? ktAnh(c.hinhDa[k], `Hình đáp án ${CHU[k]}`) : null,
      oDa, c.hinhDa?.[k] ? h('button', { type: 'button', class: 'btn sm', 'aria-label': 'Bỏ ảnh ' + tenDa, onclick: () => { c.hinhDa[k] = null; veLai(c); } }, 'Bỏ ảnh') : nutAnh(c, k, tenDa), tDa.nut), tDa.xem]; })]
      : h('p', { class: 'muted nhac' }, 'Học sinh gõ câu trả lời, giáo viên chấm điểm câu này.')); };
  // Âm thanh của phần nghe: p.nghe = đường dẫn đã lưu, p.amMoi = file vừa chọn (tải lên lúc lưu đề)
  const ngheEl = (p, dau, ten) => {
    const o = h('input', { type: 'file', accept: 'audio/*,.mp3,.m4a,.aac,.ogg,.opus,.wav,.webm', class: 'hidden', onchange: act(async () => {
      const f = o.files[0]; o.value = ''; if (!f) return; const duoi = (f.name.match(/\.([a-z0-9]+)$/i) || [])[1]?.toLowerCase();
      if (!KT_AM[duoi]) throw new Error('Chọn file âm thanh MP3, M4A, WAV, OGG hoặc AAC.');
      if (f.size > 20 * 1048576) throw new Error('File âm thanh lớn quá 20 MB. Bạn lưu lại dạng MP3 rồi tải lên.');
      p.lan = p.lan ?? ktLanNghe(p); p.amMoi = { blob: new Blob([f], { type: KT_AM[duoi] }), duoi, ten: f.name }; p.nghe = null; doi(); ve();
    }) });
    const chon = chu => h('button', { type: 'button', class: 'btn sm', 'data-am': '', 'aria-label': `${chu} cho ${ten}`, onclick: () => o.click() }, chu), co = p.amMoi || p.nghe, truoc = d.questions[dau - 1]?.phan;
    if (!co) return h('div', { class: ktLaNghe(p) ? 'canh nghe' : 'nghe' }, h('span', { class: 'grow' }, ktLaNghe(p) ? 'Phần nghe chưa có âm thanh.' : ''), chon('Tải âm thanh lên'), o,
      truoc && (truoc.amMoi || truoc.nghe) && ktLaNghe(p) ? h('button', { type: 'button', class: 'btn sm', onclick: () => { p.amMoi = truoc.amMoi; p.nghe = truoc.nghe; p.lan = truoc.lan; doi(); ve(); } }, 'Dùng âm thanh của phần trước') : null);
    const am = h('audio', { controls: true, preload: 'none', 'aria-label': 'Nghe thử âm thanh của ' + ten });
    if (p.amMoi) am.src = p.amMoi.url || (p.amMoi.url = URL.createObjectURL(p.amMoi.blob)); else HinhDe.link(sb, p.nghe).then(u => { am.src = u; }, () => {});
    const cungFile = q => q === p || (p.amMoi && q.amMoi === p.amMoi) || (p.nghe && q.nghe === p.nghe);      // hai phần chung một file thì chung số lượt
    return h('div', { class: 'nghe co' }, h('div', { class: 'row' }, h('b', { class: 'grow' }, p.amMoi?.ten || 'Âm thanh phần nghe'), chon('Đổi file'), o, h('button', { type: 'button', class: 'btn sm', onclick: () => { p.amMoi = p.nghe = null; doi(); ve(); } }, 'Bỏ âm thanh')), am,
      h('label', { class: 'row lan' }, 'Mỗi học sinh được nghe', h('select', { class: 'field', 'data-lan': '', 'aria-label': 'Số lần được nghe của ' + ten, onchange: ev => { const n = Number(ev.target.value); d.questions.forEach(c => { if (c.phan && cungFile(c.phan)) c.phan.lan = n; }); doi(); dsCau.querySelectorAll('[data-lan]').length > 1 && ve(); } },
        [1, 2, 3, 4, 5, 6, 8, 10, 0].map(n => h('option', { value: n, selected: (p.lan ?? 2) === n }, n ? n + ' lần' : 'Không giới hạn')))));
  };
  // Khung của một phần: tên phần và lời dẫn, đứng trên các câu dùng nó
  const phanEl = p => {
    const cua = d.questions.map((c, i) => c.phan === p ? i : -1).filter(i => i >= 0), cuoi = cua.at(-1), sau = d.questions[cuoi + 1], ten = cua.length > 1 ? `câu ${cua[0] + 1} đến câu ${cuoi + 1}` : `câu ${cua[0] + 1}`;
    const oDan = h('textarea', { class: 'field hoi', maxlength: 2700, placeholder: 'Lời dẫn, bài đọc dùng chung (nếu có)', 'aria-label': 'Lời dẫn của ' + ten, value: p.dan, oninput: ev => { p.dan = ev.target.value; doi(); } }), tDan = oToan(oDan, 'lời dẫn của ' + ten);
    return h('div', { class: 'card phan-soan' }, h('div', { class: 'row' }, h('span', { class: 'chip v' }, 'Phần'), h('span', { class: 'muted grow' }, 'Dùng cho ' + ten),
      h('button', { type: 'button', class: 'btn sm', onclick: () => { cua.forEach(i => { d.questions[i].phan = null; }); doi(); ve(); } }, 'Bỏ khung này')),
    h('input', { class: 'field ten-phan', maxlength: 100, placeholder: 'Tên phần, ví dụ: Part 1', 'aria-label': 'Tên phần của ' + ten, value: p.ten, oninput: ev => { p.ten = ev.target.value; doi(); } }), oDan, tDan.xem,
    ngheEl(p, cua[0], ten), h('div', { class: 'row cong-cu' }, tDan.nut, sau && !sau.phan?.dan ? h('button', { type: 'button', class: 'btn sm', onclick: () => { sau.phan = p; doi(); ve(); } }, `Dùng chung cho câu ${cuoi + 2}`) : null));
  };
  const ve = () => { dsCau.replaceChildren(...d.questions.flatMap((c, i) => [c.phan && c.phan !== d.questions[i - 1]?.phan ? phanEl(c.phan) : null, cauEl(c, i)]).filter(Boolean)); tinh(); };
  const themPhan = () => { const c = ktMoi('tn'), p = c.phan = { ten: '', dan: '' }; d.questions.push(c); doi(); ve(); const o = [...dsCau.querySelectorAll('.phan-soan')].at(-1); o.scrollIntoView({ block: 'center' }); o.querySelector('.ten-phan').focus(); return p; };
  const them = loai => { const c = ktMoi(loai); c.phan = d.questions.at(-1)?.phan || null; d.questions.push(c); doi(); ve(); const o = dsCau.querySelector(`[data-cau="${c.id}"]`); o.scrollIntoView({ block: 'center' }); o.querySelector('textarea').focus(); };
  const tuy = (k, t, p) => h('label', { class: 'tuy' }, h('input', { type: 'checkbox', id: 'kt-' + k, checked: d[k], onchange: ev => { d[k] = ev.target.checked; doi(); } }), h('span', {}, t, h('small', {}, p)));
  const luu = async () => {
    const cau = d.questions.map(({ canh, muc, dan, tenPhan, lo, ...c }) => ({ ...c, hoi: c.hoi.trim(), ...(c.da ? { da: c.da.map(x => x.trim()) } : {}) }));
    const coDan = c => !!(c.phan?.dan.trim() || c.phan?.nghe || c.phan?.amMoi), sai = cau.findIndex(c => (!c.hoi && !c.hinh?.length && !coDan(c)) || (c.da && (c.dung == null || c.da.some((x, k) => !x && !c.hinhDa?.[k]))) || !(c.diem > 0 && c.diem <= 100)), phut = Number(d.minutes);
    if (!d.title.trim()) throw new Error('Nhập tên bài kiểm tra.');
    if (!Number.isInteger(phut) || phut < 1 || phut > 180) throw new Error('Thời gian làm bài từ 1 đến 180 phút.');
    if (st.coHen && d.mo_luc && new Date(d.mo_luc) <= Date.now()) { oHen.scrollIntoView({ block: 'center' }); throw new Error('Giờ mở đề đã qua. Chọn giờ khác, hoặc bấm Bỏ hẹn giờ.'); }
    if (!cau.length) throw new Error('Đề cần ít nhất 1 câu.');
    if (cau.length > 100) throw new Error(`Đề có ${cau.length} câu, tối đa là 100 câu.`);
    const toiCau = i => dsCau.querySelector(`[data-cau="${cau[i].id}"]`).scrollIntoView({ block: 'center' });
    if (sai >= 0) { toiCau(sai); throw new Error(cau[sai].da && cau[sai].dung == null ? `Câu ${sai + 1} chưa chọn đáp án đúng.` : `Câu ${sai + 1} còn chỗ chưa nhập, hoặc điểm chưa đúng.`); }
    const nghi = d.questions.findIndex(c => c.lo); if (nghi >= 0 && !confirm(`Còn ${d.questions.filter(c => c.lo).length} câu có vẻ là lời giải, bắt đầu từ câu ${nghi + 1}. Học sinh sẽ đọc được các câu này. Vẫn lưu?`)) { toiCau(nghi); throw new Error(`Chưa lưu. Xóa hoặc bấm Giữ lại ở câu ${nghi + 1}.`); }
    const dai = cau.findIndex(c => HinhDe.gop([], c.hoi, c.phan).length + (c.phan?.amMoi ? 90 : 0) + 91 * (c.hinh || []).length > 3000); if (dai >= 0) { toiCau(dai); throw new Error(`Câu ${dai + 1} và lời dẫn của phần dài quá 3000 chữ. Bạn rút ngắn lời dẫn hoặc chuyển bài đọc thành ảnh.`); }
    const am = [...new Set(cau.map(c => c.phan?.amMoi).filter(Boolean))]; if (am.some(g => !g.path)) toast('Đang tải âm thanh lên…');
    const boHinh = await ktTaiHinh(lop, [...cau.flatMap(c => [...(c.hinh || []), ...(c.hinhDa || []).filter(Boolean)]), ...am]);
    // Đánh số thứ tự các phần. Đề có chia phần thì câu nào cũng thuộc một phần, để máy học sinh xếp đúng tab
    let soPhan = -1, phanTruoc; const coPhan = cau.some(c => c.phan && (c.phan.ten.trim() || coDan(c)));
    const ghiPhan = (c, i) => { if (!coPhan) return null; if (soPhan < 0 || c.phan !== phanTruoc) { soPhan++; phanTruoc = c.phan; } const p = { ten: '', dan: '', ...c.phan }; return { ...p, so: soPhan, stt: p.nghe || p.amMoi || ktLaNghe(p) ? i : null, nghe: c.phan?.amMoi?.path || c.phan?.nghe || null, lan: c.phan?.lan ?? 2 }; };
    const dl = { title: d.title.trim(), minutes: phut, shuffle: d.shuffle, monitor: d.monitor, ...(st.coHen ? { mo_luc: d.mo_luc || null } : {}), questions: cau.map(({ hinh, hinhDa, phan, ...c }, i) => ({ ...c, hoi: HinhDe.gop((hinh || []).map(g => g.path), c.hoi, ghiPhan({ phan }, i)), ...(c.da ? { da: c.da.map((x, k) => HinhDe.gop(hinhDa?.[k] ? [hinhDa[k].path] : [], x)) } : {}) })) };
    try {
    if (e.id) { if (!(await run(sb.from('exams').update(dl).eq('id', e.id).select('id'))).length) throw new Error('Bài đã bắt đầu nên không sửa đề được nữa.'); }
    else e.id = (await run(sb.from('exams').insert({ class_id: lop, ...dl }).select('id')))[0].id;
    } catch (x) { await boHinh(); throw x; }
    const con = new Set(HinhDe.cua(dl.questions)); await xoaFile('de-bai', HinhDe.cua(e.questions).filter(p => !con.has(p)).map(path => ({ path }))); e.questions = dl.questions;      // hình đã bỏ khỏi đề
    st.ktDo = false;
  };
  // Tải đề từ file: thêm vào cuối đề, giáo viên xem lại rồi mới lưu
  // Đề có nhiều phần: giáo viên chọn phần muốn đưa vào, vì mỗi bài kiểm tra tối đa 100 câu
  const chonPhan = (muc, con) => new Promise(xong => {
    let n = 0; const chon = new Set(muc.map((m, i) => n + m.so <= con ? (n += m.so, i) : -1).filter(i => i >= 0));
    const dem = h('b', { id: 'ktDem' }), nut = h('button', { type: 'button', class: 'btn primary', id: 'ktThemPhan', onclick: () => xong(chon) }, 'Thêm vào đề');
    const tinhPhan = () => { n = [...chon].reduce((t, i) => t + muc[i].so, 0); dem.textContent = `Đã chọn ${n} câu` + (n > con ? `, vượt quá ${con} câu` : ''); dem.className = n > con ? 'sai' : ''; nut.disabled = !n || n > con; };
    baoFile.replaceChildren(h('div', { class: 'phan', id: 'ktPhan' }, h('b', {}, `Đề có ${muc.length} phần, ${muc.reduce((t, m) => t + m.so, 0)} câu. Chọn phần muốn đưa vào bài này.`),
      h('p', { class: 'muted' }, con < 100 ? `Mỗi bài tối đa 100 câu, còn thêm được ${con} câu.` : 'Mỗi bài tối đa 100 câu. Phần còn lại có thể tải vào bài khác.'),
      muc.map((m, i) => h('label', { class: 'tuy' }, h('input', { type: 'checkbox', checked: chon.has(i), onchange: ev => { ev.target.checked ? chon.add(i) : chon.delete(i); tinhPhan(); } }), h('span', {}, m.ten, h('small', {}, m.so + ' câu')))),
      h('div', { class: 'row', style: 'margin-top:12px' }, h('span', { class: 'grow' }, dem), h('button', { type: 'button', class: 'btn', onclick: () => xong(null) }, 'Hủy'), nut)));
    tinhPhan();
  });
  const baoFile = h('div', { id: 'ktBaoFile', role: 'status' }), nutFile = h('button', { type: 'button', class: 'btn', id: 'ktTaiFile', onclick: () => oFile.click() }, 'Tải đề từ file hoặc ảnh bằng AI');
  const oFile = h('input', { type: 'file', id: 'ktFile', accept: '.docx,.pdf,.doc,image/*', multiple: true, class: 'hidden', onchange: async () => {
    const ds = [...oFile.files], f = ds[0]; oFile.value = ''; if (!f) return;
    const viet = (chu, loai) => baoFile.replaceChildren(h('p', { class: loai || 'muted', style: 'margin-top:10px' }, chu));
    nutFile.disabled = true; viet('Đang đọc file…');
    try {
      const kq = await DocDe.doc(ds, viet), { quet, muc } = kq, sot = kq.uoc > kq.cau.length ? `File có khoảng ${kq.uoc} câu nhưng máy chỉ tách được ${kq.cau.length} câu. Bạn so lại với đề gốc, câu thiếu thì thêm bằng tay.` : ''; let cau = kq.cau;
      const daCo = d.questions.filter(c => c.hoi.trim() || c.hinh?.length || (c.da || []).some(x => x.trim())).length;
      if (muc.length > 1) { const chon = await chonPhan(muc, 100 - daCo); if (!chon) { baoFile.replaceChildren(); return; } cau = cau.filter(c => chon.has(c.muc)); }
      else if (cau.length + daCo > 100) viet(`Đề có ${cau.length} câu, mỗi bài tối đa 100 câu.`);
      d.questions = d.questions.filter(c => c.hoi.trim() || c.hinh?.length || (c.da || []).some(x => x.trim()));       // bỏ các câu còn trống
      const tu = d.questions.length; d.questions.push(...cau.map(({ dan, tenPhan, ...c }) => ({ id: ktMa(), ...c, phan: dan || tenPhan ? { ten: tenPhan || '', dan: dan || '' } : null, hinh: (c.hinh || []).map(ktHinhMoi), hinhDa: c.hinhDa ? c.hinhDa.map(ktHinhMoi) : null }))); ktChungPhan(d.questions);
      if (!d.title.trim()) { d.title = f.name.replace(/\.[^.]+$/, '').replace(/[_\s]+/g, ' ').trim().slice(0, 150); document.getElementById('ktTen').value = d.title; }
      doi(); ve();
      const nap = new Set(d.questions.slice(tu));
      veBao = () => {                                                        // tính lại mỗi khi xóa câu, để số câu trong lời nhắc luôn đúng
        const con = d.questions.filter(c => nap.has(c)), so2 = f => d.questions.map((c, i) => nap.has(c) && f(c) ? i + 1 : 0).filter(Boolean), thieu = so2(c => c.loai === 'tn' && c.dung == null && !c.lo), xem = so2(c => c.canh?.length && !c.lo), nghi = so2(c => c.lo), tn = con.filter(c => c.loai === 'tn').length;
        baoFile.replaceChildren(nghi.length ? h('div', { class: 'canh lo', id: 'ktNghi' }, h('b', {}, `Có thể lời giải bị lẫn vào đề: câu ${ktGopSo(nghi)}.`), h('p', {}, 'Học sinh sẽ đọc được nếu bạn để lại. Các câu này được viền đỏ ở dưới.'),
          h('div', { class: 'row', style: 'margin-top:8px' }, h('button', { type: 'button', class: 'btn sm danger', id: 'ktXoaNghi', onclick: () => { d.questions = d.questions.filter(c => !(nap.has(c) && c.lo)); doi(); ve(); veBao(); } }, `Xóa ${nghi.length} câu này`), h('button', { type: 'button', class: 'btn sm', onclick: () => dsCau.querySelector('.card.nghi')?.scrollIntoView({ block: 'center' }) }, 'Xem câu đầu tiên'))) : '',
        h('div', { class: sot || thieu.length || xem.length || quet ? 'canh' : 'xong' }, h('b', {}, `Đã đọc ${con.length} câu: ${tn} trắc nghiệm, ${con.length - tn} tự luận.`), sot ? h('p', {}, sot) : null,
          thieu.length ? h('p', {}, thieu.length === tn ? 'File không ghi đáp án đúng, bạn chọn đáp án cho từng câu trắc nghiệm.' : `${thieu.length} câu chưa có đáp án: câu ${ktGopSo(thieu)}. Máy để trống vì không chắc, bạn chọn giúp.`) : null,
          xem.length ? h('p', {}, `Cần so lại với đề gốc: câu ${ktGopSo(xem)}.`) : null,
          quet ? h('p', {}, 'Đề là ảnh quét nên chữ, dấu và công thức có thể sai. Hãy đọc lại từng câu.') : null, h('p', {}, 'Xem lại rồi bấm Lưu đề.')));
      }; veBao();
    } catch (x) { console.warn(x); viet(/Failed to fetch|NetworkError|Load failed|dynamically imported/i.test(x.message) ? 'Không tải được phần đọc file. Kiểm tra Internet rồi thử lại.' : x.message, 'err'); }
    finally { nutFile.disabled = false; }
  } });
  // Hẹn giờ mở: sửa được tới khi đề mở
  const oHen = h('input', { class: 'field', id: 'ktMoLuc', type: 'datetime-local', style: 'width:auto', value: d.mo_luc ? sangLocal(d.mo_luc) : '', oninput: ev => { d.mo_luc = ev.target.value ? new Date(ev.target.value).toISOString() : null; doi(); veHen(); } });
  const nutBoHen = h('button', { type: 'button', class: 'btn sm', id: 'ktBoHen', onclick: () => { oHen.value = ''; d.mo_luc = null; doi(); veHen(); } }, 'Bỏ hẹn giờ'), henChu = h('p', { class: 'muted', id: 'ktHenChu', style: 'margin-top:6px' });
  const veHen = () => { const t = d.mo_luc && new Date(d.mo_luc), phut = Number(d.minutes) || 0; nutBoHen.classList.toggle('hidden', !t);
    henChu.textContent = !t ? 'Để trống thì bạn tự bấm Bắt đầu trong phòng họp.' : t <= Date.now() ? 'Giờ này đã qua, bạn chọn giờ khác.' : `Đề tự mở lúc ${fmt(t)} và hết giờ lúc ${ktGio(+t + phut * 60000)}. Bạn cần mở phòng họp trước giờ đó.`; };
  veHen();
  ve();
  return [ktVe(), h('form', { id: 'ktSoan', onsubmit: act(async () => { await luu(); toast('Đã lưu đề.'); await moLop(lop, 'kt'); }, err) },
    h('div', { class: 'card' }, h('label', { class: 'l', for: 'ktTen', style: 'margin-top:0' }, 'Tên bài kiểm tra'),
      h('input', { class: 'field', id: 'ktTen', maxlength: 150, value: d.title, placeholder: 'VD: Kiểm tra 15 phút chương 1', oninput: ev => { d.title = ev.target.value; doi(); } }),
      h('label', { class: 'l', for: 'ktPhut' }, 'Thời gian làm bài (phút)'),
      h('input', { class: 'field nho', id: 'ktPhut', type: 'number', min: 1, max: 180, value: d.minutes, oninput: ev => { d.minutes = ev.target.value; doi(); veHen(); } }),
      st.coHen ? [h('label', { class: 'l', for: 'ktMoLuc' }, 'Giờ mở đề'), h('div', { class: 'row', style: 'flex-wrap:wrap' }, oHen, nutBoHen), henChu] : null,
      h('div', { style: 'margin-top:12px' }, tuy('shuffle', 'Trộn thứ tự câu hỏi và đáp án', 'Mỗi em nhận một thứ tự khác nhau. Riêng phần nghe giữ nguyên thứ tự câu hỏi.'),
        tuy('monitor', 'Giám sát khi làm bài', 'Báo về máy bạn khi học sinh rời tab, không có ai hoặc có nhiều người trước camera, quay mặt đi hoặc hay nhìn xuống, có thể đang cầm điện thoại, làm bài quá nhanh.'))),
    h('div', { class: 'card' }, h('div', { class: 'row' }, h('div', { class: 'grow', style: 'flex-basis:240px' }, h('h3', {}, 'Có sẵn đề?'), h('p', { class: 'muted' }, 'Nhận file Word, PDF hoặc ảnh (JPG, PNG). Máy tự tách câu hỏi, bạn xem lại trước khi lưu.')), nutFile, oFile), baoFile),
    dsCau,
    h('div', { class: 'row' }, h('button', { type: 'button', class: 'btn', id: 'ktThemTN', onclick: () => them('tn') }, '+ Câu trắc nghiệm'),
      h('button', { type: 'button', class: 'btn', id: 'ktThemTL', onclick: () => them('tl') }, '+ Câu tự luận'), h('button', { type: 'button', class: 'btn', id: 'ktThemPhanMoi', onclick: themPhan }, '+ Phần mới'), h('span', { class: 'grow', style: 'text-align:right' }, 'Tổng: ', tong)), err,
    h('div', { class: 'row', style: 'margin-top:18px' }, e.id ? ktNutXoa(e) : null, h('span', { class: 'grow' }),
      h('button', { type: 'button', class: 'btn', id: 'ktMoPhong', onclick: act(async () => {
        await luu();
        if (st.live[lop]) { toast('Đã lưu đề. Phòng họp đang mở: bấm nút Kiểm tra ở thanh dưới của phòng họp.'); return moLop(lop, 'kt'); }
        moPhong(`phong/?chu-tri&ngay&kt&lop=${lop}&ten=${encodeURIComponent(d.title.trim().slice(0, 120))}`);
      }, err) }, 'Lưu và mở phòng họp'),
      h('button', { class: 'btn primary', id: 'ktLuu', type: 'submit' }, 'Lưu đề')))];
}
window.addEventListener('beforeunload', ev => { if (st.ktDo) { ev.preventDefault(); ev.returnValue = ''; } });

async function ktBangDiem(e) {
  const hs = await run(sb.rpc('kt_bang', { p_exam: e.id }));      // hết giờ mà chưa thu thì hàm này chốt bài luôn
  const mo = ktMo(e), coTL = e.questions.some(c => c.loai === 'tl'), coTN = e.questions.some(c => c.loai === 'tn'), tong = ktTong(e.questions);
  const lam = hs.filter(x => x.started_at), nhanh = tocDoLamBai(e.questions, lam);
  for (const x of hs) x.nhanh = nhanh.get(x.student_id) || [];
  const con = lam.filter(x => x.con_cham).length, goi = (ham, p, bao) => act(async () => { await run(sb.rpc(ham, { p_exam: e.id, ...p })); toast(bao); await veLop(); });
  return [ktVe(), h('div', { class: 'card' }, h('div', { class: 'row' }, h('div', { class: 'grow' }, h('h3', {}, e.title),
    h('p', { class: 'muted', id: 'ktTinhTrang' }, mo ? `Đang làm, hết giờ lúc ${ktGio(e.ends_at)}. ${lam.filter(x => x.submitted_at).length}/${hs.length} em đã nộp.`
      : e.published_at ? 'Học sinh đã xem được điểm.' : !lam.length ? 'Không có em nào làm bài này.' : con ? `Còn ${con} bài cần chấm tự luận.` : 'Đã chấm xong, học sinh chưa thấy điểm.')),
    mo ? [h('button', { class: 'btn sm', onclick: goi('kt_them_gio', { p_phut: 5 }, 'Đã thêm 5 phút cho cả lớp.') }, '+ 5 phút'),
      h('button', { class: 'btn sm danger', id: 'ktThu', onclick: ev => { if (confirm('Thu bài ngay? Bài đang làm sẽ được nộp luôn.')) goi('kt_thu_bai', {}, 'Đã thu bài.')(ev); } }, 'Thu bài ngay')]
      : e.published_at ? null : h('button', { class: 'btn primary', id: 'ktCongBo', disabled: con > 0 || !lam.length, onclick: goi('kt_cong_bo', {}, 'Đã công bố điểm cho học sinh.') }, 'Công bố điểm'))),
  hs.length ? h('div', { class: 'card bang' }, h('table', { id: 'ktBang' },
    h('thead', {}, h('tr', {}, ['Học sinh', coTN && 'Trắc nghiệm', coTL && 'Tự luận', 'Tổng', 'Cảnh báo', ''].filter(t => t !== false).map(t => h('th', {}, t)))),
    h('tbody', {}, hs.map(x => h('tr', { 'data-hs': x.student_id }, h('td', {}, x.full_name),
      !x.started_at ? h('td', { class: 'muted', colspan: 5 }, mo ? 'Chưa vào làm' : 'Không làm bài') : mo ? h('td', { class: 'muted', colspan: 5 }, x.submitted_at ? 'Đã nộp' : `Đang làm, ${x.answered}/${e.questions.length} câu`)
        : [coTN && h('td', { class: 'd' }, so(x.score_tn)), coTL && h('td', { class: 'd' }, x.con_cham ? h('span', { class: 'chip a' }, 'Chưa chấm') : so(x.score_tl)),
          h('td', { class: 'd' }, h('b', {}, x.con_cham ? '–' : so(Number(x.score_tn) + Number(x.score_tl)) + '/' + so(tong))),
          h('td', {}, x.flags.length + x.nhanh.length ? h('span', { class: 'chip a' }, x.flags.length + x.nhanh.length + ' cảnh báo') : 'Không'),
          h('td', {}, h('button', { class: 'btn sm', 'data-cham': x.student_id, onclick: () => ktHopCham(e, x) }, x.con_cham ? 'Chấm' : 'Xem bài'))]))))) : h('div', { class: 'empty' }, 'Nhóm chưa có học sinh.'),
  mo ? null : h('div', { class: 'row', style: 'justify-content:flex-end' }, ktNutXoa(e))];
}
// Từng câu kèm bài làm; cham(c) trả về ô nhập điểm cho câu tự luận (giáo viên)
function ktXemBai(cau, tl, diem, cham) {
  return cau.map((c, i) => {
    const v = tl[c.id], dung = c.loai === 'tn' && v === String(c.dung);
    const p = HinhDe.tach(c.hoi).phan, phan = p && HinhDe.khoaPhan(c.hoi) !== HinhDe.khoaPhan(cau[i - 1]?.hoi) ? HinhDe.theDan(p.ten, p.dan) : null;      // cả nhóm câu chỉ hiện lời dẫn một lần
    return h('div', { class: 'card xem' }, phan, h('p', { class: 'pre' }, h('b', {}, `Câu ${i + 1}. `), HinhDe.ve(sb, c.hoi)),
      c.loai === 'tn' ? h('p', { class: 'pre ' + (dung ? 'dung' : 'sai') }, v == null ? 'Bỏ trống' : [HinhDe.ve(sb, c.da[v], 'Đáp án đã chọn'), dung ? ' (đúng)' : ' (sai)'], dung ? null : ['. Đáp án: ', HinhDe.ve(sb, c.da[c.dung], 'Đáp án đúng')])
        : [h('p', { class: 'pre lam' }, v || 'Bỏ trống'), v && cham ? cham(c) : h('p', { class: 'muted' }, `Điểm: ${so(diem[c.id] || 0)}/${so(c.diem)}`)]);
  });
}
function ktHopCham(e, x) {
  const nhap = new Map(), err = h('p', { class: 'err', role: 'alert' }), nx = h('textarea', { class: 'field', id: 'ktNhanXet', maxlength: 5000, value: x.feedback });
  const d = hop(x.full_name, h('p', { class: 'muted', style: 'margin-top:4px' }, `Nộp lúc ${fmt(x.submitted_at)}. Trắc nghiệm ${so(x.score_tn)} điểm.`),
    x.nhanh.map(f => h('div', { class: 'canh' }, f.chu + '.')),
    x.flags.map(f => h('div', { class: 'canh' }, `${f.viec}, lúc ${ktGio(f.luc)}` + (f.da_xem ? '' : '. Chưa xem lại.'))),
    h('form', { novalidate: true, onsubmit: act(async () => {
      const diem = {};
      for (const [c, o] of nhap) {
        const t = o.value.trim().replace(',', '.'), g = Number(t);
        if (!t || !(g >= 0 && g <= Number(c.diem))) { o.focus(); throw new Error(`Nhập điểm từ 0 đến ${so(c.diem)}.`); }
        diem[c.id] = Math.round(g * 100) / 100;
      }
      await run(sb.rpc('kt_cham', { p_exam: e.id, p_student: x.student_id, p_diem: diem, p_nhan_xet: nx.value.trim() }));
      d.close(); toast('Đã lưu điểm của ' + x.full_name + '.'); await veLop();
    }, err) }, ktXemBai(e.questions, x.answers, x.scores, c => {
      const o = h('input', { class: 'field nho', inputmode: 'decimal', 'data-diem': c.id, 'aria-label': 'Điểm câu tự luận', value: x.scores[c.id] != null ? so(x.scores[c.id]) : '' });
      nhap.set(c, o); return h('label', { class: 'row' }, 'Điểm', o, '/ ' + so(c.diem));
    }), h('label', { class: 'l', for: 'ktNhanXet' }, 'Nhận xét (không bắt buộc)'), nx, err,
      h('div', { class: 'foot' }, nutHuy(), h('button', { class: 'btn primary', type: 'submit', id: 'ktLuuDiem' }, 'Lưu điểm'))));
}

/* ---------- Học sinh ---------- */
async function ktCuaToi() {
  const [ds, sap] = await Promise.all([run(sb.rpc('kt_cua_toi', { p_class: st.cls.id })), st.coHen ? run(sb.rpc('kt_sap_toi', { p_class: st.cls.id })).catch(() => []) : []]), hopMo = st.live[st.cls.id];
  const lich = sap.map(e => h('div', { class: 'item', 'data-hen': e.id }, h('span', { class: 'two' }, h('b', {}, e.title), h('small', {}, `${e.so_cau} câu, ${e.minutes} phút. Vào phòng họp trước giờ mở.`)),
    h('span', { class: 'chip b' }, new Date(e.mo_luc) > new Date(e.bay_gio) ? 'Mở lúc ' + fmt(e.mo_luc) : 'Chờ giáo viên mở')));
  return ds.length || lich.length ? [ds.length ? donLuuY() : null, ...ds.filter(e => e.dang_mo), ...lich, ...ds.filter(e => !e.dang_mo)].map(e => {
    if (!e || e instanceof Node) return e;
    if (e.dang_mo) return h('div', { class: 'card on', 'data-kt': e.id }, h('div', { class: 'row' }, h('div', { class: 'grow' }, h('h3', {}, e.title),
      h('p', { class: 'muted' }, e.nop_luc ? 'Bạn đã nộp lúc ' + ktGio(e.nop_luc)
        : (e.vao_luc ? `Đã trả lời ${e.so_lam}/${e.so_cau} câu, ` : `${e.so_cau} câu, `) + `còn ${Math.max(1, Math.ceil((new Date(e.het_luc) - new Date(e.bay_gio)) / 60000))} phút.`)),
    hopMo ? h('button', { class: 'btn primary', id: 'ktVao', onclick: () => moPhong('phong/?ngay#' + hopMo.code) }, e.nop_luc ? 'Về phòng họp' : e.vao_luc ? 'Vào làm tiếp' : 'Vào làm bài')
      : e.nop_luc ? null : h('span', { class: 'muted' }, 'Chờ giáo viên mở phòng họp')));
    const xem = e.da_cong_bo && e.vao_luc;
    return h(xem ? 'button' : 'div', { class: 'item', 'data-kt': e.id, onclick: xem ? () => moLop(st.cls.id, 'kt', e.id) : null },
      h('span', { class: 'two' }, h('b', {}, e.title), h('small', {}, e.nop_luc ? 'Nộp lúc ' + fmt(e.nop_luc) : 'Kết thúc lúc ' + fmt(e.het_luc))),
      xem ? h('span', { class: 'chip g' }, `${so(e.diem)}/${so(e.tong)} điểm`) : h('span', { class: 'chip ' + (e.vao_luc ? 'a' : '') }, e.vao_luc ? 'Chờ công bố điểm' : 'Không làm bài'));
  }) : [h('div', { class: 'empty' }, h('span', { class: 'hinh' }, ic('kt')), 'Chưa có bài kiểm tra nào. Khi giáo viên bắt đầu, đề hiện ngay trong phòng họp.')];
}
async function ktKetQua() {
  const k = await run(sb.rpc('kt_ket_qua', { p_exam: st.bai }));
  return [ktVe(), h('div', { class: 'card', id: 'ktDiem' }, h('div', { class: 'row' }, h('div', { class: 'grow' }, h('h3', {}, k.title), h('p', { class: 'muted' }, 'Nộp lúc ' + fmt(k.nop_luc))),
    h('span', { class: 'grade' }, `${so(k.diem)}/${so(k.tong)}`)), k.feedback ? h('p', { class: 'pre', style: 'margin-top:10px' }, 'Nhận xét: ' + k.feedback) : null),
  ktXemBai(k.questions, k.answers, k.scores)];
}
