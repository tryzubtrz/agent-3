import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const VENDOR = path.join(ROOT, 'vendor');
const FONTS = path.join(VENDOR, 'fonts');
fs.mkdirSync(FONTS, { recursive: true });

const SCRIPTS = [
  ['telegram-web-app.js', 'https://telegram.org/js/telegram-web-app.js'],
  ['react.production.min.js', 'https://unpkg.com/react@18.3.1/umd/react.production.min.js'],
  ['react-dom.production.min.js', 'https://unpkg.com/react-dom@18.3.1/umd/react-dom.production.min.js'],
  ['babel.min.js', 'https://unpkg.com/@babel/standalone@7.26.4/babel.min.js'],
];

for (const [name, url] of SCRIPTS) {
  const res = await fetch(url);
  if (!res.ok) throw new Error(`${url} -> ${res.status}`);
  const buf = Buffer.from(await res.arrayBuffer());
  fs.writeFileSync(path.join(VENDOR, name), buf);
  console.log(`${name} (${buf.length} bytes)`);
}

const CSS_URL = 'https://fonts.googleapis.com/css2?family=Archivo+Black&family=Manrope:wght@400;500;600;700;800&family=JetBrains+Mono:wght@500;700&display=swap';
const UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0 Safari/537.36';
const KEEP = new Set(['latin', 'latin-ext', 'cyrillic', 'cyrillic-ext']);

const css = await (await fetch(CSS_URL, { headers: { 'User-Agent': UA } })).text();
let out = '';
let count = 0;
for (const chunk of css.split('/*').slice(1)) {
  const block = '/*' + chunk;
  const subset = (block.match(/^\/\*\s*([\w-]+)\s*\*\//) || [])[1];
  if (!KEEP.has(subset)) continue;
  const url = (block.match(/url\((https:\/\/[^)]+\.woff2)\)/) || [])[1];
  const family = (block.match(/font-family:\s*'([^']+)'/) || [])[1];
  const weight = (block.match(/font-weight:\s*(\d+)/) || [])[1];
  if (!url || !family || !weight) continue;
  const name = `${family.replace(/\s+/g, '')}-${weight}-${subset}.woff2`;
  const buf = Buffer.from(await (await fetch(url, { headers: { 'User-Agent': UA } })).arrayBuffer());
  fs.writeFileSync(path.join(FONTS, name), buf);
  out += block.replace(url, `fonts/${name}`).trim() + '\n';
  count += 1;
}
fs.writeFileSync(path.join(VENDOR, 'fonts.css'), out);
console.log(`fonts: ${count} files`);
console.log('vendor ready — run: node server.js');
