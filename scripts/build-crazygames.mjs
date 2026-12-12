// Packs the Vite build (dist/) into ONE self-contained index.html for CrazyGames:
// JS, CSS and fonts are inlined (fonts as base64 woff2), and the CrazyGames SDK v3
// script tag is added to <head>. Then it writes a zip holding only that index.html.
//
//   npm run build:crazygames
//   -> crazygames-upload/hard-hat-havoc-crazygames.zip   (contains index.html only)
import { readFileSync, writeFileSync, mkdirSync, readdirSync, rmSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { deflateRawSync } from 'node:zlib';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const dist = join(root, 'dist');
const out = join(root, 'crazygames-upload');
const ZIP_NAME = 'hard-hat-havoc-crazygames.zip';
const SDK_TAG = '<script src="https://sdk.crazygames.com/crazygames-sdk-v3.js"></script>';

let html = readFileSync(join(dist, 'index.html'), 'utf8');

// --- JS: inline the module entry -------------------------------------------------
const jsTag = html.match(/<script type="module"[^>]*src="\.\/assets\/([^"]+\.js)"[^>]*><\/script>/);
if (!jsTag) throw new Error('entry <script> not found in dist/index.html');
let js = readFileSync(join(dist, 'assets', jsTag[1]), 'utf8');
if (/<\/script|<!--/i.test(js)) js = js.replace(/<\/script/gi, '<\\/script'); // keep the HTML parser out
if (/import\.meta\.url/.test(js)) throw new Error('bundle references import.meta.url: assets would not resolve from a single file');

// --- CSS: inline, fonts as data URIs (woff2 only, latin + latin-ext) -------------
const cssTag = html.match(/<link rel="stylesheet"[^>]*href="\.\/assets\/([^"]+\.css)"[^>]*>/);
if (!cssTag) throw new Error('stylesheet <link> not found in dist/index.html');
let css = readFileSync(join(dist, 'assets', cssTag[1]), 'utf8');
css = css.replace(/@font-face\{[^}]*\}/g, (block) => {
  if (/hebrew/.test(block)) return ''; // no Hebrew text in the game
  return block
    .replace(/,\s*url\(\.\/[^)]+\.woff\)\s*format\(["']woff["']\)/g, '')
    .replace(/url\(\.\/([^)]+\.woff2)\)/g, (_, f) => `url(data:font/woff2;base64,${readFileSync(join(dist, 'assets', f)).toString('base64')})`);
});
const leftover = css.match(/url\(\.\/[^)]+\)/g);
if (leftover) throw new Error('CSS still references files: ' + leftover.join(', '));

// --- assemble ----------------------------------------------------------------------
html = html
  .replace(/\s*<meta name="claude:search"[^>]*>/, '') // artifact-only metadata
  .replace(cssTag[0], () => `<style>${css}</style>`)
  .replace(jsTag[0], () => `${SDK_TAG}\n  <script type="module">${js}</script>`);
if (/(src|href)="\.\/assets\//.test(html)) throw new Error('index.html still references ./assets/');

// --- zip with a single entry -------------------------------------------------------
const CRC = new Int32Array(256).map((_, n) => { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; return c; });
const crc32 = (buf) => { let c = -1; for (let i = 0; i < buf.length; i++) c = CRC[(c ^ buf[i]) & 0xff] ^ (c >>> 8); return (c ^ -1) >>> 0; };
function zipOne(name, data) {
  const nameBuf = Buffer.from(name, 'utf8');
  const comp = deflateRawSync(data, { level: 9 });
  const crc = crc32(data);
  const d = new Date();
  const time = (d.getHours() << 11) | (d.getMinutes() << 5) | (d.getSeconds() >> 1);
  const date = ((d.getFullYear() - 1980) << 9) | ((d.getMonth() + 1) << 5) | d.getDate();
  const local = Buffer.alloc(30);
  local.writeUInt32LE(0x04034b50, 0); local.writeUInt16LE(20, 4); local.writeUInt16LE(0x0800, 6); local.writeUInt16LE(8, 8);
  local.writeUInt16LE(time, 10); local.writeUInt16LE(date, 12); local.writeUInt32LE(crc, 14);
  local.writeUInt32LE(comp.length, 18); local.writeUInt32LE(data.length, 22); local.writeUInt16LE(nameBuf.length, 26); local.writeUInt16LE(0, 28);
  const central = Buffer.alloc(46);
  central.writeUInt32LE(0x02014b50, 0); central.writeUInt16LE(20, 4); central.writeUInt16LE(20, 6); central.writeUInt16LE(0x0800, 8); central.writeUInt16LE(8, 10);
  central.writeUInt16LE(time, 12); central.writeUInt16LE(date, 14); central.writeUInt32LE(crc, 16);
  central.writeUInt32LE(comp.length, 20); central.writeUInt32LE(data.length, 24); central.writeUInt16LE(nameBuf.length, 28);
  central.writeUInt32LE(0x81a40000, 38); central.writeUInt32LE(0, 42);
  const localLen = local.length + nameBuf.length + comp.length;
  const end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0); end.writeUInt16LE(1, 8); end.writeUInt16LE(1, 10);
  end.writeUInt32LE(central.length + nameBuf.length, 12); end.writeUInt32LE(localLen, 16);
  return Buffer.concat([local, nameBuf, comp, central, nameBuf, end]);
}

mkdirSync(out, { recursive: true });
for (const f of readdirSync(out)) if (f.endsWith('.zip')) rmSync(join(out, f));
const data = Buffer.from(html, 'utf8');
const zip = zipOne('index.html', data);
writeFileSync(join(out, ZIP_NAME), zip);
const mb = (n) => (n / 1048576).toFixed(2) + ' MB';
console.log(`crazygames-upload/${ZIP_NAME}: index.html ${mb(data.length)} (zip ${mb(zip.length)})`);
if (process.argv.includes('--html')) {
  writeFileSync(join(out, 'index.html'), data);
  console.log('also wrote crazygames-upload/index.html (for local testing; do not upload it next to the zip)');
}
