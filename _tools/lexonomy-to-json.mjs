// lexonomy-to-json.mjs — Chuyển XML từ điển -> site/public/data/entries.json
// Chạy từ site/: npm run convert  (= node ..\_tools\lexonomy-to-json.mjs)
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import katex from 'katex';

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(here, '..');
const XML_PATH = path.join(root, 'oxfordsociologydict.xml');
const OUT_PATH = path.join(root, 'site', 'public', 'data', 'entries.json');
const FIG_PATH = path.join(here, 'figures.json');
const VENDOR_DIR = path.join(root, 'site', 'public', 'vendor', 'katex');

const stats = {
  entries: 0, dupIds: 0, dupHw: 0, merges: 0,
  mathTotal: 0, mathRendered: 0, mathRaw: 0, katexErrors: 0,
  xrefs: 0, xrefUnmatched: 0, xrefUnmatchedEN: 0, xrefUnmatchedVI: 0, seeLinks: 0,
  missingViTerm: 0, emptyEN: 0, emptyVI: 0, longViNoMarks: 0,
  figuresPlaced: 0, figuresMissed: 0, legacyReplaced: 0,
  flatEntries: 0, noSepEntries: 0, mathWithTags: 0,
};
const unmatchedSamples = new Map();
const noDiacSamples = [];
const viTermSamples = [];
const emptyENSamples = [];
const emptyVISamples = [];
const noSepSamples = [];

const esc = s => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
const normHw = s => s.toLowerCase().replace(/[\[\]]/g, '').replace(/[-–—]/g, ' ').replace(/\s+/g, ' ').trim();
const VI_RE = /[àáạảãâầấậẩẫăằắặẳẵèéẹẻẽêềếệểễìíịỉĩòóọỏõôồốộổỗơờớợởỡùúụủũưừứựửữỳýỵỷỹđ]/i;
const VI_COUNT_RE = /[àáạảãâầấậẩẫăằắặẳẵèéẹẻẽêềếệểễìíịỉĩòóọỏõôồốộổỗơờớợởỡùúụủũưừứựửữỳýỵỷỹđ]/g;

function isSeparator(text) {
  const t = text.replace(/[\s$\\{}]/g, '');
  if (t === 'starqquadstarqquadstar') return true;
  if (/^[⋆★]{2,}$/.test(text.trim())) return true;
  return false;
}

// ---------- KaTeX ----------
function renderMath(tex, display) {
  stats.mathTotal++;
  let src = tex.replace(/\s+/g, ' ').trim();
  src = src.replace(/\\\\([a-zA-Z])/g, '\\$1'); // \\frac -> \frac
  src = src.replace(/\\\\/g, '\\');             // còn sót sổ đôi -> đơn
  const m = src.match(/^\\\[(.*)\\\]$/);        // bóc \[...\] bị bọc nhầm
  if (m) src = m[1];
  // chữ Việt trong \text{...} -> placeholder ASCII
  const viChunks = [];
  src = src.replace(/\\text\{([^}]*)\}/g, (mm, inner) => {
    if (/[^\x00-\x7F]/.test(inner)) {
      const k = '@@V' + viChunks.length + '@@';
      viChunks.push(inner);
      return '\\text{' + k + '}';
    }
    return mm;
  });
  try {
    let html = katex.renderToString(src, { displayMode: display, throwOnError: true, strict: false, trust: false });
    viChunks.forEach((v, i) => { html = html.replace('@@V' + i + '@@', esc(v)); });
    stats.mathRendered++;
    return html;
  } catch (e) {
    stats.katexErrors++;
    stats.mathRaw++;
    return '<code class="math-raw">' + esc(display ? '$$' + tex + '$$' : '$' + tex + '$') + '</code>';
  }
}

