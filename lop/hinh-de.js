'use strict';
/* =========================================================
   HÌNH TRONG ĐỀ KIỂM TRA (dùng chung cho trang lớp và phòng họp)
   Hình nằm trong kho riêng "de-bai" của lớp; trong câu hỏi và đáp án chỉ ghi [[hinh:<mã lớp>/kt-<mã>.webp]] ở đầu.
   Phần (Part 1, Part 2…) ghi trước câu hỏi: [[phan:<phần thứ mấy>.<câu thứ mấy, chỉ ghi ở phần nghe>|<tên>|<file âm thanh>|<số lượt nghe>]]lời dẫn, bài đọc[[/phan]]
   ========================================================= */
const HinhDe = (() => {
  const R = /\[\[hinh:([0-9a-f-]{36}\/kt-[0-9a-f-]{36}\.(?:webp|png))\]\]\n?/g, HAN = 4 * 3600;      // link xem hình dùng được 4 giờ, dài hơn một bài kiểm tra
  const R_PHAN = /^\[\[phan:(\d{1,3})(?:\.(\d{1,3}))?\|([^\]|\n]*)(?:\|([0-9a-f-]{36}\/kt-[0-9a-f-]{36}\.[a-z0-9]{2,4})\|(\d{1,2}))?\]\]([\s\S]*?)\[\[\/phan\]\]\n?/;
  const tach = s => {
    const hinh = []; let phan = null;
    const chu = String(s ?? '').replace(R_PHAN, (_, so, stt, ten, nghe, lan, dan) => { phan = { so: Number(so), stt: stt == null ? null : Number(stt), ten, dan, nghe: nghe || null, lan: Number(lan) || 0 }; return ''; }).replace(R, (_, p) => { hinh.push(p); return ''; });
    return { chu, hinh, phan };
  };
  // so: phần thứ mấy trong đề, để máy học sinh xếp đúng thứ tự dù câu hỏi đã trộn
  // stt: phần nghe không xáo câu, vì câu hỏi đi theo thứ tự của bài nghe
  const gopPhan = p => p ? `[[phan:${p.so || 0}${p.stt == null ? '' : '.' + p.stt}|${String(p.ten || '').replace(/[[\]|\n]/g, ' ').trim()}${p.nghe ? `|${p.nghe}|${p.lan || 0}` : ''}]]${String(p.dan || '').replace(/\[\[\/?phan[^\]]*\]\]/g, '').trim()}[[/phan]]\n` : '';
  const gop = (hinh, chu, phan) => gopPhan(phan) + hinh.map(p => `[[hinh:${p}]]\n`).join('') + chu;
  const cua = cau => [...new Set(cau.flatMap(c => [c.hoi, ...(c.da || [])].flatMap(s => { const t = tach(s); return t.phan?.nghe ? [...t.hinh, t.phan.nghe] : t.hinh; })))];       // mọi hình và âm thanh của một đề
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
  function theDan(ten, dan) {                                             // khung tên phần và lời dẫn, đứng riêng phía trên câu hỏi
    if (!ten && !dan) return null;
    const o = document.createElement('div'); o.className = 'phan-de';
    if (ten) { const b = document.createElement('b'); b.textContent = ten; o.append(b); }
    if (dan) { const p = document.createElement('div'); p.append(...CongThuc.ve(dan)); o.append(p); }
    return o;
  }
  const khoaPhan = s => { const { phan } = tach(s); return phan ? [phan.so, phan.ten, phan.dan].join('\n') : ''; };
  // Xếp câu thành từng tab theo tên phần. Trong một tab, các nhóm câu dùng chung bài đọc thì bài đọc chỉ hiện một lần
  function chiaTab(cau) {
    const nhom = new Map(); for (const c of cau) { const { phan } = tach(c.hoi), k = khoaPhan(c.hoi); if (!nhom.has(k)) nhom.set(k, { phan: phan || { so: 999, ten: '', dan: '' }, cau: [] }); nhom.get(k).cau.push(c); }
    for (const n of nhom.values()) n.cau = n.cau.map(c => [tach(c.hoi).phan?.stt, c]).sort((a, b) => a[0] == null || b[0] == null ? 0 : a[0] - b[0]).map(x => x[1]);
    const tab = [];
    for (const n of [...nhom.values()].sort((a, b) => a.phan.so - b.phan.so)) {
      let t = tab.at(-1); if (!t || !n.phan.ten || t.ten !== n.phan.ten) tab.push(t = { ten: n.phan.ten, khung: [], cau: [] });
      t.cau.push(...n.cau);
      const dong = n.phan.dan ? n.phan.dan.split('\n') : [], k = t.khung.at(-1), goc = k ? k.goc : []; let g = 0; while (g < dong.length && g < goc.length && dong[g] === goc[g]) g++;
      const them = { dan: dong.join('\n'), nghe: n.phan.nghe, lan: n.phan.lan, cau: n.cau };
      if (k && dong.slice(0, g).join('').length > 150) {
        if (!k.chung) { k.chung = dong.slice(0, g).join('\n'); k.nhom[0].dan = goc.slice(g).join('\n'); k.goc = dong.slice(0, g); } else if (g < k.goc.length) { t.khung.push({ goc: dong, chung: '', nhom: [them] }); continue; }
        them.dan = dong.slice(g).join('\n'); k.nhom.push(them);
      } else t.khung.push({ goc: dong, chung: '', nhom: [them] });
    }
    return tab;
  }
  return { tach, gop, cua, link, the, ve, theDan, khoaPhan, chiaTab };
})();
