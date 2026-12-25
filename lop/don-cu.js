/* ---------- Reset điểm mỗi tháng: xóa bài và điểm cũ (giáo viên) ----------
   Ngày 1 mỗi tháng xóa các bài đã quá 30 ngày kể từ lần giao, hạn nộp, nộp hoặc chấm cuối cùng. Chạy trong trang của giáo viên khi mở nhóm lớp.
   Đã xóa là mất hẳn, nên:
   - Bài chỉ bị xóa khi giáo viên đã thấy thông báo ít nhất 3 ngày. Ai không mở web trong mấy ngày đó thì thấy thông báo ở lần mở sau, và có thêm 3 ngày.
   - Bài còn người chưa chấm, bài kiểm tra chưa công bố điểm, đề chưa dùng: không xóa.
   - Ngay trước khi xóa, web tự tải bảng điểm về máy. Không tạo được bảng điểm thì không xóa.
   - Đồng hồ của máy sai so với máy chủ thì không xóa. */
const DON_NGAY = 864e5, DON_GIU = 30 * DON_NGAY, DON_BAO = 5 * DON_NGAY, DON_NHAC = 3 * DON_NGAY;
const DON_LUU_Y = 'Lưu ý: điểm sẽ được reset mỗi tháng. Vào ngày 1, bài đã quá 30 ngày được làm trống, gồm cả điểm và file nộp, không lấy lại được. Web báo trước vài ngày để bạn tải bảng điểm về máy.';
const DON_LUU_Y_HS = 'Lưu ý: điểm sẽ được reset mỗi tháng, bài đã quá 30 ngày không xem lại được nữa. Cần giữ thì bạn lưu lại trước.';
const donLuuY = () => h('p', { class: 'muted nhac', 'data-luu-y': '', style: 'margin:-4px 0 14px' }, laGV() ? DON_LUU_Y : DON_LUU_Y_HS);
function gioDon() { return Date.now(); }

