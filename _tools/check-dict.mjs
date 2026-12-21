// check-dict.mjs — Kiểm tra tự động sau mỗi lần convert. Tất cả phải PASS mới được build.
// Chạy từ site/: npm run check  (= node ..\_tools\check-dict.mjs)
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildIndex, search, letterCounts, entriesByLetter, highlightTerm, norm } from '../site/.vitepress/theme/lib/dictSearch.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(here, '..');
let failures = 0;
function assert(cond, msg) {
  if (cond) console.log('  PASS ' + msg);
  else { failures++; console.log('  FAIL ' + msg); }
}

const xml = fs.readFileSync(path.join(root, 'oxfordsociologydict.xml'), 'utf8');
const data = JSON.parse(fs.readFileSync(path.join(root, 'site', 'public', 'data', 'entries.json'), 'utf8'));
const out = data.entries;
const figs = JSON.parse(fs.readFileSync(path.join(here, 'figures.json'), 'utf8'));
const byId = new Map(out.map(e => [e.id, e]));
const textOf = h => h.replace(/<annotation[\s\S]*?<\/annotation>/g, ' ').replace(/<[^>]+>/g, ' ');

console.log('== 1. Toàn vẹn dữ liệu ==');
const xmlCount = (xml.match(/<entry\b/g) || []).length;
assert(data.meta && data.meta.count === out.length, 'meta.count (' + (data.meta || {}).count + ') khớp số mục');
assert(out.length === xmlCount, 'số mục JSON (' + out.length + ') khớp XML (' + xmlCount + ')');
assert(new Set(out.map(e => e.id)).size === out.length, 'không trùng id');
assert(out.every(e => e.hw && e.hw.trim()), 'không rỗng headword');
assert(out.every(e => textOf(e.en + e.vi).trim().length > 0), 'mỗi mục có nội dung ít nhất 1 phía');
const leftoverStar = out.filter(e => /[*★⋆]/.test(textOf(e.en + e.vi)));
assert(leftoverStar.length === 0, 'không sót dấu * ★ ⋆ (thấy ở ' + leftoverStar.length + ' mục)');
const leftoverDollar = out.filter(e => /\$/.test(textOf(e.en + e.vi)));
assert(leftoverDollar.length === 0, 'không sót $ công thức (' + leftoverDollar.length + ')');
const mathRaw = out.filter(e => /math-raw/.test(e.en + e.vi));
assert(mathRaw.length === 0, 'không lỗi KaTeX (' + mathRaw.length + ')');
const bareTex = out.filter(e => /\\[a-zA-Z]{2,}/.test(textOf(e.en + e.vi)));
assert(bareTex.length === 0, 'không còn lệnh LaTeX trần (' + bareTex.length + ')');
const mojibake = out.filter(e => /�|[ÍỊ][a-z]*[ÌỈ]/.test(textOf(e.en + e.vi)));
assert(mojibake.length === 0, 'không rác mã hóa (' + mojibake.length + ')');
let figOk = true;
for (const f of figs) {
  const e = byId.get(f.id);
  const fp = path.join(root, 'site', 'public', 'img', f.file);
  if (!e || !fs.existsSync(fp)) { figOk = false; break; }
  for (const side of f.appendTo || ['en', 'vi']) {
    if (!e[side].includes('/img/' + f.file)) { figOk = false; break; }
  }
}
assert(figOk, 'hình figures.json chèn đủ phía + file tồn tại (' + figs.length + ' hình)');

console.log('== 2. Hồi quy mục đặc biệt ==');
const has = (id, side, needle) => (byId.get(id) || { en: '', vi: '' })[side].includes(needle);
assert(has('26146', 'en', 'fig-26146-fig1.png') && has('26146', 'vi', 'fig-26146-fig1.png'), 'bar chart: Fig 1 cả 2 phía');
assert(has('26146', 'en', 'fig-26146-fig2.png') && has('26146', 'vi', 'fig-26146-fig2.png'), 'bar chart: Fig 2 cả 2 phía');
assert(has('26222', 'en', 'fig-26222.png') && has('26222', 'vi', 'fig-26222.png'), 'causal modelling: Fig 3 cả 2 phía');
assert(has('27092', 'en', 'fig-27092.png') && has('27092', 'vi', 'fig-27092.png'), 'labour-market segmentation: Fig 4 cả 2 phía');
assert(has('27653', 'en', 'FIGURE 8') && has('27653', 'vi', 'HÌNH 8'), 'regression: Fig 8 đã dời về đúng mục');
assert(!/<img|FIGURE 8|HÌNH 8/.test((byId.get('27654') || {}).en || ''), 'regulation theory: không còn hình');
assert(/-0\.2\b/.test(byId.get('27471').en) && !/-0\.21/.test(byId.get('27471').en + byId.get('27471').vi), 'path analysis: -0.2 (không còn -0.21)');
assert(/data-xref-id="27757"/.test(byId.get('26107').en) && /data-xref-id="27757"/.test(byId.get('26107').vi), 'apartheid: See/Xem link segregation cả 2 phía');
assert(/Willingness to engage/.test(byId.get('27252').en), 'militancy: EN đã vá từ docx');
assert(byId.get('27736').hw === 'school grouping' && /organizational constraint/.test(byId.get('27736').en), '27736: headword đã sửa + EN đã vá');
assert(byId.has('28199') && /tâm thần phân liệt/.test(byId.get('28199').vi), '28199: đuôi schizophrenia được giữ lại');
assert(has('27740', 'en', 'Figure 10') && has('27740', 'vi', 'HÌNH 10'), 'scree test: SVG cả 2 phía');
assert(/class="katex"/.test(byId.get('27653').en), 'regression: công thức render KaTeX');
const alth = byId.get('26081');
assert(alth && textOf(alth.en).length > 500 && textOf(alth.vi).length > 500, 'Althusser (mục nhiều đoạn): tách đúng 2 phía');
const soc = byId.get('27889');
assert(soc && /See/.test(soc.en) && /Xem/.test(soc.vi), 'society, corporate (dải ⋆⋆⋆): tách đúng 2 phía');

