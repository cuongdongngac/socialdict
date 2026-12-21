// pdf-figures.mjs — Quét/render/cắt hình từ PDF sách gốc.
// Chạy từ site/: node ..\_tools\pdf-figures.mjs <scan|images|vectors|render|crop> [args]
// PDF mặc định: file *.pdf đầu tiên ở gốc repo (ưu tiên tên không có dấu cách kép).
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(here, '..');
const workDir = path.join(root, '_work', 'pages');
const imgDir = path.join(root, 'site', 'public', 'img');
const RENDER_SCALE = 2.0;

function findPdf() {
  const cands = fs.readdirSync(root).filter(f => f.toLowerCase().endsWith('.pdf'));
  if (!cands.length) throw new Error('No PDF found at repo root');
  cands.sort((a, b) => a.length - b.length);
  return path.join(root, cands[0]);
}
const pdfPath = process.env.SOC_PDF || findPdf();

async function loadPdf() {
  const pdfjs = await import('pdfjs-dist/legacy/build/pdf.mjs');
  const data = new Uint8Array(fs.readFileSync(pdfPath));
  const doc = await pdfjs.getDocument({ data, useSystemFonts: true }).promise;
  return { pdfjs, doc };
}

async function cmdInfo() {
  const { doc } = await loadPdf();
  console.log('pdf:', pdfPath);
  console.log('pages:', doc.numPages);
  const p1 = await doc.getPage(1);
  const v = p1.getViewport({ scale: 1 });
  console.log('page1 size @1x:', Math.round(v.width) + 'x' + Math.round(v.height));
}

async function cmdScan() {
  // Tìm caption Figure/Table/Hình trong toàn PDF.
  const { doc } = await loadPdf();
  console.log('pdf:', path.basename(pdfPath), '| pages:', doc.numPages);
  const pat = /\b(Figure|Fig\.?|Table|FIGURE|TABLE)\s+\d+/g;
  for (let n = 1; n <= doc.numPages; n++) {
    const page = await doc.getPage(n);
    const tc = await page.getTextContent();
    const str = tc.items.map(it => it.str).join(' ');
    const hits = str.match(pat);
    if (hits) console.log('p' + n + ': ' + [...new Set(hits)].join(' | ') + '  :: ' + str.slice(0, 160));
    if (n % 100 === 0) console.log('... scanned ' + n);
  }
}

async function cmdImages() {
  // Liệt kê trang có ảnh raster (XObject Image) + kích thước.
  const { doc } = await loadPdf();
  console.log('pdf:', path.basename(pdfPath), '| pages:', doc.numPages);
  for (let n = 1; n <= doc.numPages; n++) {
    const page = await doc.getPage(n);
    const ops = await page.getOperatorList();
    const { OPS } = await import('pdfjs-dist/legacy/build/pdf.mjs').then(m => ({ OPS: m.OPS }));
    let count = 0; const names = [];
    for (let i = 0; i < ops.fnArray.length; i++) {
      if (ops.fnArray[i] === OPS.paintImageXObject) { count++; names.push(ops.argsArray[i][0]); }
    }
    if (count) {
      // đo kích thước hiển thị từ transform
      const sizes = [];
      for (let i = 0; i < ops.fnArray.length; i++) {
        if (ops.fnArray[i] === OPS.paintImageXObject) {
          // tìm transform gần nhất trước đó
          for (let j = i - 1; j >= Math.max(0, i - 6); j--) {
            if (ops.fnArray[j] === OPS.transform) {
              const t = ops.argsArray[j];
              sizes.push(Math.round(Math.abs(t[0])) + 'x' + Math.round(Math.abs(t[3])));
              break;
            }
          }
        }
      }
      console.log('p' + n + ': ' + count + ' image(s) ' + sizes.join(','));
    }
  }
}

async function cmdVectors() {
  // Liệt kê trang vẽ vector dày (nhiều path/curve) — tham khảo tìm sơ đồ vẽ.
  const { doc } = await loadPdf();
  for (let n = 1; n <= doc.numPages; n++) {
    const page = await doc.getPage(n);
    const ops = await page.getOperatorList();
    const { OPS } = await import('pdfjs-dist/legacy/build/pdf.mjs').then(m => ({ OPS: m.OPS }));
    let paths = 0;
    for (const fn of ops.fnArray) {
      if (fn === OPS.constructPath || fn === OPS.fill || fn === OPS.stroke || fn === OPS.eoFill) paths++;
    }
    if (paths > 60) console.log('p' + n + ': vector-ops=' + paths);
  }
}

async function renderPage(doc, n, scale) {
  const { createCanvas } = await import('@napi-rs/canvas');
  const page = await doc.getPage(n);
  const viewport = page.getViewport({ scale });
  const canvas = createCanvas(Math.ceil(viewport.width), Math.ceil(viewport.height));
  const ctx = canvas.getContext('2d');
  await page.render({ canvasContext: ctx, viewport }).promise;
  return canvas;
}

async function cmdRender(arg) {
  // render 27,407 — render các trang ra _work/pages/pNNN.png ở tỉ lệ 2.0
  const pages = arg.split(',').map(s => parseInt(s.trim(), 10)).filter(Boolean);
  if (!pages.length) throw new Error('Usage: render 27,407');
  const { doc } = await loadPdf();
  fs.mkdirSync(workDir, { recursive: true });
  for (const n of pages) {
    if (n < 1 || n > doc.numPages) { console.log('skip p' + n + ' (out of range)'); continue; }
    const canvas = await renderPage(doc, n, RENDER_SCALE);
    const buf = canvas.toBuffer('image/png');
    const out = path.join(workDir, 'p' + String(n).padStart(3, '0') + '.png');
    fs.writeFileSync(out, buf);
    console.log('wrote', out, '(' + buf.length + ' bytes)');
  }
}

async function cmdCrop() {
  // Cắt hình theo _tools/figures.json (box tính trên ảnh render tỉ lệ 2.0).
  const { createCanvas, loadImage } = await import('@napi-rs/canvas');
  const figs = JSON.parse(fs.readFileSync(path.join(here, 'figures.json'), 'utf8'));
  const { doc } = await loadPdf();
  fs.mkdirSync(imgDir, { recursive: true });
  fs.mkdirSync(workDir, { recursive: true });
  const cache = new Map();
  for (const f of figs) {
    if (!cache.has(f.page)) {
      const canvas = await renderPage(doc, f.page, RENDER_SCALE);
      cache.set(f.page, canvas);
    }
    const src = cache.get(f.page);
    const [x, y, w, h] = f.box;
    const out = createCanvas(w, h);
    out.getContext('2d').drawImage(src, x, y, w, h, 0, 0, w, h);
    const dest = path.join(imgDir, f.file);
    fs.writeFileSync(dest, out.toBuffer('image/png'));
    console.log('cropped', f.file, 'from p' + f.page, JSON.stringify(f.box), '->', dest);
  }
  void loadImage;
}

const cmd = process.argv[2];
const arg = process.argv.slice(3).join(' ');
try {
  if (cmd === 'info') await cmdInfo();
  else if (cmd === 'scan') await cmdScan();
  else if (cmd === 'images') await cmdImages();
  else if (cmd === 'vectors') await cmdVectors();
  else if (cmd === 'render') await cmdRender(arg);
  else if (cmd === 'crop') await cmdCrop();
  else { console.log('Usage: pdf-figures.mjs <info|scan|images|vectors|render|crop> [args]'); process.exit(1); }
} catch (e) { console.error('ERROR:', e.message); process.exit(1); }
