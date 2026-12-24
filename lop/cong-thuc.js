'use strict';
/* =========================================================
   CÔNG THỨC TOÁN TRONG ĐỀ KIỂM TRA (dùng chung cho trang lớp và phòng họp)
   Trong câu hỏi, đáp án, đáp án mẫu: công thức nằm giữa \( và \), viết theo LaTeX. Giáo viên không cần biết LaTeX, bấm nút để gõ.
     - Hiện công thức: KaTeX.   - Bảng gõ công thức: MathLive.   Cả hai chỉ tải khi có dùng tới.
   ========================================================= */
const CongThuc = (() => {
  const CDN = 'https://cdn.jsdelivr.net/npm/', KATEX = CDN + 'katex@0.16.11/dist/', ML = CDN + 'mathlive@0.105.3/', R = /\\\(([\s\S]+?)\\\)/g;
  let katex = null, mathlive = null;
  const napKatex = () => katex || (katex = (async () => {
    const l = document.createElement('link'); l.rel = 'stylesheet'; l.href = KATEX + 'katex.min.css'; document.head.append(l);
    return (await import(KATEX + 'katex.mjs')).default;
  })().catch(e => { katex = null; throw e; }));
  const co = s => /\\\([\s\S]+?\\\)/.test(s || '');
  function the(tex) {                                                       // chưa tải xong hoặc mất mạng thì tạm hiện chữ LaTeX
    const e = document.createElement('span'); e.className = 'toan'; e.textContent = tex;
    napKatex().then(k => k.render(tex, e, { throwOnError: false, trust: false, maxSize: 20, maxExpand: 200, strict: 'ignore' })).catch(() => {});
    return e;
  }
  // Chữ có công thức → danh sách chữ và thẻ công thức; bam(vị trí, dài, tex) khi bấm vào công thức (lúc soạn)
  function ve(s, bam) {
    const ra = []; let tu = 0; s = String(s ?? '');
    for (const m of s.matchAll(R)) {
      if (m.index > tu) ra.push(s.slice(tu, m.index)); tu = m.index + m[0].length; let e = the(m[1]);
      if (bam) { const n = document.createElement('button'); n.type = 'button'; n.className = 'toan-sua'; n.title = 'Sửa công thức'; n.append(e); n.onclick = () => bam(m.index, m[0].length, m[1]); e = n; }
      ra.push(e);
    }
    if (tu < s.length) ra.push(s.slice(tu)); return ra;
  }
  const NUT = [['Phân số', '\\frac{#@}{#?}', '\\frac{a}{b}'], ['Mũ', '#@^{#?}', 'x^{n}'], ['Chỉ số', '#@_{#?}', 'x_{n}'], ['Căn bậc hai', '\\sqrt{#0}', '\\sqrt{x}'], ['Căn bậc n', '\\sqrt[#?]{#0}', '\\sqrt[n]{x}'], ['Ngoặc', '\\left(#0\\right)', '(x)'], ['Giá trị tuyệt đối', '\\left|#0\\right|', '|x|'],
    ['Hệ hai phương trình', '\\begin{cases}#?\\\\#?\\end{cases}', '\\begin{cases}x\\\\y\\end{cases}'], ['Tổng', '\\sum_{#?}^{#?}#?', '\\sum'], ['Tích phân', '\\int_{#?}^{#?}#?\\,dx', '\\int'], ['Giới hạn', '\\lim_{#?\\to#?}#?', '\\lim'], ['Véc tơ', '\\overrightarrow{#0}', '\\overrightarrow{AB}'], ['Góc', '\\widehat{#0}', '\\widehat{ABC}'],
    ...[['Nhân', '\\times'], ['Chia', '\\div'], ['Cộng trừ', '\\pm'], ['Nhỏ hơn hoặc bằng', '\\le'], ['Lớn hơn hoặc bằng', '\\ge'], ['Khác', '\\ne'], ['Xấp xỉ', '\\approx'], ['Pi', '\\pi'], ['Alpha', '\\alpha'], ['Beta', '\\beta'], ['Delta', '\\Delta'], ['Độ', '^{\\circ}', '{}^{\\circ}'], ['Vô cực', '\\infty'], ['Thuộc', '\\in'], ['Giao', '\\cap'], ['Hợp', '\\cup'], ['Tập số thực', '\\mathbb{R}'], ['Suy ra', '\\Rightarrow'], ['Tương đương', '\\Leftrightarrow'], ['Vuông góc', '\\perp'], ['Song song', '\\parallel'], ['Tam giác', '\\triangle']].map(([t, c, x]) => [t, c, x || c])];
  // Hộp gõ công thức; xong(tex) khi bấm Chèn. Dùng h, hop, nutHuy, act của trang lớp.
  async function hopGo(tex, xong) {
    const err = h('p', { class: 'err', role: 'alert' }), khung = h('div', { class: 'toan-khung' }, h('p', { class: 'muted' }, 'Đang mở bảng công thức…')), nut = h('button', { type: 'button', class: 'btn primary', id: 'toanChen', disabled: true }, 'Chèn');
    const phim = h('div', { class: 'toan-phim' }), d = hop('Công thức', h('p', { class: 'muted' }, 'Gõ chữ và số như bình thường, bấm nút để thêm phân số, căn, số mũ… Phím mũi tên để qua lại giữa các ô.'), khung, phim, err, h('div', { class: 'foot' }, nutHuy(), nut));
    d.classList.add('toan-hop');
    try {
      const M = await (mathlive || (mathlive = import(ML + 'mathlive.min.mjs').catch(e => { mathlive = null; throw e; })));
      const F = M.MathfieldElement || customElements.get('math-field'); F.fontsDirectory = ML + 'fonts'; F.soundsDirectory = null;
      const o = new F(); o.id = 'toanO'; o.mathVirtualKeyboardPolicy = 'manual'; o.setAttribute('aria-label', 'Ô gõ công thức'); khung.replaceChildren(o); o.menuItems = []; o.value = tex || ''; o.focus();
      const chen = () => { const t = o.getValue('latex').replace(/\\placeholder(?:\[[^\]]*\])?\{([^}]*)\}/g, '$1').trim(); if (!t) { err.textContent = 'Chưa có công thức nào.'; return; } if (/\\\)/.test(t) || t.length > 600) { err.textContent = 'Công thức quá dài hoặc chưa đúng.'; return; } d.close(); xong(t); };
      phim.append(...NUT.map(([ten, lenh, mau]) => h('button', { type: 'button', title: ten, 'aria-label': ten, onclick: () => { o.insert(lenh, { focus: true, selectionMode: 'placeholder' }); o.focus(); } }, the(mau))));
      o.addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); chen(); } }, true); nut.onclick = chen; nut.disabled = false;
    } catch (e) { console.warn(e); khung.replaceChildren(); err.textContent = 'Không mở được bảng công thức. Kiểm tra Internet rồi thử lại.'; }
  }
  return { co, ve, hopGo };
})();