// Đợt xóa đang xét: còn 5 ngày tới ngày 1 thì tính cho ngày 1 sắp tới, không thì tính ngày 1 của tháng này
function donKy(bay) {
  const d = new Date(bay), sau = +new Date(d.getFullYear(), d.getMonth() + 1, 1);
  return bay >= sau - DON_BAO ? sau : +new Date(d.getFullYear(), d.getMonth(), 1);
}
async function donDongHoDung() {
  const { data } = await sb.auth.getSession(), k = data.session?.access_token.split('.')[1];
  const { iat, exp } = JSON.parse(atob(k.replace(/-/g, '+').replace(/_/g, '/'))), s = Date.now() / 1000;       // giờ máy chủ ghi trong phiên đăng nhập
  return Number.isFinite(iat) && s > iat - 600 && s < Math.max(exp, iat + 3600) + 3600;
}
async function donTim(c, bay) {
  const moc = donKy(bay) - DON_GIU, cu = (...t) => Math.max(...t.filter(Boolean).map(x => +new Date(x))) < moc;
  const [bai, de] = await Promise.all([run(sb.from('assignments').select('id,title,created_at,due_at').eq('class_id', c.id)),
    st.coKT ? run(sb.from('exams').select('id,title,started_at,ends_at,published_at').eq('class_id', c.id)) : []]);
  const xoa = [], cho = [];
  for (const b of bai.filter(b => cu(b.created_at, b.due_at))) {
    const nop = await run(sb.from('submissions').select('submitted_at,graded_at').eq('assignment_id', b.id));
    if (nop.some(s => !s.graded_at)) cho.push(b); else if (cu(b.created_at, ...nop.flatMap(s => [s.submitted_at, s.graded_at]))) xoa.push({ id: b.id, ten: b.title, bang: 'assignments' });
  }
  for (const e of de.filter(e => e.started_at && cu(e.started_at, e.ends_at))) if (!e.published_at) cho.push(e); else if (cu(e.published_at)) xoa.push({ id: e.id, ten: e.title, bang: 'exams' });
  return { xoa, cho: cho.length };
}
async function donXoaFile(bucket, ds) { for (let i = 0; i < ds.length; i += 100) await run(sb.storage.from(bucket).remove(ds.slice(i, i + 100))); }     // lỗi thì dừng, không xóa tiếp
async function donXoa(x) {
  if (x.bang === 'exams') {
    const [e] = await run(sb.from('exams').select('questions').eq('id', x.id)); if (e) await donXoaFile('de-bai', HinhDe.cua(e.questions));
  } else {
    const [[b], nop] = await Promise.all([run(sb.from('assignments').select('files').eq('id', x.id)), run(sb.from('submissions').select('files').eq('assignment_id', x.id))]);
    await donXoaFile('bai-nop', nop.flatMap(s => s.files.map(f => f.path))); if (b) await donXoaFile('de-bai', b.files.map(f => f.path));
  }
  await run(sb.from(x.bang).delete().eq('id', x.id));
}
// Ngày xóa của từng bài, ghi lại lúc thông báo hiện lên. Trình duyệt không cho lưu thì không bao giờ tới lượt xóa
function donHen(c, xoa, bay) {
  const khoa = 'don-' + c.id; let cu = {}; try { cu = JSON.parse(localStorage.getItem(khoa)) || {}; } catch { /* chưa có */ }
  const hen = Object.fromEntries(xoa.map(x => [x.id, cu[x.id] || Math.max(donKy(bay), bay + DON_NHAC)]));
  try { if (xoa.length) localStorage.setItem(khoa, JSON.stringify(hen)); else localStorage.removeItem(khoa); } catch { return Object.fromEntries(xoa.map(x => [x.id, Math.max(donKy(bay), bay + DON_NHAC)])); }
  return hen;
}
function donVe(c) {
  const o = document.getElementById('don'), d = st.don?.[c.id]; if (!o || st.cls?.id !== c.id) return;
  const ngay = t => { const x = new Date(t); return String(x.getDate()).padStart(2, '0') + '/' + String(x.getMonth() + 1).padStart(2, '0'); };
  const con = d ? d.xoa.filter(x => !d.daXoa?.includes(x.id)) : [];
  o.replaceChildren(...[
    d?.daXoa?.length ? h('div', { class: 'card', id: 'donXong' }, h('h3', {}, `Đã reset điểm của ${d.daXoa.length} bài cũ theo lịch mỗi tháng`), h('p', { class: 'muted' }, 'Web đã tải bảng điểm về máy trước khi reset, bạn xem trong thư mục Tải xuống.')) : null,
    con.length ? h('div', { class: 'card don', id: 'donBao', role: 'status' },
      h('h3', {}, `Từ ngày ${ngay(Math.min(...con.map(x => d.hen[x.id])))}, điểm của ${con.length} bài cũ sẽ được reset`),
      h('p', {}, 'Điểm, nhận xét, bài làm, file nộp và cả đề của các bài này sẽ mất hẳn, không lấy lại được. Hãy tải bảng điểm về máy trước ngày đó.'),
      h('p', { class: 'muted' }, con.slice(0, 8).map(x => (x.bang === 'exams' ? 'Kiểm tra: ' : '') + x.ten).join(', ') + (con.length > 8 ? ` và ${con.length - 8} bài khác` : '')),
      d.cho ? h('p', { class: 'muted' }, `${d.cho} bài cũ khác chưa chấm xong hoặc chưa công bố điểm nên chưa bị reset.`) : null,
      h('div', { class: 'row', style: 'margin-top:12px' }, nutBangDiem())) : null].filter(Boolean));
}
async function donCu() {
  const c = st.cls; if (!c || !laGV() || document.hidden) return;
  st.don ||= {}; const bay = gioDon(), cu = st.don[c.id];
  if (cu && bay - cu.luc < 6e5) { donVe(c); if (st.bai || cu.hong) return; } else {
    if (st.donTim === c.id) return;
    st.donTim = c.id;
    try { const kq = await donTim(c, bay); if (st.cls?.id !== c.id || document.hidden) return; st.don[c.id] = { luc: bay, daXoa: cu?.daXoa, ...kq, hen: donHen(c, kq.xoa, bay) }; donVe(c); } finally { st.donTim = null; }
  }
  const d = st.don[c.id], toi = d.xoa.filter(x => d.hen[x.id] <= bay && !d.daXoa?.includes(x.id));
  if (!toi.length || st.bai || st.dangDon || document.querySelector('dialog') || !await donDongHoDung()) return;
  st.dangDon = true;
  try {
    const moi = await donTim(c, bay), chac = toi.filter(x => moi.xoa.some(y => y.id === x.id));        // xem lại lần cuối: có thể vừa có em nộp hoặc vừa sửa hạn
    if (!chac.length || st.cls?.id !== c.id) return;
    await taiBangDiem();
    for (const x of chac) { await donXoa(x); (d.daXoa ||= []).push(x.id); }
  } catch (e) { d.hong = true; console.warn('Chưa xóa được bài cũ:', e); } finally { st.dangDon = false; }
  if (st.cls?.id === c.id && d.daXoa?.length) { if (st.bai || st.ktDo || document.querySelector('dialog')) donVe(c); else await veLop(); }
}