// tách công thức khỏi văn bản thuần (không chứa thẻ XML)
function renderMathInText(text) {
  // display $$...$$ trước (loại trừ dải phân cách đã bị lọc)
  text = text.replace(/\$\$([\s\S]*?)\$\$/g, (mm, inner) => {
    if (/star/.test(inner) && /qquad/.test(inner)) return mm;
    return '\x01' + renderMath(inner, true) + '\x02';
  });
  // inline $...$
  text = text.replace(/\$([^$\n]{1,400}?)\$/g, (mm, inner) => {
    if (!/[\\^_{}=]/.test(inner) && !/^[a-zA-Z]$/.test(inner.trim()) && inner.trim().length > 1 && !/\d/.test(inner)) {
      // chuỗi $...$ không giống công thức (vd tiền tệ) -> giữ nguyên
      if (/^\s*[A-Z][a-z]+\s*$/.test(inner)) return mm;
    }
    return '\x01' + renderMath(inner, false) + '\x02';
  });
  return text;
}

// ---------- xref ----------
const hwIndex = new Map(); // normHw -> id (EN)
const viIndex = new Map(); // viTerm -> id (VI)
function buildIndex(entries) {
  for (const e of entries) {
    const k = normHw(e.hw);
    if (hwIndex.has(k)) stats.dupHw++;
    else hwIndex.set(k, e.id);
    const defM = e.xml.match(/<definition\b[^>]*>([\s\S]*?)<\/definition>/);
    const def = defM ? defM[1] : '';
    const sepAt = def.search(/star|⋆/);
    const viPart = sepAt >= 0 ? def.slice(sepAt) : def;
    const vm = viPart.match(/<b\b[^>]*>([\s\S]*?)<\/b>/);
    if (vm) {
      const vt = normHw(vm[1].replace(/<[^>]+>/g, ' '));
      if (vt && !viIndex.has(vt)) viIndex.set(vt, e.id);
    }
  }
}
const VI_CLASSIFIERS = new Set(['cuộc', 'sự', 'cái', 'chiếc', 'những', 'các', 'mỗi', 'mọi', 'này', 'kia', 'ấy']);
function matchIdx(words, idx) {
  for (let len = Math.min(6, words.length); len >= 1; len--) {
    const cand = normHw(words.slice(0, len).join(' '));
    if (idx.has(cand)) return { id: idx.get(cand), len };
    if (cand.endsWith('s') && idx.has(cand.slice(0, -1))) return { id: idx.get(cand.slice(0, -1)), len };
    if (len > 1 && words[0].endsWith('s')) {
      const d = normHw([words[0].slice(0, -1), ...words.slice(1, len)].join(' '));
      if (idx.has(d)) return { id: idx.get(d), len };
    }
    if (cand.length >= 4) {
      const pref = [...idx.keys()].filter(k => k.startsWith(cand));
      if (pref.length === 1) return { id: idx.get(pref[0]), len };
    }
  }
  return null;
}
function linkFor(phrase, side) {
  const idx = side === 'vi' ? viIndex : hwIndex;
  const parens = [...phrase.matchAll(/\(([^)]*)\)/g)].map(m => m[1]);
  phrase = phrase.replace(/\s*\([^)]*\)/g, ' ').replace(/\s+/g, ' ').trim();
  let words = phrase.split(/\s+/).filter(Boolean);
  let skipped = 0;
  if (words.length > 1 && (side === 'vi' ? VI_CLASSIFIERS.has(words[0].toLowerCase()) : /^(the|a|an)$/i.test(words[0]))) { words = words.slice(1); skipped = 1; }
  // VI: ngoặc đơn tiếng Anh là định danh chính xác nhất -> thử trước (vd *sự phân biệt đối xử (segregation) -> segregation)
  if (side === 'vi') {
    for (const p of parens) {
      const pw = p.split(/\s+/).filter(Boolean);
      if (!pw.length) continue;
      const h2 = matchIdx(pw, hwIndex);
      if (h2) return { id: h2.id, words: words.length + skipped };
    }
  }
  const hit = matchIdx(words, idx);
  if (hit) return { id: hit.id, words: hit.len + skipped };
  return null;
}
function linkXrefs(text, side) {
  // text: chuỗi đã escape + công thức đã render (nằm giữa \x01...\x02, bỏ qua)
  return text.split(/(\x01[\s\S]*?\x02)/g).map(part => {
    if (part.startsWith('\x01')) return part;
    part = part.replace(/\*{2,}/g, '*');
    part = part.replace(/\* +(?=[A-Za-zÀ-ỹ])/g, '*');
    return part.replace(/\*([^*\n,.;:!?]{1,140})/g, (mm, rest) => {
      const hit = linkFor(rest, side);
      if (hit) {
        const stripped = rest.replace(/\s*\([^)]*\)/g, ' ').replace(/\s+/g, ' ').trim();
        const used = stripped.split(/\s+/).slice(0, hit.words).join(' ');
        const tail = rest.startsWith(used) ? rest.slice(used.length) : ' ' + rest.replace(used, '').trim();
        stats.xrefs++;
        return '<a class="dict-xref" href="#" data-xref-id="' + hit.id + '">' + used + '</a>' + tail;
      }
      stats.xrefUnmatched++;
      if (side === 'vi') stats.xrefUnmatchedVI++; else stats.xrefUnmatchedEN++;
      const key = side + ':' + rest.split(/\s+/).slice(0, 3).join(' ').slice(0, 40);
      unmatchedSamples.set(key, (unmatchedSamples.get(key) || 0) + 1);
      return rest;
    });
  }).join('');
}