console.log('== 3. Hành vi tìm kiếm ==');
const idx = buildIndex(out);
const r1 = search(idx, 'sociolog', 'en', 5);
assert(r1.length > 0 && r1[0].entry.hw.toLowerCase().startsWith('sociolog'), 'khớp tiền tố Anh (sociolog -> ' + (r1[0] || {}).entry?.hw + ')');
const r2 = search(idx, 'giai cap', 'vi', 5);
assert(r2.length > 0 && /giai cấp/i.test(r2[0].entry.viTerm || ''), 'khớp không dấu Việt (giai cap -> ' + (r2[0] || {}).entry?.viTerm + ')');
const r3 = search(idx, 'marx', 'en', 50);
assert(r3.some(h => /marx/i.test(h.entry.hw)), 'tìm trong từ khóa (marx)');
const cEN = letterCounts(idx, 'en');
assert(Object.keys(cEN).length >= 20, 'duyệt đủ chữ cái EN (' + Object.keys(cEN).length + ')');
const cVI = letterCounts(idx, 'vi');
assert(Object.keys(cVI).length >= 20, 'duyệt đủ chữ cái VI (' + Object.keys(cVI).length + ')');
const cHits = entriesByLetter(idx, 'C', 'en');
assert(cHits.length > 0 && cHits.every(e => norm(e.hw).startsWith('c')), 'duyệt chữ C (' + cHits.length + ' mục)');
const hl = highlightTerm('giai cấp trung lưu mới', 'giai cap');
assert(hl === '<mark>giai cấp</mark> trung lưu mới', 'highlight giữ được dấu (' + hl + ')');
assert(norm('ruồng bỏ') === 'ruong bo', 'chuẩn hóa không dấu');
const r4 = search(idx, 'polynomial', 'en', 5);
assert(r4.length === 0, 'không kết quả giả (polynomial)');

console.log('== 4. PWA tự cập nhật (PWA_UPDATE_RULE) ==');
const MARKER = "const CACHE_NAME = 'oxford-soc-dict-v1';";
const swSrc = fs.readFileSync(path.join(root, 'site', 'public', 'sw.js'), 'utf8');
assert(swSrc.includes(MARKER), 'sw.js nguồn còn nguyên mốc CACHE_NAME');
assert(/self\.skipWaiting\(\)/.test(swSrc), 'sw.js: install tự skipWaiting');
assert(/clients\.claim\(\)/.test(swSrc), 'sw.js: activate claim ngay');
assert(/SKIP_WAITING/.test(swSrc), 'sw.js: còn handler SKIP_WAITING');
const stampPath = path.join(root, 'site', 'scripts', 'stamp-sw.mjs');
assert(fs.existsSync(stampPath) && fs.readFileSync(stampPath, 'utf8').includes(MARKER), 'script stamp-sw tồn tại + khớp mốc');
const sitePkg = JSON.parse(fs.readFileSync(path.join(root, 'site', 'package.json'), 'utf8'));
assert((sitePkg.scripts.postbuild || '').includes('stamp-sw'), 'package.json đã nối postbuild');
const vercel = JSON.parse(fs.readFileSync(path.join(root, 'site', 'vercel.json'), 'utf8'));
const swHeader = (vercel.headers || []).find(h => h.source === '/sw.js');
assert(swHeader && JSON.stringify(swHeader).includes('no-cache'), 'vercel.json: /sw.js có header no-cache');
const pwa = fs.readFileSync(path.join(root, 'site', '.vitepress', 'theme', 'components', 'PwaInstall.vue'), 'utf8');
assert(/setInterval\(poll, 60 \* 60 \* 1000\)/.test(pwa), 'web: poll cập nhật mỗi giờ');
assert(/visibilitychange/.test(pwa), 'web: poll khi tab hiện lại');
assert(/document\.hidden\) \{ reloaded = true; window\.location\.reload\(\); \}/.test(pwa), 'web: chỉ reload khi tab ẩn');
assert(!/pwa-update-toast|Đã có bản từ điển mới/.test(pwa), 'web: đã bỏ toast cập nhật (áp dụng ngầm)');
const distSw = path.join(root, 'site', '.vitepress', 'dist', 'sw.js');
if (fs.existsSync(distSw)) {
  const built = fs.readFileSync(distSw, 'utf8');
  const m = built.match(/const CACHE_NAME = '([^']+)';/);
  assert(!!m && m[1] !== 'oxford-soc-dict-v1', 'dist/sw.js đã đóng dấu bản build (' + (m ? m[1] : 'không thấy') + ')');
} else {
  console.log('  SKIP dist/sw.js chưa build (bỏ qua kiểm tra đóng dấu)');
}

console.log(failures ? '\nRESULT: FAIL (' + failures + ')' : '\nRESULT: ALL PASS');
process.exit(failures ? 1 : 0);
