// app.js - Lop hoc truc tuyen P2P (chu phong / hoc vien)
// Dung kem index.html. Thu vien PeerJS duoc nap trong index.html.
'use strict';
/* =========================================================
   CẤU HÌNH & TIỆN ÍCH
   ========================================================= */
const PREFIX = 'lophoc-p2p-v1-';            // tiền tố ID phòng trên mạng PeerJS
const $ = id => document.getElementById(id);
let peer = null;
const state = { role: null, name: '', code: '' };

/* ---------- Đường nối giữa các máy ----------
   Máy trong phòng nối thẳng với nhau. Mạng nào chặn nối thẳng thì đi qua trạm chuyển tiếp ExpressTURN, nếu quản trị viên đã cài (supabase/tram-chuyen-tiep.sql).
   Chưa cài, hết mức GB hay hỏi quá lâu thì chỉ nối thẳng. */
const DO_DUONG = { urls: ['stun:stun.l.google.com:19302', 'stun:stun.cloudflare.com:3478'] }, DUONG = { iceServers: [DO_DUONG] };
const MANG_CHAN = 'Mạng bạn đang dùng chặn kết nối tới máy giáo viên. Hãy đổi mạng (đang dùng wifi thì chuyển sang 4G, hoặc ngược lại) rồi bấm Vào phòng lại.';
async function layTram(hoi) {
  try {
    const x = await Promise.race([(async () => { const { data, error } = await (await KT.noi()).rpc('tram_vao', hoi); if (error) throw error; return data; })(), new Promise((_, no) => setTimeout(() => no(new Error('quá lâu')), 5000))]);
    const ds = (x && Array.isArray(x.ice) ? x.ice : []).map(s => ({ ...s, urls: [].concat(s.urls).filter(u => /^turns?:/.test(u) && !/:53(\?|$)/.test(u)) })).filter(s => s.urls.length && s.username);   // trình duyệt chặn cổng 53, để lại chỉ làm chậm
    DUONG.iceServers = [DO_DUONG, ...ds];
  } catch (e) { if (e.code !== 'PGRST202') console.warn('Không lấy được trạm chuyển tiếp, chỉ nối thẳng:', e.message || e); }
}

// Máy giáo viên đếm số byte đi qua trạm trong phòng, mỗi phút báo một lần để web biết lúc nào phải ngắt.
// Hai đầu cùng đi qua trạm thì trạm chuyển hai lượt nên tính hai lần
const demCu = new WeakMap(); let demByte = 0;
async function demTram(pc) {
  if (!pc || pc.connectionState === 'closed') return;
  const r = await pc.getStats();
  for (const t of r.values()) {
    if (t.type !== 'transport') continue;
    const cap = r.get(t.selectedCandidatePairId), n = (t.bytesSent || 0) + (t.bytesReceived || 0);
    const luot = cap ? [cap.localCandidateId, cap.remoteCandidateId].filter(id => r.get(id)?.candidateType === 'relay').length : 0;
    demByte += Math.max(0, n - (demCu.get(pc) || 0)) * luot; demCu.set(pc, n);
  }
}
async function baoTram(p_lop) {
  const n = Math.round(demByte); if (!n) return true;
  const { error } = await (await KT.noi()).rpc('tram_dem', { p_lop, p_byte: n });
  if (!error) demByte -= n; else if (error.code !== 'PGRST202') console.warn('Chưa báo được số GB qua trạm:', error.message);
  return error?.code !== 'PGRST202';
}
function chayDem(lop) {
  let lan = 0;
  const hen = setInterval(async () => {
    await Promise.all([...H.participants.values()].flatMap(p => [p.call, p.conn]).map(k => demTram(k && k.peerConnection).catch(() => {})));
    if (++lan % 4 === 0 && !await baoTram(lop).catch(() => true)) clearInterval(hen);
  }, 15000);
}

function show(id) {
  document.querySelectorAll('.screen').forEach(s => s.classList.add('hidden'));
  $(id).classList.remove('hidden');
}
function toast(msg, ms = 3500) {
  const d = document.createElement('div');
  d.textContent = msg;
  $('toast').appendChild(d);
  setTimeout(() => d.remove(), ms);
}
// Tiếng báo ngắn, chỉ phát ra loa máy này: không đi vào phòng họp hay bản ghi hình
const TIENG = { chat: [660, 880], canh: [880, 660, 880] }, KEU = { ctx: null, luc: {}, dem: { chat: 0, canh: 0 } };
function keu(loai) {
  if (Date.now() - (KEU.luc[loai] || 0) < 1500) return;                       // dồn dập thì kêu một lần
  if (state.role === 'host' && H.screenSource && H.manVong) return;          // đang thu cả tiếng của máy: kêu thì cả lớp nghe thấy
  if (state.role === 'student' && KT.dangNghe()) return;                      // đang nghe phần nghe
  KEU.luc[loai] = Date.now(); KEU.dem[loai]++;
  try {
    const c = state.role === 'host' ? H.audioCtx : KEU.ctx ||= new (window.AudioContext || window.webkitAudioContext)();
    if (c.state === 'suspended') c.resume().catch(() => {});
    TIENG[loai].forEach((f, i) => {
      const o = c.createOscillator(), g = c.createGain(), t = c.currentTime + .02 + i * .13;
      o.type = 'sine'; o.frequency.value = f;
      g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(.12, t + .015); g.gain.exponentialRampToValueAtTime(.0008, t + .22);
      o.connect(g).connect(c.destination); o.start(t); o.stop(t + .24);
    });
  } catch (e) { console.warn('Không phát được tiếng báo:', e); }
}
function randCode() {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let s = '';
  for (const x of crypto.getRandomValues(new Uint8Array(6))) s += chars[x % chars.length];
  return s;
}
function lobbyMsg(t) { $('lobbyMsg').textContent = t || ''; }
function setLobbyBusy(b) {
  $('createBtn').disabled = $('joinBtn').disabled = b;
  if (!b && $('lobby').classList.contains('auto')) {      // tự vào không được → hiện lại nút để thử tiếp, cuộn tới lời nhắc
    $('lobby').classList.remove('auto'); setInviteMode(PAGE === 'student');
    setTimeout(() => $('lobbyMsg').scrollIntoView({ block: 'end' }));
  }
}
// Trang nhóm lớp đã mở phòng này (cùng một tab), kèm #nhóm/tab để quay về đúng chỗ
function veNhomLop() { location.href = '../' + (sessionStorage.getItem('lophoc-ve') || ''); }
// Tên: bỏ ký tự điều khiển, gộp khoảng trắng, tối đa 30 ký tự; hợp lệ khi có ≥ 2 ký tự và có chữ cái
function cleanName(s) { return String(s || '').replace(/[\u0000-\u001f\u007f]/g, '').replace(/\s+/g, ' ').trim().slice(0, 30); }
function validName(n) { return n.length >= 2 && /\p{L}/u.test(n); }
// Mỗi khung có ô tên riêng: chủ phòng (hostNameInput) và học viên (nameInput)
function nameError(inputId, msg) {
  const f = $(inputId), err = $(inputId === 'hostNameInput' ? 'hostNameErr' : 'nameErr');
  f.classList.add('invalid');
  err.textContent = msg;
  err.classList.remove('hidden');
  f.focus();
}
function getName(inputId) {
  const n = cleanName($(inputId).value);
  const action = inputId === 'hostNameInput' ? 'tạo phòng' : 'vào phòng';
  if (!n) { nameError(inputId, 'Bạn phải nhập họ và tên trước khi ' + action + '.'); return null; }
  if (!validName(n)) { nameError(inputId, 'Tên chưa hợp lệ: cần ít nhất 2 ký tự và có chữ cái (VD: Nguyễn Văn A).'); return null; }
  $(inputId).value = n;
  localStorage.setItem('lophoc-name', n);
  return n;
}
function videoSenderOf(pc) {
  return pc ? pc.getSenders().find(s => s.track && s.track.kind === 'video') : null;
}
function endWith(msg) {
  try { peer && peer.destroy(); } catch (e) {}
  peer = null;
  $('endMsg').textContent = msg;
  show('endScreen');
}

/* ---------- Icon (SVG nét, vẽ sẵn – không cần tải thêm) ---------- */
const ICONS = {
  mic: '<rect x="9" y="2" width="6" height="12" rx="3"/><path d="M19 10v1a7 7 0 0 1-14 0v-1M12 18v4M8 22h8"/>',
  micOff: '<path d="M15 9.3V5a3 3 0 0 0-5.7-1.3M9 9v2a3 3 0 0 0 5.1 2.1M19 10v1a7 7 0 0 1-.6 2.8M5 10v1a7 7 0 0 0 11.5 5.4M12 18v4M8 22h8M3 3l18 18"/>',
  cam: '<rect x="2" y="6" width="14" height="12" rx="2"/><path d="m22 8-6 4 6 4z"/>',
  camOff: '<path d="M10.7 6H14a2 2 0 0 1 2 2v3.3l1 1 5-3.3v8M16 16a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h2M3 3l18 18"/>',
  screen: '<rect x="2" y="3" width="20" height="14" rx="2"/><path d="M8 21h8M12 17v4M9 10l3-3 3 3M12 7v6"/>',
  stop: '<rect x="2" y="3" width="20" height="14" rx="2"/><path d="M8 21h8M12 17v4"/><rect x="9" y="7" width="6" height="6" rx="1"/>',
  muteAll: '<path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="m17 8 5 5M22 8l-5 5"/>',
  users: '<path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M22 21v-2a4 4 0 0 0-3-3.9M16 3.1a4 4 0 0 1 0 7.8"/>',
  chat: '<path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z"/>',
  leave: '<path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4M16 17l5-5-5-5M21 12H9"/>',
  full: '<path d="M8 3H5a2 2 0 0 0-2 2v3M21 8V5a2 2 0 0 0-2-2h-3M16 21h3a2 2 0 0 0 2-2v-3M3 16v3a2 2 0 0 0 2 2h3"/>',
  copy: '<rect x="9" y="9" width="13" height="13" rx="2"/><path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"/>',
  link: '<path d="M10 13a5 5 0 0 0 7.5.5l3-3a5 5 0 0 0-7-7l-1.7 1.7"/><path d="M14 11a5 5 0 0 0-7.5-.5l-3 3a5 5 0 0 0 7 7l1.7-1.7"/>',
  lock: '<rect x="3" y="11" width="18" height="11" rx="2"/><path d="M7 11V7a5 5 0 0 1 10 0v4"/>',
  unlock: '<rect x="3" y="11" width="18" height="11" rx="2"/><path d="M7 11V7a5 5 0 0 1 9.9-1"/>',
  send: '<path d="m22 2-7 20-4-9-9-4z"/><path d="M22 2 11 13"/>',
  clock: '<circle cx="12" cy="12" r="10"/><path d="M12 6v6l4 2"/>',
  shield: '<path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z"/><path d="m9 12 2 2 4-4"/>',
  plus: '<path d="M12 5v14M5 12h14"/>',
  login: '<path d="M15 3h4a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2h-4M10 17l5-5-5-5M15 12H3"/>',
  cap: '<path d="M22 10 12 5 2 10l10 5 10-5z"/><path d="M6 12v5c3 3 9 3 12 0v-5"/>',
  rec: '<circle cx="12" cy="12" r="9"/><circle cx="12" cy="12" r="4" fill="currentColor"/>',
  ban: '<circle cx="12" cy="12" r="10"/><path d="m4.9 4.9 14.2 14.2"/>',
  image: '<rect x="3" y="3" width="18" height="18" rx="2"/><circle cx="9" cy="9" r="2"/><path d="m21 15-3.1-3.1a2 2 0 0 0-2.8 0L6 21"/>',
  blur: '<circle cx="12" cy="8" r="3.2"/><path d="M5.5 20a6.5 6.5 0 0 1 13 0"/><path d="M2 6h1.5M2 12h1.5M2 18h1.5M20.5 6H22M20.5 12H22M20.5 18H22" stroke-dasharray="1 2"/>',
  bg: '<rect x="2" y="4" width="20" height="16" rx="2"/><circle cx="12" cy="10" r="3"/><path d="M6.5 20a5.5 5.5 0 0 1 11 0"/>',
  exam: '<path d="M9 3h6v4H9zM15 5h3a1 1 0 0 1 1 1v14a1 1 0 0 1-1 1H6a1 1 0 0 1-1-1V6a1 1 0 0 1 1-1h3M9 14l2 2 4-4"/>',
  alert: '<path d="M10.3 3.9 1.8 18a2 2 0 0 0 1.7 3h17a2 2 0 0 0 1.7-3L13.7 3.9a2 2 0 0 0-3.4 0zM12 9v4M12 17h.01"/>',
};
function icon(name) { return '<svg class="i" viewBox="0 0 24 24" aria-hidden="true">' + (ICONS[name] || '') + '</svg>'; }
document.querySelectorAll('[data-icon]').forEach(el => { el.outerHTML = icon(el.dataset.icon); });
// Nút tròn trên thanh điều khiển: icon + nhãn + trạng thái (off = đỏ, on = xanh)
function setCtl(btn, ic, label, mode) {
  btn.querySelector('.ic').innerHTML = icon(ic);
  btn.querySelector('.lbl').textContent = label;
  btn.classList.toggle('off', mode === 'off');
  btn.classList.toggle('on', mode === 'on');
  btn.title = label;
}
// Ảnh đại diện chữ cái đầu, màu cố định theo tên
function initials(name) {
  const w = String(name || '?').trim().split(/\s+/).filter(Boolean);
  return ((w.length > 1 ? w[0][0] + w[w.length - 1][0] : (w[0] || '?').slice(0, 2)) || '?').toUpperCase();
}
function avatarColor(name) {
  let h = 0; for (const c of String(name)) h = (h * 31 + c.charCodeAt(0)) % 360;
  return `linear-gradient(135deg,hsl(${h} 65% 55%),hsl(${(h + 40) % 360} 65% 45%))`;
}
// Ảnh đại diện nhận từ máy khác: chỉ nhận ảnh nhỏ đúng định dạng, còn lại coi như không có
const ANH_MAX = 48000, ANH_MANH = 12000;
function anhHopLe(a) { return typeof a === 'string' && a.length <= ANH_MAX && /^data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+/]+=*$/.test(a); }
// Mỗi tin trong phòng chỉ chở được khoảng 16 KB, nên ảnh được gửi thành vài mảnh rồi ghép lại
function guiAnh(gui, id, anh) {
  const n = Math.ceil(anh.length / ANH_MANH);
  for (let i = 0; i < n; i++) gui({ type: 'avatar', id, i, n, anh: anh.slice(i * ANH_MANH, (i + 1) * ANH_MANH) });
}
function gopAnh(kho, khoa, d) {                    // trả về ảnh khi đủ mảnh và đúng định dạng, còn lại là null
  const { i, n, anh } = d, cu = i === 0 ? [] : kho.get(khoa); kho.delete(khoa);
  if (!Number.isInteger(n) || n < 1 || n > ANH_MAX / ANH_MANH || !cu || cu.length !== i || i >= n || typeof anh !== 'string' || anh.length > ANH_MANH) return null;
  cu.push(anh);
  if (cu.length < n) { kho.set(khoa, cu); return null; }
  const a = cu.join(''); return anhHopLe(a) ? a : null;
}
function anhCuaToi() { const a = localStorage.getItem('lophoc-anh'); return anhHopLe(a) ? a : null; }
function veAvatar(el, name, anh) {
  const khoa = name + '|' + (anh || '');
  if (el.khoa === khoa) return;
  el.khoa = khoa;
  el.textContent = anh ? '' : initials(name);
  el.style.background = anh ? `url("${anh}") center/cover` : avatarColor(name);
}
const anhVe = new Map();                 // ảnh đã nạp sẵn để vẽ lên canvas (ghi hình, hình thay thế khi tắt camera)
function veAnhTron(c, anh, x, y, r) {
  if (!anh) return false;
  let img = anhVe.get(anh);
  if (!img) { img = new Image(); img.src = anh; anhVe.set(anh, img); }
  if (!img.complete || !img.naturalWidth) return false;
  c.save(); c.beginPath(); c.arc(x, y, r, 0, Math.PI * 2); c.clip();
  c.drawImage(img, x - r, y - r, r * 2, r * 2); c.restore();
  return true;
}
function micBadge(on) { return `<span class="tmic${on ? '' : ' muted'}">${icon(on ? 'mic' : 'micOff')}</span>`; }
// Đồng hồ thời gian buổi học
function startTimer(elId, since) {
  const el = $(elId);
  const tick = () => {
    const s = Math.max(0, Math.floor((Date.now() - since) / 1000));
    const h = Math.floor(s / 3600), m = Math.floor(s / 60) % 60, sec = s % 60;
    el.textContent = (h ? h + ':' : '') + String(m).padStart(2, '0') + ':' + String(sec).padStart(2, '0');
  };
  tick(); return setInterval(tick, 1000);
}