// ---------- inline XML -> segments ----------
const INLINE_SEP_RE = /\$\$[\\\s]*star[\\\s]*qquad[\\\s]*star[\\\s]*qquad[\\\s]*star[\\\s]*\$\$|[⋆★]{2,}/g;
function inlineToHtml(innerXml, side) {
  innerXml = innerXml.replace(INLINE_SEP_RE, ' '); // dải phân cách sót lại: luôn là rác layout
  innerXml = innerXml.replace(/★/g, '*'); // ★ đơn lẻ = dấu tham chiếu chéo
  // tách thẻ <b>/<i>/<bi> và văn bản
  const tokens = innerXml.split(/(<\/?(?:b|i|bi)(?:\s[^>]*)?>)/g);
  let segs = [];
  const stack = [];
  for (const tok of tokens) {
    const m = tok.match(/^<(\/?)(b|i|bi)(?:\s[^>]*)?>$/);
    if (m) {
      if (m[1] === '/') stack.pop(); else stack.push(m[2]);
    } else if (tok) {
      const tag = stack.length ? stack[stack.length - 1] : '';
      const last = segs[segs.length - 1];
      if (last && last.tag === tag && last.kind === 'text') { last.raw += tok; stats.merges++; }
      else segs.push({ kind: 'text', tag, raw: tok });
    }
  }
  // gộp dấu * ở cuối đoạn sang đầu đoạn kế (vd "* <i>tabula rasa</i>")
  for (let i = 0; i < segs.length - 1; i++) {
    if (/\*\s*$/.test(segs[i].raw)) {
      segs[i].raw = segs[i].raw.replace(/\*\s*$/, '');
      segs[i + 1].raw = '*' + segs[i + 1].raw.replace(/^\s+/, '');
    }
  }
  // từng đoạn text: escape -> math -> xref -> bọc thẻ
  segs = segs.map(s => {
    let t = esc(s.raw.replace(/\s+/g, ' '));
    t = renderMathInText(t);
    t = linkXrefs(t, side);
    t = t.replace(/\x01/g, '').replace(/\x02/g, '');
    if (s.tag === 'b') t = '<strong>' + t + '</strong>';
    else if (s.tag === 'i') t = '<em>' + t + '</em>';
    else if (s.tag === 'bi') t = '<strong><em>' + t + '</em></strong>';
    return t;
  });
  let html = segs.join('');
  // See X / Xem X: toàn bộ phần còn lại phải khớp đúng headword (cho phép ';' nhiều mục)
  html = html.replace(/<em>\s*(See(?: also)?|Xem(?: thêm)?)\s*<\/em>([\s\S]*)$/, (mm, word, rest) => {
    const idx = side === 'vi' ? viIndex : hwIndex;
    const items = rest.split(';');
    const linked = [];
    for (const it of items) {
      const raw = it.replace(/<[^>]+>/g, '').replace(/\s+/g, ' ').trim().replace(/\.+$/, '');
      const parens = [...raw.matchAll(/\(([^)]*)\)/g)].map(m => m[1]);
      const clean = raw.replace(/\s*\([^)]*\)\s*/g, ' ').replace(/\s+/g, ' ').trim();
      if (!clean) continue;
      const words = clean.split(/\s+/);
      let done = false;
      if (side === 'vi') {
        for (const p of parens) {
          const pw = p.split(/\s+/).filter(Boolean);
          const h2 = matchIdx(pw, hwIndex);
          if (h2 && h2.len === pw.length) { linked.push({ text: raw, id: h2.id }); done = true; break; }
        }
        if (done) continue;
      }
      const hit = matchIdx(words, idx);
      if (hit && hit.len === words.length) { linked.push({ text: raw, id: hit.id }); continue; }
      return mm; // 1 item không khớp -> giữ nguyên cả cụm
    }
    if (!linked.length) return mm;
    stats.seeLinks++;
    const tail = /\.\s*$/.test(rest) ? '.' : '';
    return '<em>' + word + '</em> ' + linked.map(l => '<a class="dict-xref" href="#" data-xref-id="' + l.id + '">' + esc(l.text) + '</a>').join('; ') + tail;
  });
  return html;
}

