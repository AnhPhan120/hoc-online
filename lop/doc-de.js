'use strict';
/* =========================================================
   ĐỌC ĐỀ TỪ FILE WORD (.docx), PDF HOẶC ẢNH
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
      if (can.includes(ten) || /^word\/media\//.test(ten)) {
        const d = o + 30 + v.getUint16(o + 26, true) + v.getUint16(o + 28, true), b = new Blob([u.subarray(d, d + nen)]);
        const mo = () => kieu ? new Response(b.stream().pipeThrough(new DecompressionStream('deflate-raw'))) : new Response(b);
        ra[ten] = can.includes(ten) ? new DOMParser().parseFromString(await mo().text(), 'application/xml') : () => mo().blob();      // hình thì khi cần mới mở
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
  // Dấu tích, dấu nhân trong bộ chữ ký hiệu của Word
  const kyHieu = (c, font) => { const x = c & 0xff, w2 = /wingdings 2/i.test(font || ''), w = /^wingdings$/i.test(font || ''); return c < 0xf000 ? String.fromCharCode(c) : (w2 && [0x50, 0x52].includes(x)) || (w && [0xfc, 0xfe].includes(x)) ? '✓' : (w2 && [0x4f, 0x51, 0x53].includes(x)) || (w && [0xfb, 0xfd].includes(x)) ? '✗' : '□'; };
  async function docWord(buf) {
    const z = await moZip(buf, ['word/document.xml', 'word/numbering.xml', 'word/styles.xml', 'word/_rels/document.xml.rels']), tep = {};
    for (const r of z['word/_rels/document.xml.rels'] ? z['word/_rels/document.xml.rels'].documentElement.children : []) tep[tt(r, 'Id')] = 'word/' + (tt(r, 'Target') || '').replace(/^\/?word\//, '');
    const layHinh = el => [...el.getElementsByTagName('*')].flatMap(k => {      // hình PNG, JPG… kèm phần đã xén trong Word; EMF, WMF thì trình duyệt không mở được
      const t = tep[k.localName === 'blip' ? tt(k, 'embed') : k.localName === 'imagedata' ? tt(k, 'id') : ''];
      if (!t || !z[t] || !/\.(?:png|jpe?g|gif|bmp|webp)$/i.test(t)) return [];
      const x = k.localName === 'blip' ? con(k.parentElement, 'srcRect') : null; return [{ tep: z[t], xen: ['l', 't', 'r', 'b'].map(c => Math.max(0, Number(x && tt(x, c)) || 0) / 1e5) }];
    });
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
        else if (l === 'sym') { const c = parseInt(tt(el, 'char') || '', 16); if (c) { const k = kyHieu(c, tt(el, 'font')); them(cuoi(), k, f); if (!/[✓✗]/.test(k)) cuoi().toan = true; } }
        else if (l === 'oMath' || l === 'oMathPara') { them(cuoi(), toan(el), f); cuoi().toan = true; }
        else if (['drawing', 'pict', 'object'].includes(l)) { const h = layHinh(el); if (h.length) ds.push({ ...dong(), anh: h }, dong()); else cuoi().hinh = true; }      // hình đứng thành dòng riêng để biết nó nằm sau chữ nào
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
        if (o.some(x => x.some(d => d.anh) || x.filter(d => d.t.trim() || d.hinh).length > 1)) { const h = ++soHang; o.forEach(x => x.forEach((d, i) => { d.h = h; d.o = !i; })); return o.flat(); }
        const d = dong(true); o.forEach((x, i) => { if (i) them(d, '\t'); for (const y of x) { d.t += y.t; d.f.push(...y.f); d.hinh = d.hinh || y.hinh; d.toan = d.toan || y.toan; } }); return [d];     // mỗi ô một dòng: ghép cả hàng
      });
    });
    return khoi(con(z['word/document.xml'].documentElement, 'body'));
  }

  /* ---------- PDF ---------- */
  function ghepDong(items) {                                                // gom chữ cùng độ cao thành một dòng, chữ nhỏ nhô lên là số mũ
    const ds = [], chu = items.filter(i => i.str && i.str.trim()).map(i => ({ s: i.str, x: i.transform[4], y: i.transform[5], w: i.width, c: Math.hypot(i.transform[2], i.transform[3]) || 10, g: i.gach ? GACH : 0 })).sort((a, b) => b.c - a.c);
    for (const c of chu) { const d = ds.find(d => Math.abs(d.y - c.y) < d.c * .5); if (d) d.o.push(c); else ds.push({ y: c.y, c: c.c, o: [c] }); }
    return ds.sort((a, b) => b.y - a.y).map(d => {
      const r = dong(); r.y = d.y; let het = null;
      for (const c of d.o.sort((a, b) => a.x - b.x)) {
        const nho = c.c < d.c * .85, s = nho && c.y - d.y > d.c * .15 ? mu(c.s) : nho && d.y - c.y > d.c * .08 ? chi(c.s) : c.s, ho = het == null ? 0 : c.x - het;
        them(r, (ho > d.c * 1.2 ? '\t' : ho > d.c * .15 && !/\s$/.test(r.t) ? ' ' : '')); them(r, s, c.g); het = c.x + c.w;
      }
      r.x1 = het; return r;
    });
  }
  /* ---------- Bố cục trang PDF ----------
     Bảng trong PDF chỉ là chữ, nét kẻ và hình nằm rời nhau. Dựa vào nét kẻ (hoặc khoảng trống giữa các cột) để đọc từng ô một,
     nếu không thì chữ của các ô cạnh nhau bị trộn vào một dòng. */
  async function netVaHinh(tr, lib) {
    const o = await tr.getOperatorList(), O = lib.OPS, [vx0, vy0, vx1, vy1] = tr.view, dt = (vx1 - vx0) * (vy1 - vy0), cat = [], ngang = [], doc = [], hinh = [];
    let m = [1, 0, 0, 1, 0, 0], cho = [];
    const hop = (x0, y0, x1, y1) => { const p = [[x0, y0], [x1, y0], [x0, y1], [x1, y1]].map(([x, y]) => [m[0] * x + m[2] * y + m[4], m[1] * x + m[3] * y + m[5]]), x = p.map(q => q[0]), y = p.map(q => q[1]); return { x0: Math.min(...x), x1: Math.max(...x), y0: Math.min(...y), y1: Math.max(...y) }; };
    const net = b => { if (b.y1 - b.y0 <= 2.5 && b.x1 - b.x0 >= 4) ngang.push(b); else if (b.x1 - b.x0 <= 2.5 && b.y1 - b.y0 >= 4) doc.push(b); };
    const vien = b => { net({ ...b, y1: b.y0 }); net({ ...b, y0: b.y1 }); net({ ...b, x1: b.x0 }); net({ ...b, x0: b.x1 }); };
    o.fnArray.forEach((f, i) => {
      const a = o.argsArray[i];
      if (f === O.save) cat.push(m); else if (f === O.restore) m = cat.pop() || m; else if (f === O.transform) m = lib.Util.transform(m, a);
      else if (f === O.paintFormXObjectBegin) { cat.push(m); if (a[0]) m = lib.Util.transform(m, a[0]); } else if (f === O.paintFormXObjectEnd) m = cat.pop() || m;
      else if (f === O.constructPath) {
        const [lenh, so2] = a; let k = 0, x = 0, y = 0; cho = [];
        for (const l of lenh) {
          if (l === O.rectangle) { const [rx, ry, w, c] = so2.slice(k, k += 4); cho.push({ kin: true, b: hop(rx, ry, rx + w, ry + c) }); }
          else if (l === O.moveTo) { x = so2[k++]; y = so2[k++]; } else if (l === O.lineTo) { const u = so2[k++], v = so2[k++]; cho.push({ b: hop(x, y, u, v) }); x = u; y = v; }
          else if (l === O.curveTo) k += 6; else if (l === O.curveTo2 || l === O.curveTo3) k += 4;
        }
      }
      else if (f === O.fill || f === O.eoFill) { cho.forEach(c => c.kin && net(c.b)); cho = []; }
      else if ([O.stroke, O.closeStroke, O.fillStroke, O.eoFillStroke, O.closeFillStroke, O.closeEOFillStroke].includes(f)) { cho.forEach(c => c.kin ? vien(c.b) : net(c.b)); cho = []; }
      else if (f === O.endPath) cho = [];
      else if (f === O.paintImageXObject || f === O.paintInlineImageXObject || f === O.paintImageMaskXObject) { const b = hop(0, 0, 1, 1); if (b.x1 - b.x0 >= 14 && b.y1 - b.y0 >= 8 && (b.x1 - b.x0) * (b.y1 - b.y0) < dt * .6) hinh.push(b); }
    });
    // nối các đoạn kẻ rời (mỗi ô một đoạn) thành đường dài
    const noi = (ds, a0, a1, b0) => { const ra = []; for (const n of ds.sort((p, q) => p[a0] - q[a0])) { const c = ra.find(r => Math.abs(r[b0] - n[b0]) < 1.2 && n[a0] <= r[a1] + 3); if (c) c[a1] = Math.max(c[a1], n[a1]); else ra.push({ ...n }); } return ra; };
    return { rieng: ngang.map(n => ({ ...n })), ngang: noi(ngang, 'x0', 'x1', 'y0'), doc: noi(doc, 'y0', 'y1', 'x0'), hinh };
  }
  let soHang = 0;
  function xepTrang(items, { ngang, doc, hinh }, trang) {
    const chu = items.map(i => ({ i, x: i.transform[4] + i.width / 2, y: i.transform[5] + (i.height || 10) * .3, x0: i.transform[4], x1: i.transform[4] + i.width, c: Math.hypot(i.transform[2], i.transform[3]) || 10 }));
    const moi = [...chu, ...hinh.map(b => ({ b, x: (b.x0 + b.x1) / 2, y: (b.y0 + b.y1) / 2, x0: b.x0, x1: b.x1 }))], bang = [], dai = ngang.filter(n => n.x1 - n.x0 > 80).sort((a, b) => b.y0 - a.y0);
    dai.forEach((n, i) => { const d = dai.slice(i + 1).find(k => Math.abs(k.x0 - n.x0) < 4 && Math.abs(k.x1 - n.x1) < 4 && n.y0 - k.y0 > 5); if (d) bang.push({ x0: n.x0, x1: n.x1, y1: n.y0, y0: d.y0, ds: [] }); });
    const ngoai = [];
    for (const k of moi) { const b = bang.filter(b => k.y < b.y1 && k.y > b.y0 && k.x > b.x0 - 3 && k.x < b.x1 + 3).sort((p, q) => (p.y1 - p.y0) - (q.y1 - q.y0))[0]; (b ? b.ds : ngoai).push(k); }
    const dong2 = ds => [...ghepDong(ds.filter(k => k.i).map(k => k.i)), ...ds.filter(k => k.b).map(k => ({ ...dong(), anh: [{ trang, ...k.b }], y: k.y }))].sort((a, b) => b.y - a.y);
    const khoi = dong2(ngoai).map(d => ({ y: d.y, ds: [d] }));
    for (const b of bang) {
      if (!b.ds.length) continue;
      const cot = doc.filter(v => v.x0 > b.x0 + 4 && v.x0 < b.x1 - 4 && Math.min(v.y1, b.y1) - Math.max(v.y0, b.y0) > (b.y1 - b.y0) * .6).map(v => v.x0).sort((p, q) => p - q); let o;
      if (cot.length) { o = [...cot.map(() => []), []]; for (const k of b.ds) o[cot.filter(x => x < k.x).length].push(k); }
      else {                                                                // không có nét dọc: tách ở khoảng trống, chỉ khi đây là một hàng của bảng
        const nhieu = dong2(b.ds).filter(d => d.t.includes('\t')).length, cao = Math.max(...b.ds.map(k => k.c || 0)) || 10; o = [b.ds];
        if (nhieu <= 1) { o = []; let het = null; for (const k of [...b.ds].sort((p, q) => p.x0 - q.x0)) { if (k.i && !k.i.str.trim()) continue; if (het == null || k.x0 - het > cao * 1.2) o.push([]); o.at(-1).push(k); het = Math.max(het ?? k.x1, k.x1); } }
      }
      const giua = o.filter(x => dong2(x).length).map(x => { const c = x.filter(k => !k.i || k.i.str.trim()); return c.reduce((t, k) => t + k.x, 0) / (c.length || 1); }), oDong = o.map(dong2).filter(x => x.length); let ds = oDong.flat();
      if (oDong.length > 1) {
        const nhan = oDong.filter(x => /^\s*[A-H]\s*$/.test(x[0].t)); if (nhan.length > 1 && oDong.some(x => x[0].anh || x[1]?.anh)) nhan.forEach((x, i) => { if (x[0].t.trim() === 'ABCDEFGH'[i]) them(x[0], '.'); });        // hàng hình có nhãn A B C D
        const h = ++soHang;
        if (oDong.every(x => x.length === 1 && !x[0].anh)) { const d = dong(); oDong.forEach(([x], i) => { if (i) them(d, '\t'); d.t += x.t; d.f.push(...x.f); }); ds = [Object.assign(d, { h, giua })]; }      // mỗi ô một dòng: ghép cả hàng
        else oDong.forEach(x => x.forEach((d, i) => { d.h = h; d.o = !i; }));
      }
      khoi.push({ y: b.y1, ds });
    }
    return khoi.sort((a, b) => b.y - a.y).flatMap(k => k.ds);
  }
  function boLap(cacTrang) {                                                // tên sách, số trang, logo lặp lại ở đầu và cuối các trang
    if (cacTrang.length < 3) return;
    const dem = new Map(), khoa = new Map(), can = Math.max(3, cacTrang.length / 2), dem1 = k => dem.set(k, (dem.get(k) || 0) + 1);
    for (const p of cacTrang) {
      const ds = ghepDong(p.items); p.bien = [...new Set([...ds.slice(0, 2), ...ds.slice(-2)])].map(d => ({ y: d.y, k: Math.round(d.y / 4) + '|' + d.t.replace(/\d+/g, '#') }));
      p.bien.forEach(d => dem1(d.k)); p.net.hinh.forEach(b => { const k = 'h' + [b.x0, b.y0, b.x1, b.y1].map(Math.round); khoa.set(b, k); dem1(k); });
    }
    for (const p of cacTrang) { const bo = p.bien.filter(d => dem.get(d.k) >= can); p.items = p.items.filter(i => !bo.some(d => Math.abs(d.y - i.transform[5]) < 5)); p.net.hinh = p.net.hinh.filter(b => dem.get(khoa.get(b)) < can); }
  }
  /* ---------- Trang là ảnh (ảnh chụp màn hình, ảnh chụp giấy, PDF quét) ----------
     Bảng có hình: tìm đường kẻ trong ảnh, mỗi ô có số thứ tự thành một câu, giữ nguyên hình và chữ trong ô.
     Phần còn lại: nhận dạng chữ rồi tách câu như đề thường. */
  async function docTrangAnh(c, may) {
    const TL = Math.min(1, 1200 / c.width), W = Math.round(c.width * TL), H = Math.round(c.height * TL), n = document.createElement('canvas'); n.width = W; n.height = H;
    const g = n.getContext('2d', { willReadFrequently: true }); g.imageSmoothingQuality = 'high'; g.drawImage(c, 0, 0, W, H);
    const px = g.getImageData(0, 0, W, H).data, L = new Uint8Array(W * H); for (let i = 0; i < L.length; i++) L[i] = (px[i * 4] * 3 + px[i * 4 + 1] * 6 + px[i * 4 + 2]) / 10;
    const net = (i, b) => Math.min(L[i - b * 4] ?? 0, L[i + b * 4] ?? 0) - L[i] > 9;                   // điểm sẫm hơn hẳn cả hai bên: nét kẻ mảnh
    const gom = ds => ds.reduce((r, v) => { const k = r.at(-1); if (k && v - k[1] <= 4) k[1] = v; else r.push([v, v]); return r; }, []);
    const ngang = []; for (let y = 4; y < H - 4; y++) { let d = 0; for (let x = 0; x < W; x++) if (net(y * W + x, W)) d++; if (d > W * .55) ngang.push(y); }
    const hang = [[0, 0], ...gom(ngang), [H - 1, H - 1]], bang = [];
    for (let i = 0; i + 1 < hang.length; i++) {
      const y0 = hang[i][1] + 2, y1 = hang[i + 1][0] - 2; if (y1 - y0 < 24) continue;
      const doc = []; for (let x = 5; x < W - 5; x++) { let d = 0; for (let y = y0; y < y1; y++) if (net(y * W + x, 1)) d++; if (d > (y1 - y0) * .8) doc.push(x); }
      const cot = gom(doc); if (!cot.length) continue;
      const v = [[0, 0], ...cot, [W - 1, W - 1]], o = []; for (let k = 0; k + 1 < v.length; k++) if (v[k + 1][0] - v[k][1] > 28) o.push({ x0: v[k][1] + 3, x1: v[k + 1][0] - 3, y0: y0 + 1, y1: y1 - 1 });
      if (o.length > 1) bang.push(o);
    }
    const mau = (x0, y0, w, h) => { const k = document.createElement('canvas'), z = 3 * c.width / W < 2 ? 2 : 1; k.width = (w / TL + 40) * z; k.height = (h / TL + 40) * z; const q = k.getContext('2d'); q.fillStyle = '#fff'; q.fillRect(0, 0, k.width, k.height); q.drawImage(c, x0 / TL, y0 / TL, w / TL, h / TL, 20 * z, 20 * z, w / TL * z, h / TL * z); return k; };
    const cacO = [];
    for (const o of bang.flat()) {                                          // dải chữ trên cùng của ô: "Example", "1.", "2."
      const dem = new Map(); for (let y = o.y0; y < o.y1; y += 2) for (let x = o.x0; x < o.x1; x += 2) { const v = L[y * W + x] >> 3; dem.set(v, (dem.get(v) || 0) + 1); }
      const nen = [...dem].sort((a, b) => b[1] - a[1])[0][0] * 8 + 4, dai = []; let muc = 0;
      for (let y = o.y0; y < o.y1; y++) { let a = -1, b = -1; for (let x = o.x0; x < o.x1; x++) if (Math.abs(L[y * W + x] - nen) > 40) { if (a < 0) a = x; b = x; muc++; } const k = dai.at(-1); if (a >= 0) { if (k && k.y1 === y - 1) { k.y1 = y; k.x0 = Math.min(k.x0, a); k.x1 = Math.max(k.x1, b); } else dai.push({ y0: y, y1: y, x0: a, x1: b }); } }
      if (muc < 12) continue;                                               // ô trống
      const d = dai.find(k => k.y1 - k.y0 >= 4), cao = d && d.y1 - d.y0 + 1, r = { ...o, so: null, chu: '' }; cacO.push(r);
      if (d && cao < Math.min(40, (o.y1 - o.y0) * .35)) { await may.setParameters({ tessedit_pageseg_mode: '7' }); r.chu = (await may.recognize(mau(d.x0 - 2, d.y0 - 2, d.x1 - d.x0 + 5, cao + 4))).data.text.trim(); r.dai = d; }
      const m = r.chu.match(/^\W*(\d{1,3})\s*[.,):]?\s*$/); if (m) r.so = Number(m[1]);
      r.vd = R_VD.test(r.chu) || /^\W*ex[a-z]{3,6}\W*$/i.test(r.chu); r.nhan = r.vd || r.so != null || (d && (d.x1 - d.x0) < (o.x1 - o.x0) * .25 && cao < 40);
    }
    // Các hàng liền nhau là một bảng; bảng nào hầu hết ô có số ở đầu thì mỗi ô là một câu
    const khoi = []; for (const o of cacO) { const k = khoi.at(-1); if (k && o.y0 - k.y1 < 14) { k.o.push(o); k.y1 = Math.max(k.y1, o.y1); } else khoi.push({ y0: o.y0, y1: o.y1, o: [o] }); }
    const luoi = khoi.filter(k => { k.cau = k.o.filter(o => !o.vd); const n = k.cau.filter(o => o.so != null).length; return k.cau.length >= 2 && n >= Math.max(2, k.cau.length * .5) && k.cau.every(o => o.nhan); });
    let trang = c;
    if (luoi.length) { trang = document.createElement('canvas'); trang.width = c.width; trang.height = c.height; const q = trang.getContext('2d'); q.drawImage(c, 0, 0); q.fillStyle = '#fff'; for (const k of luoi) q.fillRect(0, (k.y0 - 6) / TL, c.width, (k.y1 - k.y0 + 12) / TL); }
    // Phần chữ ngoài bảng: máy nhận dạng hay tách các cột thành dòng riêng, nên ghép lại những mẩu cùng một hàng
    const ra = []; if (!luoi.length || H - luoi.reduce((t, k) => t + k.y1 - k.y0, 0) > 40) {
      await may.setParameters({ tessedit_pageseg_mode: '3' }); const hang2 = [];
      for (const l of ((await may.recognize(trang)).data.lines || []).map(l => ({ t: l.text.replace(/\s+$/, ''), x: l.bbox.x0, x1: l.bbox.x1, y: (l.baseline.y0 + l.baseline.y1) / 2, cao: l.bbox.y1 - l.bbox.y0 })).filter(l => l.t.trim()).sort((a, b) => a.y - b.y)) {
        const k = hang2.find(r => Math.abs(r.y - l.y) < Math.min(r.cao, l.cao) * .4 && r.ds.every(o => l.x > o.x1 - 5 || l.x1 < o.x + 5)); if (k) k.ds.push(l); else hang2.push({ y: l.y, cao: l.cao, ds: [l] });
      }
      for (const r of hang2) { const d = dong(); r.ds.sort((a, b) => a.x - b.x).forEach((l, i, ds) => { const truoc = i && [...ds[i - 1].t.matchAll(/(?:^|\s)([A-G])\s*[.)]\s/g)].at(-1); if (truoc) l.t = l.t.replace(/^[©®(]?\s*[.)]?\s*(?<=[©®.)]\s*)/, String.fromCharCode(truoc[1].charCodeAt(0) + 1) + '. '); });      // sót chữ cái đầu đáp án (". OK") thì điền lại theo thứ tự
        them(d, r.ds.map(l => l.t).join('\t')); if (!(luoi.length && !/[\p{L}\d]{2}/u.test(d.t)) && !/^\s*(?:page|trang)\s*\d+\s*$/i.test(d.t)) ra.push({ y: r.y * TL, ds: [d] }); }
    }
    for (const k of luoi) {
      let truoc = 0; const ds = [];
      for (const o of k.cau) {
        const so2 = o.so === truoc + 1 || (o.so != null && o.so > truoc && (!truoc || o.so <= truoc + 3) && !k.cau.some(x => x !== o && x.so === o.so)) ? o.so : truoc + 1; truoc = so2;
        const y = o.dai ? o.dai.y1 + 2 : o.y0, d = dong(); them(d, so2 + '.'); d.o = true; ds.push(d, { ...dong(), anh: [{ cv: c, x: o.x0 / TL, y: y / TL, w: (o.x1 - o.x0) / TL, h: (o.y1 - y) / TL }] });
      }
      ra.push({ y: k.y0, ds });
    }
    return ra.sort((a, b) => a.y - b.y).flatMap(r => r.ds);
  }
  async function moMay() { const m = await import(TESS), T = m.default || m; return T.createWorker(['vie', 'eng']); }
  async function docAnh(files, bao) {
    const may = await (bao('Đang mở phần nhận dạng chữ…'), moMay()), ds = [], trang = [];
    try {
      for (const [i, f] of files.entries()) {
        bao(files.length > 1 ? `Đang đọc ảnh ${i + 1}/${files.length}…` : 'Đang đọc ảnh…'); let a; try { a = await createImageBitmap(f); } catch { throw new Error(`Không mở được ảnh "${f.name}". Hãy dùng ảnh JPG hoặc PNG.`); }
        const z = Math.min(3, 2200 / a.width, 3200 / a.height), c = document.createElement('canvas'); c.width = Math.round(a.width * z); c.height = Math.round(a.height * z);
        const g = c.getContext('2d'); g.fillStyle = '#fff'; g.fillRect(0, 0, c.width, c.height); g.imageSmoothingQuality = 'high'; g.drawImage(a, 0, 0, c.width, c.height); a.close();
        trang.push({ cv: c, x: 0, y: 0, w: c.width, h: c.height }); ds.push(...await docTrangAnh(c, may));
      }
    } finally { await may.terminate(); }
    return { ds, quet: true, trang, cat: ds2 => catHinh(null, ds2), dong: () => {} };
  }
  async function docPdf(buf, bao) {
    const lib = await import(PDFJS + 'pdf.min.mjs'); lib.GlobalWorkerOptions.workerSrc = PDFJS + 'pdf.worker.min.mjs';
    let pdf; try { pdf = await lib.getDocument({ data: buf, isEvalSupported: false }).promise; } catch (e) { throw new Error(e.name === 'PasswordException' ? 'File PDF này có mật khẩu. Hãy bỏ mật khẩu rồi tải lại.' : 'Không mở được file PDF này.'); }
    if (pdf.numPages > 40) throw new Error('File dài quá 40 trang. Hãy tách riêng phần đề rồi tải lại.');
    const cacTrang = []; let may = null, quet = false;
    try {
      for (let i = 1; i <= pdf.numPages; i++) {
        bao(`Đang đọc trang ${i}/${pdf.numPages}…`);
        const tr = await pdf.getPage(i), items = (await tr.getTextContent()).items.filter(x => x.str);
        if (items.reduce((n, x) => n + x.str.trim().length, 0) >= 20) { cacTrang.push({ so: i, items, net: await netVaHinh(tr, lib) }); continue; }
        bao(`Trang ${i}/${pdf.numPages} là ảnh quét, đang nhận dạng chữ…`); quet = true;                 // có thể mất vài giây mỗi trang
        if (!may) may = await moMay();
        const k = tr.getViewport({ scale: 1 }), vp = tr.getViewport({ scale: Math.min(3, 2200 / k.width) }), c = document.createElement('canvas'); c.width = vp.width; c.height = vp.height;
        await tr.render({ canvasContext: c.getContext('2d'), viewport: vp }).promise;
        cacTrang.push({ ds: await docTrangAnh(c, may) });
      }
      const chu = cacTrang.filter(p => p.items); boLap(chu);
      // Chữ có nét kẻ sát ngay dưới, dài đúng bằng chữ là chữ gạch chân
      for (const p of chu) for (const i of p.items) { const x = i.transform[4], y = i.transform[5], c = Math.hypot(i.transform[2], i.transform[3]) || 10; if (i.str.trim() && p.net.rieng.some(n => n.y0 < y + 1 && n.y0 > y - c * .3 && Math.abs(n.x0 - x) < 3 && Math.abs(n.x1 - x - i.width) < 3 + c * .3)) i.gach = true; }
      return { ds: cacTrang.flatMap(p => p.ds || xepTrang(p.items, p.net, p.so)), quet, cat: ds2 => catHinh(pdf, ds2), dong: () => pdf.destroy() };
    } catch (e) { pdf.destroy(); throw e; }
    finally { if (may) await may.terminate(); }
  }

  async function catHinh(pdf, ds) {                                        // vẽ lại trang rồi cắt đúng chỗ có hình
    const ra = new Map(), TL = 3, luu = async (b, c, x, y, w, h) => { const z = Math.min(1, 900 / w, 900 / h), k = document.createElement('canvas'); k.width = Math.max(1, Math.round(w * z)); k.height = Math.max(1, Math.round(h * z)); const g = k.getContext('2d'); g.imageSmoothingQuality = 'high'; g.drawImage(c, x, y, w, h, 0, 0, k.width, k.height); ra.set(b, await new Promise(r => k.toBlob(r, 'image/webp', .88))); };
    for (const b of ds.filter(b => b.cv)) await luu(b, b.cv, b.x, b.y, b.w, b.h);
    for (const b of ds.filter(b => b.tep)) try { const i = await createImageBitmap(await b.tep()), [l, t, r, d] = b.xen; await luu(b, i, i.width * l, i.height * t, Math.max(1, i.width * (1 - l - r)), Math.max(1, i.height * (1 - t - d))); i.close(); } catch { /* hình hỏng: câu đó sẽ được nhắc xem lại */ }
    for (const n of [...new Set(ds.filter(b => b.trang).map(b => b.trang))]) {
      const tr = await pdf.getPage(n), vp = tr.getViewport({ scale: TL }), c = document.createElement('canvas'); c.width = vp.width; c.height = vp.height;
      await tr.render({ canvasContext: c.getContext('2d'), viewport: vp }).promise;
      for (const b of ds.filter(b => b.trang === n)) {
        const [a0, b0, a1, b1] = vp.convertToViewportRectangle([b.x0, b.y0, b.x1, b.y1]), x = Math.max(0, Math.floor(Math.min(a0, a1))), y = Math.max(0, Math.floor(Math.min(b0, b1))), w = Math.min(c.width - x, Math.ceil(Math.abs(a1 - a0))), cao = Math.min(c.height - y, Math.ceil(Math.abs(b1 - b0)));
        if (w < 8 || cao < 8) continue;
        await luu(b, c, x, y, w, cao);
      }
    }
    return ra;
  }

  /* ---------- Tách câu ---------- */
  const DIEM = /[([]\s*(?:mỗi câu\s*)?(\d+(?:[.,]\d+)?)\s*(?:điểm|đ|pts?|points?|marks?)\s*[)\]]/iu, so = s => Number(s.replace(',', '.'));
  const R_CAU = /^\s*(?:câu|bài|question)\s*(?:hỏi\s*)?(\d{1,3})(?!\d|\s*(?:đến|tới|và|,|-\s*\d|–\s*\d))\s*(?:[([][^)\]]{0,30}(?:điểm|đ|NB|TH|VD|VDC)[)\]])?\s*[.:)\-–]?\s*/iu, R_SO = /^\s*(\d{1,3})\s*[.)]\s*(?!\d)/u;
  const R_PHAN = /^\s*(?:phần\s+(?:[IVX]+|\d|[A-D])(?![\p{L}\d])|(?:[IVX]+|[A-D]|\d)\s*[.:)\-–]\s*(?:phần\s+)?(?:câu hỏi\s+)?(?:trắc nghiệm|tự luận)|(?:phần\s+)?(?:trắc nghiệm|tự luận)\s*(?:[:(]|$))/iu;
  const R_KHOA = /^[\s\-–—*.]*(?:b[ảằẳăâa]ng\s+)?(?:đáp\s*[áâ]n|hướng\s*dẫn\s*chấm|hướng\s*dẫn\s*giải)/iu, R_DA1 = /^\s*(?:=>|→|⇒)?\s*(?:đáp\s*án|đ\/?a|chọn|answer)(?:\s+đúng)?(?:\s+là)?(?:\s+câu)?\s*[:.]?\s*([A-H])(?![\p{L}\d])/iu;
  const R_GIAI = /^\s*(?:lời\s*giải|hướng\s*dẫn(?:\s*giải)?|giải\s*thích|giải\s*chi\s*tiết)\s*[:.]?|^\s*giải\s*[:.]?\s*$/iu, R_RAC = /^\s*(?:trang\s*\d+\s*(?:\/\s*\d+)?.*|mã đề.*|\d+\s*\/\s*\d+|[-–—_.*\s]+)$/iu, R_HET = /^[\s\-–—_.*(]*hết[\s\-–—_.*)]*$/iu;

  function timDapAn(d, tu, chat, le) {                                                // vị trí các chữ A. B. C. D. liên tiếp nhau trong một dòng
    const ra = [], re = /(^|\s)(\*?)([A-Ha-h])\s*[.):](\*?)(?=\s|\S|$)/gu; let m, muon = tu, thuong = null;      // chat: không nhận "A:" vì đó là lời thoại
    while ((m = re.exec(d.t))) {
      const c = m[3].toUpperCase().charCodeAt(0) - 65, la = m[3] !== m[3].toUpperCase();
      if ((chat && m[0].includes(':')) || c !== muon || (thuong !== null && la !== thuong)) { re.lastIndex = m.index + m[0].length - (m[4] ? 1 : 0); continue; }
      thuong = la; ra.push({ tu: m.index + m[1].length, chu: m.index + m[1].length + m[2].length, den: m.index + m[0].length, sao: !!(m[2] || m[4]), la }); muon++;
    }
    if (!ra.length) return ra;
    const dauDong = !d.t.slice(0, ra[0].tu).trim();
    return ra[0].la ? (ra.length >= 2 || (le && dauDong) ? ra : []) : dauDong || ra.length >= 2 ? ra : [];                  // chữ thường a) b) thường là ý nhỏ của câu tự luận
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

  /* ---------- Phần đáp án, lời giải ở cuối đề: nhận theo cách trình bày, không dựa vào một tiêu đề cố định ---------- */
  const R_LOI = /^\s*(?:[-–•*]\s*)?(?:kiến\s*thức|giải\s*thích|tạm\s*dịch|dịch\s*nghĩa|dẫn\s*chứng|phương\s*pháp(?:\s*giải)?|lời\s*giải(?:\s*chi\s*tiết)?|đáp\s*[áâ]n(?:\s*đúng)?|explanation|answer)\s*:|^\s*(?:chọn|đáp\s*[áâ]n)(?:\s*đáp\s*án)?\s+[A-H]\s*\.?\s*$|^\s*(?:câu|question)\s*\d{1,3}\s*[.:)]?\s*(?:đáp\s*[áâ]n|chọn|answer)\s*:?\s*[A-H](?![\p{L}\d])/iu;
  const R_TIEU_KHOA = /^[\s\-–—*.#•]*(?:(?:[IVX]{1,4}|[A-H]|\d)\s*[.):]\s*)?(?:(?:phần|b[ảằẳăâa]ng|file|tham\s*khảo|suggested|detailed|full|correct)\s+)*(?:đáp\s*[áâ]n|(?:lời|bài)\s*giải|hướng\s*[dđ][ẫâ]n|gợi\s*ý|trả\s*lời|giải\s*(?:chi\s*tiết|thích|đề)|answers?|keys?|solutions?|explanations?)(?![\p{L}\d])[^?]{0,60}$/iu;
  // các ô "số câu + đáp án" trong một dòng: "1. A", "7 C", "13-T", "4. B (glasses)"; dòng lựa chọn "1. A. three  B. four" thì không tính
  const oKhoa = t => [...t.matchAll(/(?:^|[\s,;|])(\d{1,3})\s*[.):\-–]?\s*\(?(?:[A-H]|T|F|True|False|Đúng|Sai)\)?(?=\s*(?:$|[\t,;|(]|\d))/gu)].map(m => Number(m[1]));
  function timKhoa(ds) {
    const coSo = ds.map(d => { const m = d.t.match(R_CAU) || d.t.match(R_SO); return m ? Number(m[1]) : 0; }); let nCau = 0, nLoi = 0, dauTien = null, anhEm = 0; const truoc = new Set();
    for (let i = 0; i < ds.length; i++) {
      const t = ds[i].t.trim(); if (!t) continue;
      if (nCau >= 4 && nLoi < 3) {                                            // lời giải ghi ngay dưới từng câu thì không cắt
        const tieu = t.length < 90 && R_TIEU_KHOA.test(t), o = oKhoa(t);
        if (tieu || o[0] === 1) {
          const sau = ds.slice(tieu ? i + 1 : i).filter(d => d.t.trim()).slice(0, 14), k = sau.flatMap(d => oKhoa(d.t)), loi = sau.filter(d => R_LOI.test(d.t)).length, dau = coSo.slice(tieu ? i + 1 : i).find(Boolean) || k[0] || 0, lap = tieu ? sau.filter(d => { const c = chuan(d.t).slice(0, 40); return c.length > 12 && truoc.has(c); }).length : 0, cot = sau.slice(0, 5).some(d => /(?:^|\t)\s*(?:đáp\s*[áâ]n|answers?|keys?)\s*(?:\t|$)/iu.test(d.t));
          if (tieu ? cot || lap >= 2 || (dau <= 1 && (k.length >= 3 || loi >= 2)) || (k[0] === 1 && k.length >= 3) : (k.length >= 5 || (k.length >= 2 && loi >= 2)) && !sau.slice(0, 3).some(d => timDapAn(d, 0, true).length >= 3 && !loi)) return { i, tieu };
        }
      }
      // không có tiêu đề đáp án: tên phần đầu tiên ("A. LISTENING") xuất hiện lại sau khi đã qua các phần khác
      const m = dauMuc(t); if (m) m.kieu = m.kieu.replace(/^(?:part|phần|section)/, ''); const chu = m && !coSo[i] && R_TEN.test(t) ? chuan(t.slice(m.dai)).split(' ')[0] : ''; if (chu) {
        if (!dauTien) dauTien = { so: m.so, kieu: m.kieu, chu }; else if (m.kieu === dauTien.kieu && m.so !== dauTien.so) anhEm++;
        else if (nCau >= 10 && nLoi < 3 && anhEm >= 2 && m.kieu === dauTien.kieu && m.so === dauTien.so && chu === dauTien.chu) return { i, tieu: false };
      }
      if (coSo[i]) nCau++; if (R_LOI.test(t)) nLoi++; truoc.add(chuan(t).slice(0, 40));
    }
    return null;
  }
  // Câu nào có vẻ là lời giải lọt vào đề thì đánh dấu để giáo viên xem trước khi giao bài
  const R_LO = /(?:kiến\s*thức|giải\s*thích|tạm\s*dịch|dịch\s*nghĩa|dẫn\s*chứng|lời\s*giải|đáp\s*án(?:\s*đúng)?|explanation)\s*:\s*[^\s_.…]|(?<!\p{L})(?:hướng\s*dẫn\s*(?:giải|chấm)|lời\s*giải\s*(?:chi\s*tiết|tham\s*khảo)|đáp\s*án\s*(?:chi\s*tiết|tham\s*khảo)|bảng\s*đáp\s*án|answer\s*key)(?!\p{L})/iu;
  function danhNghi(cau) {
    const nghi = cau.map(c => { const chu = [c.hoi, ...(c.da || [])].join('\n').normalize('NFC'); return R_LO.test(chu) || oKhoa(c.hoi || '').length >= 3 || (/^\(?[A-H]\)?\s+\d{1,3}\s*[.:)]/.test(c.hoi || '') && oKhoa(c.hoi).length > 0); });
    // nhiều câu nghi nằm liền một vùng: các câu xen giữa cũng thuộc phần lời giải
    const a = nghi.indexOf(true), b = nghi.lastIndexOf(true), n = nghi.filter(Boolean).length; cau.forEach((c, i) => { if (nghi[i] || (n >= 4 && i > a && i < b && n >= (b - a + 1) * .4)) c.lo = true; });
  }
  // Sửa các chỗ PDF đặt sai thứ tự: hai câu chung một dòng, số câu rơi xuống dưới dòng chữ của nó
  function suaDong(ds) {
    ds = ds.flatMap(d => /_{2}|\.{3}|…/.test(d.t) ? tachDong(d) : [d]); const muiTen = t => /^\s*(?:→|⇒|=>|->)/u.test(t || '');
    for (let i = 2; i < ds.length - 1; i++) if (/^\s*\d{1,3}\s*[.)]\s*$/.test(ds[i].t) && muiTen(ds[i + 1].t) && muiTen(ds[i - 2].t) && ds[i - 1].t.trim() && !muiTen(ds[i - 1].t) && !R_SO.test(ds[i - 1].t)) [ds[i - 1], ds[i]] = [ds[i], ds[i - 1]];
    return ds;
  }
  function danhKhoa(ds) {                                                   // đặt tiêu đề chuẩn để mọi cách đọc đều dừng đúng chỗ
    const k = timKhoa(ds); if (!k) return ds; const x = { ...ds[k.i], t: 'ĐÁP ÁN', f: Array(6).fill(0), anh: undefined, hinh: false };
    return [...ds.slice(0, k.i), x, ...ds.slice(k.tieu ? k.i + 1 : k.i)];
  }

  /* ---------- Đề chia thành nhiều phần (Exercise 1, 2… hoặc I, II…), mỗi phần đánh số lại từ 1 ---------- */
  const R_MUC = /^\s*(exercise|task|activity|part|section|bài\s*tập)\s*(\d{1,2}|[IVX]{1,5}|[A-H])\s*(?:[.:)\-–]\s*(.*))?$/iu, R_LAMA = /^\s*([IVX]{1,5})\s*[.:)]\s*(\S.*)$/u, THU_LAMA = ['I', 'II', 'III', 'IV', 'V', 'VI', 'VII', 'VIII', 'IX', 'X', 'XI', 'XII', 'XIII', 'XIV', 'XV'];
  const R_KHOA2 = /^[\s\-–—*.]*(?:answers?\s*keys?|keys?|answers?|(?:b[ảằẳăâa]ng\s+)?đáp\s*[áâ]n(?:\s+(?:đề|và|chi\s*tiết|tham\s*khảo).*)?|hướng\s*dẫn\s*chấm.*)[\s:.\-–—]*$/iu, R_VD = /^\s*(?:(?:example|e\.?g\.?|ví\s*dụ|vd|mẫu)(?![\p{L}\d])\s*[:.]?|0\s*[.)])\s*/iu;
  const chuan = s => String(s || '').toLowerCase().replace(/[’‘`]/g, "'").replace(/[^\p{L}\p{N}']+/gu, ' ').trim(), gon = t => t.replace(/[ \t\u00a0]+/g, ' ').replace(/ *\n */g, '\n').trim();
  const R_LENH = /^\s*(?:mark the letter|read the|listen (?:to|and)|choose the|circle the|give the correct|supply the|rewrite|rearrange|reorder|look at the|complete the|fill in|find the|put the|write|decide|use the|finish the|answer the|match the|correct the|underline the)\b.{20,}/iu;
  // Hai câu nằm chung một dòng: "Question 23. ____ Question 24. ____"
  const tachDong = d => { const v = [...d.t.matchAll(/[\s._…](?=(?:question|câu)\s*\d{1,3}\s*[.:])/giu)].map(m => m.index + 1).filter(i => d.t.slice(0, i).trim()); return v.length ? [0, ...v].map((a, i) => ({ ...cat(d, a, v[i]), cung: i === v.length || d.cung })) : [d]; };
  // Số câu chạy liền qua các phần ("Part 1" câu 1–5, "Part 2" câu 6–10) hay mỗi phần đếm lại từ 1
  function soLien(ds, coCau) {
    let dau = 0, lien = 0, lai = 0, cho = false; for (const d of ds) {
      if (R_KHOA2.test(d.t) && dau) break;
      if (R_MUC.test(d.t) || R_LAMA.test(d.t)) { cho = true; continue; }
      const m = d.t.match(R_CAU) || (coCau ? null : d.t.match(R_SO)); if (!m) continue; const n = Number(m[1]);
      if (cho && dau) { if (n === dau + 1) lien++; else if (n === 1) lai++; } cho = false; if (n === dau + 1 || n === 1) dau = n;
    }
    return lien > lai;
  }
  // Đề có khoảng bao nhiêu câu, tính riêng để biết phần tách câu có bỏ sót hay không
  function demSo(ds) {
    const coCau = ds.some(d => R_CAU.test(d.t)); let lien = 0, tong = 0, dem = 0;
    for (const d of ds.flatMap(coCau ? tachDong : d => [d])) {
      if (lien > 2 && (R_KHOA2.test(d.t) || R_KHOA.test(d.t)) && !/^\s*(?:answer|đáp\s*án)\s*[:.]/iu.test(d.t)) break;
      const m = d.t.match(R_CAU) || (coCau ? null : d.t.match(R_SO)); if (!m) continue; const n = Number(m[1]);
      if (n > lien && n <= lien + 3) lien = n;                               // cho phép lỡ một, hai số nằm giữa dòng
      if (n > dem && n <= dem + 3) dem = n; else if (n === 1 && dem > 1) { tong += dem; dem = 1; }
    }
    return Math.max(lien, tong + dem);
  }
  function tachMuc(ds) {
    // Số La Mã chỉ tính là phần khi đi đúng thứ tự I, II, III… và đề không dùng "Câu 1", "Câu 2"
    const coCau = ds.some(d => R_CAU.test(d.t) && !R_MUC.test(d.t)), tenMuc = ds.filter(d => R_MUC.test(d.t)), coMuc = tenMuc.length >= 2 || (tenMuc.length === 1 && !coCau && /^\s*(?:exercise|task|activity)/i.test(tenMuc[0].t)); let lama = 0;
    let lt = false, nLenh = 0; if (!coMuc) { let n = 0; for (const d of ds) { const m = d.t.match(R_LAMA); if (m && m[1] === THU_LAMA[n]) n++; else if (R_LENH.test(d.t)) nLenh++; }
      if (!coCau && n >= 2 && soLien(ds, false)) lt = true; else if (coCau) { if ((n < 2 && nLenh < 2) || ds.some(d => R_PHAN.test(d.t) && !R_CAU.test(d.t))) return null; lt = true; } else if (n < 2) return null; } else lt = soLien(ds, coCau);
    if (lt && coCau) ds = ds.flatMap(tachDong);
    const bangRoi = lt ? boBangRoi(ds) : null, khoaChung = bangRoi ? bangRoi.khoa : []; if (bangRoi) ds = bangRoi.con;
    const laMuc = d => {
      const m = d.t.match(R_MUC); if (m) return { loai: m[1].toLowerCase().replace(/\s+/g, ''), so: m[2].toUpperCase(), ten: d.t.slice(0, d.t.length - (m[3] || '').length).replace(/[\s.:)\-–]+$/, '').trim(), con: m[3] || '', cap: 2 };
      const l = coMuc && !lt ? null : d.t.match(R_LAMA);
      // Lời dẫn mới giữa phần: "Choose the word…", "Decide if…"
      if (lt && !l && R_LENH.test(d.t) && !(q && !q.dong.some(x => x.t.trim())) && (!s || s.cau.length || (s.cap < 3 && (s.chung.length || s.tieu.split(' ').length <= 4) && /\b[A-D]\s*,\s*[B-D]\b|\b(?:true|false|following|statements?|questions?|sentences?|words?|passage|text|mistakes?)\b/iu.test(d.t)))) return { loai: 'lama', so: 'L' + ++soLenh, ten: '', con: d.t.trim(), cap: 3 };
      if (!l || (l[1] !== THU_LAMA[lama] && l[1] !== 'I')) return null; lama = l[1] === 'I' ? 1 : lama + 1; return { loai: 'lama', so: l[1], ten: l[1], con: l[2], cap: 1 };
    };
    const cac = [], khoa = new Map(), dem = new Map(); let s = null, q = null, vd = null, vungKhoa = false, vao = null, soLenh = 0, soCuoi = 0; const word = ds.some(d => d.cung);
    const muc1 = (m, g) => ({ id: ma(m), loai: m.loai, so: m.so, ten: m.ten, tieu: gon(m.con.replace(DIEM, '')), tong: g && !/mỗi/i.test(g[0]) ? so(g[1]) : null, moi: g && /mỗi/i.test(g[0]) ? so(g[1]) : null, chung: [], vd: [], anh: [], cau: [], lt: lt || word, cap: m.cap || 1, cha: null });
    // Phần nhỏ nằm trong phần lớn: dùng chung bài đọc và điểm của phần lớn
    const vaoCha = x => { if (!lt) return; for (let i = cac.length - 1; i >= 0; i--) if (cac[i].cap < x.cap) { x.cha = cac[i]; break; } const c = x.cha; if (c && !c.cau.length) { c.coCon = true; if (c.chung.length || c.anh.length || c.nen) { x.nen = [c.nen, tieuDan(c), gon(noiDoan(c.chung))].filter(Boolean).join('\n'); x.anh.push(...c.anh); } } };
    // "…lời dẫn. 13." : số câu tiếp theo nằm cuối dòng trước
    const tachSo = d => { if (!lt || coCau || vungKhoa) return [d]; const m = [...d.t.matchAll(/(?<=[.?!:)]\s*)(?<!\d)(\d{1,3})\s*\.(?=\s|$)/gu)].find(m => Number(m[1]) === soCuoi + 1 && d.t.slice(0, m.index).trim()); return m ? [{ ...cat(d, 0, m.index), cung: true }, cat(d, m.index)] : [d]; };
    const coSo = new Set(ds.map(d => d.t.match(R_SO)).filter(Boolean).map(m => Number(m[1])));
    const ma = m => { const k = (vungKhoa ? 'k' : 'd') + m.loai + m.so, n = (dem.get(k) || 0) + 1; dem.set(k, n); return m.loai + m.so + '#' + n; };
    // một dòng có nhiều ô bắt đầu bằng số ("1. từ    3. từ") thì tách ra từng ô
    const tach = d => { const p = []; let tu = 0; for (const o of d.t.split('\t')) { p.push([tu, tu + o.length]); tu += o.length + 1; } const so2 = p.filter(([a, b]) => R_SO.test(d.t.slice(a, b))); return so2.length < 2 ? [d] : p.map(([a, b]) => ({ ...cat(d, a, b), roi: true })); };
    const ghiKhoa = (k, t) => {
      const m = [...t.matchAll(/(?:^|[\s,;])(\d{1,3})\s*[.):\-–]\s*(?!\d)(\S.*?)(?=[\s,;]+\d{1,3}\s*[.):\-–]\s*(?!\d)\S|$)/gu)];
      if (m.length) for (const x of m) { k.m.set(Number(x[1]), gon(x[2])); k.cuoi = Number(x[1]); } else if (k.cuoi && t.trim() && !/^\s*[([]/.test(t)) k.m.set(k.cuoi, gon(k.m.get(k.cuoi) + ' ' + t));
    };
    for (const goc of ds) for (const d1 of tach(goc)) for (const d of tachSo(d1)) {
      if (!d.t.trim() && !d.anh && !d.hinh) continue;
      if (lt && q && !vungKhoa) {                                           // "Đáp án: B" và lời giải ghi ngay dưới câu
        const g = d.t.match(R_DA1); if (g && q.dong.length) { q.ghi = g[1].toUpperCase(); q = null; vao = 'bo'; continue; }
        if (R_GIAI.test(d.t)) { q = null; vao = 'bo'; continue; }
      }
      if (cac.some(x => x.cau.length) && !vungKhoa && !(q && /^\s*answer\s*[:.…\s]*$/i.test(d.t)) && (R_KHOA2.test(d.t) || (lt && R_KHOA.test(d.t)))) { vungKhoa = true; lama = 0; s = null; continue; }
      const m = d.t.trim() && laMuc(d);
      if (vungKhoa && lt) khoaChung.push(d);
      if (vungKhoa) { if (m) { s = { m: new Map(), cuoi: 0 }; khoa.set(ma(m), s); if (m.con) ghiKhoa(s, m.con); } else if (s) ghiKhoa(s, d.t); continue; }
      if (m) { const g = m.con.match(DIEM); s = muc1(m, g); vaoCha(s); cac.push(s); q = vd = null; vao = null; continue; }
      if (!s) { if (!lt || !(R_CAU.test(d.t) || (!coCau && Number((d.t.match(R_SO) || [])[1]) === 1))) continue; s = muc1({ loai: 'lama', so: '0', ten: '', con: '' }, null); cac.push(s); }
      if (/^\W*(?:good\s*luck|the\s*end|hết)\W*$/iu.test(d.t) && d.t.trim()) { q = null; vao = 'bo'; continue; }
      if (d.t.trim() && /^[\s_.…·\-–—]+$/.test(d.t)) continue;               // dòng kẻ để viết
      if (!s.cau.length && R_VD.test(d.t)) { vd = { h: d.h }; vao = 'vd'; s.vd.push(d); continue; }
      if (lt) {                                                             // có "Question 5" thì các dòng "1." "2." trước đó chỉ là nội dung
        const nc = d.t.match(R_CAU), n = nc || (s.cau.length && !s.cau.at(-1).le ? null : d.t.match(R_SO)), k = n && Number(n[1]);
        if (nc && s.cau.some(x => x.le)) { s.chung.push(...s.cau.flatMap(x => x.goc)); s.cau = []; }
        if (n && k > 0 && (nc ? k > (s.cau.at(-1)?.so || 0) : coCau ? k === (s.cau.at(-1)?.so || 0) + 1 : k === soCuoi + 1 || (k === soCuoi + 2 && !coSo.has(soCuoi + 1)))) {
          soCuoi = k;
          const g = n[0].match(DIEM) || d.t.slice(n[0].length).match(new RegExp('^\\s*' + DIEM.source, 'iu'));
          q = { so: k, dong: [], le: !nc, goc: [d], diem: g ? so(g[1]) : null }; s.cau.push(q); vao = q;
          const c = cat(d, n[0].length + (g && !n[0].includes(g[0]) ? g[0].length : 0)); if (c.t.trim() || c.hinh) q.dong.push({ ...c, o: false }); continue;
        }
        if (vao !== 'bo' && q) { q.dong.push(d); q.goc.push(d); continue; }
      }
      const n = lt ? null : d.t.match(R_CAU) || d.t.match(R_SO), so2 = n && Number(n[1]), truoc = s.cau.at(-1)?.so || 0;
      if (n && so2 > 0 && (so2 === truoc + 1 || ((d.o || d.roi) && so2 <= 99 && !s.cau.some(x => x.so === so2)))) { q = { so: so2, dong: [] }; s.cau.push(q); vao = q; const c = cat(d, n[0].length); if (c.t.trim() || c.hinh) q.dong.push({ ...c, o: false }); continue; }
      if (vao === 'bo') continue;
      if (q) { q.dong.push(d); continue; }
      if (vd && ((d.h && d.h === vd.h) || (vao === 'vd' && !d.h && d.anh) || /^\s*[A-H]\s*[.)]/.test(d.t))) { s.vd.push(d); vao = 'vd'; continue; }
      vao = 'chung'; if (d.anh) s.anh.push(...d.anh); if (d.t.trim()) s.chung.push(d);
    }
    if (!coMuc) for (const x of cac) x.ten = x.ten ? 'Phần ' + x.ten : '';
    if (lt) {                                                               // số câu không trùng nhau thì cả đề dùng chung một bảng đáp án
      const tat = cac.flatMap(x => x.cau.map(c => c.so)), k = { m: new Map(), cuoi: 0 };
      if (khoaChung.length && new Set(tat).size === tat.length) { khoaChung.forEach(d => ghiKhoa(k, d.t)); for (const [n, v] of docKhoa(khoaChung)) if (v >= 0) k.m.set(n, 'ABCDEFGH'[v]); for (const x of cac) khoa.set(x.id, k); }
    }
    const { ra, muc } = gomMuc(cac, x => cauCuaMuc(x, khoa.get(x.id)?.m || new Map(), khoa.size > 0));
    return ra.length ? { cau: ra, muc: lt && ra.length <= 100 ? [] : muc } : null;      // câu đánh số liền nhau là một đề trọn vẹn, không cần hỏi lấy phần nào
  }
  function gomMuc(cac, tachCua) {                                          // câu của từng phần, kèm điểm chia theo phần
    const ra = [], muc = [], cacCau = cac.map(tachCua), nguon = x => x && (x.moi || x.tong ? x : nguon(x.cha)), soCau = new Map();
    cac.forEach((x, i) => { const g = nguon(x); if (g) soCau.set(g, (soCau.get(g) || 0) + cacCau[i].length); });      // điểm ghi ở phần lớn thì chia đều cho mọi câu bên trong
    for (const [i, x] of cac.entries()) {
      const dsCau = cacCau[i], g = nguon(x); if (!dsCau.length) continue; vuaCho(dsCau);
      const diem = g ? g.moi || g.tong / soCau.get(g) : 1, d2 = diem > 0 && diem <= 100 && Math.abs(diem * 100 - Math.round(diem * 100)) < 1e-6 ? Math.round(diem * 100) / 100 : 1;
      dsCau.forEach(c => { c.diem = c.diem > 0 && c.diem <= 100 ? c.diem : d2; c.muc = muc.length; ra.push(c); }); muc.push({ ten: [x.ten, x.tieu].filter(Boolean).join('. '), so: dsCau.length });
    }
    return { ra, muc };
  }
  // Đoạn văn trong PDF bị ngắt theo bề rộng trang: dòng chạy tới lề phải thì nối với dòng sau
  const noiDoan = ds => { const phai = Math.max(0, ...ds.map(d => d.x1 || 0)); return ds.reduce((t, d, i) => t + (i ? (ds[i - 1].x1 && ds[i - 1].x1 > phai - 45 && ds[i - 1].x1 > 300 ? ' ' : '\n') : '') + d.t.trim(), ''); };
  const NOI = TO | DO | DAM, tyLe = (d, b) => { let n = 0, k = 0; for (let i = 0; i < d.t.length; i++) if (d.t[i].trim() && !/[_.…]/.test(d.t[i])) { n++; if (d.f[i] & b) k++; } return n ? k / n : 0; };
  /* Đề có sẵn đáp án của câu tự luận: chữ in đậm (tô màu) nằm trong chỗ trống "__đáp án__", sau mũi tên "→", hoặc cả dòng in đậm dưới câu hỏi.
     Thay phần đó bằng chỗ trống, nếu không học sinh sẽ thấy đáp án. Câu tự luận giáo viên chấm tay nên không giữ lại đáp án này. */
  function tachMau(ds) {
    // "Câu gốc. (TỪ) → **câu viết lại**": đáp án nằm cùng dòng thì tách thành dòng riêng
    ds = ds.flatMap(d => { const m = d.t.match(/(?<=\S)\s*(?:→|⇒|=>)/u); return m && !/_{2}/.test(d.t) && tyLe(cat(d, m.index + m[0].length), NOI) > .3 ? [{ ...cat(d, 0, m.index), cung: true }, cat(d, m.index)] : [d]; });
    const mau = [], canh = [], goc = ds.findIndex(d => d.t.trim());
    const ra = ds.map((d, i) => {
      const mt = d.t.match(/^\s*(?:→|⇒|=>|->|–>)\s*/u);
      if (mt || (i > goc && tyLe(ds[goc], NOI) < .5 && tyLe(d, NOI) > .9)) {
        const than = cat(d, mt ? mt[0].length : 0); if (!/[\p{L}\d]/u.test(than.t)) return d;
        let a = 0; while (a < than.t.length && !(than.f[a] & NOI && than.t[a].trim())) a++;
        if (a < than.t.length && tyLe(cat(than, a), NOI) > .6) { mau.push(gon(than.t.replace(/_{2,}/g, ' '))); return { ...cat(d, 0, 0), t: (mt ? '→ ' : '') + than.t.slice(0, a).replace(/[_\s]+$/, '') + ' ______', f: [] }; }
        if (mt && !/_{2}|\.{4}|…/.test(than.t) && than.t.trim().split(/\s+/).length > 4) canh.push('Dòng có mũi tên có thể là đáp án. Nếu đúng, bạn xóa dòng đó để học sinh không thấy.');
        return d;
      }
      let t = '', cuoi = 0, co = false;
      for (const m of d.t.matchAll(/_+\s*([^_\n]{1,80}?)\s*_+/gu)) { const tu = m.index + m[0].indexOf(m[1]); if (!m[1].trim() || tyLe(cat(d, tu, tu + m[1].length), NOI) < .6 && !/^(?:[A-H]|T|F|True|False|Đúng|Sai)$/.test(m[1].trim())) continue; mau.push(gon(m[1])); t += d.t.slice(cuoi, m.index) + '______'; cuoi = m.index + m[0].length; co = true; }
      return co ? { ...cat(d, 0, 0), t: t + d.t.slice(cuoi), f: [], cung: d.cung } : d;
    });
    return { ds: ra, mau: mau.join('; ').slice(0, 1000), canh };
  }
  // Tên phần để hiện riêng: "I. Tên phần · Part 1". Tiêu đề ngắn sau số La Mã là tên, câu dài hơn là lời dẫn
  const laTen = x => x.loai === 'lama' && x.cap === 1 && !!x.tieu && x.tieu.length <= 40 && x.tieu.split(' ').length <= 5 && !/[?!:]$/.test(x.tieu), tieuDan = x => laTen(x) ? '' : x.tieu;
  const tenRieng = x => laTen(x) ? (/^[IVX]+$/.test(x.so) ? x.so + '. ' : '') + x.tieu.replace(/[.\s]+$/, '') : x.ten;
  const tenDu = x => [x.cha && tenDu(x.cha), tenRieng(x)].filter(Boolean).join(' · ').slice(0, 100);
  // Mỗi câu lưu được 3000 chữ, gồm cả lời dẫn và chỗ ghi hình. Bài đọc quá dài thì cắt bài đọc, giữ câu hỏi
  function vuaCho(ds) {
    const nang = c => c.hoi.length + 91 * Math.min(4, (c.anh || []).length), chungCa = Math.max(0, ...ds.map(nang).filter(n => n <= 1000));
    for (const c of ds) { c.hoi = c.hoi.slice(0, 2500); const con = Math.max(0, 2850 - Math.max(chungCa, nang(c))); if ((c.dan || '').length > con) { c.dan = con > 20 ? c.dan.slice(0, con - 1) + '…' : ''; c.canh.push('Bài đọc dài quá nên bị cắt bớt.'); } }
  }
  function cauCuaMuc(x, khoa, coKhoa) {
    // Bảng Đúng / Sai: hàng tiêu đề cho biết cột nào là True, cột nào là False
    const dauCot = x.lt ? x.chung.find(d => { const o = d.t.split('\t').map(t => t.trim()).filter(Boolean); return o.length === 2 && /^(?:true|t|đúng|đ)$/iu.test(o[0]) && /^(?:false|f|sai|s)$/iu.test(o[1]); }) : null, cot = dauCot ? dauCot.t.split('\t').map(t => t.trim()).flatMap((t, i) => t ? [i] : []) : null; if (dauCot) x.chung = x.chung.filter(d => d !== dauCot);
    // Các lựa chọn A, B, C, D ghi một lần cho cả phần
    let daChung = null; if (x.lt && x.cau.length && !x.cau.some(c => c.dong.some(d => timDapAn(d, 0, true).length))) {
      const ds = [], con = []; for (const d of x.chung) { const o = timDapAn(d, ds.length, true); if (o.length && !o[0].la && !d.t.slice(0, o[0].tu).trim()) o.forEach((m, i) => ds.push(gon(d.t.slice(m.den, o[i + 1]?.tu)))); else con.push(d); }
      if (ds.length >= 3 && ds.length <= 8 && ds.every(Boolean)) { daChung = ds; x.chung = con; }
    }
    x.cau.sort((a, b) => a.so - b.so);
    const chung = gon(noiDoan(x.chung)), vdChu = gon(x.vd.map(d => d.t).join(' ')).replace(R_VD, ''), vdAnh = x.vd.some(d => d.anh || d.hinh), ra = [];
    const vi = vdChu && (!vdAnh || /→|->/.test(vdChu)) && !/\(example\)/i.test(vdChu) ? (/[\p{Lu}]{0}ví|mẫu|vd/iu.test(x.vd[0].t.slice(0, 6)) ? 'Ví dụ: ' : 'Example: ') + vdChu : '';
    const dau = (coVi = true) => [x.nen, tieuDan(x), coVi ? vi : '', chung].filter(Boolean).join('\n'), dat = (dan, ...p) => ({ dan: gon(dan || ''), tenPhan: tenDu(x), hoi: gon(p.filter(Boolean).join('\n')) });      // lời dẫn để riêng, không ghép vào câu hỏi
    const chuCua = ds => ds.reduce((t, d, i) => !d.t.trim() ? t : t + (t ? (/^\s*(?:[A-Z]\s*:|[-–•])/.test(d.t) || ds[i - 1].cung ? '\n' : ' ') : '') + d.t.trim(), '');
    const coGach = /underline|gạch\s*(?:chân|dưới)/iu.test(x.tieu), gach = d => coGach && d.f.some(f => f & GACH) ? { ...d, t: [...d.t].map((ch, i) => d.f[i] & GACH && ch.trim() ? ch + '\u0332' : ch).join('') } : d;      // đề hỏi về từ gạch chân thì giữ lại nét gạch
    const sachDuoi = t => gon(t.replace(/\n\s*(?:your\s+)?(?:answer|đáp\s*án|trả\s*lời)\s*[:.]?[\s_.…]*$/iu, '').replace(/(?:\t\s*|([.?!])\s*)_{3,}\s*$/u, '$1'));      // đã có ô để gõ nên bỏ dòng "Answer: ____"
    const thieu = (c, so2) => { if (coKhoa && !khoa.has(so2)) c.canh.push('Bảng đáp án trong file không có câu này.'); return c; };

    if (!x.cau.length) {                                                    // không có dòng nào bắt đầu bằng số
      if (x.coCon) return [];                                               // phần lớn, câu hỏi nằm ở các phần nhỏ bên trong
      const tu = [...chung.replace(/\n/g, ' ').matchAll(/(?:^|[\s·•,;])(\d{1,2})\s*[.)]\s*([^·•;]+?)\s*(?=[·•;]|\s\d{1,2}\s*[.)]|$)/gu)].filter((m, i) => Number(m[1]) === i + 1), hang = x.chung.map(d => d.t.split('\t').map(o => o.trim()).filter(Boolean)).find(o => o.length >= 2 && o.length <= 8 && !o.some(t => /\d|_/.test(t)));
      if (tu.length >= 3 && hang) return tu.map((m, i) => {                 // xếp từ vào nhóm: mỗi từ là một câu chọn nhóm
        const chu = gon(i + 1 === tu.length ? m[2].replace(gon(hang.join(' ')), '') : m[2]), k = chuan(khoa.get(i + 1)), v = hang.map((g, j) => k && (k === chuan(g) || k.endsWith(' ' + chuan(g))) ? j : -1).filter(j => j >= 0);
        return thieu({ loai: 'tn', ...dat([tieuDan(x), vi].filter(Boolean).join('\n'), chu), da: hang, dung: v.length === 1 ? v[0] : null, canh: [] }, i + 1);
      });
      return (x.cha || ['exercise', 'task', 'activity', 'bàitập', 'lama'].includes(x.loai)) && dau() ? [{ loai: 'tl', ...dat(x.nen, tieuDan(x), vi, chung), anh: x.anh.slice(0, 4), canh: [] }] : [];
    }
    // Nối cột: cuối mỗi câu có một lựa chọn A, B, C… theo đúng thứ tự
    const noi = x.cau.map(c => c.dong.map(d => d.t).join('\t').match(/^([\s\S]*?)(?:^|[\t\s•·])\s*([A-P])\s*[.)]\s*([^\t]+?)\s*$/u));
    // cột phải có thể dài hơn cột trái: câu cuối kèm thêm một, hai lựa chọn
    const chuN = 'ABCDEFGHIJKLMNOP', them = []; if (x.cau.length >= 3 && noi.slice(0, -1).every((m, i) => m && m[2] === chuN[i])) {
      const t = x.cau.at(-1).dong.map(d => d.t).join('\t'), o = [...t.matchAll(/(?:^|[\t\s•·])([A-P])\s*[.)]\s*/gu)];
      if (o.length >= 2 && o.length <= 4 && o.every((m, k) => m[1] === chuN[x.cau.length - 1 + k])) { const phan = o.map((m, k) => gon(t.slice(m.index + m[0].length, o[k + 1]?.index))); noi[noi.length - 1] = [t, t.slice(0, o[0].index), o[0][1], phan[0]]; them.push(...phan.slice(1)); }
    }
    if (x.cau.length >= 3 && noi.every((m, i) => m && m[2] === 'ABCDEFGHIJKLMNOP'[i] && !/(?:^|\s)[A-P]\s*[.)]\s/.test(m[1]))) {
      const ds = [...noi.map(m => gon(m[3])), ...them];
      return x.cau.map((c, i) => {
        const chu = gon(noi[i][1].replace(/[•·]/g, ' ')), k = khoa.get(c.so), v = k && k.match(/^([A-P])(?![\p{L}\d])/iu), j = v ? v[1].toUpperCase().charCodeAt(0) - 65 : -1, anh = c.dong.flatMap(d => d.anh || []), dung = j >= 0 && j < ds.length ? j : null, chiAnh = c.dong.some(d => d.hinh);
        const kq = ds.length <= 8 ? { loai: 'tn', ...dat(tieuDan(x), chu), da: ds, dung } : { loai: 'tl', ...dat(tieuDan(x), chu, ds.map((t, n) => 'ABCDEFGHIJKLMNOP'[n] + '. ' + t).join('\n'), 'Viết chữ cái của đáp án đúng.') };
        return thieu({ ...kq, anh, hinh: chiAnh, canh: [] }, c.so);
      });
    }
    const dungSai = x.ds ? x.ds : /\btrue\b[\s\S]*\bfalse\b|\bT\b[\s\S]{0,12}\bF\b/i.test(x.tieu) ? ['True', 'False'] : /đúng[\s\S]{0,20}sai/iu.test(x.tieu) ? ['Đúng', 'Sai'] : null;
    for (const c of x.cau) {
      const da = [], hoi = [], anh = [...x.anh], canh = []; let hinh = false, mau = khoa.get(c.so) || c.ghi || '', dongDa = [], tich = null;
      const traLai = () => { hoi.push(...dongDa); da.length = 0; dongDa = []; };      // a. b. c. hóa ra là các ý của câu hỏi, không phải đáp án
      if (cot) c.dong = c.dong.map(d => { const o = d.t.split('\t'), i = cot.findIndex(k => /[✓✔☑xX]/.test((o[k] || '').trim())); if (i >= 0) tich = i; return o.length > 1 ? { ...cat(d, 0, o[0].length), cung: d.cung } : d; });
      for (const d of c.dong) {
        if (d.hinh) hinh = true;
        if (d.anh) { const cuoi = da.at(-1); if (cuoi && !cuoi.d.t.trim() && !cuoi.anh) cuoi.anh = d.anh[0]; else anh.push(...d.anh); continue; }
        if (x.lt && da.length && da.every(a => a.la)) { const l = timDapAn(d, 0, true); if (l.length && !l[0].la) traLai(); }
        const o = timDapAn(d, da.length, true, x.lt); if (o.length || da.length) dongDa.push(d);
        if (o.length) { const t = cat(d, 0, o[0].tu); if (t.t.trim()) { if (da.length) da.at(-1).d = { ...t, t: da.at(-1).d.t + ' ' + t.t }; else hoi.push(t); } o.forEach((m, i) => da.push({ d: cat(d, m.den, o[i + 1]?.tu), f: d.f[m.chu] || 0, la: m.la })); }
        else if (da.length) da.at(-1).d = { ...da.at(-1).d, t: da.at(-1).d.t + ' ' + d.t }; else hoi.push(d);
      }
      const danhLa = b => { const mot = f => { const i = da.map((a, k) => f(a) ? k : -1).filter(k => k >= 0); return i.length === 1 ? i[0] : null; }; return mot(a => tyLe(a.d, b) > .5) ?? mot(a => a.f & b); };      // xét chữ trước: nhiều file in đậm cả bốn chữ cái A B C D
      if (x.lt && da.length && da.every(a => a.la) && !(da.length >= 3 && (/\b[A-D]\s*,\s*[B-D]\b|choose|circle|mark|chọn|khoanh/iu.test(x.tieu) || danhLa(NOI) != null))) traLai();
      let hoi2 = hoi; if (x.lt && !da.length) { const m = tachMau(hoi); hoi2 = m.ds; if (m.mau && !mau) mau = m.mau; canh.push(...m.canh); }
      let chu = sachDuoi(chuCua(hoi2.map(gach))), kq; const oTrong = x.lt && !chu && dau(false).includes(`(${c.so})`) ? `Chỗ trống (${c.so})` : '';
      const lua = chu.match(/^\(([^()/]+(?:\/[^()/]+){1,4})\)\s*/u);
      if (daChung) {
        const j = /^[A-H]$/i.test(mau) ? mau.toUpperCase().charCodeAt(0) - 65 : -1; if (/^[_.…\s]*$/.test(chu)) chu = '';
        kq = { loai: 'tn', ...dat(dau(false), chu || `Chỗ trống (${c.so})`), da: daChung, dung: j >= 0 && j < daChung.length ? j : null };
      } else if (da.length >= 2 && da.length <= 8) {
        const ds = da.map(a => gon(gach(a.d).t)), k = mau.match(/^\(?([A-H])(?:\s*[.):\-–]\s*(.*)|\s+\((.*)\)|\s*)$/u), j = k ? k[1].charCodeAt(0) - 65 : ds.findIndex(t => t && chuan(t) === chuan(mau)), danh = [TO, DO, GACH].map(b => da.map((a, i) => a.f & b ? i : -1).filter(i => i >= 0)).find(i => i.length === 1);
        let dung = j >= 0 && j < ds.length ? j : null; if (dung == null && !mau && danh && !x.lt) dung = danh[0];
        if (x.lt) { const v = [TO, DO, ...(coGach ? [] : [GACH]), DAM].map(danhLa).find(i => i != null) ?? null; if (dung == null) dung = v; else if (v != null && v !== dung) { canh.push('Đề ghi hai đáp án khác nhau cho câu này.'); dung = null; } }
        if (coGach && x.lt && da.some(a => !a.d.f.some(f => f & GACH))) canh.push(da.some(a => a.d.f.some(f => f & GACH)) ? 'Có đáp án thiếu nét gạch chân trong file.' : 'Đề hỏi phần gạch chân nhưng file không có nét gạch chân nào, học sinh sẽ không biết phần nào được hỏi.');
        if (k && (k[2] || k[3]) && dung != null && ds[dung] && !da[dung].anh && chuan(k[2] || k[3]) !== chuan(ds[dung].replace(/\u0332/g, ''))) { canh.push(`Bảng đáp án ghi "${mau}", khác với chữ trong đề. Bạn xem lại câu này.`); dung = null; }
        if (da.some((a, i) => !ds[i] && !a.anh)) canh.push('Có đáp án chưa đọc được chữ.');
        kq = { loai: 'tn', ...dat(dau(false), chu || oTrong), da: ds.map(t => t.slice(0, 850)), anhDa: da.some(a => a.anh) ? da.map(a => a.anh || null) : null, dung };
      } else if (dungSai) {
        const k = chuan(mau), j = /^(t|true|đ|đúng)$/u.test(k) ? 0 : /^(f|false|s|sai)$/u.test(k) ? 1 : tich; kq = { loai: 'tn', ...dat(dau(), chu), da: dungSai, dung: j };
      } else if (lua && (lua[1].split('/').some(t => chuan(t) === chuan(mau)) || (!mau && /choose|circle|chọn|khoanh/iu.test(x.tieu)))) {      // (từ này / từ kia): chọn một trong các từ trong ngoặc
        const ds = lua[1].split('/').map(gon), j = ds.findIndex(t => chuan(t) === chuan(mau)); kq = { loai: 'tn', ...dat(dau(false), chu.slice(lua[0].length)), da: ds, dung: j < 0 ? null : j };
      } else {
        if (da.length) chu = gon([chu, ...da.map((a, i) => 'ABCDEFGH'[i] + '. ' + a.d.t)].join('\n'));
        kq = { loai: 'tl', ...dat(dau(), chu || (anh.length || hinh ? '' : `Chỗ trống (${c.so})`)) };
      }
      if (x.lt) {
        if (new RegExp(`\\bfor\\s+question\\s+${c.so}\\b`, 'i').test(x.tieu)) canh.push(`Lời dẫn có yêu cầu riêng cho câu ${c.so}. Nếu trộn thứ tự câu, bạn sửa lại lời dẫn cho rõ.`);
        const nhac = chu.match(/(?:question|câu)\s+(\d{1,3})(?!\d)/iu); if (nhac && Number(nhac[1]) !== c.so) canh.push(`Câu này nhắc tới câu ${nhac[1]}. Nếu trộn thứ tự câu thì số câu sẽ khác, bạn chép nội dung cần thiết vào đây.`);
      }
      if (c.diem != null) kq.diem = c.diem;
      ra.push(thieu({ ...kq, anh: anh.slice(0, 4), hinh, canh }, c.so));
    }
    return ra;
  }
  /* ---------- Đề nhiều tầng (Part A → I, II → câu 1, 2…), số câu đếm lại ở từng mục, đáp án ở cuối đề ----------
     Mô hình đã huấn luyện (lop/mo-hinh-de.js) đoán vai trò của từng dòng, sau đó ghép các dòng thành phần và câu.
       P tên phần lớn · M lời dẫn của một mục · C câu hỏi · L lựa chọn · T chữ khác (bài đọc, dòng nối tiếp)
       K tiêu đề phần đáp án · Z nằm trong phần đáp án · R dòng bỏ đi (tên đề, dòng kẻ, "The end") */
  const VAI = 'PMCLTKZR', R_MA = /^\s*(?:(part|phần|section|exercise|ex|task|activity|bài\s*tập|bài|question|câu)\s*)?([IVXl]{1,5}|[A-Ha-h]|\d{1,3})\s*[.:)\-–/]\s*/iu, R_KE = /^[\s_.…·\-–—*]+$/;
  const R_SO_A = /^\s*(\d{1,3})\s+(?=\(?A\s*[.)]\s*\S)/u;                       // hàng của bảng lựa chọn: "1  A. three  B. four", số câu không có dấu chấm
  const dauMuc = t => { const b = t.match(R_SO_A); if (b) return { chu: '', so: b[1], kieu: 'so', dai: b[0].length }; const m = t.match(R_MA) || t.match(/^\s*(part|phần|section|exercise|task|activity|bài\s*tập|bài)\s+([IVX]{1,5}|[A-H]|\d{1,2})(?![\p{L}\d])\s*/iu); if (!m) return null; const v = m[2], la = /^[IVXl]+$/.test(v) && !/^l+$/.test(v), k = m[1] ? m[1].toLowerCase().replace(/\s+/g, '') : ''; return { chu: k, so: la ? v.replace(/l/g, 'I') : v, kieu: k + (/^\d/.test(v) ? 'so' : la ? 'lama' : /[a-h]/.test(v) ? 'thuong' : 'hoa'), dai: m[0].length }; };
  const R_TEN = /\b(?:listening|reading|writing|speaking|phonetics?|pronunciation|vocabulary|grammar|language|use of english|lexico|communication|nghe|đọc|viết|ngữ pháp|từ vựng|ngữ âm|trắc nghiệm|tự luận)\b/iu;
  const R_SAI = /^\s*(?:listen|read|choose|circle|find|complete|fill|write|rewrite|give|put|use|mark|decide|tick|answer|rearrange|reorder|match|supply|look|finish|make|underline|correct|which|select|combine|arrange|odd|there|you are|nghe|đọc|chọn|khoanh|điền|viết|tìm|sắp xếp|hoàn thành|nối|trả lời)\b/iu;
  function dacTrung(ds) {                                                  // các dấu hiệu của từng dòng, dùng chung lúc huấn luyện và lúc chạy
    // dòng mà mã số kế tiếp quay về 1: thường là tên mục, kể cả khi mục đánh số kiểu "Question 1."
    const ma = ds.map(d => dauMuc(d.t.trim())), sau1 = ma.map((m, i) => { const k = m && ma.slice(i + 1).find(Boolean); return !!k && k.so === '1' && k.kieu !== m.kieu; });
    const dem = {}; let lama = 0; const goc = ds.map((d, i) => {
      const t = d.t.trim(), m = ma[i], con = m ? t.slice(m.dai) : t, f = [], th = (k, c) => { if (c) f.push(k); }, chu = [...con].filter(c => /\p{L}/u.test(c)), hoa = chu.length ? chu.filter(c => c !== c.toLowerCase()).length / chu.length : 0, cau = /^(?:câu|question|bài)\s*\d/iu.test(t), da = timDapAn(d, 0, true).length;
      if (m) { f.push('m=' + m.kieu); if (/so$/.test(m.kieu) && (!m.chu || cau)) { const n = Number(m.so), so1 = dem[m.kieu] || 0; th('soNoi', n === so1 + 1); th('so1', n === 1); th('soNhay', n !== 1 && n !== so1 + 1); dem[m.kieu] = n; } if (/lama$/.test(m.kieu)) { const n = THU_LAMA.indexOf(m.so) + 1; th('laNoi', n && n === lama + 1); th('la1', n === 1); lama = n || lama; } } else f.push('m0');
      th('sau1', sau1[i]); th('cau', cau); f.push('da' + Math.min(da, 3)); th('hoa', chu.length > 3 && hoa > .7); th('hoaVua', chu.length > 3 && hoa > .25 && hoa <= .7); th('dauThuong', !m && /^\p{Ll}/u.test(t));
      f.push('dai' + (t.length < 12 ? 0 : t.length < 32 ? 1 : t.length < 62 ? 2 : t.length < 90 ? 3 : 4)); f.push('cuoi' + (/[.!]["”’)]?$/.test(t) ? '.' : /\?["”’)]?$/.test(t) ? '?' : /:$/.test(t) ? ':' : /\)$/.test(t) ? ')' : ''));
      th('diem', /\(?\d(?:[.,]\d+)?\s*(?:điểm|đ|pts?|points?|marks?|ms?)\s*\)/iu.test(t)); th('chiDiem', /^\W*\d(?:[.,]\d+)?\s*(?:điểm|đ|pts?|points?|marks?|ms?)?\W*$/iu.test(t)); th('ke', R_KE.test(t)); th('trong', !R_KE.test(t) && /_{2}|\.{4}|…/.test(t)); th('muiTen', /^\s*(?:→|⇒|=>|->|–>|>)/u.test(t)); th('oSo', /\(\d{1,2}\)/.test(t));
      th('tab', d.t.includes('\t')); th('dam', tyLe(d, DAM) > .8); th('ten', R_TEN.test(con) && t.length < 70); th('sai', R_SAI.test(con)); th('dungSai', /\btrue\b|\bfalse\b|\(T\)|đúng.*sai/iu.test(t)); th('tuDe', /\b(?:following|passage|sentences?|statements?|questions?|words?|answer|underlined|brackets|paragraph|text|conversation)\b/iu.test(con));
      th('lenh', /\b(?:mark the letter|answer sheet|each of the (?:following|numbered)|numbered (?:blanks|spaces)|have been removed|best (?:fits|completes|answers?)|(?:correct|best) (?:option|answer|word))\b|(?:chọn|khoanh)\s.{0,25}(?:đáp án|phương án|câu trả lời|từ|chữ cái)|vào chỗ trống/iu.test(t)); th('khoa', /đáp\s*[áâ]n|\bkeys?\b|hướng\s*[dđ][ẫâ]n\s*chấm/iu.test(t)); th('koKhoa', !/đáp\s*[áâ]n|\bkeys?\b|answers|hướng\s*[dđ][ẫâ]n\s*chấm/iu.test(t)); th('khoaDau', /^\W*(?:đáp\s*[áâ]n|(?:suggested\s+)?answers?\s*keys?|keys?\b|hướng\s*[dđ][ẫâ]n\s*chấm)/iu.test(t)); th('het', /^\W*(?:the\s*end|hết|good\s*luck)\W*$/iu.test(t)); th('dauDe', /^(?:đề|môn|trường|sở|phòng|họ|thời gian|năm học|lớp|name|class|kỳ thi|mã)\b/iu.test(t)); th('traLoi', /^answer\s*:/i.test(t)); th('viTri0', i < 4);
      return f;
    });
    const bot = goc.map(f => f.filter(k => !/^(?:dai|viTri|cuoi|koKhoa)/.test(k)));
    return goc.map((f, i) => [...f, ...(bot[i - 1] || ['dau']).map(k => '<' + k), ...(bot[i + 1] || ['het']).map(k => '>' + k), ...f.filter(k => /^(?:m=|m0|so1|soNoi)/.test(k)).flatMap(k => [f.includes('sai') && k + '&sai', f.includes('ten') && k + '&ten', f.includes('hoa') && k + '&hoa', f.includes('sau1') && k + '&sau1', bot[i + 1]?.includes('so1') && k + '&>so1'].filter(Boolean))]);
  }
  function doanVai(ds, mh) {                                               // chuỗi vai trò có tổng điểm cao nhất (Viterbi)
    let nCau = 0; const n = VAI.length, d = dacTrung(ds).map((f, i) => { const r = Array(n).fill(0); for (const k of f) { const w = mh.w[k]; if (w) for (let j = 0; j < n; j++) r[j] += w[j]; } if (/^\s*(?:(?:câu|question)\s*)?\d{1,3}\s*[.:)]/iu.test(ds[i].t)) nCau++; else if (nCau > 2 && R_KHOA2.test(ds[i].t) && !/^\W*answers?\W*$/i.test(ds[i].t)) r[VAI.indexOf('K')] += 200; return r; }), lui = []; let v = d[0]?.map((x, j) => x + mh.dau[j]);
    if (!v) return []; for (let i = 1; i < d.length; i++) { const m = [], b = []; for (let j = 0; j < n; j++) { let hay = 0, c = -Infinity; for (let k = 0; k < n; k++) { const x = v[k] + mh.c[k][j]; if (x > c) { c = x; hay = k; } } m.push(c + d[i][j]); b.push(hay); } lui.push(b); v = m; }
    let j = v.indexOf(Math.max(...v)); const ra = [j]; for (let i = lui.length - 1; i >= 0; i--) ra.push(j = lui[i][j]); return ra.reverse().map(k => VAI[k]);
  }

  const DIEM2 = /[([]\s*(?:mỗi câu\s*)?(\d+(?:[.,]\d+)?)\s*(?:điểm|đ|pts?|points?|marks?|ms?)\s*[)\]]/iu, O_DS = /^\(?(?:true|false|t|f|đúng|sai|đ|s)\)?(?:\s*\((?:t|f)\))?$/iu, O_BANG = /^(?:no\.?|stt|câu|question|statements?|sentences?)$/iu, R_DOAN = /\b(?:write|viết)\b(?!.*\bsentences\b).{0,40}\b(?:paragraph|passage|essay|letter|e-?mail|đoạn\s*văn|bài\s*văn)\b/iu, R_TICH = /^[xX✓✔√☑v]$/;
  function tachTang(tatCa, mh) {
    const ds = tatCa.filter(d => d.t.trim() || d.anh || d.hinh), coChu = ds.filter(d => d.t.trim()), v = doanVai(coChu, mh), vai = new Map(coChu.map((d, i) => [d, v[i]])), phai = Math.max(0, ...ds.map(d => d.x1 || 0));
    const cac = [], khoa = []; let P = null, ngan = [], s = null, q = null, cho = 0, vung = false, dem = 0;
    const moi = (m, con, cap, cha) => { q = null; cho = 3; s = { id: ++dem, loai: 'lama', so: m ? m.so : '', ten: !m ? '' : (/^(?:|bài|ex)$/.test(m.chu) ? 'Phần' : m.chu[0].toUpperCase() + m.chu.slice(1)) + ' ' + m.so, goc: [con], tieu: '', chung: [], vd: [], anh: [], cau: [], lt: true, cap, cha }; cac.push(s); return s; };
    for (const d of ds) {
      const r = vai.get(d), t = d.t.trim();
      if (vung || r === 'K' || r === 'Z') { vung = true; if (r !== 'K') khoa.push(d); continue; }
      if (!r) { if (q) q.dong.push(d); else if (s && d.anh) s.anh.push(...d.anh); continue; }
      if (r === 'R' || R_KE.test(t)) continue;
      if (r === 'P' || r === 'M') {
        const m = dauMuc(t), con = m ? t.slice(m.dai) : t, k = m ? m.kieu : 'lenh';
        if (r === 'P') { P = moi(m, con, 1, null); P.lon = true; ngan = []; continue; }
        const i = ngan.findIndex(x => x.k === k); if (i >= 0) ngan.length = i; const cha = ngan.at(-1)?.s || P; ngan.push({ k, s: moi(m, con, 2 + ngan.length, cha) }); if (cha) cha.coCon = true; if (d.anh) s.anh.push(...d.anh); continue;
      }
      // lời dẫn dài bị ngắt sang dòng sau
      if (s && cho && !q && r === 'T') { const cuoi = s.goc.at(-1), mo = (s.goc.join(' ').match(/\(/g) || []).length > (s.goc.join(' ').match(/\)/g) || []).length; if (/^[\s.]*[([]\s*\d(?:[.,]\d+)?\s*\p{L}{0,6}\s*[)\]]\s*$/u.test(t) || (!d.cung && (mo || (!/[.:?!)]$/.test(cuoi) && (/^[\p{Ll}(]/u.test(t) || (s.x1 ?? phai) > phai - 60))))) { s.goc.push(t); s.x1 = d.x1; cho--; continue; } }
      if (r !== 'C') cho = 0;
      const n = r === 'C' && (d.t.match(R_CAU) || d.t.match(/^\s*(\d{1,3})\s*[.):/]\s*/u) || d.t.match(R_SO_A));
      if (n && !(s && R_DOAN.test(s.goc.join(' ')))) {
        const so2 = Number(n[1]), truoc = s?.cau.at(-1)?.so || 0;
        if (!s || (so2 === 1 && truoc > 1)) { const cha = s ? s.cha : null; moi(null, '', s ? s.cap : 2, cha); }
        if (so2 > (s.cau.at(-1)?.so || 0)) { q = { so: so2, dong: [] }; s.cau.push(q); const c = cat(d, n[0].length); if (c.t.trim() || c.hinh || c.anh) q.dong.push({ ...c, o: false }); continue; }
      }
      if (!s) continue;
      // danh sách A, B, C lặp lại sau một đoạn chữ dài: đoạn đó là mục mới mà lời dặn chưa được nhận ra
      const lai = q && r !== 'C' && timDapAn(d, 0, true); if (lai && lai.length && !lai[0].la && !d.t.slice(0, lai[0].tu).trim()) {
        const o = q.dong.map(x => timDapAn(x, 0, true).length || /^\s*[B-H]\s*[.)]/.test(x.t)), cuoi = o.findLastIndex(Boolean), duoi = q.dong.slice(cuoi + 1);
        if (cuoi >= 0 && duoi.length >= 2 && noiDoan(duoi).length > 160 && /^\s*[\p{Lu}\d]/u.test(duoi[0].t)) { q.dong.length = cuoi + 1; moi(null, duoi[0].t.trim(), s.cap, s.cha); cho = 0; s.chung.push(...duoi.slice(1), d); continue; }
      }
      if (q) q.dong.push(d); else if (R_VD.test(t) && !s.chung.length) s.vd.push(d); else s.chung.push(d);
    }
    for (const x of cac) {
      const goc = x.goc.join(' '), g = goc.match(DIEM2); x.tieu = gon(goc.replace(DIEM2, '').replace(/\s+([.,:?!])/g, '$1').replace(/[\s:]+$/, '')); x.tong = g && !/mỗi/i.test(g[0]) ? so(g[1]) : null; x.moi = g && /mỗi/i.test(g[0]) ? so(g[1]) : null;
      // hàng tiêu đề của bảng Đúng / Sai
      const o = x.chung.map(d => d.t.split('\t').map(k => k.trim()).filter(Boolean)), laDau = o.map(k => k.length > 0 && k.every(c => O_DS.test(c) || O_BANG.test(c))), coDS = o.filter((k, i) => laDau[i]).flat().filter(c => O_DS.test(c)); if (coDS.length >= 2) { x.ds = /đ|s/iu.test(coDS[0][0]) ? ['Đúng', 'Sai'] : ['True', 'False']; x.chung = x.chung.filter((d, i) => !laDau[i] || (o[i].length === 2 && d.t.startsWith('\t'))); }
      const c = x.cha; if (c && !c.cau.length && (c.chung.length || c.anh.length || c.nen)) { x.nen = [c.nen, tieuDan(c), gon(noiDoan(c.chung))].filter(Boolean).join('\n'); x.anh.unshift(...c.anh); }
      // bài đọc có chỗ trống (1), (2)… mà không có dòng câu hỏi riêng
      if (!x.cau.length && !x.coCon) {
        const nd = [...noiDoan(x.chung).matchAll(/\((\d{1,2})\)(\s*[_.…]{2,}|\s*$|\t)?/gmu)], so2 = nd.map(m => Number(m[1])), xep = [...so2].sort((a, b) => a - b), truoc = cac.slice(0, cac.indexOf(x)).flatMap(y => y.cau.map(c => c.so)).at(-1) || 0;
        // số đi liền nhau, và nối tiếp câu trước hoặc phần lớn có dòng kẻ phía sau: file có khi mất dòng kẻ
        if (xep.length >= 2 && xep.every((n, i) => !i || n === xep[i - 1] + 1) && (nd.every(m => m[2]) || (xep.length >= 3 && ((truoc && xep[0] === truoc + 1) || (xep[0] === 1 && nd.filter(m => m[2]).length * 2 >= nd.length))))) {
          x.cau = xep.map(n => ({ so: n, dong: [] })); x.xao = so2.some((n, i) => n !== xep[i]);
          x.chung = x.chung.map(d => { let c = d; for (const m of [...d.t.matchAll(/\(\d{1,2}\)(?!\s*[_.…]{2,})[ \t]*/gu)].reverse()) { const a = m.index, b = a + m[0].length, g = m[0].trim() + ' ____ '; c = { ...c, t: c.t.slice(0, a) + g + c.t.slice(b), f: [...c.f.slice(0, a), ...Array(g.length).fill(0), ...c.f.slice(b)] }; } return c; });
        }
      }
    }
    const dung = cac.filter(x => x.cau.length || (!x.coCon && !x.lon)); if (!dung.length) return null;
    const bang = khopKhoa(dung.filter(x => x.cau.length), khoa), coKhoa = bang.size > 0;
    const { ra } = gomMuc(dung, x => { const so2 = x.cau.map(c => c.so), kq = cauCuaMuc(x, bang.get(x) || new Map(), false); if (coKhoa) kq.forEach((c, i) => { if (c.loai === 'tn' && c.dung == null && !bang.get(x)?.has(so2[i])) c.canh.push('Bảng đáp án trong file không có câu này.'); }); if (x.xao) kq.forEach(c => c.canh.push('Bảng chứa chỗ trống này có thể bị xáo ô khi đọc file. Bạn so lại với đề gốc, hoặc dán ảnh của bảng vào.')); return kq; });
    const thieu = dung.reduce((t, x) => t + (x.cau.length ? x.cau.at(-1).so - x.cau[0].so + 1 - x.cau.length : 0), 0);
    return ra.length ? { cau: ra, muc: [], uoc: ra.length + thieu } : null;
  }
  // Đáp án ở cuối đề thường đếm lại từ 1 ở từng mục. Đọc thành một dãy (số câu, đáp án) rồi ghép với các mục theo đúng thứ tự,
  // chọn cách ghép hợp nhất: đúng số câu, đúng dạng (A–D, T/F, chữ) và lời dẫn giống nhau.
  function khopKhoa(cac, dong) {
    const y = []; let ten = '', dauCot = null;
    for (let i = 0; i < dong.length; i++) {
      const d = dong[i], t = d.t.trim().replace(/\s*\|\s*/g, '; '), o = d.t.split('\t').map(x => x.trim()), so2 = o.filter(Boolean), sau = dong[i + 1]?.t.split('\t').join(' ').trim().split(/\s+/) || [], hang = t.replace(/^(?:câu|question|stt)\s*[:.]?\s*/iu, '').split(/\s+/); if (!t) continue;
      if (so2.length >= 2 && so2.every(c => O_DS.test(c) || O_BANG.test(c)) && so2.some(c => O_DS.test(c))) { dauCot = { o, giua: d.giua }; continue; }
      if (hang.length >= 2 && hang.every(c => /^\d{1,3}$/.test(c)) && sau.filter(c => /^[A-HTF]$/.test(c)).length === hang.length) { const c = sau.filter(c => /^[A-HTF]$/.test(c)); hang.forEach((n, j) => y.push({ n: Number(n), v: c[j], ten })); ten = ''; i++; continue; }
      if (dauCot && so2.length >= 2 && R_TICH.test(so2.at(-1)) && /^\d/.test(t)) {      // bảng T / F đánh dấu x
        const n = Number(t.match(/^\d+/)[0]); let c = null; if (d.giua && dauCot.giua) { const x = d.giua.at(-1), k = dauCot.o.filter(Boolean).map((q, j) => ({ q, x: Math.abs(dauCot.giua[j] - x) })).filter(k => O_DS.test(k.q)).sort((p, q) => p.x - q.x)[0]; c = k?.q; } else if (o.length === dauCot.o.length) c = dauCot.o[o.findLastIndex(q => R_TICH.test(q))];
        if (c && O_DS.test(c)) { y.push({ n, v: c, ten }); ten = ''; continue; }
      }
      if (/^(?:\d{1,3}\s*[-.:]?\s*[A-H](?=[\s,;.]|$)[\s,;.]*)+$/u.test(t)) { for (const m of t.matchAll(/(\d{1,3})\s*[-.:]?\s*([A-H])/g)) y.push({ n: Number(m[1]), v: m[2], ten }); ten = ''; continue; }
      // bảng "Câu | Đáp án | Giải thích": số câu đứng riêng một ô hoặc riêng một dòng
      const so1 = t.match(/^(?:câu\s*|question\s*)?(\d{1,3})$/iu), ke = dong[i + 1]?.t.split('\t')[0].trim();
      if (so1 && ke && !/^\d/.test(ke) && (Number(so1[1]) === 1 || Number(so1[1]) === y.at(-1)?.n + 1)) { y.push({ n: Number(so1[1]), v: gon(ke), ten }); ten = ''; i++; continue; }
      if (so2.length >= 2 && /^(?:câu\s*)?\d{1,3}$/iu.test(so2[0]) && !/^\d/.test(so2[1])) { y.push({ n: Number(so2[0].match(/\d+/)[0]), v: gon(so2[1]), ten }); ten = ''; continue; }
      const m = [...t.matchAll(/(?:^|[\s,;/])(?:câu\s*|question\s*)?(\d{1,3})\s*(?:[.):]|[-–]>?|→|=>)\s*(?!\d)(\S.*?)(?=[\s,;/]+(?:câu\s*|question\s*)?\d{1,3}\s*(?:[.):]|[-–]>?)\s*(?!\d)\S|$)/giu)];
      if (m.length && m[0].index > 0) ten += ' ' + t.slice(0, m[0].index); if (!m.length) { ten += ' ' + t; continue; }
      for (const x of m) { y.push({ n: Number(x[1]), v: gon(x[2]).replace(/^(?:đáp\s*[áâ]n|chọn|answer)(?:\s*(?:là|đúng))*\s*:?\s*(?=\S)/iu, '').replace(/[\s,;/]+$/, '').replace(/\s*\(\s*\d(?:[.,]\d+)?[^)]*\)$/, ''), ten }); ten = ''; }
    }
    const ra = new Map(); if (!y.length) return ra;
    const tu = t => new Set(chuan(t).split(' ').filter(x => x.length > 2)), giong = (a, b) => { let n = 0; for (const x of a) if (b.has(x)) n++; return a.size && b.size ? n / Math.min(a.size, b.size) : 0; }, tenY = y.map(e => tu(e.ten));
    const loai = cac.map(x => { const da = x.cau.map(c => { let n = 0; for (const d of c.dong) n += timDapAn(d, n, true).length; return n; }).filter(n => n >= 2), chung = x.chung.reduce((n, d) => n + timDapAn(d, n, true).length, 0); const cot = x.cau.length < 3 || da.length > 1 ? 0 : x.cau.reduce((n, c) => c.dong.reduce((k, d) => { for (const m of d.t.matchAll(/(?:^|[\t\s])([A-P])\s*[.)]\s/g)) if (m[1] === 'ABCDEFGHIJKLMNOP'[k]) k++; return k; }, n), 0); if (cot >= x.cau.length && cot <= x.cau.length + 3) return cot; return x.ds || (/\btrue\b[\s\S]*\bfalse\b|\bT\b[\s\S]{0,12}\bF\b|đúng[\s\S]{0,20}sai/iu.test(x.tieu) && !da.length) ? 'ds' : da.length > x.cau.length / 2 ? Math.max(...da) : chung >= 3 ? chung : 'tl'; });
    const hop = (k, l) => { const c = k.match(/^\(?([A-H])(?![\p{L}\d'’])/u); if (l === 'ds') return O_DS.test(k.split(/[\s.(]/)[0]) ? 2 : -1; if (l === 'tl') return /^\(?[A-HT]\)?$/.test(k) ? -.5 : 1; return c && c[1].charCodeAt(0) - 65 < l ? 2 : -1; };
    // Cả đề đánh số liền nhau: tra thẳng theo số câu, vì bảng đáp án chia cột nên thứ tự đọc bị xáo
    const tat = cac.flatMap(x => x.cau.map(c => c.so)); if (cac.length > 1 && new Set(tat).size === tat.length) {
      const la = v => /^\(?(?:[A-H]|T|F)\)?[\s.*]*$/.test(v); let co = 0;
      cac.forEach((x, i) => { const k = new Map(); for (const { so, dong: dc } of x.cau) { const nd = dc.reduce((n, d) => n + timDapAn(d, n, true).length, 0), ung = y.filter(e => e.n === so && hop(e.v, nd >= 2 ? nd : loai[i]) > 0), chac = ung.filter(e => la(e.v)).map(e => e.v.replace(/[^A-Z]/g, '')); if (!ung.length) continue; co++; if (new Set(chac).size < 2) k.set(so, chac[0] || ung[0].v); }      // hai chỗ ghi khác nhau thì để trống
        if (k.size) ra.set(x, k); });
      if (co * 2 >= tat.length) return ra; ra.clear();
    }
    const E = y.length, S = cac.length, f = Array.from({ length: S + 1 }, () => new Float64Array(E + 1)), di = Array.from({ length: S + 1 }, () => Array(E + 1).fill(null)), tenX = cac.map(x => tu(x.tieu));
    for (let i = S - 1; i >= 0; i--) for (let j = E; j >= 0; j--) {
      f[i][j] = f[i + 1][j]; di[i][j] = { i: i + 1, j }; if (j === E) continue;
      if (f[i][j + 1] > f[i][j]) { f[i][j] = f[i][j + 1]; di[i][j] = { i, j: j + 1 }; }
      const c = cac[i].cau.map(q => q.so); if (!c.slice(0, 2).includes(y[j].n)) continue;
      const lay = []; let p = j, diem = 1.5 * giong(tenX[i], tenY[j]); for (const n of c) if (p < E && y[p].n === n) { diem += hop(y[p].v, loai[i]); lay.push(p++); }
      diem += lay.length === c.length ? 1 : 0; if (lay.length * 2 >= c.length && diem + f[i + 1][p] > f[i][j]) { f[i][j] = diem + f[i + 1][p]; di[i][j] = { i: i + 1, j: p, lay }; }
    }
    for (let i = 0, j = 0; i < S;) { const b = di[i][j]; if (!b) break; if (b.lay) ra.set(cac[i], new Map(b.lay.map(k => [y[k].n, y[k].v]))); i = b.i; j = b.j; }
    return ra;
  }
  // Chọn cách tách nào ra nhiều câu gọn gàng hơn: lựa chọn không dính tên phần, không dính câu sau
  function diemTach(cau) {
    // lựa chọn bị dính lời dặn của mục sau, dính bài đọc (dài hẳn so với các lựa chọn khác), hoặc câu chỉ còn dòng kẻ
    const dinh = c => { const da = (c.da || []).map(x => x.length), dai = Math.max(0, ...da), hai = da.length > 1 ? [...da].sort((a, b) => b - a)[1] : dai; return dai > 150 && dai > hai * 3 || (c.da || []).some(x => /\S\s+(?:mark the letter|listen (?:again|and|to)|read the (?:passage|following|text)|choose the|circle the|fill in|complete the)\b.{20,}/iu.test(x)) || (c.loai === 'tl' && /^[\s_.…]+$/.test(c.hoi)); };
    const ban = c => dinh(c) || /(?:^|\s)(?:[A-E]|[IVX]{1,4})\s*\.\s*\p{Lu}[\p{L}]{3,}(?:\s\p{L}+){1,}.*(?:\(|\.|$)/u.test([...(c.da || [])].join(' ¦ ')) || (c.da || []).some(d => /\s\d{1,2}\s*[.)]\s*(?:A\s*[.)]|\p{Lu}|$)/u.test(d)) || /(?:^|\s)[A-E]\s*\.\s*\p{Lu}{4,}/u.test(c.hoi) || /đáp\s*án|answer\s*key/iu.test(c.hoi);
    return cau.reduce((t, c) => t + (ban(c) ? -1 : c.loai === 'tn' && c.dung != null ? 1.3 : 1), 0);
  }

  const CO_HINH = 'Câu này có hình vẽ hoặc công thức mà máy chưa lấy ra được. Bạn lưu file thành PDF rồi tải lại, hoặc bấm nút Ảnh để thêm hình.';
  const chuanNFC = d => ({ ...d, t: d.t.normalize('NFC').length === d.t.length ? d.t.normalize('NFC') : d.t });

  function tachCau(tatCa) {
    const { khoa, con: ds } = boBangRoi(tatCa.map(chuanNFC)), coCau = ds.some(d => R_CAU.test(d.t)), cau = [];
    let c = null, cho = [], vungKhoa = false, phan = { diem: null, tong: null, cau: [] }; const cacPhan = [phan];
    const noi = (a, b, x) => { if (!a) return cat(b, 0); const r = { ...a, f: [...a.f, ...Array(x.length).fill(0), ...b.f], t: a.t + x + b.t }; return r; };
    const co = d => { if (d.hinh) c.hinh = true; if (d.toan) c.toan = true; };
    const dapAn = (d, ds2) => ds2.forEach((m, i) => c.da.push({ d: cat(d, m.den, i + 1 < ds2.length ? ds2[i + 1].tu : undefined), sao: m.sao, nhan: d.f[m.chu] || 0 }));
    for (const goc of ds) {
      let d = goc; if (!d.t.trim()) { if (c && !c.bo && !vungKhoa) { if (d.hinh) c.hinh = true; if (d.anh) { const a = c.da.at(-1); if (a && !a.d.t.trim() && !a.anh) a.anh = d.anh[0]; else (c.anh = c.anh || []).push(...d.anh); } } continue; }
      if (R_RAC.test(d.t)) continue;
      if (R_HET.test(d.t)) { c = null; cho = []; continue; }
      const mot = d.t.match(R_DA1);
      if (c && c.da.length && mot) { c.ghi = mot[1].toUpperCase().charCodeAt(0) - 65; c.bo = true; continue; }
      if (cau.length && R_KHOA.test(d.t) && !(c && /^\s*hướng\s*dẫn\s*giải/iu.test(d.t))) vungKhoa = true;
      if (vungKhoa) { khoa.push(d); continue; }                             // từ bảng đáp án trở đi không đưa vào đề
      if (R_PHAN.test(d.t) && !R_CAU.test(d.t)) {
        const t = d.t.match(DIEM), moi = d.t.match(/mỗi câu[^\d]{0,30}(\d+(?:[.,]\d+)?)\s*(?:điểm|đ)/iu);
        phan = { diem: moi ? so(moi[1]) : null, tong: !moi && t ? so(t[1]) : null, cau: [], ten: d.t.replace(DIEM, '').replace(/[(（]\s*[)）]/g, '').replace(/\s+/g, ' ').replace(/[\s.:–-]+$/, '').trim().slice(0, 100) }; cacPhan.push(phan); c = null; cho = []; continue;
      }
      const dau = d.t.match(R_CAU) || (!coCau && (m => m && [1, (phan.cau.at(-1) || cau.at(-1) || { so: 0 }).so + 1].includes(Number(m[1])) ? m : null)(d.t.match(R_SO)));
      if (dau) {
        c = { so: Number(dau[1]), hoi: null, da: [], diem: null }; const g = dau[0].match(DIEM); if (g) c.diem = so(g[1]);
        cau.push(c); phan.cau.push(c);
        c.ten = phan.ten || ''; for (const x of cho) { c.dan = noi(c.dan || null, x, '\n'); co(x); } if (cho.length) c.doan = true; cho = [];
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
    // "Đọc đoạn văn và trả lời câu 3 đến câu 5": lời dẫn dùng chung cho các câu đó
    cau.forEach((x, i) => { const m = x.dan && x.dan.t.match(/(?:câu|questions?|từ)\s*(?:hỏi\s*)?(\d{1,3})\s*(?:đến|tới|to|and|và|[-–—])\s*(?:câu\s*|question\s*)?(\d{1,3})/iu); if (m && Number(m[1]) === x.so) { x.doan = false; for (let k = i + 1; k < cau.length && cau[k].so <= Number(m[2]) && cau[k].so > x.so && !cau[k].dan; k++) cau[k].dan = x.dan; } });
    const tn = cau.filter(x => x.da.length >= 2), trung = tn.some((x, i) => tn.findIndex(y => y.so === x.so) !== i);
    const kq = cau.map(x => {
      const canh = [], phanCau = { dan: x.dan ? sach(x.dan.t) : '', tenPhan: x.ten || '' }, hoi = x.hoi ? sach(x.hoi.t) : '', diem = x.diem > 0 && x.diem <= 100 ? x.diem : 1;
      if (x.hinh) canh.push(CO_HINH);
      if (x.toan) canh.push('Câu này có công thức hoặc ký hiệu, bạn so lại với đề gốc.');
      if (x.doan) canh.push('Đoạn chữ nằm trước câu này được để ở lời dẫn của riêng câu này. Nếu các câu sau cũng dùng đoạn đó, bạn bấm Dùng chung cho câu sau.');
      if (hoi.length > 2700) canh.push('Câu hỏi dài quá 2700 chữ nên bị cắt bớt.');
      if (x.da.length < 2) return { loai: 'tl', ...phanCau, hoi: sach([hoi, ...x.da.map(a => 'A. ' + a.d.t)].join('\n')).slice(0, 2700), diem, canh, anh: x.anh };
      const da = x.da.map(a => sach(a.d.t).replace(/^\*\s*|\s*\*$/g, '')), nguon = [], duy = f => { const i = x.da.map((a, k) => f(a) ? k : -1).filter(k => k >= 0); return i.length === 1 ? i[0] : null; };
      const phan2 = (a, b) => { let n = 0, k = 0; [...a.d.t].forEach((ch, i) => { if (ch.trim()) { n++; if (a.d.f[i] & b) k++; } }); return n > 0 && k / n > .5; };
      const v = [duy(a => a.sao), x.ghi, ...[TO, DO, GACH].map(b => duy(a => (a.nhan & b) || phan2(a, b))), duy(a => phan2(a, DAM))].find(i => i != null); if (v != null) nguon.push(v);
      const b2 = trung ? null : bang.get(x.so); if (b2 != null && b2 >= 0) nguon.push(b2);
      const dung = nguon.length && nguon.every(i => i === nguon[0] && i < da.length) ? nguon[0] : null;
      if (nguon.length > 1 && dung === null) canh.push('Đề ghi hai đáp án khác nhau cho câu này.');
      if (da.some((a, i) => !a && !x.da[i].anh)) canh.push('Có đáp án chưa đọc được chữ.');
      return { loai: 'tn', ...phanCau, hoi: hoi.slice(0, 2700), da: da.map(a => a.slice(0, 850)), dung, diem, canh, anh: x.anh, anhDa: x.da.some(a => a.anh) ? x.da.map(a => a.anh || null) : null };
    });
    vuaCho(kq); return kq;
  }

  function tachDe(goc, mh = typeof MoHinhDe === 'undefined' ? null : MoHinhDe) {      // các dòng chữ → các câu, chọn cách đọc cho ra nhiều câu gọn nhất
    const ds = danhKhoa(suaDong(goc)); let theoMuc = tachMuc(ds), cau = theoMuc ? theoMuc.cau : tachCau(ds), tang = null;
    try { tang = mh ? tachTang(ds, mh) : null; } catch (e) { console.warn('Cách đọc đề nhiều tầng bị lỗi, dùng cách cũ:', e); }
    if (tang && diemTach(tang.cau) > diemTach(cau) + 1) { theoMuc = tang; cau = tang.cau; } else tang = null;
    return { ds, cau, theoMuc, tang, muc: theoMuc ? theoMuc.muc : [] };
  }

  const LA_ANH = f => /^image\//.test(f.type) || /\.(?:jpe?g|png|webp|heic|heif|bmp)$/i.test(f.name);
  async function doc(chon, bao = () => {}) {                                // một file Word / PDF, hoặc một hay nhiều ảnh
    const files = Array.isArray(chon) ? chon : [chon], file = files[0], laAnh = files.every(LA_ANH);
    if (files.length > 1 && !laAnh) throw new Error('Mỗi lần chọn một file Word hoặc PDF. Riêng ảnh thì chọn được nhiều ảnh cùng lúc.');
    if (files.length > 20) throw new Error('Mỗi lần chọn tối đa 20 ảnh.');
    if (laAnh && files.some(f => f.size > 10 * 1048576)) throw new Error('Ảnh quá nặng. Mỗi ảnh tối đa 10 MB.');
    if (files.some(f => f.size > 20 * 1048576)) throw new Error('File lớn quá 20 MB.');
    const buf = await file.arrayBuffer(), dau = String.fromCharCode(...new Uint8Array(buf.slice(0, 1024))); let ds, quet = false, pdf = null;
    if (laAnh) { pdf = await docAnh(files, bao); ({ ds, quet } = pdf); }
    else if (dau.startsWith('PK')) { bao('Đang đọc file Word…'); ds = await docWord(buf); pdf = { cat: ds2 => catHinh(null, ds2), dong: () => {} }; }
    else if (dau.includes('%PDF')) { pdf = await docPdf(buf, bao); ({ ds, quet } = pdf); }
    else if (dau.startsWith('\u00d0\u00cf\u0011\u00e0')) throw new Error('Đây là file Word kiểu cũ (.doc) hoặc file có mật khẩu. Hãy mở bằng Word, chọn Lưu thành (Save As) dạng .docx rồi tải lại.');
    else throw new Error('Chỉ đọc được file Word (.docx), PDF và ảnh (JPG, PNG).');
    try {
      if (ds.some(d => /C©u\s*\d|§Ò|®iÓm/.test(d.t))) throw new Error('Đề dùng font chữ cũ (.VnTime) nên không đọc được. Hãy chuyển sang Unicode (Times New Roman) rồi tải lại.');
      ds = ds.map(chuanNFC);
      const doc1 = tachDe(ds); let { cau } = doc1; const { theoMuc, tang, muc } = doc1; ds = doc1.ds;
      if (!cau.length && laAnh) cau = pdf.trang.map(a => ({ loai: 'tl', hoi: '', diem: 1, anh: [a], canh: ['Máy chưa tách được câu trong ảnh này nên đưa cả ảnh thành một câu tự luận.'] }));
      if (!cau.length) throw new Error('Không tìm thấy câu hỏi nào. Mỗi câu cần bắt đầu bằng "Câu 1", "Câu 2"… hoặc "1.", "2."…');
      if (theoMuc) cau.forEach(c => { if (c.hinh) c.canh.push(CO_HINH); delete c.hinh; });
      for (const c of cau) if (!c.hoi && !c.dan && c.loai === 'tl' && c.anh?.length) c.hoi = 'Xem hình và viết câu trả lời.';
      const can = cau.flatMap(c => [...(c.anh || []), ...(c.anhDa || []).filter(Boolean)]);
      if (can.length) bao('Đang lấy hình trong đề…');
      const anh = can.length ? await pdf.cat(can) : new Map();
      for (const c of cau) { c.hinh = (c.anh || []).map(b => anh.get(b)).filter(Boolean); if (c.hinh.length < (c.anh || []).length && !c.canh.includes(CO_HINH)) c.canh.push(CO_HINH); c.hinhDa = c.anhDa ? c.anhDa.map(b => anh.get(b) || null) : null; delete c.anh; delete c.anhDa; }
      danhNghi(cau);
      return { cau, muc, quet, uoc: tang ? tang.uoc : demSo(ds) };
    } finally { if (pdf) pdf.dong(); }
  }
  return { doc, tachDe, danhNghi, timKhoa, suaDong, tachCau, ghepDong, dacTrung, doanVai, tachTang, tachMuc, diemTach };
})();