/* =========================================================
   PHÔNG NỀN CAMERA (dùng cho cả chủ phòng và học viên)
   Camera gốc → tách người khỏi nền bằng MediaPipe (chạy ngay trên máy,
   không gửi hình đi đâu) → vẽ lên canvas với nền đã chọn → luồng gửi đi.
   Luồng gửi đi là cố định, nên đổi phông nền không cần kết nối lại.
   Mặc định: CHƯA bật phông nền – người dùng tự bật trong nút "Phông nền".
   ========================================================= */
const MP_BASE = 'https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.14';
const MP_MODEL = 'https://storage.googleapis.com/mediapipe-models/image_segmenter/selfie_segmenter/float16/latest/selfie_segmenter.tflite';
const BG_PRESETS = [
  { id: 'none', label: 'Không' },
  { id: 'blur-light', label: 'Mờ nhẹ', blur: 5 },
  { id: 'blur', label: 'Làm mờ', blur: 12 },
  { id: 'sky', label: 'Bầu trời', grad: ['#9ad0ff', '#2f7fd6'] },
  { id: 'sunset', label: 'Hoàng hôn', grad: ['#ffd29a', '#e0705a'] },
  { id: 'lavender', label: 'Oải hương', grad: ['#e3d9ff', '#8a77c9'] },
  { id: 'board', label: 'Bảng xanh', grad: ['#46806a', '#1d3b2f'] },
  { id: 'night', label: 'Tối', grad: ['#3a4357', '#12161f'] },
  { id: 'upload', label: 'Ảnh của bạn' },
];
const FX = {
  mode: 'none', raw: null, out: null, guong: null, W: 0, H: 0,
  canvas: null, ctx: null, inCanvas: null, inCtx: null, maskCanvas: null, maskCtx: null, maskImg: null,
  bgCache: {}, userImg: null, segmenter: null, segLoading: null, segFailed: false,
  paused: false, gen: 0, video: null, worker: null, frames: 0,
};

// Bắt đầu xử lý camera, trả về luồng hình đã có phông nền để gửi đi / hiển thị
FX.init = function (raw) {
  const st = raw.getSettings ? raw.getSettings() : {};
  FX.canvas = document.createElement('canvas'); FX.ctx = FX.canvas.getContext('2d');
  FX.gCanvas = document.createElement('canvas'); FX.gCtx = FX.gCanvas.getContext('2d');
  FX.inCanvas = document.createElement('canvas'); FX.inCtx = FX.inCanvas.getContext('2d', { willReadFrequently: false });
  FX.maskCanvas = document.createElement('canvas'); FX.maskCtx = FX.maskCanvas.getContext('2d');
  FX.W = FX.H = 0; FX.coKhung(st.width || 640, st.height || 360);
  for (const [c, x] of [[FX.ctx, FX.canvas], [FX.gCtx, FX.gCanvas]]) { c.fillStyle = '#000'; c.fillRect(0, 0, x.width, x.height); }
  FX.out = FX.canvas.captureStream(30).getVideoTracks()[0];
  FX.guong = FX.gCanvas.captureStream(30).getVideoTracks()[0];      // hình để mình tự xem: người soi gương, nền giữ đúng chiều
  FX.mode = 'none';                                // vào phòng: phông nền luôn tắt, tự bật thủ công
  FX.setRaw(raw);
  return FX.out;
};

// Cỡ khung đi theo cỡ hình camera đang gửi (đổi độ nét, xoay điện thoại), cạnh dài tối đa 1280px
FX.coKhung = function (sw, sh) {
  const k = Math.min(1, 1280 / Math.max(sw, sh)), W = Math.round(sw * k), H = Math.round(sh * k);
  if (!W || !H || (W === FX.W && H === FX.H)) return;
  FX.W = W; FX.H = H; FX.bgCache = {};
  FX.canvas.width = W; FX.canvas.height = H;
  const g = Math.min(1, 960 / Math.max(W, H)); FX.gCanvas.width = Math.round(W * g); FX.gCanvas.height = Math.round(H * g);
  const iw = 320, ih = Math.round(320 * H / W);        // ảnh nhỏ để tách nền nhanh
  if (FX.inCanvas.width === iw && FX.inCanvas.height === ih && FX.maskImg) return;
  FX.inCanvas.width = FX.maskCanvas.width = iw; FX.inCanvas.height = FX.maskCanvas.height = ih;
  FX.maskImg = FX.maskCtx.createImageData(iw, ih);
};
// Khung tự xem: lật ngang những gì đang có trên khung gửi đi, rồi lót nền (nếu có) đúng chiều phía sau
FX.veGuong = function (nen) {
  const g = FX.gCtx, w = FX.gCanvas.width, h = FX.gCanvas.height;
  g.save();
  g.globalCompositeOperation = 'copy'; g.setTransform(-1, 0, 0, 1, w, 0); g.drawImage(FX.canvas, 0, 0, w, h);
  if (nen) { g.setTransform(1, 0, 0, 1, 0, 0); g.globalCompositeOperation = 'destination-over'; g.drawImage(nen, 0, 0, w, h); }
  g.restore();
};

// Đổi nguồn camera (VD: học viên bật lại camera) – luồng gửi đi giữ nguyên
// Tắt camera: dừng vẽ và phủ đen, để máy người khác không giữ lại hình cuối
FX.phuDen = function (lan = 0) {
  if (!lan) { FX.phuGen = ++FX.gen; FX.paused = true; } else if (FX.gen !== FX.phuGen) return;
  for (const [c, x] of [[FX.ctx, FX.canvas], [FX.gCtx, FX.gCanvas]]) { c.fillStyle = '#000'; c.fillRect(0, 0, x.width, x.height); }
  if (lan < 15) setTimeout(() => FX.phuDen(lan + 1), 100);       // vẽ thêm vài khung: gửi đúng một khung thì máy bên kia có khi không nhận được
};
FX.setRaw = function (raw) {
  FX.raw = raw; FX.paused = false;
  const g = ++FX.gen;
  if (window.MediaStreamTrackProcessor) {
    // Chrome/Edge: đọc thẳng từng khung hình camera – vẫn chạy khi tab bị ẩn lúc đang share
    const reader = new MediaStreamTrackProcessor({ track: raw }).readable.getReader();
    (async () => {
      while (g === FX.gen) {
        const { value: frame, done } = await reader.read();
        if (done) break;
        if (!FX.paused && g === FX.gen) FX.safeRender(frame);
        frame.close();
      }
      try { reader.cancel(); } catch (e) {}
    })().catch(() => {});
  } else {
    if (!FX.video) Object.assign(FX.video = document.createElement('video'), { muted: true, playsInline: true });
    FX.video.srcObject = new MediaStream([raw]);
    FX.video.play().catch(() => {});
    if (!FX.worker) {
      FX.worker = new Worker(URL.createObjectURL(new Blob(
        ['let t;onmessage=e=>{clearInterval(t);if(e.data>0)t=setInterval(()=>postMessage(0),e.data)}'], { type: 'text/javascript' })));
      FX.worker.onmessage = () => { const v = FX.video; if (!FX.paused && v.readyState >= 2 && v.videoWidth) FX.safeRender(v); };
      FX.worker.postMessage(40);
    }
  }
};
FX.stop = function () {
  FX.gen++;
  if (FX.worker) { FX.worker.terminate(); FX.worker = null; }
  if (FX.out) FX.out.stop();
  if (FX.guong) FX.guong.stop();
};

FX.safeRender = function (src) {
  try { FX.coKhung(src.displayWidth || src.videoWidth, src.displayHeight || src.videoHeight); FX.render(src); FX.frames++; }
  catch (e) {
    console.warn('Lỗi phông nền:', e);
    FX.segmenter = null; FX.segFailed = true;
    setBgStatus('Bộ tách phông nền gặp lỗi trên máy này nên tạm tắt hiệu ứng. Camera vẫn hoạt động bình thường.');
    try { FX.ctx.drawImage(src, 0, 0, FX.W, FX.H); FX.veGuong(); } catch (e2) {}
  }
};

FX.render = function (src) {
  const c = FX.ctx, W = FX.W, H = FX.H;
  const p = BG_PRESETS.find(x => x.id === FX.mode) || BG_PRESETS[0];
  if (FX.mode === 'none' || !FX.segmenter || (FX.mode === 'upload' && !FX.userImg)) {
    c.drawImage(src, 0, 0, W, H); FX.veGuong();
    return;
  }
  // 1) Tách người: mặt nạ độ tin cậy (1 = người, 0 = nền)
  const iw = FX.inCanvas.width, ih = FX.inCanvas.height;
  FX.inCtx.drawImage(src, 0, 0, iw, ih);
  const res = FX.segmenter.segmentForVideo(FX.inCanvas, performance.now());
  try {
    const masks = res.confidenceMasks || [];
    if (!masks.length) { c.drawImage(src, 0, 0, W, H); FX.veGuong(); return; }
    const arr = masks[0].getAsFloat32Array();
    const inv = masks.length > 1;                 // mô hình nhiều lớp: lớp 0 là nền
    const d = FX.maskImg.data;
    for (let i = 0, j = 3; i < arr.length; i++, j += 4) d[j] = (inv ? 1 - arr[i] : arr[i]) * 255;
    FX.maskCtx.putImageData(FX.maskImg, 0, 0);
  } finally { if (res.close) res.close(); }
  // 2) Ghép: người (theo mặt nạ, viền mềm) + nền đã chọn phía sau
  c.save();
  c.globalCompositeOperation = 'copy';
  c.filter = 'blur(' + Math.max(1, Math.round(W / 320)) + 'px)';
  c.drawImage(FX.maskCanvas, 0, 0, W, H);
  c.filter = 'none';
  c.globalCompositeOperation = 'source-in';
  c.drawImage(src, 0, 0, W, H);
  if (!p.blur) FX.veGuong(FX.bgCanvas(p));             // lúc này khung chỉ có người, chưa có nền
  c.globalCompositeOperation = 'destination-over';
  if (p.blur) {
    const r = Math.round(p.blur * W / 640);
    c.filter = 'blur(' + r + 'px)';
    c.drawImage(src, -r * 2, -r * 2, W + r * 4, H + r * 4);
    c.filter = 'none';
  } else {
    c.drawImage(FX.bgCanvas(p), 0, 0, W, H);
  }
  c.restore();
  if (p.blur) FX.veGuong();
  if (!FX.warm) { FX.warm = true; setBgStatus(''); }   // khung hình có hiệu ứng đầu tiên đã xong
};

// Nền màu / ảnh, vẽ sẵn 1 lần
FX.bgCanvas = function (p) {
  const key = p.id === 'upload' ? 'upload' : p.id;
  if (FX.bgCache[key]) return FX.bgCache[key];
  const cv = Object.assign(document.createElement('canvas'), { width: FX.W, height: FX.H });
  const g = cv.getContext('2d');
  if (p.id === 'upload' && FX.userImg) {
    const img = FX.userImg, sc = Math.max(FX.W / img.width, FX.H / img.height);
    g.drawImage(img, (FX.W - img.width * sc) / 2, (FX.H - img.height * sc) / 2, img.width * sc, img.height * sc);
  } else {
    const [a, b] = p.grad || ['#333', '#111'];
    const lg = g.createLinearGradient(0, 0, FX.W, FX.H);
    lg.addColorStop(0, a); lg.addColorStop(1, b);
    g.fillStyle = lg; g.fillRect(0, 0, FX.W, FX.H);
    const rg = g.createRadialGradient(FX.W * 0.3, FX.H * 0.2, 0, FX.W * 0.3, FX.H * 0.2, FX.W * 0.8);
    rg.addColorStop(0, 'rgba(255,255,255,.18)'); rg.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = rg; g.fillRect(0, 0, FX.W, FX.H);
  }
  return (FX.bgCache[key] = cv);
};

// Tải bộ tách nền (lần đầu cần Internet, sau đó trình duyệt lưu đệm)
FX.loadSegmenter = function () {
  if (FX.segmenter || FX.segLoading || FX.segFailed) return FX.segLoading;
  setBgStatus('Đang tải bộ tách phông nền…');
  FX.segLoading = (async () => {
    const { FilesetResolver, ImageSegmenter } = await import(MP_BASE + '/vision_bundle.mjs');
    const files = await FilesetResolver.forVisionTasks(MP_BASE + '/wasm');
    const opts = delegate => ({ baseOptions: { modelAssetPath: MP_MODEL, delegate }, runningMode: 'VIDEO',
      outputCategoryMask: false, outputConfidenceMasks: true });
    try { FX.segmenter = await ImageSegmenter.createFromOptions(files, opts('GPU')); }
    catch (e) { FX.segmenter = await ImageSegmenter.createFromOptions(files, opts('CPU')); }
    if (!FX.warm) setBgStatus('Đang khởi động hiệu ứng… (chỉ lần đầu, vài giây)');
  })().catch(e => {
    console.warn(e);
    FX.segFailed = true; FX.segLoading = null;
    setBgStatus('Không tải được bộ tách phông nền (cần Internet). Camera vẫn hoạt động, chỉ chưa có hiệu ứng.');
  });
  return FX.segLoading;
};

