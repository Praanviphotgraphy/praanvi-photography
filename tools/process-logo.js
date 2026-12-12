#!/usr/bin/env node
// Zero-dep PNG processor using only Node built-ins + zlib
// Reads a JPEG? No — this script expects a PNG input and does white->transparent + trim.
// For JPG input we first convert via browser? Instead we ship a pure-JS path:
// Approach: user provides PNG (or we use the pre-converted transparent PNG committed to repo).
// This tool: takes assets/logo-transparent.png (or any PNG), auto-trims transparent borders,
// then writes logo.png (transparent, trimmed) and icon.png (square favicon/logo mark).

const fs = require('fs');
const path = require('path');
const zlib = require('zlib');

const ROOT = path.join(__dirname, '..');
const SRC = path.join(ROOT, 'assets', 'logo-transparent.png');
const OUT_LOGO = path.join(ROOT, 'assets', 'logo.png');
const OUT_ICON = path.join(ROOT, 'assets', 'icon.png');
const OUT_FAVICON = path.join(ROOT, 'favicon.ico');

// Width to downscale transparent logo to (height auto). Retina-safe for header/footer use.
const LOGO_WIDTH = 900;

function crc32(buf) {
  let table = crc32.table;
  if (!table) {
    table = crc32.table = new Int32Array(256);
    for (let n = 0; n < 256; n++) {
      let c = n;
      for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
      table[n] = c;
    }
  }
  let crc = 0xffffffff;
  for (let i = 0; i < buf.length; i++) crc = table[(crc ^ buf[i]) & 0xff] ^ (crc >>> 8);
  return (crc ^ 0xffffffff) >>> 0;
}

function chunk(type, data) {
  const len = Buffer.alloc(4); len.writeUInt32BE(data.length);
  const typeBuf = Buffer.from(type, 'ascii');
  const crcBuf = Buffer.alloc(4); crcBuf.writeUInt32BE(crc32(Buffer.concat([typeBuf, data])));
  return Buffer.concat([len, typeBuf, data, crcBuf]);
}

function writePNG(filePath, width, height, rgba) {
  // rgba: Buffer width*height*4
  const raw = Buffer.alloc(height * (width * 4 + 1));
  for (let y = 0; y < height; y++) {
    const rowStart = y * (width * 4 + 1);
    raw[rowStart] = 0;
    rgba.copy(raw, rowStart + 1, y * width * 4, (y + 1) * width * 4);
  }
  const idat = zlib.deflateSync(raw, { level: 9 });
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0); ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8; ihdr[9] = 6; // 8-bit RGBA
  const png = Buffer.concat([
    Buffer.from([137,80,78,71,13,10,26,10]),
    chunk('IHDR', ihdr),
    chunk('IDAT', idat),
    chunk('IEND', Buffer.alloc(0)),
  ]);
  fs.writeFileSync(filePath, png);
  return png.length;
}

function paeth(a, b, c) {
  const p = a + b - c, pa = Math.abs(p - a), pb = Math.abs(p - b), pc = Math.abs(p - c);
  if (pa <= pb && pa <= pc) return a;
  if (pb <= pc) return b;
  return c;
}

function readPNG(filePath) {
  const buf = fs.readFileSync(filePath);
  if (buf[0] !== 137 || buf[1] !== 80) throw new Error('Not a PNG file: ' + filePath);
  let off = 8, width = 0, height = 0, bitDepth = 8, colorType = 6;
  const idatParts = [];
  while (off < buf.length) {
    const len = buf.readUInt32BE(off);
    const type = buf.toString('ascii', off + 4, off + 8);
    const data = buf.slice(off + 8, off + 8 + len);
    if (type === 'IHDR') {
      width = data.readUInt32BE(0); height = data.readUInt32BE(4);
      bitDepth = data[8]; colorType = data[9];
    } else if (type === 'IDAT') idatParts.push(data);
    else if (type === 'IEND') break;
    off += 12 + len;
  }
  if (colorType !== 6 || bitDepth !== 8) throw new Error('Expected 8-bit RGBA PNG, got colorType=' + colorType + ' bitDepth=' + bitDepth);
  const raw = zlib.inflateSync(Buffer.concat(idatParts));
  const bpp = 4, stride = width * bpp;
  const rgba = Buffer.alloc(width * height * bpp);
  let prev = Buffer.alloc(stride);
  for (let y = 0; y < height; y++) {
    const filter = raw[y * (stride + 1)];
    const row = raw.slice(y * (stride + 1) + 1, (y + 1) * (stride + 1));
    const out = Buffer.alloc(stride);
    for (let x = 0; x < stride; x++) {
      const a = x >= bpp ? out[x - bpp] : 0;
      const b = prev[x];
      const c = x >= bpp ? prev[x - bpp] : 0;
      let v = row[x];
      if (filter === 1) v = (v + a) & 0xff;
      else if (filter === 2) v = (v + b) & 0xff;
      else if (filter === 3) v = (v + ((a + b) >> 1)) & 0xff;
      else if (filter === 4) v = (v + paeth(a, b, c)) & 0xff;
      out[x] = v;
    }
    out.copy(rgba, y * stride);
    prev = out;
  }
  return { width, height, rgba };
}

