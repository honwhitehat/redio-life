/* Now playing: the song or show a station is on right now, for the line under the station name.
   Most Redio Life stations stream through Zeno.fm, which has a public live feed of the title per station
   (api.zeno.fm/mounts/metadata/subscribe/<mount>). Other stations may send it inside the stream itself
   (Icecast/Shoutcast "ICY" metadata). Titles are often messy (file names, phone numbers, download-site
   tags), so they're cleaned by rules first, then by a small Workers AI model, and each cleaned title is
   remembered so the AI sees it only once. Nothing about listeners is involved: the counter fetches the
   title from the station, not from anyone's phone. */
import { connect } from 'cloudflare:sockets';

const READ_TIMEOUT = 6000;
const FETCH_PORTS = new Set(['', '443', '8443', '2053', '2083', '2087', '2096']);
const UA = 'RedioLife-NowPlaying/1.0';
const AI_MODEL = '@cf/meta/llama-3.1-8b-instruct-fast';

const withTimeout = (p, ms) => Promise.race([p, new Promise((_, no) => setTimeout(() => no(new Error('timed out')), ms))]);

// Reads from a stream until `enough(bytes)` says it has what it needs, or a limit is reached
async function readUntil(reader, enough, limit = 64 * 1024) {
  let buf = new Uint8Array(0);
  while (buf.length < limit && !enough(buf)) {
    const { value, done } = await withTimeout(reader.read(), READ_TIMEOUT);
    if (done || !value) break;
    const next = new Uint8Array(buf.length + value.length);
    next.set(buf); next.set(value, buf.length); buf = next;
  }
  return buf;
}

// Zeno.fm: the first message of the station's live feed carries the current title
async function zenoTitle(mount) {
  const r = await fetch(`https://api.zeno.fm/mounts/metadata/subscribe/${mount}`, { headers: { 'User-Agent': UA }, signal: AbortSignal.timeout(READ_TIMEOUT) });
  if (!r.ok || !r.body) return null;
  const reader = r.body.getReader(), dec = new TextDecoder();
  try {
    const buf = await readUntil(reader, b => /\ndata:[^\n]*\n/.test('\n' + dec.decode(b)), 16 * 1024);
    const line = ('\n' + dec.decode(buf)).match(/\ndata:([^\n]*)\n/);
    if (!line) return null;
    const d = JSON.parse(line[1]);
    return typeof d.streamTitle === 'string' ? d.streamTitle : null;
  } finally { try { await reader.cancel(); } catch (e) {} }
}

// ICY metadata: after every `metaint` bytes of audio comes one length byte, then that many ×16 bytes of text
function icyFrom(body, metaint) {
  if (!metaint || body.length <= metaint) return null;
  const len = body[metaint] * 16;
  if (!len || body.length < metaint + 1 + len) return null;
  const text = new TextDecoder('utf-8', { fatal: false }).decode(body.subarray(metaint + 1, metaint + 1 + len));
  const m = text.match(/StreamTitle='(.*?)';/s);
  return m ? m[1] : null;
}
const needIcy = metaint => b => b.length > metaint && b.length >= metaint + 1 + b[metaint] * 16;

async function icyTitle(link) {
  const u = new URL(link);
  if (FETCH_PORTS.has(u.port)) {
    const r = await fetch(link, { headers: { 'Icy-MetaData': '1', 'User-Agent': UA }, redirect: 'follow', signal: AbortSignal.timeout(READ_TIMEOUT) });
    const metaint = +r.headers.get('icy-metaint') || 0;
    if (!r.ok || !r.body || !metaint || metaint > 64000) { try { await r.body?.cancel(); } catch (e) {} return null; }
    const reader = r.body.getReader();
    try { return icyFrom(await readUntil(reader, needIcy(metaint), metaint + 4200), metaint); }
    finally { try { await reader.cancel(); } catch (e) {} }
  }
  // Other ports (many Icecast/Shoutcast servers): a direct connection
  const sock = connect({ hostname: u.hostname, port: +u.port }, { secureTransport: u.protocol === 'https:' ? 'on' : 'off' });
  try {
    const w = sock.writable.getWriter();
    await w.write(new TextEncoder().encode(`GET ${u.pathname}${u.search} HTTP/1.0\r\nHost: ${u.host}\r\nIcy-MetaData: 1\r\nUser-Agent: ${UA}\r\n\r\n`));
    const reader = sock.readable.getReader();
    const headEnd = b => { for (let i = 3; i < b.length; i++) if (b[i - 3] === 13 && b[i - 2] === 10 && b[i - 1] === 13 && b[i] === 10) return i + 1; return 0; };
    let buf = await readUntil(reader, b => headEnd(b) > 0, 8192);
    const end = headEnd(buf);
    if (!end) return null;
    const head = new TextDecoder().decode(buf.subarray(0, end));
    const metaint = +((head.match(/\r\nicy-metaint:\s*(\d+)/i) || [])[1] || 0);
    if (!/^(HTTP\/1\.[01]|ICY) 200/.test(head) || !metaint || metaint > 64000) return null;
    let body = buf.subarray(end);
    if (!needIcy(metaint)(body)) {
      const more = await readUntil(reader, b => needIcy(metaint)(concat(body, b)), metaint + 4200);
      body = concat(body, more);
    }
    return icyFrom(body, metaint);
  } finally { try { await sock.close(); } catch (e) {} }
}
function concat(a, b) { const c = new Uint8Array(a.length + b.length); c.set(a); c.set(b, a.length); return c; }

// The raw title for a station: Zeno's feed for Zeno links, otherwise the stream's own metadata
export async function rawTitle(links) {
  for (const link of links.slice(0, 2)) {
    try {
      const zeno = link.match(/^https:\/\/stream\.zeno\.fm\/([a-z0-9]+)/i);
      const t = zeno ? await zenoTitle(zeno[1]) : await icyTitle(link);
      if (t !== null) return t;
    } catch (e) {}
  }
  return null;
}