FX.setMode = function (id) {
  if (id === 'upload') { $('bgFile').click(); return; }
  FX.mode = id;
  if (id !== 'none') FX.loadSegmenter();          // chỉ tải bộ tách nền khi người dùng chọn hiệu ứng
  renderBgOptions();
};

/* ---------- Bảng chọn phông nền ---------- */
function setBgStatus(t) { const el = $('bgStatus'); if (el) { el.textContent = t; el.classList.toggle('hidden', !t); } }
function renderBgOptions() {
  const box = $('bgOptions');
  box.innerHTML = '';
  for (const p of BG_PRESETS) {
    const b = document.createElement('button');
    b.className = 'bg-opt' + (FX.mode === p.id ? ' sel' : '');
    b.dataset.bg = p.id;
    b.title = p.label;
    const th = document.createElement('span'); th.className = 'bg-th';
    if (p.grad) th.style.background = `linear-gradient(135deg,${p.grad[0]},${p.grad[1]})`;
    else if (p.id === 'upload' && FX.userImg) th.style.background = `center/cover url(${FX.userImgUrl})`;
    else th.innerHTML = icon(p.id === 'none' ? 'ban' : p.id === 'upload' ? 'image' : 'blur');
    if (p.id === 'blur') th.classList.add('strong');
    const lb = document.createElement('span'); lb.className = 'bg-lb';
    lb.textContent = p.label + (p.id === 'none' ? ' (mặc định)' : '');
    b.append(th, lb);
    b.onclick = () => FX.setMode(p.id);
    box.appendChild(b);
  }
}
function toggleBgPanel(show) {
  const panel = $('bgPanel');
  const open = show !== undefined ? show : panel.classList.contains('hidden');
  panel.classList.toggle('hidden', !open);
  if (open) {
    $('bgPreview').srcObject = FX.guong ? new MediaStream([FX.guong]) : null;
    renderBgOptions();
    if (FX.segFailed) setBgStatus('Không tải được bộ tách phông nền (cần Internet). Camera vẫn hoạt động, chỉ chưa có hiệu ứng.');
  }
}
$('bgClose').onclick = () => toggleBgPanel(false);
$('bgFile').onchange = () => {
  const f = $('bgFile').files[0];
  if (!f) return;
  const url = URL.createObjectURL(f);
  const img = new Image();
  img.onload = () => {
    FX.userImg = img; FX.userImgUrl = url; FX.bgCache.upload = null;
    FX.mode = 'upload'; FX.loadSegmenter(); renderBgOptions();
  };
  img.onerror = () => toast('Không đọc được ảnh này.');
  img.src = url;
  $('bgFile').value = '';
};
document.addEventListener('keydown', e => { if (e.key === 'Escape') toggleBgPanel(false); });

/* ---------- Sảnh ---------- */
for (const [inp, err] of [['hostNameInput', 'hostNameErr'], ['nameInput', 'nameErr']]) {
  $(inp).value = localStorage.getItem('lophoc-name') || '';
  $(inp).addEventListener('input', () => { $(inp).classList.remove('invalid'); $(err).classList.add('hidden'); });
}
$('hostNameInput').addEventListener('keydown', e => { if (e.key === 'Enter') startHost(); });
$('nameInput').addEventListener('keydown', e => {
  if (e.key !== 'Enter') return;
  if (/^[A-Za-z0-9]{6}$/.test($('codeInput').value.trim())) startStudent(); else $('codeInput').focus();
});
/* ---------- Phòng họp: chỉ mở từ trang nhóm lớp (link duy nhất của web) ----------
   Giáo viên: phong/?chu-tri&ngay&lop=<mã nhóm>&ten=<tên buổi học>     Học sinh: phong/?ngay#MÃPHÒNG
   "ngay" = tạo/vào phòng luôn, dùng một lần rồi bỏ khỏi địa chỉ để F5 hay nút Back không tự tạo phòng, tự bật camera.
   Chưa đăng nhập, hoặc mở phòng mà không thuộc nhóm nào → đưa về trang chính.              */
const PAGE = new URLSearchParams(location.search).has('chu-tri') ? 'host' : 'student';
const daDangNhap = Object.keys(localStorage).some(k => /^sb-.+-auth-token$/.test(k));
if (!daDangNhap || (PAGE === 'host' && !new URLSearchParams(location.search).get('lop'))) location.replace('../');
$('lobby').classList.add(PAGE === 'host' ? 'page-host' : 'page-student');
document.title = PAGE === 'host' ? 'Meet Team – Chủ trì' : 'Meet Team – Học viên';
const hashCode = PAGE === 'host' ? '' : location.hash.replace('#', '').trim().toUpperCase();
if (hashCode) $('codeInput').value = hashCode;
// Mở bằng link mời → màn hình "Tham gia lớp học", hỏi tên ngay
function setInviteMode(on) {
  $('lobby').classList.toggle('invite', on);
  if (PAGE === 'host') {
    $('lobbyTitle').textContent = 'Tạo lớp học';
    $('lobbySub').textContent = 'Tạo phòng xong là học sinh trong nhóm thấy nút Tham gia.';
    return;
  }
  $('lobbyTitle').textContent = 'Vào lớp học';
  $('lobbySub').textContent = on
    ? 'Bạn được mời vào phòng ' + $('codeInput').value + '. Kiểm tra họ tên rồi bấm Vào phòng.'
    : 'Nhập họ tên và mã phòng 6 ký tự do người chủ trì gửi.';
  $('joinBtn').classList.add('primary');
}
setInviteMode(false);
/* ---------- Mở phòng từ trang Nhóm lớp: .../?chu-tri&lop=<mã nhóm>&ten=<tên buổi học> ---------- */
const nap = (src, integrity) => new Promise((ok, no) => {
  const el = Object.assign(document.createElement('script'), { src, onload: ok, onerror: () => no(new Error('không tải được ' + src)) });
  if (integrity) { el.integrity = integrity; el.crossOrigin = 'anonymous'; }
  document.head.appendChild(el);
});
let supabaseDaNap = null;                               // học sinh chỉ nạp khi có bài kiểm tra
const napSupabase = () => supabaseDaNap || (supabaseDaNap = (async () => {
  await nap('../lop/config.js?v=1450a3a2');
  await nap('https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2.121.0/dist/umd/supabase.js', 'sha384-8iyj9fdzaHyaEbnrpV+/XO7DfQDpyCLUCXjvf8ZUSCdo2V6Tl2aFEkgp+PKsaN+p');
})().catch(e => { supabaseDaNap = null; throw e; }));
const hopReady = PAGE === 'host' && new URLSearchParams(location.search).get('lop') ? (async () => {
  await napSupabase();
  await nap('../lop/hop.js?v=91f76b85');
  LopHop.tenLop().then(t => { if (t) $('lobbySub').textContent = 'Cuộc họp của ' + t + ($('lobby').classList.contains('auto') ? '.' : '. Bấm Tạo phòng là học sinh trong nhóm thấy nút Tham gia.'); }).catch(() => {});
  return true;
})() : null;
if (hopReady) hopReady.catch(() => {});                 // lỗi được báo khi tạo phòng xong
if (/^[A-Z0-9]{6}$/.test(hashCode)) { setInviteMode(true); setTimeout(() => $('nameInput').focus(), 50); }
$('notInvite').onclick = e => { e.preventDefault(); history.replaceState(null, '', location.pathname); $('codeInput').value = ''; setInviteMode(false); };
$('createBtn').onclick = startHost;
$('joinBtn').onclick = startStudent;
$('codeInput').addEventListener('keydown', e => { if (e.key === 'Enter') startStudent(); });

