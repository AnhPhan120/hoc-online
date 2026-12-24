'use strict';
/* Nối phòng họp với nhóm lớp. app.js chỉ nạp file này khi mở phòng từ trang Nhóm lớp (?chu-tri&lop=...).
   Tạo phòng xong → ghi cuộc họp vào nhóm → học sinh trong nhóm thấy nút Tham gia. */
window.LopHop = (() => {
  const q = new URLSearchParams(location.search), lop = q.get('lop'), ten = (q.get('ten') || 'Buổi học').slice(0, 120);
  const sb = supabase.createClient(LOP_CONFIG.url, LOP_CONFIG.key, { auth: { flowType: 'pkce', detectSessionInUrl: false } });
  let id = null, token = null, timer = null;
  const sua = v => sb.from('meetings').update(v).eq('id', id);
  async function layToken() { const { data } = await sb.auth.getSession(); token = data.session && data.session.access_token; return token; }
  async function moPhong(code) {
    if (!await layToken()) throw new Error('Bạn chưa đăng nhập ở trang Nhóm lớp');
    const { data, error } = await sb.from('meetings').insert({ class_id: lop, title: ten, code }).select('id');
    if (error) throw error;
    id = data[0].id;
    timer = setInterval(async () => { await layToken(); await sua({ last_seen: new Date().toISOString() }); }, 30000);
  }
  async function ketThuc() {
    if (!id) return;
    clearInterval(timer);
    const { error } = await sua({ ended_at: new Date().toISOString() });
    if (!error) id = null;
  }
  // Đóng tab đột ngột: gửi báo kết thúc bằng keepalive để trình duyệt vẫn gửi nốt
  window.addEventListener('pagehide', () => {
    if (!id || !token) return;
    fetch(`${LOP_CONFIG.url}/rest/v1/meetings?id=eq.${id}`, { method: 'PATCH', keepalive: true,
      headers: { apikey: LOP_CONFIG.key, Authorization: 'Bearer ' + token, 'content-type': 'application/json', Prefer: 'return=minimal' },
      body: JSON.stringify({ ended_at: new Date().toISOString() }) }).catch(() => {});
  });
  async function tenLop() { const { data } = await sb.from('classes').select('name').eq('id', lop); return data && data[0] && data[0].name; }
  return { moPhong, ketThuc, tenLop, sb, lop };
})();
