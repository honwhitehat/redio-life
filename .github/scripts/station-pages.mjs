// Makes a page for every station, s/<link>/index.html, plus sitemap.xml, in the published copy of the site.
// Run by .github/workflows/copy-to-web.yml after the files are copied: node station-pages.mjs <published folder>
// Each page is the radio itself (index.html) with the station's own title, description and share preview,
// so WhatsApp, Google and others show the station's name. app.js reads data-station and tunes it in.
// Station ids and link names must match app.js (addStation and linkName there).
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import vm from 'node:vm';

const WEB = process.argv[2];
if (!WEB) { console.error('Usage: node station-pages.mjs <published folder>'); process.exit(1); }
const SITE = 'https://radio.cybergistplanet.com/';

const { LAGOS_FM, LAGOS_ONLINE, NIGERIA } = vm.runInNewContext(`${readFileSync(join(WEB, 'stations.js'), 'utf8')}\n;({ LAGOS_FM, LAGOS_ONLINE, NIGERIA })`);
const slug = t => String(t).toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
const place = s => s.page === 'lagos' ? 'Lagos' : [s.city, s.state].filter((x, i, a) => x && a.indexOf(x) === i).join(', ') || 'Nigeria';
const linkName = s => s.page === 'lagos' ? (s.online ? `${slug(s.name)}-online` : `${slug(s.name)}-${s.f.toFixed(1).replace('.', '-')}`) : `${slug(s.name)}-${slug(s.state || 'nigeria')}`;
const esc = t => String(t).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

const stations = [], ids = new Set();
function add(s, base) {
  let id = base, n = 2;
  while (ids.has(id)) id = `${base}-${n++}`;
  ids.add(id);
  stations.push({ ...s, id });
}
LAGOS_FM.forEach(s => add({ ...s, page: 'lagos' }, 'lagos:' + s.f.toFixed(1)));
LAGOS_ONLINE.forEach(s => add({ ...s, page: 'lagos', online: true }, 'lagos-online:' + slug(s.name)));
NIGERIA.forEach(s => add({ ...s, page: 'nigeria' }, (slug(s.state) || 'ng') + ':' + slug(s.name)));
const used = new Set();
stations.forEach(s => { const b = linkName(s); let k = b, n = 2; while (used.has(k)) k = `${b}-${n++}`; used.add(k); s.link = k; });

const home = readFileSync(join(WEB, 'index.html'), 'utf8');
// Replaces exactly one occurrence, so a change to index.html can't silently leave a page half made
function swap(html, find, put) {
  const parts = html.split(find);
  if (parts.length !== 2) throw new Error(`index.html should contain this exactly once: ${find}`);
  return parts.join(put);
}
const meta = (html, attr, name, value) => html.replace(new RegExp(`(<meta ${attr}="${name}" content=")[^"]*(")`), `$1${esc(value)}$2`);

for (const s of stations) {
  const url = `${SITE}s/${s.link}/`;
  const freq = s.f ? `${s.f.toFixed(1)} FM` : 'Online';
  const title = `${s.name} · ${freq} · ${place(s)} | Redio Life`;
  const desc = `Listen to ${s.name} (${freq}, ${place(s)}) live and free on Redio Life: Nigerian radio on your phone, computer or TV. No account, no ads.`;
  let html = home;
  html = swap(html, '<html lang="en">', `<html lang="en" data-station="${esc(s.id)}">`);
  // The page lives in /s/<link>/, so its relative links (app.js, icons, privacy.html) start from the site root
  html = swap(html, '<meta charset="utf-8">', '<meta charset="utf-8">\n<base href="/">');
  html = swap(html, "base-uri 'none'", "base-uri 'self'");
  html = html.replace(/<title>[^<]*<\/title>/, `<title>${esc(title)}</title>`);
  html = swap(html, `<link rel="canonical" href="${SITE}">`, `<link rel="canonical" href="${url}">`);
  html = meta(html, 'name', 'description', desc);
  html = meta(html, 'property', 'og:title', `${s.name} · ${freq} · ${place(s)}`);
  html = meta(html, 'property', 'og:description', desc);
  html = meta(html, 'property', 'og:url', url);
  mkdirSync(join(WEB, 's', s.link), { recursive: true });
  writeFileSync(join(WEB, 's', s.link, 'index.html'), html);
}

const urls = [SITE, `${SITE}privacy.html`, ...stations.map(s => `${SITE}s/${s.link}/`)];
writeFileSync(join(WEB, 'sitemap.xml'), `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
${urls.map(u => `  <url><loc>${esc(u)}</loc></url>`).join('\n')}
</urlset>
`);
console.log(`Made ${stations.length} station pages and sitemap.xml`);
