'use strict';
/* =========================================================
   HÌNH TRONG ĐỀ KIỂM TRA (dùng chung cho trang lớp và phòng họp)
   Hình nằm trong kho riêng "de-bai" của lớp; trong câu hỏi và đáp án chỉ ghi [[hinh:<mã lớp>/kt-<mã>.webp]] ở đầu.
   ========================================================= */
const HinhDe = (() => {
  const R = /\[\[hinh:([0-9a-f-]{36}\/kt-[0-9a-f-]{36}\.(?:webp|png))\]\]\n?/g, HAN = 4 * 3600;      // link xem hình dùng được 4 giờ, dài hơn một bài kiểm tra
  const tach = s => { const hinh = []; return { chu: String(s ?? '').replace(R, (_, p) => { hinh.push(p); return ''; }), hinh }; };
  const gop = (hinh, chu) => hinh.map(p => `[[hinh:${p}]]\n`).join('') + chu;
  const cua = cau => cau.flatMap(c => [c.hoi, ...(c.da || [])].flatMap(s => tach(s).hinh));       // mọi hình của một đề
  const kho = new Map(); let hang = null;                                   // gom các hình cần xem vào một lần hỏi máy chủ
  function link(sb, p) {
    if (!kho.has(p)) {
      if (!hang) { const h = hang = { ds: [] }; h.xong = Promise.resolve().then(async () => { hang = null; const { data, error } = await sb.storage.from('de-bai').createSignedUrls(h.ds, HAN); if (error) throw error; return new Map(data.map(x => [x.path, x.signedUrl])); }); }
      hang.ds.push(p); kho.set(p, hang.xong.then(m => { if (!m.get(p)) throw new Error('Không có hình'); return m.get(p); }).catch(e => { kho.delete(p); throw e; }));
    }
    return kho.get(p);
  }
  function the(sb, p, mota = 'Hình của câu hỏi') {                          // thẻ hình; mạng chập chờn thì tự thử lại
    const i = document.createElement('img'); i.className = 'hinh-de'; i.alt = mota; let lan = 0;
    const nap = () => link(sb, p).then(u => { i.src = u; }, () => hong()), hong = () => { kho.delete(p); if (++lan <= 5) setTimeout(nap, 1500 * lan); else i.alt = 'Không tải được hình'; };
    i.onerror = hong; nap(); return i;
  }
  const ve = (sb, s, mota) => { const { chu, hinh } = tach(s); return [...hinh.map(p => the(sb, p, mota)), ...CongThuc.ve(chu)]; };
  return { tach, gop, cua, link, the, ve };
})();