/* ---------- Cleaning ---------- */
// Titles that say nothing about what's on
const JUNK = /^(unknown|unknown - unknown|live|live broadcast|on air|soft noise|updinfo|advert|advertisement|jingle|station id|azuracast\.com.*|.*is live!?|untitled|track \d+|audio|stream|radio|-)$/i;
const SITES = /(\s*[|]{1,2}\s*|\s+[-–]\s+|\s+)?\b(?:www\.)?[a-z0-9-]+(?:\.[a-z0-9-]+)*\.(?:com|net|org|ng|com\.ng|fm|io|co|tv|info|blog)\b(?:\.ng)?/gi;

export function cleanByRules(raw, stationName) {
  if (typeof raw !== 'string') return null;
  let t = raw;
  if (/^[^ ]*\+[^ ]*$/.test(t) || /%[0-9a-f]{2}/i.test(t)) { try { t = decodeURIComponent(t.replace(/\+/g, ' ')); } catch (e) { t = t.replace(/\+/g, ' '); } }
  if (/\b(advert|advertisement|promo|jingle|snippet|sponsor(ed)?)\b/i.test(t)) return null;
  t = t.replace(/_{2,}/g, ' - ').replace(/_+/g, ' ')
    .replace(SITES, ' ')
    .replace(/[\s|_-]*\b(naijapals|naijaloaded|justnaija|trendybeatz|tooxclusive|notjustok|waploaded|netnaija|9jaflaver|hitstreet|ceenaija|arewablog\w*|naijamusic|spiritnerds|naijasermon)\b/gi, ' ')
    .replace(/\b(?:\+?234|0)[789][01]\d{8}\b/g, ' ')                     // Nigerian phone numbers
    .replace(/\.(mp3|m4a|aac|wav|ogg)\b/gi, ' ')
    .replace(/[([](?:official\s*)?(?:music\s*)?(?:video|audio|lyrics?|visualizer)[^)\]]*[)\]]/gi, ' ')
    .replace(/\b\d{2,3}\s?k(?:bps)?\b/gi, ' ')                             // bitrates like 128k
    .replace(/\bwhatsapp audio\b.*$/i, ' ')
    .replace(/\s*[|]+\s*$/g, ' ')
    .replace(/\s{2,}/g, ' ')
    .replace(/^[\s\-–|:.]+|[\s\-–|:.]+$/g, '')
    .trim();
  // "Artist - Artist - Title" → "Artist - Title"; then a normal dash between artist and title
  const parts = t.split(/\s+[-–]\s+/).filter((p, i, a) => p && !/^unknown( artist)?$/i.test(p) && a.findIndex(q => q.toLowerCase() === p.toLowerCase()) === i);
  t = parts.join(' – ');
  if (!t || t.length < 3 || JUNK.test(t) || /^[\d\s\-–]+$/.test(t)) return null;
  // Just the station saying its own name ("Splash FM Ibadan on Mixlr", "Citizen Voice 97.1FM, Lagos, Nigeria")
  if (stationName) {
    const words = x => x.toLowerCase().replace(/[^a-z0-9.\s]/g, ' ').split(/\s+/).filter(Boolean).map(w => w.replace(/s$/, ''));
    const own = new Set([...words(stationName), 'fm', 'radio', 'live', 'online', 'on', 'mixlr', 'lagos', 'nigeria', 'stream', 'the', 'station', '-']);
    const tw = words(t);
    if (tw.length && tw.filter(w => own.has(w)).length / tw.length >= 0.7) return null;
  }
  return t.length > 90 ? t.slice(0, 87).trimEnd() + '…' : t;
}

// Worth asking the AI: words in capitals, leftovers like "ft." spelled oddly, no clear artist – title split
const MESSY = /^[^A-Z]*$|[A-Z]{4,}|\bft\b|\bfeat\b|\bprod\b|\bpt\b|\bvol\b|\(|\[|\d{4}|\bmix\b|^\S+$/;

// The AI may only tidy: every word it gives back must be in the original title
function faithful(out, raw) {
  const words = s => s.toLowerCase().normalize('NFKD').replace(/[^a-z0-9\s]/g, ' ').split(/\s+/).filter(w => w.length > 2);
  const have = new Set(words(raw)), got = words(out);
  return got.length > 0 && got.filter(w => have.has(w) || ['feat', 'and', 'the', 'part'].includes(w)).length / got.length >= 0.85;
}

export async function cleanByAI(env, raw, ruled) {
  if (!env.AI) return ruled;
  const prompt = `This is the "now playing" text from a Nigerian radio stream:\n${raw}\n\n` +
    'Rewrite it as a clean display line. Use "Artist – Song" for a song (put featured artists as "Artist ft. Other – Song"), ' +
    'or the show or sermon name for talk. Remove website names, phone numbers, file names, video tags and repeated words. ' +
    'Fix capital letters. Do not add or translate anything. If it is not a song or a show (an advert, a test, a station name), answer NONE. ' +
    'Answer with the line only.';
  try {
    const r = await env.AI.run(AI_MODEL, { messages: [{ role: 'user', content: prompt }], max_tokens: 40, temperature: 0 });
    let out = String((r && r.response) || '').split('\n')[0].trim().replace(/^["'“]|["'”]$/g, '').trim();
    if (/^none\.?$/i.test(out)) return null;
    if (!out || out.length > 90 || !faithful(out, raw)) return ruled;
    return out.replace(/\s+-\s+/g, ' – ');
  } catch (e) { return ruled; }
}
export const looksMessy = t => !!t && MESSY.test(t);
