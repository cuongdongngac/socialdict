// dictSearch.mjs — Logic tìm kiếm thuần JS, dùng chung cho web (VitePress) và script kiểm tra.
// Không phụ thuộc DOM khi import.
export function norm(s) {
  return (s || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/đ/g, 'd').replace(/[^a-z0-9\s]/g, ' ').replace(/\s+/g, ' ').trim();
}

export function stripTags(html) {
  return (html || '').replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ').trim();
}

export function escapeHtml(s) {
  return (s || '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}

// Chỉ mục tìm kiếm: chuẩn hóa sẵn để tra nhanh.
export function buildIndex(entries) {
  return entries.map(e => ({
    e,
    hwN: norm(e.hw),
    termN: norm(e.viTerm),
    enN: norm(stripTags(e.en)),
    viN: norm(stripTags(e.vi)),
  }));
}

// Xếp hạng một khóa: khớp chuẩn 100 > đầu từ khóa 80 > đầu chữ 60 > trong từ khóa 50.
function keyScore(keyN, q) {
  if (!keyN || !q) return 0;
  if (keyN === q) return 100;
  if (keyN.startsWith(q)) return 80;
  if (keyN.split(' ').some(w => w.startsWith(q))) return 60;
  if (keyN.includes(q)) return 50;
  return 0;
}

export function snippet(e, side) {
  const n = stripTags(side === 'vi' ? e.vi : e.en);
  return n.length > 150 ? n.slice(0, 150) + '…' : n;
}

// mode: 'vi' | 'en' | 'both'. Trả về [{entry, score, side, snippet}].
export function search(index, query, mode = 'both', limit = 40) {
  const q = norm(query);
  if (!q) return [];
  const out = [];
  for (const i of index) {
    let r = 0, d = null, p = false;
    if (mode !== 'vi') {
      const k = keyScore(i.hwN, q);
      const g = !k && i.enN.includes(q) ? 20 : 0;
      if (k > r || (g && g > r)) { r = Math.max(k, g); d = 'en'; p = g > 0 && k === 0; }
    }
    if (mode !== 'en') {
      const k = keyScore(i.termN, q);
      const g = !k && i.viN.includes(q) ? 20 : 0;
      const v = Math.max(k, g);
      if (v > r) { r = v; d = 'vi'; p = g > 0 && k === 0; }
    }
    if (d) out.push({ entry: i.e, score: r, side: d, snippet: p ? snippet(i.e, d) : '' });
  }
  out.sort((a, b) => b.score - a.score || a.entry.hw.localeCompare(b.entry.hw, 'en'));
  return out.slice(0, limit);
}

// Đếm mục từ theo chữ cái đầu (để disable chữ cái trống).
export function letterCounts(index, mode = 'en') {
  const vi = mode === 'vi';
  const o = {};
  for (const a of index) {
    const i = (vi ? a.termN : a.hwN).charAt(0).toUpperCase();
    if (i >= 'A' && i <= 'Z') o[i] = (o[i] || 0) + 1;
  }
  return o;
}

export function entriesByLetter(index, letter, mode = 'en', limit = 2000) {
  const q = norm(letter);
  if (!q) return [];
  const vi = mode === 'vi';
  const list = index.filter(r => (vi ? r.termN : r.hwN).startsWith(q));
  list.sort((a, b) => vi
    ? a.termN.localeCompare(b.termN, 'vi')
    : a.hwN.localeCompare(b.hwN, 'en'));
  return list.slice(0, limit).map(r => r.e);
}

// Bôi đậm cụm khớp trong thuật ngữ, giữ nguyên dấu gốc.
export function highlightTerm(term, query) {
  const n = norm(query);
  const o = term || '';
  if (!n) return escapeHtml(o);
  const a = [], l = [];
  for (let p = 0; p < o.length; p++) {
    const k = norm(o[p]);
    if (!k) { if (a.length && a[a.length - 1] !== ' ') { a.push(' '); l.push(p); } continue; }
    for (const g of k) { a.push(g); l.push(p); }
  }
  const i = a.join('').indexOf(n);
  if (i === -1) return escapeHtml(o);
  const r = l[i], d = l[i + n.length - 1] + 1;
  return escapeHtml(o.slice(0, r)) + '<mark>' + escapeHtml(o.slice(r, d)) + '</mark>' + escapeHtml(o.slice(d));
}