// ---------- entry ----------
function convertEntry(entryXml, id, hw, figuresById, legacyMap) {
  const defM = entryXml.match(/<definition\b[^>]*>([\s\S]*?)<\/definition>/);
  const def = defM ? defM[1] : '';
  // blocks theo thứ tự: line | image | flat
  const blocks = [];
  const re = /(<line\b[^>]*>[\s\S]*?<\/line>)|(<image\b[^>]*>[\s\S]*?<\/image>)/g;
  let last = 0, m;
  const pushGap = gapXml => {
    if (gapXml.replace(/<[^>]+>/g, ' ').trim()) blocks.push({ type: 'flat', xml: gapXml });
  };
  while ((m = re.exec(def))) {
    pushGap(def.slice(last, m.index));
    if (m[1]) blocks.push({ type: 'line', xml: m[1].replace(/^<line\b[^>]*>|<\/line>$/g, '') });
    else blocks.push({ type: 'image', xml: m[2] });
    last = m.index + m[0].length;
  }
  pushGap(def.slice(last));
  if (!blocks.length) { stats.flatEntries++; blocks.push({ type: 'flat', xml: def }); }
  else if (blocks.some(b => b.type === 'flat')) stats.flatEntries++;
  // tách dải phân cách nằm BÊN TRONG block (mục flat) thành biên EN/VI
  const SEP_RE = /\$\$[\\\s]*star[\\\s]*qquad[\\\s]*star[\\\s]*qquad[\\\s]*star[\\\s]*\$\$|[⋆★]{2,}/;
  const units = [];
  for (const b of blocks) {
    if (b.type === 'image') { units.push(b); continue; }
    const m = b.xml.match(SEP_RE);
    if (!m) { units.push(b); continue; }
    const before = b.xml.slice(0, m.index).trim();
    const after = b.xml.slice(m.index + m[0].length).trim();
    if (before) units.push({ type: b.type, xml: before });
    units.push({ type: 'sep' });
    if (after) units.push({ type: b.type, xml: after });
  }
  const sepIdx = units.findIndex(u => u.type === 'sep');
  const straySeps = units.filter(u => u.type === 'sep').length - (sepIdx >= 0 ? 1 : 0);
  if (straySeps > 0) stats.straySeps = (stats.straySeps || 0) + straySeps;
  let enBlocks, viBlocks;
  if (sepIdx >= 0) {
    enBlocks = units.slice(0, sepIdx).filter(u => u.type !== 'sep');
    viBlocks = units.slice(sepIdx + 1).filter(u => u.type !== 'sep');
  } else {
    // không separator: phân loại toàn mục theo ngôn ngữ
    const text = units.map(u => u.xml || '').join(' ').replace(/<[^>]+>/g, ' ');
    const viChars = (text.match(VI_COUNT_RE) || []).length;
    stats.noSepEntries++;
    noSepSamples.push(id + ' :: ' + hw);
    if (viChars >= 2) { enBlocks = []; viBlocks = units; }
    else { enBlocks = units; viBlocks = []; }
  }
  // kiểm tra công thức chứa thẻ XML (phải = 0 mới xử lý đúng)
  for (const b of [...enBlocks, ...viBlocks]) {
    if (b.type === 'image') continue;
    const t = b.xml;
    if (/\$[^$<>]*<[a-z][^$]*\$/.test(t)) stats.mathWithTags++;
  }
  function sideHtml(sideBlocks, side) {
    const parts = [];
    for (const b of sideBlocks) {
      if (b.type === 'image') {
        let inner = b.xml.replace(/^<image\b[^>]*>|<\/image>$/g, '')
          .replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&');
        // ảnh legacy /img/osoc/N.jpg -> file PDF đã cắt (+ alt chuẩn từ figures.json)
        inner = inner.replace(/src="([^"]+)"/g, (mm, src) => {
          if (legacyMap.has(src)) { stats.legacyReplaced++; return 'src="/img/' + legacyMap.get(src) + '"'; }
          return mm;
        });
        inner = inner.replace(/alt="[^"]*"/g, (mm) => {
          for (const f of figuresById.get(id) || []) {
            if (inner.includes('/img/' + f.file)) return 'alt="' + esc(f.alt) + '"';
          }
          return mm;
        });
        // bọc figure nếu là ảnh raster
        if (/<img\b/.test(inner)) {
          const alt = (inner.match(/alt="([^"]*)"/) || ['', ''])[1];
          inner = inner.replace(/<img\b([^>]*)>/, (mm, attrs) => {
            let a = attrs.replace(/alt="[^"]*"/, 'alt="' + esc(alt) + '"');
            if (!/loading=/.test(a)) a += ' loading="lazy"';
            return '<img' + a + '>';
          });
        }
        parts.push('<div class="dict-figure">' + inner + '</div>');
      } else {
        const h = inlineToHtml(b.xml, side).trim();
        if (h) parts.push('<p>' + h + '</p>');
      }
    }
    return parts.join('\n');
  }
  let en = sideHtml(enBlocks, 'en');
  let vi = sideHtml(viBlocks, 'vi');
  // hình từ figures.json
  for (const f of figuresById.get(id) || []) {
    const tag = '<div class="dict-figure"><figure><img src="/img/' + f.file + '" alt="' + esc(f.alt) + '" loading="lazy"><figcaption>' + esc(f.alt) + '</figcaption></figure></div>';
    for (const side of f.appendTo || ['en', 'vi']) {
      if (side === 'en') en += (en ? '\n' : '') + tag;
      else vi += (vi ? '\n' : '') + tag;
      stats.figuresPlaced++;
    }
  }
  // viTerm = <b> đầu tiên phía VI
  let viTerm = '';
  const vm = vi.match(/<strong>(?:<em>)?([^<]*)/);
  if (vm) viTerm = vm[1].replace(/\s+/g, ' ').trim();
  const viEmpty = !vi.replace(/<[^>]+>/g, '').trim();
  if (!viTerm && !viEmpty) { stats.missingViTerm++; if (viTermSamples.length < 12) viTermSamples.push(id + ' :: ' + hw); }
  if (!viTerm) viTerm = hw; // fallback hiển thị
  if (!en.replace(/<[^>]+>/g, '').trim()) { stats.emptyEN++; emptyENSamples.push(id + ' :: ' + hw); }
  if (viEmpty) { stats.emptyVI++; emptyVISamples.push(id + ' :: ' + hw); }
  const viText = vi.replace(/<[^>]+>/g, ' ');
  if (viText.length > 150 && !(viText.match(VI_COUNT_RE) || []).length) {
    stats.longViNoMarks++;
    if (noDiacSamples.length < 10) noDiacSamples.push(id + ' :: ' + hw);
  }
  return { id, hw, en, vi, viTerm };
}