function trimTransparent(width, height, rgba, alphaThreshold = 8) {
  let minX = width, maxX = -1, minY = height, maxY = -1;
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      if (rgba[(y * width + x) * 4 + 3] > alphaThreshold) {
        if (x < minX) minX = x;
        if (x > maxX) maxX = x;
        if (y < minY) minY = y;
        if (y > maxY) maxY = y;
      }
    }
  }
  if (maxX < 0) throw new Error('Image is fully transparent');
  const pad = 6;
  minX = Math.max(0, minX - pad); minY = Math.max(0, minY - pad);
  maxX = Math.min(width - 1, maxX + pad); maxY = Math.min(height - 1, maxY + pad);
  const w = maxX - minX + 1, h = maxY - minY + 1;
  const out = Buffer.alloc(w * h * 4);
  for (let y = 0; y < h; y++) {
    const srcRow = (minY + y) * width * 4 + minX * 4;
    rgba.copy(out, y * w * 4, srcRow, srcRow + w * 4);
  }
  return { width: w, height: h, rgba: out };
}

function resizeBilinear(srcW, srcH, src, dstW, dstH) {
  const out = Buffer.alloc(dstW * dstH * 4);
  const xRatio = srcW / dstW, yRatio = srcH / dstH;
  for (let y = 0; y < dstH; y++) {
    for (let x = 0; x < dstW; x++) {
      const sx = Math.min(srcW - 1, Math.floor(x * xRatio));
      const sy = Math.min(srcH - 1, Math.floor(y * yRatio));
      const si = (sy * srcW + sx) * 4, di = (y * dstW + x) * 4;
      src.copy(out, di, si, si + 4);
    }
  }
  return out;
}

// Upscale-aware: if source narrower than target, simple nearest-neighbour fallback is acceptable for logo.
function resize(srcW, srcH, src, dstW, dstH) {
  return resizeBilinear(srcW, srcH, src, dstW, dstH);
}

function main() {
  if (!fs.existsSync(SRC)) {
    console.error('Missing ' + SRC);
    console.error('Place a PNG at assets/logo-transparent.png (white background already removed), then run: node tools/process-logo.js');
    process.exit(1);
  }
  const img = readPNG(SRC);
  const trimmed = trimTransparent(img.width, img.height, img.rgba);
  console.log('Trimmed: ' + img.width + 'x' + img.height + ' -> ' + trimmed.width + 'x' + trimmed.height);

  // Main logo: cap width at LOGO_WIDTH, preserve aspect
  const scale = Math.min(1, LOGO_WIDTH / trimmed.width);
  const logoW = Math.round(trimmed.width * scale), logoH = Math.round(trimmed.height * scale);
  const logoRgba = scale < 1 ? resize(trimmed.width, trimmed.height, trimmed.rgba, logoW, logoH) : trimmed.rgba;
  const logoBytes = writePNG(OUT_LOGO, logoW, logoH, logoRgba);
  console.log('logo.png  ' + logoW + 'x' + logoH + '  ' + Math.round(logoBytes / 1024) + ' KB');

  // Square icon: fit trimmed logo onto white square (512x512) with padding — for favicon / apple touch / OG fallback
  const ICON = 512;
  const iconRgba = Buffer.alloc(ICON * ICON * 4, 255); // opaque white
  const fitScale = Math.min((ICON * 0.88) / trimmed.width, (ICON * 0.88) / trimmed.height);
  const iw = Math.round(trimmed.width * fitScale), ih = Math.round(trimmed.height * fitScale);
  const irgba = resize(trimmed.width, trimmed.height, trimmed.rgba, iw, ih);
  const ox = Math.round((ICON - iw) / 2), oy = Math.round((ICON - ih) / 2);
  for (let y = 0; y < ih; y++) {
    for (let x = 0; x < iw; x++) {
      const si = (y * iw + x) * 4, di = ((oy + y) * ICON + (ox + x)) * 4;
      const sa = irgba[si + 3] / 255;
      for (let c = 0; c < 3; c++) iconRgba[di + c] = Math.round(irgba[si + c] * sa + 255 * (1 - sa));
      iconRgba[di + 3] = 255;
    }
  }
  const iconBytes = writePNG(OUT_ICON, ICON, ICON, iconRgba);
  console.log('icon.png  ' + ICON + 'x' + ICON + '  ' + Math.round(iconBytes / 1024) + ' KB');

  // favicon.ico wrapping the 512 PNG (modern browsers accept PNG-in-ICO)
  const pngBuf = fs.readFileSync(OUT_ICON);
  const ico = Buffer.alloc(6 + 16 + pngBuf.length);
  ico.writeUInt16LE(0, 0); ico.writeUInt16LE(1, 2); ico.writeUInt16LE(1, 4);
  ico[6] = 0; ico[7] = 0; ico[8] = 0; ico[9] = 0; // 0 = 256x256
  ico.writeUInt16LE(1, 10); ico.writeUInt16LE(32, 12); // planes, bitcount
  ico.writeUInt32LE(pngBuf.length, 14);
  ico.writeUInt32LE(22, 18);
  pngBuf.copy(ico, 22);
  fs.writeFileSync(OUT_FAVICON, ico);
  console.log('favicon.ico  ' + Math.round(ico.length / 1024) + ' KB');
  console.log('Done. logo.png / icon.png / favicon.ico written to repo root paths referenced by index.html');
}

if (require.main === module) main();
module.exports = { readPNG, writePNG, trimTransparent, resize };
