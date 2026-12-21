// gen-icons.mjs — Vẽ icon PWA (chạy 1 lần). Dùng @napi-rs/canvas của _tools.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const { createCanvas } = await import('@napi-rs/canvas');
const outDir = path.join(here, '..', 'site', 'public', 'icons');
fs.mkdirSync(outDir, { recursive: true });

function draw(size, maskable) {
  const canvas = createCanvas(size, size);
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = '#0066cc';
  const r = maskable ? 0 : Math.round(size * 0.22);
  ctx.beginPath();
  ctx.roundRect(0, 0, size, size, r);
  ctx.fill();
  const pad = maskable ? 0.2 : 0.0;
  const s = size * (1 - pad);
  const o = size * pad / 2;
  ctx.fillStyle = '#ffffff';
  ctx.font = `bold ${Math.round(s * 0.56)}px Georgia, serif`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('S', size / 2, size / 2 - s * 0.04);
  ctx.fillStyle = '#e3eefb';
  const bw = s * 0.56, bh = Math.max(2, size * 0.045);
  ctx.beginPath();
  ctx.roundRect((size - bw) / 2, o + s * 0.72, bw, bh, bh / 2);
  ctx.fill();
  void o;
  return canvas.toBuffer('image/png');
}

for (const [name, size, maskable] of [
  ['icon-32.png', 32, false],
  ['icon-192.png', 192, false],
  ['icon-512.png', 512, false],
  ['maskable-512.png', 512, true],
  ['apple-touch-icon.png', 180, false],
]) {
  fs.writeFileSync(path.join(outDir, name), draw(size, maskable));
  console.log('wrote', name);
}