function copyKatex() {
  const srcDir = path.join(here, 'node_modules', 'katex', 'dist');
  fs.mkdirSync(VENDOR_DIR, { recursive: true });
  fs.copyFileSync(path.join(srcDir, 'katex.min.css'), path.join(VENDOR_DIR, 'katex.min.css'));
  const fontsSrc = path.join(srcDir, 'fonts');
  const fontsDst = path.join(VENDOR_DIR, 'fonts');
  fs.mkdirSync(fontsDst, { recursive: true });
  for (const f of fs.readdirSync(fontsSrc)) {
    if (/\.(woff2|woff|ttf)$/.test(f)) fs.copyFileSync(path.join(fontsSrc, f), path.join(fontsDst, f));
  }
  console.log('katex vendor copied');
}

function main() {
  const xml = fs.readFileSync(XML_PATH, 'utf8');
  const raw = [...xml.matchAll(/<entry\b[^>]*lxnm:id="([^"]+)"[^>]*>([\s\S]*?)<\/entry>/g)];
  const entries = raw.map(m => ({
    id: m[1],
    hw: (m[2].match(/<headword\b[^>]*>([\s\S]*?)<\/headword>/) || ['', ''])[1].replace(/\s+/g, ' ').trim(),
    xml: m[2],
  }));
  stats.entries = entries.length;
  const seen = new Set();
  for (const e of entries) { if (seen.has(e.id)) stats.dupIds++; seen.add(e.id); }
  buildIndex(entries);
  const figs = JSON.parse(fs.readFileSync(FIG_PATH, 'utf8'));
  const figuresById = new Map();
  const legacyMap = new Map();
  for (const f of figs) {
    if (!figuresById.has(f.id)) figuresById.set(f.id, []);
    figuresById.get(f.id).push(f);
    if (f.legacySrc) legacyMap.set(f.legacySrc, f.file);
    const fp = path.join(root, 'site', 'public', 'img', f.file);
    if (!fs.existsSync(fp)) { stats.figuresMissed++; console.log('  MISSING figure file: ' + f.file); }
  }
  const out = entries.map(e => convertEntry(e.xml, e.id, e.hw, figuresById, legacyMap));
  fs.mkdirSync(path.dirname(OUT_PATH), { recursive: true });
  fs.writeFileSync(OUT_PATH, JSON.stringify({
    meta: {
      title: 'Oxford Dictionary of Sociology (EN-VI)',
      count: out.length,
      builtAt: new Date().toISOString(),
      source: path.basename(XML_PATH),
    },
    entries: out,
  }));
  copyKatex();
  console.log('entries.json: ' + entries.length + ' entries, ' + fs.statSync(OUT_PATH).size + ' bytes');
  console.log('--- stats ---');
  for (const [k, v] of Object.entries(stats)) console.log('  ' + k + ' = ' + v);
  if (noDiacSamples.length) { console.log('long VI without diacritics:'); noDiacSamples.forEach(s => console.log('  ' + s)); }
  if (emptyENSamples.length) { console.log('empty EN:'); emptyENSamples.forEach(s => console.log('  ' + s)); }
  if (emptyVISamples.length) { console.log('empty VI:'); emptyVISamples.forEach(s => console.log('  ' + s)); }
  if (viTermSamples.length) { console.log('missing viTerm:'); viTermSamples.forEach(s => console.log('  ' + s)); }
  if (noSepSamples.length) { console.log('no separator:'); noSepSamples.forEach(s => console.log('  ' + s)); }
  const top = [...unmatchedSamples.entries()].sort((a, b) => b[1] - a[1]).slice(0, 15);
  if (top.length) { console.log('top unmatched *refs:'); top.forEach(([k, v]) => console.log('  ' + v + 'x ' + JSON.stringify(k))); }
  // bare LaTeX còn sót? (loại annotation của KaTeX khỏi kiểm tra)
  const bareText = h => h.replace(/<annotation[\s\S]*?<\/annotation>/g, ' ').replace(/<[^>]+>/g, ' ');
  const bare = out.filter(e => /\\[a-zA-Z]{2,}/.test(bareText(e.en)) || /\\[a-zA-Z]{2,}/.test(bareText(e.vi)));
  console.log('entries with bare backslash-cmds in text: ' + bare.length);
  bare.slice(0, 10).forEach(e => console.log('  bare ' + e.id + ' :: ' + e.hw));
  const strayDollar = out.filter(e => /\$/.test(bareText(e.en)) || /\$/.test(bareText(e.vi)));
  console.log('entries with stray $ in text: ' + strayDollar.length);
  strayDollar.slice(0, 10).forEach(e => console.log('  stray$ ' + e.id + ' :: ' + e.hw));
  const strayStar = out.filter(e => /[⋆★]/.test(bareText(e.en)) || /[⋆★]/.test(bareText(e.vi)));
  console.log('entries with stray star-chars: ' + strayStar.length);
}

main();
