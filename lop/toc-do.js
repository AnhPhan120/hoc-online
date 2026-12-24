'use strict';
/* Tốc độ làm bài: tìm câu trả lời nhanh bất thường. Dùng cho cả bảng điểm (lop/kiem-tra.js) lẫn phòng họp (phong/kiem-tra.js).
   Chỉ là dấu hiệu để giáo viên xem lại, không tự trừ điểm. Chỉ xét câu trắc nghiệm và lần trả lời đầu tiên của mỗi câu.
     - Làm quá nhanh: chọn đáp án khi chưa đủ thời gian đọc câu, hoặc nhanh hơn hẳn các bạn cùng lớp.
     - Làm liên tục nhiều câu quá nhanh: 5 câu trong 20 giây (đề ít câu thì 4 giây mỗi câu, tối thiểu 3 câu). */
function tocDoLamBai(cau, bai) {                       // bai: [{ student_id, times }] → Map(student_id → [{ loai, chu, cau }])
  const tn = cau.map((c, i) => ({ ...c, so: i + 1, tu: [c.hoi, ...(c.da || [])].join(' ').replace(/\[\[phan:[\s\S]*?\[\[\/phan\]\]|\[\[hinh:[^\]]*\]\]/g, ' ').split(/\s+/).filter(Boolean).length })).filter(c => c.loai === 'tn');
  const giay = (b, c) => { const x = (b.times || {})[c.id]; return x && x.g != null ? Number(x.g) : null; }, kq = new Map();
  const giua = ds => { const s = [...ds].sort((a, b) => a - b); return s[Math.floor(s.length / 2)]; };
  for (const b of bai) {
    const nghi = [], nhanh = tn.filter(c => {
      const g = giay(b, c); if (g == null) return false;
      const ban = bai.filter(x => x !== b).map(x => giay(x, c)).filter(x => x != null);
      return g < Math.max(2, c.tu / 8) || (ban.length >= 4 && g < giua(ban) / 4 && g < Math.max(3, c.tu / 4));
    });
    if (nhanh.length) nghi.push({ loai: 'nhanh', cau: nhanh.map(c => c.so), chu: 'Làm quá nhanh: ' + nhanh.slice(0, 6).map(c => `câu ${c.so} (${giay(b, c) < 1 ? 'chưa tới 1' : giay(b, c)} giây)`).join(', ') + (nhanh.length > 6 ? ` và ${nhanh.length - 6} câu khác` : '') });
    const luc = tn.filter(c => (b.times || {})[c.id] && !/^\[\[phan:[\d.]+\|[^\]|]*\|/.test(c.hoi)).map(c => ({ so: c.so, t: new Date(b.times[c.id].t).getTime() })).sort((x, y) => x.t - y.t), k = Math.min(5, tn.length);
    if (k >= 3) {
      let tot = null;                                  // chuỗi dài nhất mà mọi đoạn k câu liền nhau đều quá ngắn
      for (let i = 0, dau = -1; i + k <= luc.length; i++) {
        if (luc[i + k - 1].t - luc[i].t > k * 4000) { dau = -1; continue; }
        if (dau < 0) dau = i;
        if (!tot || i + k - dau > tot.length) tot = luc.slice(dau, i + k);
      }
      if (tot) nghi.push({ loai: 'don', cau: tot.map(x => x.so), chu: `Làm liên tục ${tot.length} câu trong ${Math.max(1, Math.round((tot[tot.length - 1].t - tot[0].t) / 1000))} giây (câu ${tot.map(x => x.so).sort((x, y) => x - y).join(', ')})` });
    }
    if (nghi.length) kq.set(b.student_id, nghi);
  }
  return kq;
}
