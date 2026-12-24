'use strict';
/* =========================================================
   ĐỌC ĐỀ TỪ FILE WORD (.docx) HOẶC PDF
   Chạy hết trên máy giáo viên, file không được gửi đi đâu.
     - Word: tự mở file, giữ được gạch chân, tô màu, in đậm (để biết đáp án đúng), số thứ tự tự động, số mũ và công thức đơn giản.
     - PDF:  pdf.js lấy chữ. Trang là ảnh quét thì nhận dạng chữ bằng tesseract.js (tiếng Việt, tiếng Anh).
   Kết quả luôn cần giáo viên xem lại: câu nào không chắc đáp án thì để trống (dung = null), không đoán bừa.
   ========================================================= */
const DocDe = (() => {
  const CDN = 'https://cdn.jsdelivr.net/npm/', PDFJS = CDN + 'pdfjs-dist@4.10.38/build/', TESS = CDN + 'tesseract.js@5.1.1/dist/tesseract.esm.min.js';
  const GACH = 1, DO = 2, TO = 4, DAM = 8;                                 // cách đánh dấu của từng chữ
  /* Một dòng: t = chữ, f = cách đánh dấu của từng chữ, hinh / toan = có hình / có công thức, cung = hết dòng này là hết đoạn (Word) */
  const dong = cung => ({ t: '', f: [], cung: !!cung });
  const them = (d, s, f) => { for (let i = 0; i < s.length; i++) d.f.push(f || 0); d.t += s; };
  const cat = (d, a, b) => ({ ...d, t: d.t.slice(a, b), f: d.f.slice(a, b) });

  const MU = { 0: '⁰', 1: '¹', 2: '²', 3: '³', 4: '⁴', 5: '⁵', 6: '⁶', 7: '⁷', 8: '⁸', 9: '⁹', '+': '⁺', '-': '⁻', '−': '⁻', n: 'ⁿ' }, CHI = { 0: '₀', 1: '₁', 2: '₂', 3: '₃', 4: '₄', 5: '₅', 6: '₆', 7: '₇', 8: '₈', 9: '₉', '+': '₊', '-': '₋' };
  const doiChu = (s, bang, dau) => { const x = s.trim(); if (!x) return s; return [...x].every(c => bang[c]) ? s.replace(x, [...x].map(c => bang[c]).join('')) : dau + (x.length > 1 ? `(${x})` : x); };
  const mu = s => doiChu(s, MU, '^'), chi = s => doiChu(s, CHI, '_');

  /* ---------- Word ---------- */
  async function moZip(buf, can) {
    const v = new DataView(buf), u = new Uint8Array(buf), ra = {}; let e = buf.byteLength - 22;
    while (e >= 0 && v.getUint32(e, true) !== 0x06054b50) e--;
    if (e < 0) throw new Error('File này không phải Word .docx.');
    for (let i = v.getUint16(e + 10, true), p = v.getUint32(e + 16, true); i > 0; i--) {
      const kieu = v.getUint16(p + 10, true), nen = v.getUint32(p + 20, true), nT = v.getUint16(p + 28, true), o = v.getUint32(p + 42, true), ten = new TextDecoder().decode(u.subarray(p + 46, p + 46 + nT));
      if (can.includes(ten)) {
        const d = o + 30 + v.getUint16(o + 26, true) + v.getUint16(o + 28, true), b = new Blob([u.subarray(d, d + nen)]);
        ra[ten] = new DOMParser().parseFromString(await (kieu ? new Response(b.stream().pipeThrough(new DecompressionStream('deflate-raw'))) : b).text(), 'application/xml');
      }
      p += 46 + nT + v.getUint16(p + 30, true) + v.getUint16(p + 32, true);
    }
    return ra;
  }
  const con = (el, ten) => el ? [...el.children].find(c => c.localName === ten) : null, cac = (el, ten) => el ? [...el.children].filter(c => c.localName === ten) : [];
  const tt = (el, ten = 'val') => { if (el) for (const a of el.attributes) if (a.localName === ten) return a.value; return null; };
  const bat = el => !!el && !['0', 'false', 'none', 'off'].includes(tt(el) || '1');
  function laDo(m) { if (!/^[0-9a-f]{6}$/i.test(m || '')) return false; const [r, g, b] = [0, 2, 4].map(i => parseInt(m.slice(i, i + 2), 16)); return r >= 160 && g < 100 && b < 100; }
  function danhDau(rPr) {
    if (!rPr) return 0;
    const u = con(rPr, 'u'), nen = tt(con(rPr, 'shd'), 'fill'), hl = tt(con(rPr, 'highlight'));
    return (u && bat(u) ? GACH : 0) | (laDo(tt(con(rPr, 'color'))) ? DO : 0) | ((hl && !['none', 'white'].includes(hl)) || (/^[0-9a-f]{6}$/i.test(nen || '') && !/^f{6}$/i.test(nen)) ? TO : 0) | (bat(con(rPr, 'b')) ? DAM : 0);
  }
  // Công thức Word → chữ thường: phân số (a)/(b), căn √(a), mũ a²
  function toan(el) {
    const trong = x => x ? [...x.children].map(toan).join('') : '', ngoac = s => /^[\p{L}\d,.⁰-⁹²³¹]*$/u.test(s) ? s : `(${s})`, l = el.localName, p = t => trong(con(el, t));
    if (l === 't') return el.textContent;
    if (/Pr$/.test(l)) return '';
    if (l === 'f') return ngoac(p('num')) + '/' + ngoac(p('den'));
    if (l === 'sSup') return p('e') + mu(p('sup'));
    if (l === 'sSub') return p('e') + chi(p('sub'));
    if (l === 'sSubSup') return p('e') + chi(p('sub')) + mu(p('sup'));
    if (l === 'rad') return (p('deg') ? mu(p('deg')) : '') + '√' + ngoac(p('e'));
    if (l === 'd') { const b = con(el, 'dPr'); return (tt(con(b, 'begChr')) ?? '(') + cac(el, 'e').map(trong).join('; ') + (tt(con(b, 'endChr')) ?? ')'); }
    if (l === 'nary') return (tt(con(con(el, 'naryPr'), 'chr')) || '∫') + (p('sub') ? chi(p('sub')) : '') + (p('sup') ? mu(p('sup')) : '') + ' ' + p('e');
    if (l === 'm') return cac(el, 'mr').map(r => cac(r, 'e').map(trong).join(', ')).join('; ');
    return trong(el);
  }
  const LAMA = n => { let r = ''; for (const [v, c] of [[10, 'X'], [9, 'IX'], [5, 'V'], [4, 'IV'], [1, 'I']]) while (n >= v) { r += c; n -= v; } return r; };
  const soKieu = (n, k) => k === 'upperLetter' ? String.fromCharCode(64 + ((n - 1) % 26) + 1) : k === 'lowerLetter' ? String.fromCharCode(96 + ((n - 1) % 26) + 1) : k === 'upperRoman' ? LAMA(n) : k === 'lowerRoman' ? LAMA(n).toLowerCase() : k === 'bullet' || k === 'none' ? '' : String(n);
  async function docWord(buf) {
    const z = await moZip(buf, ['word/document.xml', 'word/numbering.xml', 'word/styles.xml']);
    if (!z['word/document.xml']) throw new Error('File này không phải Word .docx.');
    const kieuDoan = {}, mau = {}, danh = {}, dem = {};
    for (const s of z['word/styles.xml'] ? cac(z['word/styles.xml'].documentElement, 'style') : []) kieuDoan[tt(s, 'styleId')] = { num: con(con(s, 'pPr'), 'numPr'), r: danhDau(con(s, 'rPr')) };
    if (z['word/numbering.xml']) {
      const g = z['word/numbering.xml'].documentElement;
      for (const a of cac(g, 'abstractNum')) mau[tt(a, 'abstractNumId')] = Object.fromEntries(cac(a, 'lvl').map(l => [tt(l, 'ilvl'), { dau: Number(tt(con(l, 'start')) || 1), kieu: tt(con(l, 'numFmt')) || 'decimal', chu: tt(con(l, 'lvlText')) || '', f: danhDau(con(l, 'rPr')) }]));
      for (const n of cac(g, 'num')) danh[tt(n, 'numId')] = { goc: tt(con(n, 'abstractNumId')), lai: Object.fromEntries(cac(n, 'lvlOverride').filter(o => con(o, 'startOverride')).map(o => [tt(o, 'ilvl'), Number(tt(con(o, 'startOverride')))])) };
    }
    function nhan(pPr) {                                                    // số thứ tự tự động của Word: "Câu 1.", "A."
      const k = kieuDoan[tt(con(pPr, 'pStyle'))] || {}, num = con(pPr, 'numPr') || k.num, id = tt(con(num, 'numId')), i = Number(tt(con(num, 'ilvl')) || 0), n = danh[id], m = n && mau[n.goc];
      if (!m || !m[i]) return null;
      const d = dem[n.goc] || (dem[n.goc] = {});                            // các danh sách cùng mẫu đếm chung, trừ khi Word ghi rõ là đếm lại
      if (!(id in d)) { d[id] = 1; for (const [c, v] of Object.entries(n.lai)) d['c' + c] = v - 1; }
      d['c' + i] = (d['c' + i] ?? m[i].dau - 1) + 1;
      for (let c = i + 1; c < 9; c++) delete d['c' + c];
      return { t: m[i].kieu === 'bullet' ? '' : m[i].chu.replace(/%(\d)/g, (_, c) => { const l = m[c - 1] || m[i]; return soKieu(d['c' + (c - 1)] ?? l.dau, l.kieu); }), f: m[i].f | danhDau(con(pPr, 'rPr')) };
    }
    function doan(p) {
      const pPr = con(p, 'pPr'), goc = (kieuDoan[tt(con(pPr, 'pStyle'))] || {}).r || 0, ds = [dong()], cuoi = () => ds[ds.length - 1], n = nhan(pPr);
      if (n && n.t) them(cuoi(), n.t + ' ', n.f);
      const di = (el, f, cao) => {
        const l = el.localName;
        if (l === 'r') { const r = con(el, 'rPr'), ff = danhDau(r) | goc, c = tt(con(r, 'vertAlign')); if (bat(con(r, 'vanish'))) return; for (const k of el.children) di(k, ff, c); }
        else if (l === 't') them(cuoi(), cao === 'superscript' ? mu(el.textContent) : cao === 'subscript' ? chi(el.textContent) : el.textContent, f);
        else if (l === 'tab' || l === 'ptab') them(cuoi(), '\t');
        else if (l === 'br' || l === 'cr') { if (tt(el, 'type') !== 'page') ds.push(dong()); }
        else if (l === 'noBreakHyphen') them(cuoi(), '-', f);
        else if (l === 'sym') { const c = parseInt(tt(el, 'char') || '', 16); if (c) them(cuoi(), c >= 0xf000 ? '□' : String.fromCharCode(c), f), cuoi().toan = true; }
        else if (l === 'oMath' || l === 'oMathPara') { them(cuoi(), toan(el), f); cuoi().toan = true; }
        else if (['drawing', 'pict', 'object'].includes(l)) cuoi().hinh = true;
        else if (l === 'AlternateContent') { const c = con(el, 'Choice'); if (c) for (const k of c.children) di(k, f, cao); }
        else if (!['pPr', 'rPr', 'del', 'moveFrom', 'instrText', 'delText'].includes(l)) for (const k of el.children) di(k, f, cao);
      };
      for (const k of p.children) di(k, goc);
      cuoi().cung = true; return ds;
    }
    const khoi = el => [...el.children].flatMap(k => {
      if (k.localName === 'p') return doan(k);
      if (k.localName !== 'tbl') return ['sdt', 'sdtContent', 'customXml', 'ins'].includes(k.localName) ? khoi(k) : [];
      return cac(k, 'tr').flatMap(r => {
        const o = cac(r, 'tc').map(khoi);
        if (o.some(x => x.filter(d => d.t.trim() || d.hinh).length > 1)) return o.flat();
        const d = dong(true); o.forEach((x, i) => { if (i) them(d, '\t'); for (const y of x) { d.t += y.t; d.f.push(...y.f); d.hinh = d.hinh || y.hinh; d.toan = d.toan || y.toan; } }); return [d];     // mỗi ô một dòng: ghép cả hàng
      });
    });
    return khoi(con(z['word/document.xml'].documentElement, 'body'));
  }

  /* ---------- PDF ---------- */
  function ghepDong(items) {                                                // gom chữ cùng độ cao thành một dòng, chữ nhỏ nhô lên là số mũ
    const ds = [], chu = items.filter(i => i.str && i.str.trim()).map(i => ({ s: i.str, x: i.transform[4], y: i.transform[5], w: i.width, c: Math.hypot(i.transform[2], i.transform[3]) || 10 })).sort((a, b) => b.c - a.c);
    for (const c of chu) { const d = ds.find(d => Math.abs(d.y - c.y) < d.c * .5); if (d) d.o.push(c); else ds.push({ y: c.y, c: c.c, o: [c] }); }
    return ds.sort((a, b) => b.y - a.y).map(d => {
      const r = dong(); let het = null;
      for (const c of d.o.sort((a, b) => a.x - b.x)) {
        const nho = c.c < d.c * .85, s = nho && c.y - d.y > d.c * .15 ? mu(c.s) : nho && d.y - c.y > d.c * .08 ? chi(c.s) : c.s, ho = het == null ? 0 : c.x - het;
        them(r, (ho > d.c * 1.2 ? '\t' : ho > d.c * .15 && !/\s$/.test(r.t) ? ' ' : '') + s); het = c.x + c.w;
      }
      return r;
    });
  }
  async function docPdf(buf, bao) {
    const lib = await import(PDFJS + 'pdf.min.mjs'); lib.GlobalWorkerOptions.workerSrc = PDFJS + 'pdf.worker.min.mjs';
    let pdf; try { pdf = await lib.getDocument({ data: buf, isEvalSupported: false }).promise; } catch (e) { throw new Error(e.name === 'PasswordException' ? 'File PDF này có mật khẩu. Hãy bỏ mật khẩu rồi tải lại.' : 'Không mở được file PDF này.'); }
    if (pdf.numPages > 40) throw new Error('File dài quá 40 trang. Hãy tách riêng phần đề rồi tải lại.');
    const ds = []; let may = null, quet = false;
    try {
      for (let i = 1; i <= pdf.numPages; i++) {
        bao(`Đang đọc trang ${i}/${pdf.numPages}…`);
        const tr = await pdf.getPage(i), chu = ghepDong((await tr.getTextContent()).items);
        if (chu.reduce((n, d) => n + d.t.trim().length, 0) >= 20) { ds.push(...chu); continue; }
        bao(`Trang ${i}/${pdf.numPages} là ảnh quét, đang nhận dạng chữ…`); quet = true;                 // có thể mất vài giây mỗi trang
        if (!may) { const m = await import(TESS), T = m.default || m; may = await T.createWorker(['vie', 'eng']); }
        const k = tr.getViewport({ scale: 1 }), vp = tr.getViewport({ scale: Math.min(3, 2200 / k.width) }), c = document.createElement('canvas'); c.width = vp.width; c.height = vp.height;
        await tr.render({ canvasContext: c.getContext('2d'), viewport: vp }).promise;
        for (const t of (await may.recognize(c)).data.text.split('\n')) { const d = dong(); them(d, t); ds.push(d); }
      }
    } finally { if (may) await may.terminate(); pdf.destroy(); }
    return { ds, quet };
  }

  /* ---------- Tách câu ---------- */
  const DIEM = /[([]\s*(?:mỗi câu\s*)?(\d+(?:[.,]\d+)?)\s*(?:điểm|đ)\s*[)\]]/iu, so = s => Number(s.replace(',', '.'));
  const R_CAU = /^\s*(?:câu|bài|question)\s*(?:hỏi\s*)?(\d{1,3})(?!\d|\s*(?:đến|tới|và|,|-\s*\d|–\s*\d))\s*(?:[([][^)\]]{0,30}(?:điểm|đ|NB|TH|VD|VDC)[)\]])?\s*[.:)\-–]?\s*/iu, R_SO = /^\s*(\d{1,3})\s*[.)]\s*(?!\d)/u;
  const R_PHAN = /^\s*(?:phần\s+(?:[IVX]+|\d|[A-D])(?![\p{L}\d])|(?:[IVX]+|[A-D]|\d)\s*[.:)\-–]\s*(?:phần\s+)?(?:câu hỏi\s+)?(?:trắc nghiệm|tự luận)|(?:phần\s+)?(?:trắc nghiệm|tự luận)\s*(?:[:(]|$))/iu;
  const R_KHOA = /^[\s\-–—*.]*(?:b[ảằẳăâa]ng\s+)?(?:đáp\s*[áâ]n|hướng\s*dẫn\s*chấm|hướng\s*dẫn\s*giải)/iu, R_DA1 = /^\s*(?:=>|→|⇒)?\s*(?:đáp\s*án|đ\/?a|chọn|answer)(?:\s+đúng)?(?:\s+là)?(?:\s+câu)?\s*[:.]?\s*([A-H])(?![\p{L}\d])/iu;
  const R_GIAI = /^\s*(?:lời\s*giải|hướng\s*dẫn(?:\s*giải)?|giải\s*thích|giải\s*chi\s*tiết)\s*[:.]?|^\s*giải\s*[:.]?\s*$/iu, R_RAC = /^\s*(?:trang\s*\d+\s*(?:\/\s*\d+)?.*|mã đề.*|\d+\s*\/\s*\d+|[-–—_.*\s]+)$/iu, R_HET = /^[\s\-–—_.*(]*hết[\s\-–—_.*)]*$/iu;

  function timDapAn(d, tu) {                                                // vị trí các chữ A. B. C. D. liên tiếp nhau trong một dòng
    const ra = [], re = /(^|\s)(\*?)([A-Ha-h])\s*[.):](\*?)(?=\s|\S|$)/gu; let m, muon = tu, thuong = null;
    while ((m = re.exec(d.t))) {
      const c = m[3].toUpperCase().charCodeAt(0) - 65, la = m[3] !== m[3].toUpperCase();
      if (c !== muon || (thuong !== null && la !== thuong)) { re.lastIndex = m.index + m[0].length - (m[4] ? 1 : 0); continue; }
      thuong = la; ra.push({ tu: m.index + m[1].length, chu: m.index + m[1].length + m[2].length, den: m.index + m[0].length, sao: !!(m[2] || m[4]), la }); muon++;
    }
    if (!ra.length) return ra;
    const dauDong = !d.t.slice(0, ra[0].tu).trim();
    return ra[0].la ? (ra.length >= 2 ? ra : []) : dauDong || ra.length >= 2 ? ra : [];                  // chữ thường a) b) thường là ý nhỏ của câu tự luận
  }
  function docKhoa(ds) {                                                    // bảng đáp án: "1.A 2.B", hoặc hàng số trên hàng chữ
    const k = new Map(), ghi = (n, c) => { const v = c.toUpperCase().charCodeAt(0) - 65; k.set(n, k.has(n) && k.get(n) !== v ? -1 : v); };
    const hangSo = t => { const x = t.replace(/^\s*(?:câu(?:\s*hỏi)?|stt)\s*[:.]?/iu, '').trim(); return /^\d{1,3}(?:\s+\d{1,3})+$/.test(x) ? x.split(/\s+/).map(Number) : null; };
    const hangChu = t => { const x = t.replace(/^\s*(?:đáp\s*án|đ\/?a|chọn)\s*[:.]?/iu, '').trim(); return /^[A-H](?:\s+[A-H])+$/.test(x) ? x.split(/\s+/) : null; };
    for (let i = 0; i < ds.length; i++) {
      const a = hangSo(ds[i].t), b = a && ds[i + 1] && hangChu(ds[i + 1].t);
      if (b && a.length === b.length) { a.forEach((n, j) => ghi(n, b[j])); i++; continue; }
      for (const m of ds[i].t.matchAll(/(?<![\d.,])(\d{1,3})\s*[.:)\-–]?\s*([A-H])(?![\p{L}\d])/gu)) ghi(Number(m[1]), m[2]);
    }
    return k;
  }
  function boBangRoi(ds) {                                                  // bảng đáp án không có tiêu đề: hàng số ngay trên hàng chữ
    const khoa = [], con = [];
    for (let i = 0; i < ds.length; i++) if (ds[i + 1] && docKhoa([ds[i]]).size === 0 && docKhoa([ds[i], ds[i + 1]]).size >= 3 && /^\s*(?:câu|stt)?[\s:.]*\d+(?:\s+\d+){2,}\s*$/iu.test(ds[i].t)) khoa.push(ds[i], ds[++i]); else con.push(ds[i]);
    return { khoa, con };
  }

  function tachCau(tatCa) {
    const { khoa, con: ds } = boBangRoi(tatCa.map(d => ({ ...d, t: d.t.normalize('NFC').length === d.t.length ? d.t.normalize('NFC') : d.t }))), coCau = ds.some(d => R_CAU.test(d.t)), cau = [];
    let c = null, cho = [], vungKhoa = false, phan = { diem: null, tong: null, cau: [] }; const cacPhan = [phan];
    const noi = (a, b, x) => { if (!a) return cat(b, 0); const r = { ...a, f: [...a.f, ...Array(x.length).fill(0), ...b.f], t: a.t + x + b.t }; return r; };
    const co = d => { if (d.hinh) c.hinh = true; if (d.toan) c.toan = true; };
    const dapAn = (d, ds2) => ds2.forEach((m, i) => c.da.push({ d: cat(d, m.den, i + 1 < ds2.length ? ds2[i + 1].tu : undefined), sao: m.sao, nhan: d.f[m.chu] || 0 }));
    for (const goc of ds) {
      let d = goc; if (!d.t.trim()) { if (d.hinh && c && !c.bo) c.hinh = true; continue; }
      if (R_RAC.test(d.t)) continue;
      if (R_HET.test(d.t)) { c = null; cho = []; continue; }
      const mot = d.t.match(R_DA1);
      if (c && c.da.length && mot) { c.ghi = mot[1].toUpperCase().charCodeAt(0) - 65; c.bo = true; continue; }
      if (cau.length && R_KHOA.test(d.t) && !(c && /^\s*hướng\s*dẫn\s*giải/iu.test(d.t))) vungKhoa = true;
      if (vungKhoa) { khoa.push(d); continue; }                             // từ bảng đáp án trở đi không đưa vào đề
      if (R_PHAN.test(d.t) && !R_CAU.test(d.t)) {
        const t = d.t.match(DIEM), moi = d.t.match(/mỗi câu[^\d]{0,30}(\d+(?:[.,]\d+)?)\s*(?:điểm|đ)/iu);
        phan = { diem: moi ? so(moi[1]) : null, tong: !moi && t ? so(t[1]) : null, cau: [] }; cacPhan.push(phan); c = null; cho = []; continue;
      }
      const dau = d.t.match(R_CAU) || (!coCau && (m => m && [1, (phan.cau.at(-1) || cau.at(-1) || { so: 0 }).so + 1].includes(Number(m[1])) ? m : null)(d.t.match(R_SO)));
      if (dau) {
        c = { so: Number(dau[1]), hoi: null, da: [], diem: null }; const g = dau[0].match(DIEM); if (g) c.diem = so(g[1]);
        cau.push(c); phan.cau.push(c);
        for (const x of cho) { c.hoi = noi(c.hoi, x, '\n'); co(x); } if (cho.length) c.doan = true; cho = [];
        d = cat(d, dau[0].length); co(goc); if (!d.t.trim()) continue;
        const g2 = c.diem == null && d.t.match(DIEM); if (g2) { c.diem = so(g2[1]); d = { ...cat(d, 0, g2.index), ...(x => ({ t: d.t.slice(0, g2.index) + d.t.slice(x), f: [...d.f.slice(0, g2.index), ...d.f.slice(x)] }))(g2.index + g2[0].length) }; }
        const o = timDapAn(d, 0); if (o.length && o[0].tu > 0) { c.hoi = noi(c.hoi, cat(d, 0, o[0].tu), '\n'); dapAn(d, o); } else c.hoi = noi(c.hoi, d, '\n');
        continue;
      }
      if (!c) { const m = d.t.match(/mỗi câu[^\d]{0,30}(\d+(?:[.,]\d+)?)\s*(?:điểm|đ)/iu); if (m) phan.diem = so(m[1]); else if (cau.length) cho.push(d); continue; }
      if (c.bo) continue;
      if (R_GIAI.test(d.t)) { c.bo = true; continue; }                      // lời giải không được lọt vào đề
      const o = timDapAn(d, c.da.length); co(d);
      if (o.length) {
        const truoc = cat(d, 0, o[0].tu);
        if (truoc.t.trim()) { if (c.da.length) c.da.at(-1).d = noi(c.da.at(-1).d, truoc, ' '); else c.hoi = noi(c.hoi, truoc, '\n'); }
        dapAn(d, o);
      } else if (!c.da.length) c.hoi = noi(c.hoi, d, c.hoi && !goc.cung && !/[.:;?!]\s*$/.test(c.hoi.t) && !/^\s*(?:[a-hA-H\d]{1,2}\s*[.)]|[-–+•*])/.test(d.t) ? ' ' : '\n');      // PDF: dòng bị ngắt giữa câu thì nối lại
      else if (goc.cung && c.da.length >= 2 && c.da.at(-1).d.t.trim()) { cho.push(d); }                    // Word: đoạn mới sau đáp án cuối là của câu sau
      else c.da.at(-1).d = noi(c.da.at(-1).d, d, ' ');
    }
    const bang = docKhoa(khoa), sach = t => t.replace(/[ \t\u00a0]+/g, ' ').replace(/ *\n */g, '\n').trim();
    for (const p of cacPhan) if (p.cau.length && p.cau.every(x => x.diem == null)) {
      const m = p.diem || (p.tong ? p.tong / p.cau.length : null); if (m && Math.abs(m * 100 - Math.round(m * 100)) < 1e-6) p.cau.forEach(x => { x.diem = Math.round(m * 100) / 100; });
    }
    const tn = cau.filter(x => x.da.length >= 2), trung = tn.some((x, i) => tn.findIndex(y => y.so === x.so) !== i);
    return cau.map(x => {
      const canh = [], hoi = x.hoi ? sach(x.hoi.t) : '', diem = x.diem > 0 && x.diem <= 100 ? x.diem : 1;
      if (x.hinh) canh.push('Câu này có hình hoặc công thức dạng ảnh. Web chưa hiện được hình, bạn mô tả lại bằng chữ hoặc bỏ câu này.');
      if (x.toan) canh.push('Câu này có công thức hoặc ký hiệu, bạn so lại với đề gốc.');
      if (x.doan) canh.push('Đoạn chữ nằm trước câu này đã được ghép vào câu hỏi. Nếu nhiều câu dùng chung đoạn đó thì chép thêm cho các câu sau.');
      if (hoi.length > 3000) canh.push('Câu hỏi dài quá 3000 chữ nên bị cắt bớt.');
      if (x.da.length < 2) return { loai: 'tl', hoi: sach([hoi, ...x.da.map(a => 'A. ' + a.d.t)].join('\n')).slice(0, 3000), diem, canh };
      const da = x.da.map(a => sach(a.d.t).replace(/^\*\s*|\s*\*$/g, '')), nguon = [], duy = f => { const i = x.da.map((a, k) => f(a) ? k : -1).filter(k => k >= 0); return i.length === 1 ? i[0] : null; };
      const phan2 = (a, b) => { let n = 0, k = 0; [...a.d.t].forEach((ch, i) => { if (ch.trim()) { n++; if (a.d.f[i] & b) k++; } }); return n > 0 && k / n > .5; };
      const v = [duy(a => a.sao), x.ghi, ...[TO, DO, GACH].map(b => duy(a => (a.nhan & b) || phan2(a, b))), duy(a => phan2(a, DAM))].find(i => i != null); if (v != null) nguon.push(v);
      const b2 = trung ? null : bang.get(x.so); if (b2 != null && b2 >= 0) nguon.push(b2);
      const dung = nguon.length && nguon.every(i => i === nguon[0] && i < da.length) ? nguon[0] : null;
      if (nguon.length > 1 && dung === null) canh.push('Đề ghi hai đáp án khác nhau cho câu này.');
      if (da.some(a => !a)) canh.push('Có đáp án chưa đọc được chữ.');
      return { loai: 'tn', hoi: hoi.slice(0, 3000), da: da.map(a => a.slice(0, 1000)), dung, diem, canh };
    });
  }

  async function doc(file, bao = () => {}) {
    if (file.size > 20 * 1048576) throw new Error('File lớn quá 20 MB.');
    const buf = await file.arrayBuffer(), dau = String.fromCharCode(...new Uint8Array(buf.slice(0, 1024))); let ds, quet = false;
    if (dau.startsWith('PK')) { bao('Đang đọc file Word…'); ds = await docWord(buf); }
    else if (dau.includes('%PDF')) ({ ds, quet } = await docPdf(buf, bao));
    else if (dau.startsWith('\u00d0\u00cf\u0011\u00e0')) throw new Error('Đây là file Word kiểu cũ (.doc) hoặc file có mật khẩu. Hãy mở bằng Word, chọn Lưu thành (Save As) dạng .docx rồi tải lại.');
    else throw new Error('Chỉ đọc được file Word (.docx) và PDF.');
    if (ds.some(d => /C©u\s*\d|§Ò|®iÓm/.test(d.t))) throw new Error('Đề dùng font chữ cũ (.VnTime) nên không đọc được. Hãy chuyển sang Unicode (Times New Roman) rồi tải lại.');
    const cau = tachCau(ds);
    if (!cau.length) throw new Error('Không tìm thấy câu hỏi nào. Mỗi câu cần bắt đầu bằng "Câu 1", "Câu 2"… hoặc "1.", "2."…');
    return { cau, quet };
  }
  return { doc, tachCau, ghepDong };
})();