if (!navigator.mediaDevices || !window.RTCPeerConnection) {
  lobbyMsg('Trình duyệt không hỗ trợ. Hãy dùng Chrome / Edge / Firefox bản mới và mở trang qua https.');
  setLobbyBusy(true);
} else if (typeof Peer === 'undefined') {
  lobbyMsg('Không tải được thư viện kết nối (PeerJS). Kiểm tra Internet rồi tải lại trang.');
  setLobbyBusy(true);
} else if (daDangNhap && new URLSearchParams(location.search).has('ngay')) {
  const chu = PAGE === 'host';
  history.replaceState(null, '', location.href.replace(/[?&]ngay(?=[&#]|$)/, ''));
  if (validName(cleanName($(chu ? 'hostNameInput' : 'nameInput').value)) && (chu || /^[A-Z0-9]{6}$/.test(hashCode))) {
    $('lobby').classList.add('auto');
    $('lobbyTitle').textContent = chu ? 'Đang mở phòng họp…' : 'Đang vào phòng họp…';
    $('lobbySub').textContent = 'Nếu trình duyệt hỏi, hãy cho phép dùng camera' + (chu ? ' và micro.' : ' (bắt buộc) và micro.');
    setTimeout(chu ? startHost : startStudent);           // chờ nạp xong phần còn lại của file
  }
}
$('veLop').onclick = $('endBack').onclick = e => { e.preventDefault(); veNhomLop(); };

/* =========================================================
   CHỦ PHÒNG
   - Gửi cho mỗi học viên: 1 luồng hình (màn hình chia sẻ / camera)
     + 1 luồng âm thanh được TRỘN riêng cho học viên đó:
       mic chủ phòng + âm thanh màn hình/video + mic các học viên KHÁC
       (không trộn tiếng của chính họ → không bị vọng).
   - Nhận từ mỗi học viên: camera + mic.
   ========================================================= */
const H = {
  participants: new Map(),
  audioCtx: null,
  camTrack: null, micTrack: null, micSource: null,
  screenStream: null, screenSource: null,
  camOn: false, placeholderTrack: null,
};

async function startHost() {
  const name = getName('hostNameInput'); if (!name) return;
  setLobbyBusy(true);
  lobbyMsg('Đang xin quyền camera và micro…');
  H.audioCtx = new (window.AudioContext || window.webkitAudioContext)();

  let s;
  try {
    s = await navigator.mediaDevices.getUserMedia({
      video: camTheoMuc(4),
      audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true },
    });
  } catch (e) {
    try { s = await navigator.mediaDevices.getUserMedia({ audio: true }); toast('Không mở được camera – chỉ dùng micro.'); }
    catch (e2) { s = new MediaStream(); toast('Không mở được camera và micro.'); }
  }
  H.audioCtx.resume().catch(() => {});         // tự tạo phòng: trình duyệt có thể tạm giữ âm thanh cho tới khi được phép
  H.rawCam = s.getVideoTracks()[0] || null;
  H.camTrack = H.rawCam ? FX.init(H.rawCam) : null;   // camera đã qua xử lý phông nền
  H.micTrack = s.getAudioTracks()[0] || null;
  H.camOn = !!H.camTrack;
  H.recBus = H.audioCtx.createGain();          // gom toàn bộ âm thanh lớp học để ghi hình
  if (H.micTrack) { H.micSource = H.audioCtx.createMediaStreamSource(new MediaStream([H.micTrack])); H.micSource.connect(H.recBus); }
  state.role = 'host'; state.name = name;
  H.placeholderTrack = makePlaceholderTrack();

  lobbyMsg('Đang tạo phòng…');
  if (hopReady) { const hoi = { p_lop: new URLSearchParams(location.search).get('lop') }; await layTram(hoi); setInterval(() => layTram(hoi), 3600000); chayDem(hoi.p_lop); }     // hỏi lại mỗi giờ, phòng khi trạm vừa đổi mật khẩu hoặc vừa ngắt
  openHostPeer(0);
}

function openHostPeer(attempt) {
  const code = randCode();
  const p = new Peer(PREFIX + code, { config: DUONG });
  p.on('open', () => { peer = p; state.code = code; enterHostView(); });
  p.on('error', err => {
    if (!peer) {
      p.destroy();
      if (err.type === 'unavailable-id' && attempt < 5) return openHostPeer(attempt + 1);
      setLobbyBusy(false);
      lobbyMsg('Không tạo được phòng (' + (err.type || err.message) + '). Thử lại sau.');
    } else if (err.type !== 'peer-unavailable') {
      toast('Lỗi kết nối: ' + err.type);
    }
  });
  p.on('disconnected', () => {
    // Mất kết nối với máy chủ mai mối: học viên đang học vẫn bình thường,
    // chỉ người mới chưa vào được. Thử nối lại.
    if (!p.destroyed) { toast('Mất kết nối mai mối, đang nối lại…'); setTimeout(() => !p.destroyed && p.reconnect(), 1500); }
  });
  p.on('connection', hostOnConn);
  p.on('call', hostOnCall);
}

function enterHostView() {
  $('hostCode').textContent = state.code;
  show('hostView');
  if (hopReady) hopReady.then(() => LopHop.moPhong(state.code)).then(() => toast('Học sinh trong nhóm đã thấy cuộc họp này.'))
    .catch(e => toast('Chưa hiện được cuộc họp trong nhóm (' + (e.message || e) + '). Hãy gửi mã phòng cho học sinh.', 10000));
  if (hopReady) hopReady.then(() => KT.hostSan()).catch(e => console.warn(e));
  if (!navigator.mediaDevices.getDisplayMedia) {
    $('hShare').disabled = true;
    toast('Thiết bị này không hỗ trợ chia sẻ màn hình (hãy dùng máy tính).');
  }
  H.startedAt = Date.now();
  startTimer('hostTimer', H.startedAt);
  // Dòng gợi ý chỉ hiện ~5 giây rồi mờ dần và ẩn (bấm vào để ẩn ngay)
  const hideHint = () => { const h = $('hostHint'); h.classList.add('gone'); setTimeout(() => h.classList.add('hidden'), 600); };
  setTimeout(hideHint, 5000);
  $('hostHint').onclick = hideHint;
  createSelfTile();
  pushVideo();
  updateHostButtons();
  updateChatLockBtn();
  updateChatToggle();
  updateRecButton();
  updateCount();
  new ResizeObserver(layoutTiles).observe($('tiles'));
  setInterval(updateSpeaking, 150);
  setInterval(giamVong, 50);
  setInterval(nhipHinhChu, 3000);
  window.addEventListener('beforeunload', e => {
    // đang ghi hoặc lớp còn học viên → hỏi lại, tránh lỡ bấm Back làm cả lớp bị thoát
    if (REC.recorder || (peer && H.participants.size)) { e.preventDefault(); e.returnValue = ''; return; }
    broadcast({ type: 'end' });
  });
  window.addEventListener('pagehide', () => { if (peer) broadcast({ type: 'end' }); });
  for (const ev of ['click', 'keydown']) document.addEventListener(ev, () => H.audioCtx.state === 'suspended' && H.audioCtx.resume());
  setTimeout(() => H.audioCtx.state === 'suspended' && toast('Bấm vào bất kỳ đâu trong phòng để bật âm thanh.', 10000), 3000);
}

/* ---------- Bố cục: lưới khi chưa share, cột dọc bên phải khi share ---------- */
function createSelfTile() {
  const el = document.createElement('div');
  el.className = 'tile me';
  el.id = 'selfTile';
  el.innerHTML = `<video autoplay muted playsinline></video>
    <div class="avatar"><i></i></div>
    <div class="host-badge">Chủ phòng</div>
    <div class="tile-info"><span class="tmicw"></span><span class="tname"></span></div>`;
  el.querySelector('.tname').textContent = state.name + ' (bạn)';
  const av = el.querySelector('.avatar i');
  veAvatar(av, state.name, anhCuaToi());
  if (H.camTrack) el.querySelector('video').srcObject = new MediaStream([FX.guong]);
  $('tiles').prepend(el);
  if (H.micTrack) {           // đo âm lượng mic của mình để sáng viền khi nói
    H.micAnalyser = H.audioCtx.createAnalyser(); H.micAnalyser.fftSize = 2048;
    H.micSource.connect(H.micAnalyser);
  }
  renderSelfTile();
}
function renderSelfTile() {
  const el = $('selfTile'); if (!el) return;
  const camOff = !H.camOn || !H.camTrack;
  el.classList.toggle('nocam', camOff);
  el.querySelector('.tmicw').innerHTML = micBadge(!!(H.micTrack && H.micTrack.enabled));
}
// Tính kích thước ô để lưới vừa khít khung (giống các app họp trực tuyến)
function layoutTiles() {
  if (H.screenStream) return;
  const box = $('tiles');
  const n = box.children.length;
  if (!n) return;
  const gap = 8, W = box.clientWidth, Ht = box.clientHeight;
  if (!W || !Ht) return;
  let best = 0;
  for (let cols = 1; cols <= n; cols++) {
    const rows = Math.ceil(n / cols);
    const w = Math.min((W - gap * (cols - 1)) / cols, ((Ht - gap * (rows - 1)) / rows) * 16 / 9);
    if (w > best) best = w;
  }
  best = Math.max(140, Math.floor(best) - 2);
  box.style.setProperty('--tw', best + 'px');
  box.style.setProperty('--th', Math.floor(best * 9 / 16) + 'px');
}
function setLayoutMode() {
  const sharing = !!H.screenStream;
  $('hostArea').classList.toggle('share-mode', sharing);
  $('hostArea').classList.toggle('grid-mode', !sharing);
  $('hostPreview').srcObject = sharing ? new MediaStream([H.screenStream.getVideoTracks()[0]]) : null;
  layoutTiles();
}
// Sáng viền xanh ô của người đang nói
const levelBuf = new Uint8Array(2048);
function isSpeaking(an) {
  if (!an) return false;
  an.getByteTimeDomainData(levelBuf);
  let sum = 0;
  for (const x of levelBuf) { const v = (x - 128) / 128; sum += v * v; }
  return Math.sqrt(sum / levelBuf.length) > 0.02;
}
// Giữ sáng thêm 0,6 giây để viền không nhấp nháy giữa các tiếng
function dangNoi(o, an, micOn) {
  if (!micOn) { o.noiLuc = 0; return false; }
  if (isSpeaking(an)) o.noiLuc = Date.now();
  return Date.now() - (o.noiLuc || 0) < 600;
}
/* Giảm vọng: loa của chủ phòng phát tiếng một em, mic thu lại rồi gửi về chính em đó.
   Trình duyệt đã khử phần lớn; phần sót lại nhỏ hơn hẳn tiếng gốc, nên khi em đang nói mà mic chủ phòng chỉ có tiếng nhỏ
   thì tạm giảm mic đó ở đường gửi về em. Chủ phòng nói thật thì tiếng đủ lớn nên vẫn nghe bình thường. */
const doTo = new Float32Array(2048);
function doLon(a) { if (!a) return 0; a.getFloatTimeDomainData(doTo); let s = 0; for (const x of doTo) s += x * x; return Math.sqrt(s / doTo.length); }
function giamVong() {
  const now = performance.now(), t = H.audioCtx.currentTime; let mic = -1;
  for (const p of H.participants.values()) {
    if (!p.loiMic) continue;
    const r = p.mic ? doLon(p.analyser) : 0;
    p.dinh = Math.max(r, (p.dinh || 0) * .93); if (r > .012) p.vongLuc = now;
    const noi = now - (p.vongLuc || -1e4) < 400;
    if (noi && mic < 0) mic = doLon(H.micAnalyser);
    const giam = noi && mic < p.dinh * .4, man = noi && !!H.manVong;
    if (giam !== !!p.giamMic) { p.giamMic = giam; p.loiMic.gain.setTargetAtTime(giam ? .06 : 1, t, giam ? .015 : .05); }
    if (man !== !!p.giamMan) { p.giamMan = man; p.loiMan.gain.setTargetAtTime(man ? .06 : 1, t, man ? .015 : .1); }
  }
}
function updateSpeaking() {
  const me = $('selfTile');
  const host = dangNoi(H, H.micAnalyser, !!(H.micTrack && H.micTrack.enabled)), ids = [];
  if (me) me.classList.toggle('speaking', host);
  let mo = 0;
  for (const p of H.participants.values()) {
    if (p.conn && p.conn.open) mo++;
    if (!p.tile) continue;
    const noi = dangNoi(p, p.analyser, p.mic && !p.tile.classList.contains('bad'));
    p.tile.classList.toggle('speaking', noi);
    if (noi) ids.push(p.id);
  }
  // Báo cho học viên khi có thay đổi (hoặc có người mới vào) để máy họ cũng sáng viền
  const khoa = mo + '|' + host + '|' + ids.join();
  if (khoa !== H.noiKhoa) { H.noiKhoa = khoa; broadcast({ type: 'speaking', host, ids }); }
}

/* ---------- Ẩn / hiện chat ---------- */
H.unread = 0;
function chatPanelHidden() { return $('hChatPanel').classList.contains('hidden'); }
function updateChatToggle() {
  const b = $('hChatToggle');
  b.querySelector('.lbl').textContent = chatPanelHidden() ? 'Hiện chat' : 'Ẩn chat';
  b.classList.toggle('on', !chatPanelHidden());
  $('hUnread').textContent = H.unread > 99 ? '99+' : H.unread;
  $('hUnread').classList.toggle('hidden', H.unread === 0);
  $('tabUnread').textContent = H.unread > 99 ? '99+' : H.unread;
  $('tabUnread').classList.toggle('hidden', H.unread === 0);
}
$('hChatToggle').onclick = () => {
  $('hChatPanel').classList.toggle('hidden');
  if (!chatPanelHidden() && H.sideTab === 'chat') { H.unread = 0; const log = $('hChatLog'); log.scrollTop = log.scrollHeight; }
  renderPeople();
  updateChatToggle();
  layoutTiles();
};

function makePlaceholderTrack() {
  const c = document.createElement('canvas'); c.width = 960; c.height = 540;
  const g = c.getContext('2d');
  const draw = () => {
    g.fillStyle = '#151b25'; g.fillRect(0, 0, c.width, c.height);
    const y = veAnhTron(g, anhCuaToi(), 480, 200, 90) ? 95 : 0;      // có ảnh đại diện thì đẩy chữ xuống dưới ảnh
    g.textAlign = 'center'; g.fillStyle = '#c9d2dd';
    g.font = '600 34px system-ui, sans-serif'; g.fillText(state.name || 'Chủ phòng', 480, 250 + y);
    g.fillStyle = '#7f8b9b'; g.font = '24px system-ui, sans-serif'; g.fillText('đang tắt camera', 480, 295 + y);
  };
  draw(); setInterval(draw, 1000);       // vẽ đều để luồng luôn có khung hình
  return c.captureStream(2).getVideoTracks()[0];
}

function currentVideoTrack() {
  if (H.screenStream) return H.screenStream.getVideoTracks()[0];
  if (H.camOn && H.camTrack && H.camTrack.readyState === 'live') return H.camTrack;
  return H.placeholderTrack;
}

// Đổi hình gửi đi (màn hình <-> camera) cho tất cả học viên, không cần kết nối lại
function pushVideo() {
  const t = currentVideoTrack();
  for (const p of H.participants.values()) {
    const s = videoSenderOf(p.call && p.call.peerConnection);
    if (s && s.track !== t) s.replaceTrack(t).catch(() => {});
  }
  tuneAllSenders();
  setLayoutMode();
  renderSelfTile();
  broadcast({ type: 'sharing', on: !!H.screenStream });
}

function updateHostButtons() {
  const micOn = !!(H.micTrack && H.micTrack.enabled);
  setCtl($('hMic'), micOn ? 'mic' : 'micOff', micOn ? 'Tắt mic' : 'Bật mic', micOn ? '' : 'off');
  $('hMic').disabled = !H.micTrack;
  setCtl($('hCam'), H.camOn ? 'cam' : 'camOff', H.camOn ? 'Tắt camera' : 'Bật camera', H.camOn ? '' : 'off');
  $('hCam').disabled = !H.camTrack;
  const sh = !!H.screenStream;
  setCtl($('hShare'), sh ? 'stop' : 'screen', sh ? 'Dừng chia sẻ' : 'Chia sẻ màn hình', sh ? 'on' : '');
  $('hostLive').classList.toggle('hidden', !sh);
}

$('hMic').onclick = () => {
  if (!H.micTrack) return;
  H.micTrack.enabled = !H.micTrack.enabled;
  updateHostButtons(); renderSelfTile(); broadcastRoster();
};
$('hCam').onclick = () => {
  if (!H.camTrack) return;
  H.camOn = !H.camOn;
  H.camTrack.enabled = H.camOn;
  if (H.rawCam) H.rawCam.enabled = H.camOn;          // tắt hẳn camera gốc (đèn camera tắt)
  FX.paused = !H.camOn;
  updateHostButtons(); pushVideo();
};
$('hShare').onclick = () => H.screenStream ? stopShare() : startShare();
$('hMuteAll').onclick = () => { broadcast({ type: 'mute' }); toast('Đã tắt mic tất cả học viên.'); };
$('hEnd').onclick = async () => {
  if (!confirm('Kết thúc buổi học cho tất cả mọi người?' + (KT.dangChay() ? '\nĐang kiểm tra: bài sẽ được thu ngay.' : '') + (REC.recorder ? '\nVideo đang ghi sẽ được lưu lại.' : ''))) return;
  if (KT.dangChay()) await KT.thuBai().catch(() => {});
  broadcast({ type: 'end' });
  if (hopReady) await hopReady.then(() => LopHop.ketThuc()).catch(() => {});
  await stopRecording();                       // lưu xong video rồi mới thoát
  setTimeout(() => endWith('Bạn đã kết thúc buổi học.'), 400);
};
$('hRec').onclick = () => REC.recorder ? stopRecording() : openRecDialog();
$('hBg').onclick = () => toggleBgPanel();
// Chỉ sao chép MÃ PHÒNG (không phải link)
$('copyBtn').onclick = async () => {
  try { await navigator.clipboard.writeText(state.code); toast('Đã sao chép mã phòng: ' + state.code); }
  catch (e) { prompt('Sao chép mã phòng này gửi cho học viên:', state.code); }
};

async function startShare() {
  let s;
  try {
    s = await navigator.mediaDevices.getDisplayMedia({
      video: { frameRate: { ideal: 30 } },
      // Tắt xử lý giọng nói để âm thanh video/nhạc giữ nguyên chất lượng
      // restrictOwnAudio: khi thu cả âm thanh máy, bỏ tiếng của chính phòng họp ra, nếu không học viên nghe lại tiếng của mình
      audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: false, restrictOwnAudio: true },
      systemAudio: 'include', surfaceSwitching: 'include', selfBrowserSurface: 'exclude',
    });
  } catch (e) {
    if (e.name !== 'NotAllowedError') toast('Không chia sẻ được: ' + e.message);
    return;
  }
  H.screenStream = s;
  s.getVideoTracks()[0].onended = stopShare;     // bấm "Dừng chia sẻ" trên thanh của trình duyệt
  const at = s.getAudioTracks()[0];
  if (at) {
    H.screenSource = H.audioCtx.createMediaStreamSource(new MediaStream([at]));
    // Trình duyệt cũ chưa bỏ được tiếng phòng họp khi chia sẻ cả màn hình: em nào đang nói thì tạm giảm phần này của riêng em đó
    H.manVong = s.getVideoTracks()[0].getSettings().displaySurface === 'monitor' && !navigator.mediaDevices.getSupportedConstraints().restrictOwnAudio;
    for (const p of H.participants.values()) if (p.dest) H.screenSource.connect(p.loiMan);
    H.screenSource.connect(H.recBus);
    toast('Đang chia sẻ màn hình kèm âm thanh.');
  } else {
    toast('⚠ Không có âm thanh! Hãy dừng và chia sẻ lại, nhớ bật “Chia sẻ âm thanh”.', 7000);
  }
  pushVideo(); updateHostButtons();
}

function stopShare() {
  if (!H.screenStream) return;
  H.screenStream.getTracks().forEach(t => t.stop());
  H.screenStream = null;
  if (H.screenSource) { try { H.screenSource.disconnect(); } catch (e) {} H.screenSource = null; }
  pushVideo(); updateHostButtons();
}

/* ---------- Quản lý học viên ---------- */
// Trùng tên với người đã trong phòng → thêm số (2), (3)… để chủ phòng phân biệt
function uniqueName(name, id) {
  const taken = new Set([state.name, ...[...H.participants.values()].filter(q => q.id !== id && q.named).map(q => q.name)]);
  if (!taken.has(name)) return name;
  for (let i = 2; ; i++) { const n = name.slice(0, 25) + ' (' + i + ')'; if (!taken.has(n)) return n; }
}
function getP(id) {
  let p = H.participants.get(id);
  if (!p) {
    p = { id, name: 'Học viên', conn: null, call: null, stream: null, source: null, dest: null,
          mic: false, cam: false, remoteCamOk: false, tile: null, joinedToast: false };
    H.participants.set(id, p);
  }
  return p;
}

function hostOnConn(conn) {
  const p = getP(conn.peer);
  const askedName = cleanName(conn.metadata && conn.metadata.name);
  p.conn = conn;
  if (!validName(askedName)) {           // không có tên hợp lệ → không cho vào phòng
    conn.on('open', () => { sendTo(p, { type: 'nameRequired' }); setTimeout(() => removeP(p.id), 300); });
    return;
  }
  p.name = uniqueName(askedName, p.id);
  p.named = true;
  conn.on('open', () => {
    sendTo(p, { type: 'welcome', hostName: state.name, sharing: !!H.screenStream, startedAt: H.startedAt, recording: !!REC.recorder,
                chatLocked: H.chatLocked, history: H.chat.slice(-50) });
    if (!p.joinedToast) { toast(p.name + ' đã vào phòng'); p.joinedToast = true; hostSystem(p.name + ' đã vào phòng'); }
    const cuaToi = anhCuaToi();                                     // người mới vào: gửi ảnh của chủ phòng và các bạn đang có mặt
    if (cuaToi) guiAnh(m => sendTo(p, m), '', cuaToi);
    for (const q of H.participants.values()) if (q !== p && q.anh) guiAnh(m => sendTo(p, m), q.id, q.anh);
    renderTile(p); broadcastRoster(); KT.hostNguoiMoi(p);
  });
  conn.on('data', d => {
    if (!d || typeof d !== 'object') return;
    if (d.type === 'status') {
      p.mic = !!d.mic; p.cam = !!d.cam; p.coMic = d.coMic !== false;
      if (p.mic && p.choMic) { p.choMic = 0; toast('Đã bật mic ' + p.name); }
      renderTile(p); broadcastRoster(); KT.hostCam(p);
    }
    else if (d.type === 'tab') hostRoiTab(p, d);
    else if (d.type === 'kt') KT.hostNhan(p, d);
    else if (d.type === 'avatar') {                                 // mỗi người chỉ gửi ảnh một lần lúc vào phòng
      const anh = p.anh || !p.named ? null : gopAnh(p.manh ||= new Map(), '', d); if (!anh) return;
      p.anh = anh; renderTile(p); renderPeople(); guiAnh(broadcast, p.id, anh);
    }
    else if (d.type === 'chat') hostReceiveChat(p, d.text);
    else if (d.type === 'bye') removeP(p.id);
  });
  conn.on('close', () => removeP(p.id));
  conn.on('error', () => {});
}

function hostOnCall(call) {
  const p = getP(call.peer);
  if (!p.named) {                       // cuộc gọi tới trước kênh dữ liệu: lấy tên từ cuộc gọi
    const n = cleanName(call.metadata && call.metadata.name);
    if (validName(n)) { p.name = uniqueName(n, p.id); p.named = true; }
  }
  if (p.call && p.call !== call) { const old = p.call; p.call = null; try { old.close(); } catch (e) {} }
  p.call = call;

  // Bộ trộn âm thanh riêng cho học viên này
  // p.dest = điểm gom tiếng → bộ giới hạn (chống rè khi nhiều tiếng chồng nhau) → luồng gửi đi
  if (!p.dest) {
    p.dest = H.audioCtx.createGain();
    const limiter = H.audioCtx.createDynamicsCompressor();
    limiter.threshold.value = -6; limiter.knee.value = 4; limiter.ratio.value = 12;
    limiter.attack.value = 0.003; limiter.release.value = 0.2;
    p.out = H.audioCtx.createMediaStreamDestination();
    p.dest.connect(limiter); limiter.connect(p.out);
    p.loiMic = H.audioCtx.createGain(); p.loiMic.connect(p.dest);      // mic của chủ phòng và âm thanh màn hình có núm riêng cho từng em
    p.loiMan = H.audioCtx.createGain(); p.loiMan.connect(p.dest);
    if (H.micSource) H.micSource.connect(p.loiMic);
    if (H.screenSource) H.screenSource.connect(p.loiMan);
    for (const q of H.participants.values()) if (q !== p && q.source) q.source.connect(p.dest);
  }
  call.answer(new MediaStream([currentVideoTrack(), p.out.stream.getAudioTracks()[0]]));

  call.on('stream', s => {
    if (p.stream === s && (p.source || !s.getAudioTracks().length)) return;
    attachParticipantStream(p, s);
  });
  call.on('close', () => { if (p.call === call) removeP(p.id); });
  call.on('error', () => {});
  const pc = call.peerConnection;
  if (pc) pc.addEventListener('connectionstatechange', () => {
    if ((pc.connectionState === 'failed' || pc.connectionState === 'closed') && p.call === call) removeP(p.id);
    if (pc.connectionState === 'connected') tuneAllSenders();
  });
}

/* ---------- Độ nét camera tự chỉnh theo mạng ----------
   Mỗi đường kết nối tự đo 3 giây một lần: mất gói, băng thông còn trống, máy có kịp nén hình không.
   Yếu thì hạ mức ngay, ổn định một lúc thì thử lên một mức. Vừa lên đã phải xuống thì lần sau chờ lâu hơn.
   Chủ phòng đo riêng cho từng học viên, nên một em mạng yếu không làm các em khác bị mờ theo. */
const MUC_HINH = [{ h: 180, f: 12, b: 15e4 }, { h: 270, f: 15, b: 3e5 }, { h: 360, f: 20, b: 6e5 }, { h: 540, f: 25, b: 12e5 }, { h: 720, f: 30, b: 25e5 }];
function hinhMoi() { return { muc: 2, tot: 0, kem: 0, doi: 2, lan: 0, vuaLen: false, ban: false }; }
// Chọn mức tiếp theo từ số đo. do: { mat: tỉ lệ mất gói, trong: băng thông ước lượng (bit/giây, 0 = không biết), cpu, mang: trình duyệt báo bị nghẽn }
function mucTiep(m, tran, so) {
  m.lan++;
  if (m.muc > tran) { m.muc = tran; m.tot = 0; }
  const can = MUC_HINH[m.muc].b, thieu = so.trong ? so.trong < can * .7 : so.mang;
  if (so.mat > .08 || so.cpu || thieu) {
    m.tot = 0;
    if (m.lan <= 2 || ++m.kem < 2) return m.muc;                    // mới nối: số đo chưa chuẩn; chỉ yếu một nhịp thì chưa hạ
    m.kem = 0;
    if (m.vuaLen) { m.doi = Math.min(20, m.doi * 2); m.vuaLen = false; }
    const san = so.cpu && !thieu && so.mat <= .08 ? 1 : 0;
    let x = Math.max(san, m.muc - 1);
    while (thieu && so.trong && x > san && so.trong < MUC_HINH[x].b * .7) x--;
    return (m.muc = Math.min(m.muc, x));
  }
  m.kem = 0;
  if (++m.tot >= m.doi) {
    if (m.vuaLen && m.tot >= 10) { m.vuaLen = false; m.doi = 2; }
    if (m.muc < tran && (!so.trong || so.trong >= can * 1.1)) { m.muc++; m.tot = 0; m.vuaLen = true; }
  }
  return m.muc;
}
async function doMang(s) {
  const so = { mat: 0, trong: 0, cpu: false, mang: false };
  for (const r of (await s.getStats()).values()) {
    if (r.type === 'outbound-rtp') { so.cpu = r.qualityLimitationReason === 'cpu'; so.mang = r.qualityLimitationReason === 'bandwidth'; }
    else if (r.type === 'remote-inbound-rtp') so.mat = Math.max(so.mat, r.fractionLost || 0);
    else if (r.type === 'candidate-pair' && r.availableOutgoingBitrate) so.trong = r.availableOutgoingBitrate;
  }
  return so;
}
// Áp mức hình vào một đường gửi. muc = null: đang chia sẻ màn hình, giữ nguyên cỡ để chữ rõ
function datHinh(s, muc, bps) {
  const prm = s.getParameters(), e = prm.encodings && prm.encodings[0];
  if (!e) return;                                                   // chưa kết nối xong
  const t = s.track.getSettings(), M = MUC_HINH[muc], canh = Math.min(t.width || 0, t.height || 0) || Math.min(FX.W, FX.H);
  const moi = { maxBitrate: Math.round(M ? Math.min(M.b, bps) : bps), scaleResolutionDownBy: M ? Math.max(1, canh / M.h) : 1, maxFramerate: M ? M.f : 30 };
  if (Object.keys(moi).every(k => e[k] === moi[k])) return;
  Object.assign(e, moi); s.setParameters(prm).catch(() => {});
}
async function chinhHinh(pc, m, tran, bps) {
  const s = videoSenderOf(pc);
  if (!s || m.ban || pc.connectionState !== 'connected') return;
  m.ban = true;
  try { const so = await doMang(s); if (s.track) datHinh(s, mucTiep(m, tran, so), bps); }
  catch (e) { console.warn('Chưa đo được mạng:', e); } finally { m.ban = false; }
}
// Phần băng thông tải lên của chủ phòng dành cho mỗi học viên, và mức hình cao nhất tương ứng
const UPLOAD_BUDGET = 12e6;   // ~12 Mbps tổng cho hình
function phanMoiNguoi() {
  const bps = Math.max(4e5, UPLOAD_BUDGET / Math.max(1, H.participants.size));
  return { bps, tran: bps >= 25e5 ? 4 : bps >= 1e6 ? 3 : 2 };
}
function nhipHinhChu() {
  const { bps, tran } = phanMoiNguoi();
  if (!H.screenStream && H.camOn && H.camTrack) for (const p of H.participants.values()) if (p.call) chinhHinh(p.call.peerConnection, p.hinh ||= hinhMoi(), tran, bps);
}
// Lớp ít người thì các em được gửi hình nét hơn; lớp đông mỗi ô nhỏ nên giữ vừa phải để máy giáo viên nhận kịp
function baoTranHinh() {
  const n = H.participants.size, muc = n <= 4 ? 4 : n <= 9 ? 3 : 2;
  for (const p of H.participants.values()) if (p.tranHinh !== muc && p.conn && p.conn.open) { p.tranHinh = muc; sendTo(p, { type: 'hinh', muc }); }
}
// Học viên: khi mạng cho phép thì mở camera nét hơn, xuống lại thì trả về cỡ nhỏ cho nhẹ máy. Lúc làm bài kiểm tra giữ mức vừa
async function nhipHinhHS() {
  if (!S.call || S.ended || !camIsOk()) return;
  const m = S.hinh ||= hinhMoi();
  await chinhHinh(S.call.peerConnection, m, KT.moDe() || KT.dangLam() ? Math.min(2, S.tranHinh) : S.tranHinh, 25e5);
  const can = Math.max(2, m.muc), t = S.camTrack;
  if (can === S.capMuc || !t || t.readyState !== 'live') return;
  S.capMuc = can;
  await t.applyConstraints(camTheoMuc(can)).catch(e => console.warn('Camera không đổi được độ nét:', e));
}
function tuneAllSenders() {
  const { bps, tran } = phanMoiNguoi();
  for (const p of H.participants.values()) {
    const pc = p.call && p.call.peerConnection;
    if (!pc) continue;
    for (const s of pc.getSenders()) {
      if (!s.track) continue;
      if (s.track.kind === 'video') { datHinh(s, H.screenStream ? null : Math.min(tran, (p.hinh ||= hinhMoi()).muc), Math.min(25e5, bps)); continue; }
      const prm = s.getParameters();
      if (!prm.encodings || !prm.encodings.length) continue;   // chưa kết nối xong
      // âm thanh 128 kbps để nhạc/video nghe rõ (mặc định chỉ ~32 kbps)
      prm.encodings[0].maxBitrate = 128000;
      s.setParameters(prm).catch(() => {});
    }
  }
  baoTranHinh();
}

function attachParticipantStream(p, s) {
  p.stream = s;
  if (p.source) { try { p.source.disconnect(); } catch (e) {} p.source = null; }
  if (s.getAudioTracks().length) {
    p.source = H.audioCtx.createMediaStreamSource(s);
    p.analyser = H.audioCtx.createAnalyser(); p.analyser.fftSize = 2048;
    p.source.connect(p.analyser);
    for (const q of H.participants.values()) if (q !== p && q.dest) p.source.connect(q.dest);
    p.source.connect(H.recBus);
  }
  const vt = s.getVideoTracks()[0];
  if (vt) {
    p.remoteCamOk = !vt.muted;
    vt.onmute = () => { p.remoteCamOk = false; renderTile(p); };
    vt.onunmute = () => { p.remoteCamOk = true; renderTile(p); };
  }
  renderTile(p);
}

function removeP(id) {
  const p = H.participants.get(id);
  if (!p) return;
  KT.hostRoi(p);
  H.participants.delete(id);
  if (p.source) { try { p.source.disconnect(); } catch (e) {} }
  if (p.dest) {
    for (const q of H.participants.values()) if (q.source) { try { q.source.disconnect(p.dest); } catch (e) {} }
    if (H.micSource) { try { H.micSource.disconnect(p.loiMic); } catch (e) {} }
    if (H.screenSource) { try { H.screenSource.disconnect(p.loiMan); } catch (e) {} }
  }
  try { p.call && p.call.close(); } catch (e) {}
  try { p.conn && p.conn.close(); } catch (e) {}
  if (p.tile) p.tile.remove();
  if (p.joinedToast) { toast(p.name + ' đã rời phòng'); hostSystem(p.name + ' đã rời phòng'); }
  updateCount(); broadcastRoster(); tuneAllSenders();
}

function renderTile(p) {
  if (!H.participants.has(p.id)) return;
  if (!p.tile) {
    const el = document.createElement('div');
    el.className = 'tile';
    el.innerHTML = `
      <video autoplay playsinline></video>
      <div class="avatar"><i></i></div>
      <div class="tile-warn">${icon('alert')}<span class="wtext"></span></div>
      <span class="tile-tab hidden">Đang rời tab</span>
      <div class="tile-info"><span class="tmicw"></span><span class="tname"></span></div>
      <div class="tile-actions">
        <button data-a="mute" ></button>
        <button data-a="kick" title="Mời ra khỏi phòng">${icon('leave')}Mời ra</button>
      </div>`;
    el.querySelector('[data-a=mute]').onclick = () => doiMic(p);
    el.querySelector('[data-a=kick]').onclick = () => kickOne(p);
    $('tiles').appendChild(el);
    p.tile = el;
  }
  const v = p.tile.querySelector('video');
  if (p.stream && v.srcObject !== p.stream) { v.srcObject = p.stream; v.play().catch(() => {}); }
  p.tile.querySelector('.tname').textContent = p.name;
  const av = p.tile.querySelector('.avatar i');
  veAvatar(av, p.name, p.anh);
  p.tile.querySelector('.tmicw').innerHTML = micBadge(p.mic);
  const mb = p.tile.querySelector('[data-a=mute]');
  mb.classList.toggle('live', !!p.mic);            // đang bật mic → nút tắt mic luôn hiện sẵn
  mb.innerHTML = nutMic(p); mb.title = (p.mic ? 'Tắt mic ' : 'Bật mic ') + p.name; mb.disabled = !p.mic && !p.coMic;
  // Trong giờ học tắt camera là bình thường: hiện ảnh đại diện. Chỉ báo đỏ khi em đó đang kiểm tra
  const tat = !!p.stream && (!p.cam || !p.remoteCamOk), warn = tat && KT.canCam(p) ? 'Camera đã tắt' : '';
  p.tile.querySelector('.wtext').textContent = warn;
  p.tile.classList.toggle('bad', !!warn);
  p.tile.classList.toggle('nocam', !p.stream || (tat && !warn));     // đang kết nối hoặc tắt camera → hiện ảnh đại diện
  p.tile.querySelector('.tile-tab').classList.toggle('hidden', !p.roiTab?.dang);
  KT.veO(p);
  updateCount();
  renderPeople();
}

/* ---------- Chủ phòng: tắt mic / mời ra từng người ---------- */
const nutMic = p => p.mic ? icon('micOff') + 'Tắt mic' : p.coMic === false ? icon('micOff') + 'Không có mic' : icon('mic') + 'Bật mic';
function doiMic(p) {
  if (!p.mic) {                                    // nhờ máy em đó bật mic; em đó thấy thông báo và tự tắt lại được
    sendTo(p, { type: 'unmute' }); const luot = p.choMic = Date.now();
    setTimeout(() => { if (p.choMic === luot && H.participants.has(p.id)) { p.choMic = 0; toast('Chưa bật được mic của ' + p.name + '.'); } }, 3000);
    return;
  }
  sendTo(p, { type: 'mute' });
  p.mic = false; renderTile(p); broadcastRoster();   // cập nhật ngay, học viên sẽ xác nhận lại
  toast('Đã tắt mic ' + p.name);
}
function kickOne(p) {
  if (!confirm('Mời ' + p.name + ' ra khỏi phòng?')) return;
  sendTo(p, { type: 'kick' });
  setTimeout(() => removeP(p.id), 300);
}

/* ---------- Học sinh rời tab trong giờ học: chỉ máy chủ phòng biết, không đưa vào chat hay danh sách gửi cho lớp ---------- */
const phutGiay = n => n < 60 ? `${n} giây` : `${Math.floor(n / 60)} phút ${n % 60} giây`;
function hostRoiTab(p, d) {
  const t = p.roiTab ||= { dang: false, lan: 0, tong: 0 };
  if (d.di) { if (t.dang) return; t.dang = true; t.lan++; toast(p.name + ' vừa rời tab', 5000); keu('canh'); }
  else {
    if (!t.dang) return;
    const n = Math.max(1, Math.min(86400, Math.round(Number(d.n)) || 1)); t.dang = false; t.tong += n;
    toast(p.name + ' đã quay lại sau ' + phutGiay(n), 5000);
  }
  renderTile(p);
}

/* ---------- Tab "Người tham gia" ---------- */
H.sideTab = 'chat';
function setSideTab(tab) {
  H.sideTab = tab;
  $('tabChat').classList.toggle('sel', tab === 'chat');
  $('tabPeople').classList.toggle('sel', tab === 'people');
  $('tabKt').classList.toggle('sel', tab === 'kt');
  $('ktPane').classList.toggle('hidden', tab !== 'kt');
  $('hChatPane').classList.toggle('hidden', tab !== 'chat');
  $('peoplePane').classList.toggle('hidden', tab !== 'people');
  if (tab === 'chat') { H.unread = 0; updateChatToggle(); const log = $('hChatLog'); log.scrollTop = log.scrollHeight; }
  else renderPeople();
}
$('tabChat').onclick = () => setSideTab('chat');
$('tabPeople').onclick = () => setSideTab('people');
$('peopleMuteAll').onclick = () => $('hMuteAll').click();
function renderPeople() {
  if (state.role !== 'host') return;
  const list = [...H.participants.values()];
  $('peopleCount').textContent = list.length;
  if (H.sideTab !== 'people' || chatPanelHidden()) return;
  const ul = $('peopleList');
  ul.innerHTML = '';
  $('peopleEmpty').classList.toggle('hidden', list.length > 0);
  for (const p of list) {
    const li = document.createElement('li');
    li.className = 'person';
    li.dataset.id = p.id;
    const av = document.createElement('span'); av.className = 'av';
    veAvatar(av, p.name, p.anh);
    const info = document.createElement('div'); info.className = 'pinfo';
    const nm = document.createElement('b'); nm.textContent = p.name;
    const camBad = !!p.stream && (!p.cam || !p.remoteCamOk);
    const st = document.createElement('small');
    st.textContent = (p.mic ? 'Đang bật mic' : 'Mic tắt') + ' · ' + (!p.stream ? 'Đang kết nối' : camBad ? 'Camera tắt' : 'Camera bật');
    if (camBad && KT.canCam(p)) st.classList.add('warn');
    info.append(nm, st);
    if (p.roiTab) info.append(Object.assign(document.createElement('small'), { className: 'warn', textContent: p.roiTab.dang ? 'Đang rời tab' : `Rời tab ${p.roiTab.lan} lần, tổng ${phutGiay(p.roiTab.tong)}` }));
    const mute = document.createElement('button');
    mute.className = 'btn sm pmute' + (p.mic ? ' off' : '');
    mute.innerHTML = nutMic(p); mute.disabled = !p.mic && !p.coMic;
    mute.title = (p.mic ? 'Tắt mic ' : 'Bật mic ') + p.name;
    mute.onclick = () => doiMic(p);
    const kick = document.createElement('button');
    kick.className = 'btn sm pkick'; kick.title = 'Mời ' + p.name + ' ra khỏi phòng';
    kick.innerHTML = icon('leave');
    kick.onclick = () => kickOne(p);
    li.append(av, info, mute, kick);
    ul.appendChild(li);
  }
}

function updateCount() {
  const n = H.participants.size;
  $('hostCount').textContent = n;
  layoutTiles();
}
function sendTo(p, m) { try { if (p.conn && p.conn.open) p.conn.send(m); } catch (e) {} }
function broadcast(m) { for (const p of H.participants.values()) sendTo(p, m); }
function broadcastRoster() {
  renderPeople();
  broadcast({
    type: 'roster',
    host: { name: state.name, mic: !!(H.micTrack && H.micTrack.enabled) },
    list: [...H.participants.values()].filter(p => p.conn && p.conn.open)
      .map(p => ({ id: p.id, name: p.name, mic: p.mic, cam: p.cam })),
  });
}

/* =========================================================
   GHI HÌNH (chỉ chủ phòng)
   - Hình: vẽ lên 1 canvas → đang share: màn hình share + camera chủ phòng ở góc;
     chưa share: lưới camera của cả lớp. Nhờ vậy đổi qua lại share/camera
     không làm đứt video.
   - Tiếng: toàn bộ âm thanh lớp học (mic mọi người + âm thanh màn hình share).
   - Lưu: Chrome/Edge cho chọn nơi lưu và ghi thẳng xuống ổ đĩa trong lúc học
     (không tốn RAM dù học lâu); trình duyệt khác thì tải file về khi dừng.
   ========================================================= */
const REC = { recorder: null, canvas: null, ctx: null, dest: null, worker: null, chunks: [], writable: null,
  writeQueue: null, handle: null, fileName: '', startedAt: 0, timer: null, stopping: null, lastBlob: null };
const REC_W = 1600, REC_H = 900, REC_FPS = 30;

function pickRecMime() {
  const list = ['video/webm;codecs=vp8,opus', 'video/webm;codecs=vp9,opus', 'video/webm', 'video/mp4'];
  return list.find(m => window.MediaRecorder && MediaRecorder.isTypeSupported(m)) || '';
}

/* ---------- Hộp thoại hỏi nơi lưu trước khi ghi ---------- */
function recExt() { return pickRecMime().includes('mp4') ? 'mp4' : 'webm'; }
function defaultRecName() {
  const d = new Date(), pad = n => String(n).padStart(2, '0');
  return `buoi-hoc-${state.code}-${d.getFullYear()}${pad(d.getMonth() + 1)}${pad(d.getDate())}-${pad(d.getHours())}${pad(d.getMinutes())}.${recExt()}`;
}
function openRecDialog() {
  if (!window.MediaRecorder || !HTMLCanvasElement.prototype.captureStream) {
    toast('Trình duyệt này không hỗ trợ ghi hình. Hãy dùng Chrome hoặc Edge.'); return;
  }
  REC.handle = null;
  REC.fileName = defaultRecName();
  const canPick = !!window.showSaveFilePicker;
  $('recPick').classList.toggle('hidden', !canPick);
  $('recPath').textContent = canPick ? 'Chưa chọn nơi lưu' : REC.fileName;
  $('recPath').classList.toggle('empty', canPick);
  $('recNote').textContent = canPick
    ? 'Bấm “Chọn nơi lưu…” để chọn thư mục và đặt tên file. Video được ghi thẳng vào file đó trong suốt buổi học, không tốn bộ nhớ dù học lâu.'
    : 'Trình duyệt này không cho chọn thư mục trước. Khi bấm dừng ghi, video sẽ được tải về thư mục Tải xuống (hoặc trình duyệt hỏi nơi lưu nếu bạn đã bật “Hỏi nơi lưu tệp”). Nên dùng Chrome hoặc Edge để chọn nơi lưu.';
  $('recStart').disabled = canPick;             // Chrome/Edge: phải chọn nơi lưu trước
  $('recDialog').classList.remove('hidden');
}
function closeRecDialog() { $('recDialog').classList.add('hidden'); }
$('recPick').onclick = async () => {
  try {
    const ext = recExt();
    const handle = await window.showSaveFilePicker({ suggestedName: REC.fileName,
      types: [{ description: 'Video buổi học', accept: { [ext === 'mp4' ? 'video/mp4' : 'video/webm']: ['.' + ext] } }] });
    REC.handle = handle;
    REC.fileName = handle.name;
    $('recPath').textContent = '📁 ' + handle.name;
    $('recPath').classList.remove('empty');
    $('recStart').disabled = false;
  } catch (e) {
    if (e.name !== 'AbortError') toast('Không chọn được nơi lưu: ' + e.message);
  }
};
$('recCancel').onclick = closeRecDialog;
$('recDialog').addEventListener('click', e => { if (e.target === $('recDialog')) closeRecDialog(); });
$('recStart').onclick = () => { closeRecDialog(); startRecording(); };

async function startRecording() {
  const mime = pickRecMime();
  REC.writable = null;
  if (REC.handle) {
    try { REC.writable = await REC.handle.createWritable(); }
    catch (e) { toast('Không mở được file đã chọn (' + e.message + '). Video sẽ được tải về khi dừng.', 6000); }
  }

  REC.canvas = document.createElement('canvas');
  REC.canvas.width = REC_W; REC.canvas.height = REC_H;
  REC.ctx = REC.canvas.getContext('2d');
  drawRecFrame();
  REC.dest = H.audioCtx.createMediaStreamDestination();
  H.recBus.connect(REC.dest);
  const stream = new MediaStream([REC.canvas.captureStream(REC_FPS).getVideoTracks()[0], REC.dest.stream.getAudioTracks()[0]]);
  try {
    REC.recorder = new MediaRecorder(stream, { mimeType: mime || undefined, videoBitsPerSecond: 3500000, audioBitsPerSecond: 128000 });
  } catch (e) {
    toast('Không bắt đầu ghi được: ' + e.message); cleanupRec(); return;
  }
  REC.chunks = []; REC.writeQueue = Promise.resolve();
  REC.recorder.ondataavailable = e => {
    if (!e.data || !e.data.size) return;
    if (REC.writable) {
      const w = REC.writable, chunk = e.data;
      REC.writeQueue = REC.writeQueue.then(() => w.write(chunk)).catch(err => {
        toast('Lỗi ghi file: ' + err.message); });
    } else REC.chunks.push(e.data);
  };
  REC.stopping = new Promise(res => { REC.recorder.onstop = () => finishRecording().finally(res); });
  REC.recorder.start(1000);                     // cứ 1 giây đẩy 1 đoạn ra file

  // Vẽ khung hình bằng Worker: không bị trình duyệt làm chậm khi bạn chuyển sang tab khác để share
  REC.worker = new Worker(URL.createObjectURL(new Blob(
    ['let t;onmessage=e=>{clearInterval(t);if(e.data>0)t=setInterval(()=>postMessage(0),e.data)}'], { type: 'text/javascript' })));
  REC.worker.onmessage = drawRecFrame;
  REC.worker.postMessage(Math.round(1000 / REC_FPS));

  REC.startedAt = Date.now();
  $('hostRec').classList.remove('hidden');
  REC.timer = startTimer('hostRecTime', REC.startedAt);
  updateRecButton();
  broadcast({ type: 'recording', on: true });
  hostSystem('Chủ phòng đã bắt đầu ghi hình buổi học');
  toast(REC.writable ? 'Đang ghi hình – video được lưu thẳng vào: ' + REC.fileName : 'Đang ghi hình – video sẽ được tải về khi bạn bấm dừng.');
}

function stopRecording() {
  if (!REC.recorder) return Promise.resolve();
  if (REC.recorder.state !== 'inactive') REC.recorder.stop();
  return REC.stopping;
}

async function finishRecording() {
  const writable = REC.writable, chunks = REC.chunks, type = (REC.recorder && REC.recorder.mimeType) || 'video/webm';
  const name = REC.fileName;
  cleanupRec();
  try {
    if (writable) {
      await REC.writeQueue;
      await writable.close();
      toast('✅ Đã lưu video: ' + name, 6000);
    } else {
      const blob = new Blob(chunks, { type });
      REC.lastBlob = blob;
      const a = document.createElement('a');
      a.href = URL.createObjectURL(blob); a.download = name;
      document.body.appendChild(a); a.click(); a.remove();
      setTimeout(() => URL.revokeObjectURL(a.href), 120000);
      toast('✅ Đã tải video về máy: ' + name, 6000);
    }
  } catch (e) { toast('Lỗi khi lưu video: ' + e.message, 6000); }
  if (state.role === 'host') { broadcast({ type: 'recording', on: false }); hostSystem('Chủ phòng đã dừng ghi hình'); }
}

function cleanupRec() {
  if (REC.worker) { REC.worker.postMessage(0); REC.worker.terminate(); REC.worker = null; }
  if (REC.dest) { try { H.recBus.disconnect(REC.dest); } catch (e) {} REC.dest = null; }
  if (REC.recorder) REC.recorder.stream.getTracks().forEach(t => t.stop());
  REC.recorder = null; REC.writable = null; REC.chunks = [];
  clearInterval(REC.timer);
  $('hostRec').classList.add('hidden');
  updateRecButton();
}

function updateRecButton() {
  const on = !!REC.recorder;
  setCtl($('hRec'), 'rec', on ? 'Dừng ghi' : 'Ghi hình', '');
  $('hRec').classList.toggle('rec', on);
}

// Vẽ ảnh vừa khung (contain = thấy đủ, cover = lấp đầy)
function drawFit(c, v, x, y, w, h, mode) {
  const vw = v && (v.videoWidth || v.width), vh = v && (v.videoHeight || v.height);
  if (!vw || !vh) return false;
  const sc = mode === 'contain' ? Math.min(w / vw, h / vh) : Math.max(w / vw, h / vh);
  const dw = vw * sc, dh = vh * sc;
  c.save();
  c.beginPath(); c.roundRect ? c.roundRect(x, y, w, h, mode === 'cover' ? 14 : 0) : c.rect(x, y, w, h); c.clip();
  c.drawImage(v, x + (w - dw) / 2, y + (h - dh) / 2, dw, dh);
  c.restore();
  return true;
}
function drawNameTag(c, text, x, y) {
  c.font = '600 20px "Be Vietnam Pro", system-ui, sans-serif';
  const w = c.measureText(text).width + 24;
  c.fillStyle = 'rgba(10,14,22,.72)';
  c.beginPath(); c.roundRect ? c.roundRect(x, y - 32, w, 32, 16) : c.rect(x, y - 32, w, 32); c.fill();
  c.fillStyle = '#fff'; c.textBaseline = 'middle'; c.textAlign = 'left';
  c.fillText(text, x + 12, y - 16);
}
function drawAvatarTile(c, name, x, y, w, h, anh) {
  c.fillStyle = '#121826';
  c.beginPath(); c.roundRect ? c.roundRect(x, y, w, h, 14) : c.rect(x, y, w, h); c.fill();
  const r = Math.min(w, h) * 0.18;
  if (veAnhTron(c, anh, x + w / 2, y + h / 2, r)) return;
  let hue = 0; for (const ch of String(name)) hue = (hue * 31 + ch.charCodeAt(0)) % 360;
  c.fillStyle = `hsl(${hue} 60% 50%)`;
  c.beginPath(); c.arc(x + w / 2, y + h / 2, r, 0, Math.PI * 2); c.fill();
  c.fillStyle = '#fff'; c.textAlign = 'center'; c.textBaseline = 'middle';
  c.font = `700 ${Math.round(r * 0.8)}px "Be Vietnam Pro", system-ui, sans-serif`;
  c.fillText(initials(name), x + w / 2, y + h / 2);
}

function drawRecFrame() {
  const c = REC.ctx; if (!c) return;
  c.fillStyle = '#0a0e16'; c.fillRect(0, 0, REC_W, REC_H);
  const selfVideo = FX.canvas;                       // hình thật đang gửi đi, chữ và nền không bị ngược
  const selfOn = H.camOn && !!H.camTrack;
  if (H.screenStream) {
    // Màn hình share chiếm toàn khung + camera chủ phòng ở góc phải dưới
    drawFit(c, $('hostPreview'), 0, 0, REC_W, REC_H, 'contain');
    if (selfOn) {
      const pw = Math.round(REC_W * 0.17), ph = Math.round(pw * 9 / 16), px = REC_W - pw - 24, py = REC_H - ph - 24;
      c.fillStyle = 'rgba(0,0,0,.5)'; c.fillRect(px - 2, py - 2, pw + 4, ph + 4);
      drawFit(c, selfVideo, px, py, pw, ph, 'cover');
    }
    return;
  }
  // Chưa share: lưới camera cả lớp
  const items = [{ name: state.name + ' (chủ phòng)', video: selfVideo, on: selfOn, anh: anhCuaToi() }];
  for (const p of H.participants.values()) {
    items.push({ name: p.name, video: p.tile && p.tile.querySelector('video'), on: !!p.stream && p.cam && p.remoteCamOk, anh: p.anh });
  }
  const n = items.length, gap = 12, pad = 16, W = REC_W - pad * 2, Hh = REC_H - pad * 2;
  let best = { w: 0, cols: 1, rows: 1 };
  for (let cols = 1; cols <= n; cols++) {
    const rows = Math.ceil(n / cols);
    const w = Math.min((W - gap * (cols - 1)) / cols, ((Hh - gap * (rows - 1)) / rows) * 16 / 9);
    if (w > best.w) best = { w, cols, rows };
  }
  const tw = Math.floor(best.w), th = Math.floor(tw * 9 / 16);
  const totalH = best.rows * th + (best.rows - 1) * gap;
  items.forEach((it, i) => {
    const row = Math.floor(i / best.cols);
    const inRow = Math.min(best.cols, n - row * best.cols);
    const rowW = inRow * tw + (inRow - 1) * gap;
    const x = (REC_W - rowW) / 2 + (i % best.cols) * (tw + gap);
    const y = (REC_H - totalH) / 2 + row * (th + gap);
    if (!(it.on && drawFit(c, it.video, x, y, tw, th, 'cover'))) drawAvatarTile(c, it.name, x, y, tw, th, it.anh);
    drawNameTag(c, it.name, x + 12, y + th - 12);
  });
}

/* ---------- Học viên: báo đang ghi hình ---------- */
function setStudentRec(on) { $('stuRec').classList.toggle('hidden', !on); }

/* =========================================================
   CHAT
   Mọi tin nhắn đi qua chủ phòng: học viên gửi → chủ phòng kiểm tra
   (khóa chat, chống spam, lấy đúng tên) → phát lại cho cả phòng.
   ========================================================= */
const CHAT_MAX_LEN = 500;
const CHAT_MIN_GAP_MS = 700;      // chống spam: mỗi học viên tối đa ~1 tin / 0,7 giây
H.chat = []; H.chatSeq = 0; H.chatLocked = false;

function fmtTime(ts) {
  const d = new Date(ts);
  return String(d.getHours()).padStart(2, '0') + ':' + String(d.getMinutes()).padStart(2, '0');
}
// Hiển thị 1 tin nhắn (luôn dùng textContent → không chèn được mã độc)
function renderChatMsg(logId, m, selfId) {
  if (!m || typeof m.text !== 'string') return;
  const log = $(logId);
  const nearBottom = log.scrollHeight - log.scrollTop - log.clientHeight < 60;
  const mine = !!m.pid && m.pid === selfId;
  const el = document.createElement('div');
  el.className = 'cmsg' + (m.role === 'system' ? ' system' : m.role === 'host' ? ' host' : '') + (mine ? ' me' : '');
  if (m.role === 'system') {
    el.textContent = m.text;
  } else {
    const meta = document.createElement('div');
    meta.className = 'meta';
    meta.textContent = (m.role === 'host' ? '👑 ' : '') + (mine ? 'Bạn' : String(m.from || '')) + ' · ' + fmtTime(m.ts);
    const body = document.createElement('div');
    body.textContent = m.text;
    el.append(meta, body);
  }
  log.appendChild(el);
  while (log.children.length > 300) log.firstChild.remove();
  if (nearBottom || mine) log.scrollTop = log.scrollHeight;
}

/* ---------- phía chủ phòng ---------- */
function hostPostChat(m) {
  m.id = ++H.chatSeq; m.ts = Date.now();
  H.chat.push(m);
  if (H.chat.length > 100) H.chat.shift();
  renderChatMsg('hChatLog', m, 'host');
  if ((chatPanelHidden() || H.sideTab !== 'chat') && m.role === 'student') { H.unread++; updateChatToggle(); }
  broadcast({ type: 'chat', msg: m });
}
function hostSystem(text) { hostPostChat({ role: 'system', text }); }
function hostReceiveChat(p, text) {
  text = String(text || '').trim().slice(0, CHAT_MAX_LEN);
  if (!text) return;
  if (H.chatLocked) return sendTo(p, { type: 'chatNotice', text: 'Chủ phòng đang khóa chat.' });
  const now = Date.now();
  if (now - (p.lastChat || 0) < CHAT_MIN_GAP_MS) return sendTo(p, { type: 'chatNotice', text: 'Bạn gửi hơi nhanh, chờ một chút nhé.' });
  p.lastChat = now;
  if (KT.dangChay()) return sendTo(p, { type: 'chatNotice', text: 'Đang kiểm tra, chỉ giáo viên nhắn được.' });
  hostPostChat({ role: 'student', from: p.name, pid: p.id, text }); keu('chat');
}
function updateChatLockBtn() {
  $('hChatLock').innerHTML = icon(H.chatLocked ? 'lock' : 'unlock') + (H.chatLocked ? 'Đã khóa chat' : 'Khóa chat');
  $('hChatLock').classList.toggle('off', H.chatLocked);
}
$('hChatForm').onsubmit = e => {
  e.preventDefault();
  const t = $('hChatInput').value.trim().slice(0, CHAT_MAX_LEN);
  if (!t || state.role !== 'host') return;
  $('hChatInput').value = '';
  hostPostChat({ role: 'host', from: state.name, pid: 'host', text: t });
};
$('hChatLock').onclick = () => {
  H.chatLocked = !H.chatLocked;
  updateChatLockBtn();
  broadcast({ type: 'chatLock', on: H.chatLocked });
  hostSystem(H.chatLocked ? 'Chủ phòng đã khóa chat của học viên' : 'Chủ phòng đã mở lại chat');
};

/* ---------- phía học viên ---------- */
// Cột bên phải: tab Trò chuyện / Trong phòng + nút Ẩn/Hiện chat
function sChatHidden() { return $('sSide').classList.contains('hidden'); }
function updateStuChatBadges() {
  const n = S.unread > 99 ? '99+' : S.unread;
  $('sUnread').textContent = n; $('sUnread').classList.toggle('hidden', !S.unread);
  $('sTabUnread').textContent = n; $('sTabUnread').classList.toggle('hidden', !S.unread);
  const b = $('sChatToggle');
  b.querySelector('.lbl').textContent = sChatHidden() ? 'Hiện chat' : 'Ẩn chat';
  b.classList.toggle('on', !sChatHidden());
}
function setStuTab(tab) {
  S.sideTab = tab;
  $('sTabChat').classList.toggle('sel', tab === 'chat');
  $('sTabPeople').classList.toggle('sel', tab === 'people');
  $('sChatPane').classList.toggle('hidden', tab !== 'chat');
  $('sPeoplePane').classList.toggle('hidden', tab !== 'people');
  if (tab === 'chat') { S.unread = 0; const log = $('sChatLog'); log.scrollTop = log.scrollHeight; setTimeout(() => $('sChatInput').focus(), 0); }
  updateStuChatBadges();
}
$('sTabChat').onclick = () => setStuTab('chat');
$('sTabPeople').onclick = () => setStuTab('people');
$('sChatToggle').onclick = () => {
  $('sSide').classList.toggle('hidden');
  if (!sChatHidden()) setStuTab('chat'); else updateStuChatBadges();
};
function studentShowChat(m, fromHistory) {
  if (!m || typeof m.text !== 'string') return;
  const selfId = peer && peer.id;
  renderChatMsg('sChatLog', m, selfId);
  if (!fromHistory && m.pid !== selfId && m.role !== 'system') keu('chat');
  // Đang ẩn chat hoặc đang xem tab "Trong phòng" → đếm tin chưa đọc
  if (!fromHistory && m.pid !== selfId && m.role !== 'system' && (sChatHidden() || S.sideTab !== 'chat')) { S.unread++; updateStuChatBadges(); }
  // Đang xem toàn màn hình thì khung chat bị ẩn → báo bằng thông báo nổi
  if (!fromHistory && document.fullscreenElement && m.role !== 'system' && m.pid !== selfId) {
    toast('💬 ' + (m.from || '') + ': ' + m.text.slice(0, 120), 5000);
  }
}
function setChatLock(on) { S.chatLocked = on; veKhoaChat(); }
function veKhoaChat() {                       // chủ phòng khóa, hoặc đang kiểm tra
  const kt = KT.moDe(), on = S.chatLocked || kt;
  $('sChatInput').disabled = on;
  $('sChatForm').querySelector('button').disabled = on;
  $('sChatInput').placeholder = kt ? 'Chỉ giáo viên nhắn được' : on ? '🔒 Chủ phòng đã khóa chat' : 'Nhắn cho cả lớp…';
  $('sChatLockNote').classList.toggle('hidden', !on);
}
$('sChatForm').onsubmit = e => {
  e.preventDefault();
  const t = $('sChatInput').value.trim().slice(0, CHAT_MAX_LEN);
  if (!t || S.chatLocked || KT.moDe() || !S.conn || !S.conn.open) return;
  try { S.conn.send({ type: 'chat', text: t }); $('sChatInput').value = ''; }
  catch (err) { toast('Không gửi được tin nhắn.'); }
};
// Cho thông báo nổi hiện cả khi đang xem toàn màn hình
document.addEventListener('fullscreenchange', () => {
  (document.fullscreenElement || document.body).appendChild($('toast'));
});

/* =========================================================
   HỌC VIÊN
   - Không có quyền gì ngoài bật/tắt mic của mình.
   - Bắt buộc có camera: không có camera thì không vào được;
     camera tắt giữa chừng thì bị che màn hình + tắt tiếng bài giảng.
   ========================================================= */
const S = {
  manh: new Map(), tranHinh: 2, hinh: null, capMuc: 2,      // ảnh đang nhận dở; mức hình cao nhất chủ phòng cho phép; mức đang gửi; mức camera đang mở
  anh: new Map(),                          // mã người trong phòng → ảnh đại diện ('' là chủ phòng)
  sideTab: 'chat', unread: 0,          // cột bên phải: tab đang mở, số tin chưa đọc
  timer: null,
  camTrack: null, micTrack: null, conn: null, call: null, videoSender: null,
  joined: false, ended: false, camOk: false, gateTimer: null,
};
function camTheoMuc(i) { const M = MUC_HINH[i]; return { width: { ideal: Math.round(M.h * 16 / 9) }, height: { ideal: M.h }, frameRate: { ideal: M.f } }; }
const CAM_CONSTRAINTS = camTheoMuc(2);         // mở ở mức vừa, mạng tốt thì tự nét lên

async function startStudent() {
  const name = getName('nameInput'); if (!name) return;
  const code = $('codeInput').value.trim().toUpperCase();
  if (!/^[A-Z0-9]{6}$/.test(code)) { lobbyMsg('Mã phòng gồm 6 ký tự.'); return; }
  setLobbyBusy(true);
  lobbyMsg('Đang xin quyền camera (bắt buộc) và micro…');
  const tram = layTram({ p_ma: code });

  let s;
  try {
    s = await navigator.mediaDevices.getUserMedia({
      video: CAM_CONSTRAINTS,
      audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true },
    });
  } catch (e) {
    try { s = await navigator.mediaDevices.getUserMedia({ video: CAM_CONSTRAINTS }); toast('Không mở được micro – bạn vẫn xem và nghe được.'); }
    catch (e2) {
      setLobbyBusy(false);
      lobbyMsg('Bắt buộc phải bật camera để vào phòng. Hãy cho phép quyền camera (biểu tượng ổ khóa trên thanh địa chỉ) rồi thử lại.');
      return;
    }
  }
  S.camTrack = s.getVideoTracks()[0];             // camera gốc (biết đang bật hay tắt)
  S.sendTrack = FX.init(S.camTrack);              // camera đã qua xử lý phông nền (gửi đi)
  S.micTrack = s.getAudioTracks()[0] || null;
  if (S.micTrack) S.micTrack.enabled = false;     // vào phòng với mic tắt
  hookCamTrack(S.camTrack);
  state.role = 'student'; state.name = name; state.code = code;

  lobbyMsg('Đang tìm phòng ' + code + '…');
  await tram;
  const p = new Peer({ config: DUONG }); let raMang = false;
  p.on('open', () => { peer = p; raMang = true; connectToHost(); });
  p.on('error', err => {
    if (S.joined) { if (err.type !== 'peer-unavailable') toast('Lỗi kết nối: ' + err.type); return; }
    failJoin(err.type === 'peer-unavailable'
      ? 'Không tìm thấy phòng ' + code + '. Kiểm tra lại mã, hoặc chủ phòng chưa mở phòng.'
      : 'Lỗi kết nối (' + err.type + '). Thử lại sau.');
  });
  p.on('call', c => c.close());          // học viên không nhận cuộc gọi nào khác
  p.on('connection', c => c.close());
  p.on('disconnected', () => { if (!p.destroyed && S.joined) setTimeout(() => !p.destroyed && p.reconnect(), 1500); });
  setTimeout(() => { if (!S.joined && !S.ended && state.role === 'student') failJoin(raMang ? MANG_CHAN : 'Chưa ra được Internet hoặc mạng quá chậm. Kiểm tra mạng rồi bấm Vào phòng lại.'); }, 25000);
}

function failJoin(msg) {
  if (S.joined) return;
  try { peer && peer.destroy(); } catch (e) {}
  peer = null; state.role = null;
  [S.camTrack, S.micTrack].forEach(t => t && t.stop());
  FX.stop();
  setLobbyBusy(false);
  lobbyMsg(msg);
}

function connectToHost() {
  const hostId = PREFIX + state.code;
  const conn = peer.connect(hostId, { metadata: { name: state.name }, reliable: true, serialization: 'json' });
  S.conn = conn;
  conn.on('open', () => {
    if (S.joined) return;
    S.joined = true;
    enterStudentView();
    const stream = new MediaStream([S.sendTrack, ...(S.micTrack ? [S.micTrack] : [])]);
    const call = peer.call(hostId, stream, { metadata: { name: state.name } });
    S.call = call;
    S.videoSender = videoSenderOf(call.peerConnection);
    call.on('stream', onHostStream);
    call.on('close', () => matPhong('Mất kết nối với chủ phòng.'));
    call.on('error', () => {});
    const pc = call.peerConnection;
    if (pc) pc.addEventListener('connectionstatechange', () => {
      if (pc.connectionState === 'failed') matPhong('Mất kết nối với máy giáo viên. Hãy kiểm tra mạng, hoặc đổi sang mạng khác rồi vào lại.');
    });
    sendStatus();
    const anh = anhCuaToi(); if (anh) guiAnh(m => conn.send(m), '', anh);
  });
  conn.on('data', studentOnData);
  conn.on('close', () => !S.joined ? failJoin(MANG_CHAN) : matPhong('Chủ phòng đã kết thúc buổi học hoặc mất kết nối.'));
  conn.on('error', () => {});
}

function enterStudentView() {
  $('stuCode').textContent = state.code;
  $('selfView').srcObject = new MediaStream([FX.guong]);
  show('studentView');
  updateStudentMic();
  applyCamGate();
  KT.diemDanh();
  S.gateTimer = setInterval(applyCamGate, 1000);
  setInterval(nhipHinhHS, 3000);
  window.addEventListener('pagehide', () => { try { S.conn.send({ type: 'bye' }); } catch (e) {} });      // chỉ báo khi rời thật: lúc trình duyệt hỏi "Rời trang?" em có thể bấm Hủy
}

function onHostStream(s) {
  const v = $('remoteVideo');
  if (v.srcObject !== s) { v.srcObject = s; }
  v.play().catch(() => {
    // Nếu trình duyệt chặn tự phát âm thanh: chờ người dùng bấm 1 lần
    $('waitText').textContent = 'Bấm vào đây để bắt đầu xem bài giảng';
    $('waitOverlay').classList.remove('hidden');
    $('waitOverlay').onclick = () => { v.play(); $('waitOverlay').classList.add('hidden'); };
    return;
  });
  $('waitOverlay').classList.add('hidden');
  applyCamGate();
}

function studentOnData(d) {
  if (!d || typeof d !== 'object') return;
  switch (d.type) {
    case 'welcome':
      $('stuHostName').textContent = d.hostName || 'Chủ phòng';
      if (!S.timer) S.timer = startTimer('stuTimer', Number(d.startedAt) || Date.now());
      setStudentRec(!!d.recording);
      setSharingLabel(d.sharing);
      setChatLock(!!d.chatLocked);
      if (Array.isArray(d.history)) d.history.forEach(m => studentShowChat(m, true));
      break;
    case 'kt': KT.hsNhan(d); break;
    case 'chat': studentShowChat(d.msg, false); break;
    case 'chatLock': setChatLock(!!d.on); break;
    case 'chatNotice': toast(String(d.text || '')); break;
    case 'recording': setStudentRec(!!d.on); break;
    case 'sharing': setSharingLabel(d.on); break;
    case 'roster': renderRoster(d); veNguoiNoi(); break;
    case 'avatar': {
      const khoa = String(d.id || ''), anh = gopAnh(S.manh, khoa, d); if (!anh) break;
      S.anh.set(khoa, anh);
      if (S.dsPhong) { renderRoster(S.dsPhong); veNguoiNoi(); }
      break;
    }
    case 'hinh': S.tranHinh = Math.max(0, Math.min(4, d.muc | 0)); break;
    case 'speaking': S.noi = { host: !!d.host, ids: Array.isArray(d.ids) ? d.ids : [] }; veNguoiNoi(); break;
    case 'mute':
      if (S.micTrack && S.micTrack.enabled) { setMic(false); toast('Chủ phòng đã tắt mic của bạn.'); }
      break;
    case 'unmute':
      // đang nghe phần nghe thì không bật, để tiếng bài nghe không lọt vào phòng
      if (!S.micTrack || S.micTrack.enabled || KT.dangNghe()) { sendStatus(); break; }
      setMic(true); S.baoMic = true; if (!document.hidden) baoMicBat();
      renderChatMsg('sChatLog', { role: 'system', text: 'Chủ phòng đã bật mic của bạn lúc ' + new Date().toTimeString().slice(0, 5) + '.' });
      break;
    case 'kick': studentEnded('Bạn đã được chủ phòng mời ra khỏi phòng.'); break;
    case 'nameRequired': studentEnded('Bạn cần nhập họ và tên hợp lệ để vào phòng.'); break;
    case 'end': matPhong('Chủ phòng đã kết thúc buổi học.'); break;
  }
}

function setSharingLabel(on) {
  const l = $('stuStageLabel');
  l.classList.remove('hidden');
  l.textContent = on ? 'Chủ phòng đang chia sẻ màn hình' : 'Camera của chủ phòng';
  l.classList.toggle('live', !!on);
}

// Sáng viền xanh lá: khung lớn khi chủ phòng nói, khung nhỏ khi mình nói, danh sách "Trong phòng" cho mọi người
function veNguoiNoi() {
  const n = S.noi || { host: false, ids: [] };
  $('stuStage').classList.toggle('speaking', n.host);
  $('selfBox').classList.toggle('speaking', !!peer && n.ids.includes(peer.id));
  for (const li of $('roster').children) li.classList.toggle('speaking', li.dataset.id ? n.ids.includes(li.dataset.id) : n.host);
}

function renderRoster(d) {
  S.dsPhong = d;
  const ul = $('roster');
  ul.innerHTML = '';
  const add = (name, mic, tag, id) => {
    const li = document.createElement('li');
    li.dataset.id = id || '';                    // trống = chủ phòng
    const av = document.createElement('span'); av.className = 'av';
    veAvatar(av, name, S.anh.get(id || ''));
    const n = document.createElement('span'); n.className = 'rname'; n.textContent = name;
    li.append(av, n);
    if (tag) { const t = document.createElement('span'); t.className = 'tag'; t.textContent = tag; li.append(t); }
    li.insertAdjacentHTML('beforeend', micBadge(mic));
    ul.appendChild(li);
  };
  if (d.host) add(String(d.host.name || ''), d.host.mic, 'Chủ phòng');
  for (const p of d.list || []) add(String(p.name || ''), p.mic, peer && p.id === peer.id ? 'Bạn' : '', p.id);
  $('rosterCount').textContent = (d.list || []).length + (d.host ? 1 : 0);
}

/* ---------- Mic ---------- */
function setMic(on) {
  if (!S.micTrack) { toast('Không có micro.'); return; }
  S.micTrack.enabled = on;
  updateStudentMic(); sendStatus();
}
function updateStudentMic() {
  const on = !!(S.micTrack && S.micTrack.enabled);
  setCtl($('sMic'), on ? 'mic' : 'micOff', on ? 'Tắt mic' : 'Bật mic', on ? '' : 'off');
  $('sMic').disabled = !S.micTrack;
}
$('sMic').onclick = () => setMic(!(S.micTrack && S.micTrack.enabled));
$('sBg').onclick = () => toggleBgPanel();
$('sFull').onclick = () => {
  if (document.fullscreenElement) document.exitFullscreen();
  else $('stuStage').requestFullscreen().catch(() => {});
};
function roiPhong() {
  try { S.conn.send({ type: 'bye' }); } catch (e) {}
  setTimeout(() => studentEnded('Bạn đã rời phòng.'), 150);
}
$('sLeave').onclick = () => KT.dangLam()
  ? KT.hoi('Rời phòng khi đang kiểm tra?', 'Bài đã lưu, vào lại là làm tiếp được. Đồng hồ vẫn chạy.', 'Rời phòng', async () => { await KT.luuHet(); roiPhong(); })
  : roiPhong();

/* ---------- Camera: trong giờ học tắt được, đang kiểm tra thì phải bật ---------- */
function hookCamTrack(t) {
  t.addEventListener('ended', applyCamGate);
  t.addEventListener('mute', applyCamGate);
  t.addEventListener('unmute', applyCamGate);
}
function camIsOk() {
  const t = S.camTrack;
  return !!t && t.readyState === 'live' && t.enabled && !t.muted;
}
function applyCamGate() {
  if (state.role !== 'student' || S.ended) return;
  const ok = camIsOk(), kt = KT.canCam();
  $('selfBox').classList.toggle('tatcam', !ok);
  $('selfBox').classList.toggle('bad', !ok && kt);
  const kieu = ok + '|' + kt;
  if (kieu !== S.kieuCam) {
    S.kieuCam = kieu;
    setCtl($('sCam'), ok ? 'cam' : 'camOff', ok ? 'Tắt camera' : 'Bật camera', ok ? '' : 'off');
    $('sCam').classList.toggle('hidden', kt);       // đang kiểm tra: không có nút tắt camera
  }
  KT.khoaCam();
  if (ok !== S.camOk) { S.camOk = ok; sendStatus(); }
}
function tatCam() {
  if (KT.canCam()) return;
  S.camTrack.stop();                            // tắt hẳn, đèn camera cũng tắt
  FX.phuDen(); applyCamGate();
}
function batCam(tuBat) {
  return S.dangBatCam || (S.dangBatCam = (async () => {
    try {
      const s = await navigator.mediaDevices.getUserMedia({ video: CAM_CONSTRAINTS });
      const t = s.getVideoTracks()[0], old = S.camTrack;
      if (S.ended) return t.stop();
      S.camTrack = t; S.capMuc = 2; hookCamTrack(t);
      FX.setRaw(t);                               // luồng gửi đi giữ nguyên, chỉ đổi nguồn camera
      if (old && old !== t) old.stop();
      applyCamGate();
      if (tuBat) toast('Camera đã tự bật để làm bài kiểm tra.', 5000);
    } catch (e) {
      console.warn('Không bật được camera:', e);
      if (!tuBat) toast('Không bật được camera: ' + (e.message || e.name) + '. Kiểm tra quyền camera của trình duyệt.', 6000);
    }
  })().finally(() => { S.dangBatCam = null; }));
}
$('sCam').onclick = () => camIsOk() ? tatCam() : batCam();

function sendStatus() {
  try {
    if (S.conn && S.conn.open) S.conn.send({ type: 'status', mic: !!(S.micTrack && S.micTrack.enabled), cam: S.camOk, coMic: !!S.micTrack });
  } catch (e) {}
}

const baoMicBat = () => { if (S.baoMic) { S.baoMic = false; if (S.micTrack.enabled) toast('Chủ phòng đã bật mic của bạn. Mọi người đang nghe thấy bạn.', 7000); } };
// Rời tab trong giờ học thì báo riêng cho chủ phòng. Lúc có bài kiểm tra thì phần kiểm tra lo.
// Chờ 1 giây mới báo: đóng trang hoặc lướt qua một nhịp thì không tính
const ROI = { tu: 0, hen: null, daBao: false };
const guiTab = m => { try { if (S.conn && S.conn.open) { S.conn.send({ type: 'tab', ...m }); return true; } } catch (e) {} return false; };
document.addEventListener('visibilitychange', () => {
  if (state.role !== 'student' || !S.joined || S.ended) return;
  clearTimeout(ROI.hen);
  if (document.hidden) {
    if (KT.moDe()) return;
    ROI.tu = Date.now(); ROI.hen = setTimeout(() => { ROI.daBao = guiTab({ di: true }); }, 1000);
    return;
  }
  baoMicBat();
  const n = Math.round((Date.now() - ROI.tu) / 1000), tu = ROI.tu, daBao = ROI.daBao; ROI.tu = 0; ROI.daBao = false;
  if (!tu || (!daBao && n < 1)) return;
  if (daBao || guiTab({ di: true })) guiTab({ di: false, n });      // điện thoại dừng trang ngay khi rời thì báo bù lúc quay lại
});

// Mất phòng họp: đang làm bài kiểm tra thì vẫn cho làm tiếp, còn lại thì kết thúc
function matPhong(msg) { if (!KT.giuLai(msg)) studentEnded(msg); }
function studentEnded(msg) {
  if (S.ended || state.role !== 'student') return;
  S.ended = true;
  KT.thoi();
  clearInterval(S.gateTimer);
  [S.camTrack, S.micTrack].forEach(t => t && t.stop());
  FX.stop();
  if (document.fullscreenElement) document.exitFullscreen().catch(() => {});
  endWith(msg);
}
