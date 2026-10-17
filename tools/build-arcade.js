// Build the single-file Games Arcade copy of Carnival Games from a Vite dist/ folder.
//   node build-arcade.js <dist dir> <out.html>
// - inlines the one JS bundle (function replacement, so "$$", "$&", "$`" in the bundle stay intact)
// - drops every outside request: Google Fonts (system-font fallback), icon/manifest links,
//   service-worker registration (the Arcade copy must not install a service worker)
// - adds a self-contained data-URI favicon
const fs = require('fs');
const path = require('path');
const [, , distDir, outFile] = process.argv;
if (!distDir || !outFile) { console.error('usage: node build-arcade.js <dist> <out.html>'); process.exit(1); }

let html = fs.readFileSync(path.join(distDir, 'index.html'), 'utf8').replace(/\r\n/g, '\n');
const tagRe = /<script type="module" crossorigin src="\.\/assets\/(index-[\w-]+\.js)"><\/script>/;
const m = tagRe.exec(html);
if (!m) throw new Error('bundle <script> tag not found');
let js = fs.readFileSync(path.join(distDir, 'assets', m[1]), 'utf8').replace(/\r\n/g, '\n');
if (/<\/script/i.test(js)) js = js.replace(/<\/script/gi, () => '<\\/script');
if (/<!--/.test(js)) throw new Error('bundle contains <!-- ; would need escaping');

const must = (re, what) => {
  const before = html;
  html = html.replace(re, () => '');
  if (html === before) throw new Error('expected to remove ' + what);
};
must(/\s*<link rel="preconnect"[^>]*>/g, 'preconnect links');
must(/\s*<link\s+href="https:\/\/fonts\.googleapis\.com[^>]*>/, 'Google Fonts stylesheet');
must(/\s*<link rel="icon"[^>]*>/, 'icon link');
must(/\s*<link rel="apple-touch-icon"[^>]*>/, 'apple-touch-icon link');
must(/\s*<link rel="manifest"[^>]*>/, 'manifest link');
must(/\s*<script>\s*if \('serviceWorker' in navigator\)[\s\S]*?<\/script>/, 'service worker registration');

const favicon = `<link rel="icon" href="data:image/svg+xml,<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 100 100'><text y='.9em' font-size='90'>🎪</text></svg>" />`;
html = html.replace('<title>Carnival Games</title>', () => `<title>Carnival Games</title>\n    ${favicon}`);
html = html.replace(tagRe, () => `<script type="module">\n${js}\n</script>`);

const header = [
  '<!-- CONCEPT: Carnival-themed kids arcade (Phaser). Multiple mini-games: basketball, spin reels, guess number, ring toss, critter boop, prize wheel, duck gallery. -->',
  '<!-- REBUILT [2026-10-16]: from the play-carnival.netlify.app source (Drive repo, commit 37736d1, incl. the Home-mid-spin fix for Slots and Spin the Wheel) plus the Arcade deep links ported into the source: open as <file>#game=<id> to boot straight into one game (ids: basketball, slots, guess-number, ring-toss, whack-a-mole, spin-wheel, duck-gallery). No hash = normal hub. Inlined single JS bundle; Google Fonts dropped (system-font fallback); no service worker; self-contained favicon. -->',
].join('\n');
html = header + '\n' + html;

if (/https?:\/\/(?!www\.w3\.org)/.test(html.replace(js, ''))) console.warn('WARNING: an absolute URL is left in the page shell');
fs.writeFileSync(outFile, html);
console.log('wrote', outFile, html.length, 'bytes; bundle', m[1], js.length, 'bytes');
