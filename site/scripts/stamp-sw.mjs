// stamp-sw.mjs — Đóng dấu phiên bản build vào dist/sw.js (chạy ở postbuild).
// Mỗi deploy khác byte -> trình duyệt luôn phát hiện worker mới.
// Chỉ sửa file trong dist, không đụng sw.js nguồn (cây git không bẩn).
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { execSync } from 'node:child_process';

const here = path.dirname(fileURLToPath(import.meta.url));
const SW = path.join(here, '..', '.vitepress', 'dist', 'sw.js');
const MARKER = "const CACHE_NAME = 'oxford-soc-dict-v1';"; // khớp cả dòng, tránh thay nhầm comment

let git = 'nogit';
try {
  git = execSync('git rev-parse --short HEAD', { cwd: path.join(here, '..', '..') }).toString().trim() || 'nogit';
} catch { /* không có git: bỏ qua */ }
const id = `oxford-soc-dict-${git}-${Date.now().toString(36)}`;

if (!fs.existsSync(SW)) {
  console.log('stamp-sw: no dist/sw.js, skip');
  process.exit(0);
}
const s = fs.readFileSync(SW, 'utf8');
if (!s.includes(MARKER)) {
  console.log('stamp-sw: marker missing, skip');
  process.exit(0);
}
fs.writeFileSync(SW, s.replace(MARKER, `const CACHE_NAME = '${id}';`));
console.log('CACHE_NAME=' + id);
