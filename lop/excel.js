// Tạo file Excel (.xlsx) ngay trên máy, không cần thư viện. File .xlsx là một file zip chứa vài file XML.
// Excel.tao([{ ten, rong: [độ rộng từng cột], hang: [[tiêu đề...], [ô...], ...] }]) → Blob
// Ô là số → số, Date → ngày giờ, còn lại → chữ. Chữ luôn ghi dạng chữ nên nội dung học sinh gõ (ví dụ "=1+1") không bao giờ thành công thức.
const Excel = (() => {
  const CRC = Uint32Array.from({ length: 256 }, (_, n) => { for (let k = 0; k < 8; k++) n = n & 1 ? 0xEDB88320 ^ (n >>> 1) : n >>> 1; return n; });
  const crc32 = u => { let c = ~0; for (const b of u) c = CRC[(c ^ b) & 255] ^ (c >>> 8); return ~c >>> 0; };
  function zip(files) {                                                    // ghi thẳng không nén: bảng điểm rất nhỏ
    const ma = new TextEncoder(), than = [], muc = []; let vt = 0, coMuc = 0;
    const so = (...ds) => { const u = new Uint8Array(ds.reduce((t, [n]) => t + n, 0)), v = new DataView(u.buffer); let i = 0; for (const [n, x] of ds) { n === 2 ? v.setUint16(i, x, true) : v.setUint32(i, x, true); i += n; } return u; };
    for (const [ten, noi] of files) {
      const t = ma.encode(ten), d = ma.encode(noi), chung = [[2, 20], [2, 0x800], [2, 0], [2, 0], [2, 0x21], [4, crc32(d)], [4, d.length], [4, d.length], [2, t.length], [2, 0]];
      than.push(so([4, 0x04034b50], ...chung), t, d);
      const m = so([4, 0x02014b50], [2, 20], ...chung, [2, 0], [2, 0], [2, 0], [4, 0], [4, vt]);
      muc.push(m, t); vt += 30 + t.length + d.length; coMuc += m.length + t.length;
    }
    return new Blob([...than, ...muc, so([4, 0x06054b50], [2, 0], [2, 0], [2, files.length], [2, files.length], [4, coMuc], [4, vt], [2, 0])], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' });
  }
  const DAU = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n', NS = 'http://schemas.openxmlformats.org/', M = `xmlns="${NS}spreadsheetml/2006/main"`;
  // Bỏ ký tự XML không cho phép (kể cả nửa emoji bị cắt), Excel nhận tối đa 32.767 ký tự mỗi ô
  const chu = s => String(s).slice(0, 32000).replace(/[\uD800-\uDBFF](?![\uDC00-\uDFFF])|(?<![\uD800-\uDBFF])[\uDC00-\uDFFF]|[\u0000-\u0008\u000B\u000C\u000E-\u001F\uFFFE\uFFFF]/g, '')
    .replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
  const cot = i => { let s = ''; for (i++; i; i = Math.floor((i - 1) / 26)) s = String.fromCharCode(65 + (i - 1) % 26) + s; return s; };
  const o = (v, r, c) => {
    const a = `r="${cot(c)}${r + 1}"`;
    if (v == null || v === '') return '';
    if (r && typeof v === 'number' && Number.isFinite(v)) return `<c ${a} s="2"><v>${v}</v></c>`;
    if (r && v instanceof Date) return `<c ${a} s="3"><v>${(v - v.getTimezoneOffset() * 60000) / 864e5 + 25569}</v></c>`;
    return `<c ${a} t="inlineStr" s="${r ? 4 : 1}"><is><t xml:space="preserve">${chu(v)}</t></is></c>`;
  };
  const trang = t => {
    const cuoi = cot(t.hang[0].length - 1);
    return `${DAU}<worksheet ${M}><sheetViews><sheetView workbookViewId="0"><pane ${t.giu ? `xSplit="${t.giu}" ` : ''}ySplit="1" topLeftCell="${cot(t.giu || 0)}2" activePane="${t.giu ? 'bottomRight' : 'bottomLeft'}" state="frozen"/></sheetView></sheetViews>`
      + `<cols>${t.hang[0].map((_, i) => `<col min="${i + 1}" max="${i + 1}" width="${t.rong[i] || 14}" customWidth="1"/>`).join('')}</cols>`
      + `<sheetData>${t.hang.map((h, r) => `<row r="${r + 1}">${h.map((v, c) => o(v, r, c)).join('')}</row>`).join('')}</sheetData><autoFilter ref="A1:${cuoi}${t.hang.length}"/></worksheet>`;
  };
  const vien = '<border><left/><right/><top/><bottom/><diagonal/></border>', can = (ngang, xuong) => `<alignment${ngang ? ` horizontal="${ngang}"` : ''} vertical="top"${xuong ? ' wrapText="1"' : ''}/>`;
  const KIEU = `${DAU}<styleSheet ${M}><numFmts count="1"><numFmt numFmtId="164" formatCode="dd/mm/yyyy\\ hh:mm"/></numFmts>`
    + '<fonts count="2"><font><sz val="11"/><name val="Calibri"/></font><font><b/><color rgb="FFFFFFFF"/><sz val="11"/><name val="Calibri"/></font></fonts>'
    + `<fills count="3"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill><fill><patternFill patternType="solid"><fgColor rgb="FF3B62E6"/></patternFill></fill></fills><borders count="1">${vien}</borders>`
    + '<cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs><cellXfs count="5"><xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/>'
    + `<xf numFmtId="0" fontId="1" fillId="2" borderId="0" xfId="0" applyFont="1" applyFill="1" applyAlignment="1">${can('', true)}</xf><xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0" applyAlignment="1">${can('right')}</xf>`
    + `<xf numFmtId="164" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1" applyAlignment="1">${can('left')}</xf><xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0" applyAlignment="1">${can('', true)}</xf></cellXfs><cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles></styleSheet>`;
  function tao(ds) {
    const R = `${NS}officeDocument/2006/relationships`, G = `${NS}package/2006/`, C = 'application/vnd.openxmlformats-officedocument.spreadsheetml.';
    return zip([
      ['[Content_Types].xml', `${DAU}<Types xmlns="${G}content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="${C}sheet.main+xml"/><Override PartName="/xl/styles.xml" ContentType="${C}styles+xml"/>${ds.map((_, i) => `<Override PartName="/xl/worksheets/sheet${i + 1}.xml" ContentType="${C}worksheet+xml"/>`).join('')}</Types>`],
      ['_rels/.rels', `${DAU}<Relationships xmlns="${G}relationships"><Relationship Id="rId1" Type="${R}/officeDocument" Target="xl/workbook.xml"/></Relationships>`],
      ['xl/workbook.xml', `${DAU}<workbook ${M} xmlns:r="${R}"><sheets>${ds.map((t, i) => `<sheet name="${chu(t.ten)}" sheetId="${i + 1}" r:id="rId${i + 1}"/>`).join('')}</sheets><definedNames>${ds.map((t, i) => `<definedName name="_xlnm._FilterDatabase" localSheetId="${i}" hidden="1">'${chu(t.ten)}'!$A$1:$${cot(t.hang[0].length - 1)}$${t.hang.length}</definedName>`).join('')}</definedNames></workbook>`],
      ['xl/_rels/workbook.xml.rels', `${DAU}<Relationships xmlns="${G}relationships">${ds.map((_, i) => `<Relationship Id="rId${i + 1}" Type="${R}/worksheet" Target="worksheets/sheet${i + 1}.xml"/>`).join('')}<Relationship Id="rId${ds.length + 1}" Type="${R}/styles" Target="styles.xml"/></Relationships>`],
      ['xl/styles.xml', KIEU], ...ds.map((t, i) => [`xl/worksheets/sheet${i + 1}.xml`, trang(t)])]);
  }
  return { tao };
})();

/* ---------- Bảng điểm của một nhóm lớp (giáo viên) ---------- */
// Không ghi cảnh báo giám sát vào file, vì bảng điểm hay được gửi cho phụ huynh
async function taiBangDiem() {
  const c = st.cls, [hs, bai, de] = await Promise.all([taiHocSinh(c.id),
    run(sb.from('assignments').select('id,title,due_at,created_at').eq('class_id', c.id).order('created_at')),
    st.coKT ? run(sb.from('exams').select('id,title,questions,started_at,ends_at,closed_at').eq('class_id', c.id).order('started_at')).then(ds => ds.filter(e => e.started_at)) : []]);
  const nop = [];                                                          // Supabase trả tối đa 1.000 dòng một lần nên hỏi từng nhóm bài
  for (let i = 0; i < bai.length; i += 12) nop.push(...await run(sb.from('submissions').select('assignment_id,student_id,submitted_at,grade,feedback,graded_at').in('assignment_id', bai.slice(i, i + 12).map(b => b.id))));
  const lam = []; for (const e of de) lam.push(await run(sb.rpc('kt_bang', { p_exam: e.id })));
  if (!bai.length && !de.length) throw new Error('Nhóm này chưa có bài tập hay bài kiểm tra nào để lấy điểm.');

  const nguoi = hs.map(m => ({ id: m.id, ten: m.ten || m.email, email: m.email }));
  const them = (id, ten) => { if (id && !nguoi.some(x => x.id === id)) nguoi.push({ id, ten: (ten || 'Không rõ tên') + ' (đã rời nhóm)', email: '' }); };
  lam.flat().forEach(x => x.started_at && them(x.student_id, x.full_name)); nop.forEach(s => them(s.student_id));
  // Xếp theo tên như sổ điểm: tên, rồi tới họ và chữ đệm
  const khoa = s => { const w = s.replace(/ \(đã rời nhóm\)$/, '').trim().split(/\s+/); return w.at(-1) + ' ' + w.slice(0, -1).join(' '); };
  nguoi.sort((a, b) => !a.email - !b.email || khoa(a.ten).localeCompare(khoa(b.ten), 'vi'));

  const tong = e => Number(ktTong(e.questions).toFixed(2)), diemKT = x => Number((Number(x.score_tn) + Number(x.score_tl)).toFixed(2));
  const oBai = (b, p) => { const s = p.id && nop.find(s => s.assignment_id === b.id && s.student_id === p.id); return { s, v: !s ? 'Chưa nộp' : !s.graded_at ? 'Chưa chấm' : s.grade == null ? 'Đã chấm' : Number(s.grade) }; };
  const oDe = (i, p) => { const x = p.id && lam[i].find(x => x.student_id === p.id && x.started_at); return { x, v: !x ? 'Không làm' : ktMo(de[i]) ? 'Đang làm' : x.con_cham ? 'Chưa chấm' : diemKT(x) }; };
  const ngay = t => t ? new Date(t) : null, trang = [{ ten: 'Tổng hợp', giu: 2, rong: [6, 26, 30, ...bai.map(() => 16), ...de.map(() => 16)],
    hang: [['STT', 'Họ và tên', 'Gmail', ...bai.map(b => `${b.title} (thang 10)`), ...de.map(e => `Kiểm tra: ${e.title} (thang ${so(tong(e))})`)],
      ...nguoi.map((p, i) => [i + 1, p.ten, p.email, ...bai.map(b => oBai(b, p).v), ...de.map((_, k) => oDe(k, p).v)])] }];
  if (bai.length) trang.push({ ten: 'Bài tập', rong: [26, 30, 32, 17, 17, 10, 12, 60], hang: [['Họ và tên', 'Gmail', 'Bài tập', 'Hạn nộp', 'Nộp lúc', 'Trễ hạn', 'Điểm', 'Nhận xét'],
    ...bai.flatMap(b => nguoi.map(p => [p, oBai(b, p)]).filter(([p, r]) => p.email || r.s).map(([p, { s, v }]) => [p.ten, p.email, b.title, ngay(b.due_at), ngay(s?.submitted_at), s && treHan(b, s) ? 'Trễ' : '', v, s?.graded_at ? s.feedback : '']))] });
  if (de.length) trang.push({ ten: 'Kiểm tra', rong: [26, 30, 32, 17, 13, 10, 12, 10, 60], hang: [['Họ và tên', 'Gmail', 'Bài kiểm tra', 'Vào làm lúc', 'Trắc nghiệm', 'Tự luận', 'Tổng điểm', 'Tối đa', 'Nhận xét'],
    ...de.flatMap((e, k) => nguoi.map(p => [p, oDe(k, p)]).filter(([p, r]) => p.email || r.x).map(([p, { x, v }]) => { const co = typeof v === 'number', loai = l => e.questions.some(c => c.loai === l);
      return [p.ten, p.email, e.title, ngay(x?.started_at), co && loai('tn') ? Number(x.score_tn) : '', co && loai('tl') ? Number(x.score_tl) : '', v, tong(e), x?.feedback || '']; }))] });

  const d = new Date(), hai = n => String(n).padStart(2, '0'), ten = `Bảng điểm ${c.name.replace(/[\\/:*?"<>|\u0000-\u001f]+/g, '-').trim()} ${hai(d.getDate())}-${hai(d.getMonth() + 1)}-${d.getFullYear()}.xlsx`;
  const url = URL.createObjectURL(Excel.tao(trang)), a = h('a', { href: url, download: ten });
  document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(url), 60000);
  toast('Đã tải bảng điểm về máy.');
}
const nutBangDiem = () => h('button', { class: 'btn', 'data-bang-diem': '', title: 'Tải điểm bài tập và bài kiểm tra của cả nhóm', onclick: act(taiBangDiem) }, 'Tải bảng điểm (Excel)');
