/* Redio Life: Lagos corner plus stations across Nigeria, as a grid. The station list lives in stations.js.
   Lagos stations without a link are looked up in the free Radio Browser directory (radio-browser.info);
   found links are cached on the phone for a week. You can also paste your own link for any Lagos station. */
const MIN = 88, MAX = 108;
const REGIONS = [
  ['South West', ['Oyo', 'Ogun', 'Osun', 'Ondo', 'Ekiti']],
  ['South South', ['Rivers', 'Delta', 'Edo', 'Akwa Ibom', 'Cross River', 'Bayelsa']],
  ['South East', ['Anambra', 'Imo', 'Abia', 'Enugu', 'Ebonyi']],
  ['North Central', ['FCT Abuja', 'Plateau', 'Kwara', 'Niger', 'Benue', 'Kogi', 'Nasarawa']],
  ['North West', ['Kano', 'Kaduna', 'Katsina', 'Kebbi', 'Sokoto', 'Zamfara', 'Jigawa']],
  ['North East', ['Bauchi', 'Gombe', 'Adamawa', 'Yobe', 'Borno', 'Taraba']],
];
const API = ['de1', 'de2', 'fi1', 'nl1', 'at1'].map(h => `https://${h}.api.radio-browser.info`);
const OTHER_CITIES = /abuja|kano|port ?harcourt|\bph\b|ibadan|onitsha|enugu|benin|uyo|kaduna|ilorin|osogbo|akure|abeokuta|ekiti|jos|calabar|owerri|warri/i;
const DEAD = ['lunar.citrus3.com:8124', 'edge.mixlr.com/channel/twrez'];   // listed in the directory but checked dead
const $ = id => document.getElementById(id);
function clamp(x, a, b) { return Math.min(b, Math.max(a, x)); }
const store = {
  get(k, d) { try { const v = JSON.parse(localStorage.getItem(k) || 'null'); return v === null ? d : v; } catch (e) { return d; } },
  set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) {} },
};
const slug = t => String(t).toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
const fm = s => s.f ? `${s.f.toFixed(1)} FM` : 'Online';
const place = s => s.page === 'lagos' ? 'Lagos' : [s.city, s.state].filter((x, i, a) => x && a.indexOf(x) === i).join(', ') || 'Nigeria';
// Each station's own page, /s/<link>/ (made when the site is published, by .github/scripts/station-pages.mjs,
// which must name them the same way)
const linkName = s => s.page === 'lagos' ? (s.online ? `${slug(s.name)}-online` : `${slug(s.name)}-${s.f.toFixed(1).replace('.', '-')}`) : `${slug(s.name)}-${slug(s.state || 'nigeria')}`;

/* ---------- All stations, each with an id ---------- */
const STATIONS = [];
const ids = new Set();
function addStation(s) {
  let id = s.id, n = 2;
  while (ids.has(id)) id = `${s.id}-${n++}`;
  ids.add(id);
  Object.assign(s, { id, links: s.links || [], urls: [], ui: 0, url: '' });
  s.q = [s.name, ...(s.f ? [String(s.f)] : [])];
  STATIONS.push(s);
  return s;
}
LAGOS_FM.forEach(s => addStation({ ...s, page: 'lagos', id: 'lagos:' + s.f.toFixed(1) }));
LAGOS_ONLINE.forEach(s => addStation({ ...s, page: 'lagos', online: true, id: 'lagos-online:' + slug(s.name) }));
NIGERIA.forEach(s => addStation({ ...s, page: 'nigeria', id: (slug(s.state) || 'ng') + ':' + slug(s.name) }));
{
  const used = new Set();
  STATIONS.forEach(s => { const b = linkName(s); let k = b, n = 2; while (used.has(k)) k = `${b}-${n++}`; used.add(k); s.link = k; });
}
const lagosFM = s => s.page === 'lagos' && !s.online;
const byF = f => STATIONS.find(s => lagosFM(s) && Math.abs(s.f - f) < .05);
const byId = id => STATIONS.find(s => s.id === id);

/* ---------- Your stations, your links, favourites ---------- */
function customStation(c) {
  return addStation({ f: c.f, name: c.name, page: 'lagos', custom: true, id: 'custom:' + c.f.toFixed(1), url: '' , _url: c.url || '' });
}
(store.get('starlite-custom', []) || []).forEach(c => {
  const f = Math.round(+c.f * 10) / 10;
  if (f >= MIN && f <= MAX && c.name && !byF(f)) { const s = customStation({ f, name: String(c.name).slice(0, 40), url: c.url }); s.url = s._url; s.urls = s.url ? [s.url] : []; }
});
// Your links: keyed by station id now; older ones were keyed by Lagos frequency
const linkStore = store.get('starlite-links-v2', null) || Object.fromEntries(Object.entries(store.get('starlite-links', {})).map(([f, u]) => [(byF(+f) || {}).id, u]).filter(([id]) => id));
STATIONS.forEach(s => { if (!s.custom && typeof linkStore[s.id] === 'string') s.url = linkStore[s.id]; });
function saveCustom() {
  store.set('starlite-custom', STATIONS.filter(s => s.custom).map(s => ({ f: s.f, name: s.name, url: s.url })));
  store.set('starlite-links-v2', Object.fromEntries(STATIONS.filter(s => !s.custom && s.url).map(s => [s.id, s.url])));
}
// Favourites are station ids; older ones were Lagos frequencies (and before that, the preset buttons)
let favs = store.get('starlite-favs', null);
if (!Array.isArray(favs)) favs = store.get('starlite-presets-v2', []) || [];
favs = [...new Set(favs.map(v => typeof v === 'number' ? (byF(v) || {}).id : v).filter(id => id && byId(id)))];
store.set('starlite-favs', favs);
const isFav = s => favs.includes(s.id);
function toggleFav(s) {
  favs = isFav(s) ? favs.filter(id => id !== s.id) : [...favs, s.id];
  store.set('starlite-favs', favs);
  if (navigator.vibrate) navigator.vibrate(20);
  toast(isFav(s) ? `${s.name} added to Favourites` : `${s.name} removed from Favourites`);
  render();
}

/* ---------- Finding streams for Lagos stations without a link ---------- */
async function apiGet(path) {
  for (const base of API) {
    try {
      const r = await fetch(base + path, { signal: AbortSignal.timeout ? AbortSignal.timeout(8000) : undefined });
      if (r.ok) return await r.json();
    } catch (e) {}
  }
  return [];
}
function score(st, s, term) {
  const n = (st.name || '').toLowerCase(), state = (st.state || '').toLowerCase();
  if (!n.includes(s.custom ? term.toLowerCase() : term.toLowerCase().split(' ')[0])) return -99;
  // A bare frequency only counts for a Lagos station or one with the right name, not 92.9 in another city
  if (/^[\d.]+$/.test(term) && !(state.includes('lagos') || n.includes('lagos') || n.includes(s.name.toLowerCase().split(' ')[0]))) return -99;
  let p = 0;
  if (state.includes('lagos') || n.includes('lagos')) p += 4;
  if (s.f && n.includes(String(s.f))) p += 4;
  if (OTHER_CITIES.test(n) || OTHER_CITIES.test(state)) p -= 6;
  if (st.lastcheckok === 1) p += 2;
  p += Math.min(3, Math.log10((st.votes || 0) + 1));
  return p;
}
const known = s => s.url ? [s.url, ...s.links.filter(u => u !== s.url)] : s.links;   // your own link goes first
async function lookup(s) {
  if (s.url || s.links.length) { s.urls = known(s); s.ui = 0; s.dead = false; return; }
  const found = [];
  for (const term of s.q) {
    const list = await apiGet(`/json/stations/search?name=${encodeURIComponent(term)}&countrycode=NG&hidebroken=true&limit=25`);
    list.forEach(st => found.push({ st, p: score(st, s, term) }));
  }
  found.sort((a, b) => b.p - a.p);
  const urls = [];
  for (const { st, p } of found) {
    if (p < 1) continue;
    for (const u of [st.url_resolved, st.url]) {
      if (!u || urls.includes(u)) continue;
      if (location.protocol === 'https:' && u.startsWith('http:')) continue; // phones block http streams on https pages
      if (DEAD.some(d => u.includes(d))) continue;
      urls.push(u);
    }
  }
  s.urls = urls.slice(0, 4); s.ui = 0; s.dead = false;
}
let streamCache = { t: 0, urls: {} };
function saveStreamCache() {
  streamCache.urls = Object.fromEntries(STATIONS.filter(s => lagosFM(s) && !s.links.length && !s.url).map(s => [s.id, s.urls]));
  store.set('starlite-streams-v5', streamCache);
}
async function findStreams() {
  streamCache = store.get('starlite-streams-v5', streamCache);
  const fresh = Date.now() - streamCache.t < 7 * 864e5;
  if (!fresh) streamCache.t = Date.now();
  STATIONS.forEach(s => { if (s.url || s.links.length) s.urls = known(s); });   // these are ready straight away
  render();
  await Promise.all(STATIONS.filter(s => lagosFM(s) && !s.urls.length).map(async s => {
    const cached = fresh && streamCache.urls[s.id];
    if (cached) s.urls = cached; else await lookup(s);
  }));
  saveStreamCache();
  render();
}

/* ---------- Playing ---------- */
const player = new Audio();
player.preload = 'none';
let on = false, sel = null, current = null, status = '', volume = .6;
let page = store.get('starlite-page', 'lagos') === 'nigeria' ? 'nigeria' : 'lagos';
{
  const saved = store.get('starlite-live', null);
  if (saved) {
    volume = clamp(+saved.v, 0, 1); if (isNaN(volume)) volume = .6;
    sel = (saved.id && byId(saved.id)) || (typeof saved.f === 'number' && byF(saved.f)) || null;
  }
}
function saveLive() { store.set('starlite-live', { id: sel ? sel.id : null, v: volume }); }
// A station's own page (or ?s=<id>) opens with that station tuned in, ready to play with one tap:
// browsers don't let a page start sound by itself
const LINKED = (() => {
  let id = document.documentElement.dataset.station;
  if (!id) try { id = new URLSearchParams(location.search).get('s'); } catch (e) {}
  return id ? byId(id) || null : null;
})();
if (LINKED) { sel = LINKED; page = LINKED.page; }
const playable = s => s.urls.length > 0;

/* A stream that never starts, or stalls and never comes back, fires no error, so a watchdog steps in:
   after a while without sound it reloads the same link once, then tries the station's next link,
   and after the last one shows the station as down; tapping the station again tries afresh. */
const START_WAIT = 20000, STALL_WAIT = 25000;
let watchdog = 0, retried = false;
function watch(ms) {
  clearTimeout(watchdog);
  watchdog = ms ? setTimeout(() => {
    watchdog = 0;
    if (!current || status === 'playing') return;
    if (!retried) { retried = true; connect(current, true); } else giveUp();
  }, ms) : 0;
}
function giveUp() {   // this link failed: try the next one, or call the station down
  const s = current; s.ui++; retried = false;
  if (s.ui < s.urls.length) connect(s);
  else { watch(0); s.dead = true; status = 'unavailable'; update(); stopCount(); hit('fail', s); }
}
function connect(s, again) {
  if (s !== counted) stopCount();
  current = s;
  if (!again) retried = false;
  if (!s) { watch(0); player.pause(); player.removeAttribute('src'); player.load(); status = ''; update(); return; }
  status = 'connecting';
  watch(START_WAIT);
  player.src = s.urls[s.ui % s.urls.length];
  player.volume = volume * volume;
  player.play().catch(() => {});
  setMediaSession(s);
  update();
}
player.addEventListener('playing', () => {
  if (!current) return;
  watch(0); retried = false; current.reportedDown = null;
  status = 'playing'; update(); startCount(current);
});
// waiting: the sound has stopped to wait for data. stalled: data stopped arriving (the sound may go on
// from what's already loaded; the watchdog then finds it playing and does nothing).
player.addEventListener('waiting', () => {
  if (!current || status === 'unavailable') return;
  if (status === 'playing') { status = 'buffering'; update(); }
  if (!watchdog) watch(STALL_WAIT);
});
player.addEventListener('stalled', () => { if (current && status !== 'unavailable' && !watchdog) watch(STALL_WAIT); });
player.addEventListener('error', () => {
  if (!current || !player.getAttribute('src')) return;
  giveUp();                                         // try the next link for this station
});

/* ---------- Listener counts for the dashboard (dashboard.html, counted by worker/) ----------
   A station counts as played once it has been on for 15 seconds, so Scan's 12-second stops don't count,
   and then the app checks in every minute while it plays. No cookies; the id below is made fresh each
   time the app opens. The only thing kept on the phone is a yes/no that it's been counted as a user. */
const STATS_URL = location.hostname === 'radio.cybergistplanet.com' ? '/api/hit' : '';
// A random UUID v4 for this visit; older Android WebViews without randomUUID build one from getRandomValues
const visitId = crypto.randomUUID ? crypto.randomUUID() : ([1e7] + -1e3 + -4e3 + -8e3 + -1e11).replace(/[018]/g,
  c => (c ^ crypto.getRandomValues(new Uint8Array(1))[0] & 15 >> c / 4).toString(16));
let counted = null, countTimer = 0, beatTimer = 0;
function hit(t, s, more, beacon) {
  if (!STATS_URL) return;
  const body = JSON.stringify({ t, sid: visitId, ...(s && { id: s.custom ? 'custom' : s.id }), ...more });
  try {
    if (beacon && navigator.sendBeacon) navigator.sendBeacon(STATS_URL, body);
    else fetch(STATS_URL, { method: 'POST', body, keepalive: true, credentials: 'omit' }).catch(() => {});
  } catch (e) {}
}
function startCount(s) {
  if (counted === s || countTimer) return;
  countTimer = setTimeout(() => {
    countTimer = 0;
    if (current !== s || !on) return;
    counted = s; hit('play', s);
    beatTimer = setInterval(() => hit('beat', s), 60000);
  }, 15000);
}
function stopCount(beacon) {
  clearTimeout(countTimer); countTimer = 0;
  if (!counted) return;
  clearInterval(beatTimer); hit('stop', counted, {}, beacon); counted = null;
}
addEventListener('pagehide', () => stopCount(true));
{
  let ref = '';
  try { ref = new URL(document.referrer).hostname; } catch (e) {}
  const first = !store.get('redio-counted', false);
  hit('visit', null, { ref: ref === location.hostname ? '' : ref, ...(first && { first: 1 }) });
  if (first && STATS_URL) store.set('redio-counted', true);
}
// Listening now and users all time, under the dial; refreshed every 2 minutes while the app is on screen
const countsEl = $('counts');
async function showCounts() {
  if (!STATS_URL || document.hidden) return;
  try {
    const r = await fetch('/api/public', { credentials: 'omit' });
    if (!r.ok) return;
    const { live, users } = await r.json();
    if (typeof live !== 'number' || typeof users !== 'number') return;
    const n = x => x.toLocaleString('en-NG');
    $('liveCount').textContent = n(live);
    $('userCount').textContent = n(users);
    countsEl.hidden = false;
  } catch (e) {}
}
showCounts();
setInterval(showCounts, 120000);

// Stations the counter's 5-minute stream check has found down (worker/: down after 2 failed checks in a row).
// They're marked "down" and dimmed, but can still be tried: a station is often back before the next check.
async function loadHealth() {
  if (!STATS_URL || document.hidden) return;
  try {
    const r = await fetch('/api/stats?days=1', { credentials: 'omit' });
    if (!r.ok) return;
    const d = await r.json(), down = (d && d.streams && Array.isArray(d.streams.down)) ? d.streams.down : [];
    const ids = new Map(down.filter(x => x && typeof x.id === 'string').map(x => [x.id, x]));
    STATIONS.forEach(st => {
      const x = ids.get(st.id);
      st.reportedDown = x && !(current === st && status === 'playing') ? { since: +x.since || 0, checked: +x.checked || 0 } : null;
    });
    markTiles();
  } catch (e) {}
}
loadHealth();
setInterval(loadHealth, 600000);
document.addEventListener('visibilitychange', showCounts);

function play(s) {
  if (!s) return;
  if (!playable(s)) return lagosFM(s) ? openSheet(s) : toast(`${s.name} isn't streaming right now`);
  sel = s; on = true; s.dead = false; s.ui = 0;
  connect(s); saveLive();
}
function off() { on = false; stopScan(); connect(null); applyUpdate(); }
// ◀ ▶ and Scan move through the stations on the page the current station is on, in the order shown
function order(p) {
  const list = STATIONS.filter(s => s.page === p && playable(s));
  if (p === 'lagos') return [...list.filter(s => !s.online).sort((a, b) => a.f - b.f), ...list.filter(s => s.online).sort(byName)];
  const rank = st => { const i = REGIONS.findIndex(([, ss]) => ss.includes(st)); return i < 0 ? 99 : i * 10 + REGIONS[i][1].indexOf(st); };
  return list.sort((a, b) => rank(a.state) - rank(b.state) || (a.state || '').localeCompare(b.state || '') || (a.f || 999) - (b.f || 999) || byName(a, b));
}
const byName = (a, b) => a.name.localeCompare(b.name, undefined, { sensitivity: 'base' });
function step(dir) {
  const list = order(sel ? sel.page : page);
  if (!list.length) return;
  const i = list.indexOf(sel);
  play(list[((i < 0 ? (dir > 0 ? -1 : 0) : i) + dir + list.length) % list.length]);
}

function setMediaSession(s) {
  if (!('mediaSession' in navigator)) return;
  navigator.mediaSession.metadata = new MediaMetadata({ title: s.name, artist: `${s.f ? fm(s) + ' · ' : ''}${place(s)}`, album: 'Redio Life' });
}
if ('mediaSession' in navigator) {
  navigator.mediaSession.setActionHandler('nexttrack', () => { stopScan(); step(1); });
  navigator.mediaSession.setActionHandler('previoustrack', () => { stopScan(); step(-1); });
  navigator.mediaSession.setActionHandler('pause', () => { if (on) off(); });
  navigator.mediaSession.setActionHandler('play', () => { if (!on) play(sel || order(page)[0]); });
}

/* ---------- Now-playing panel ---------- */
const radio = $('radio'), eye = $('eye'), powerBtn = $('power'), scanBtn = $('scan'), volKnob = $('volKnob');
/* ---------- Now playing ----------
   The song or show the station is on, from the counter's /api/now (worker/src/now.js), checked every
   30 seconds while a station plays and the radio is on screen. Not every station sends one. */
const nowSong = $('nowSong');
let songTimer = 0, songFor = null, songAsked = false;
function showSong(t) {
  nowSong.textContent = t ? `Now: ${t}` : '';
  nowSong.hidden = !t;
  nowSong.title = t || '';
  if (current && 'mediaSession' in navigator) {
    navigator.mediaSession.metadata = new MediaMetadata(t
      ? { title: t, artist: current.name, album: 'Redio Life' }
      : { title: current.name, artist: `${current.f ? fm(current) + ' · ' : ''}${place(current)}`, album: 'Redio Life' });
  }
}
async function loadSong() {
  const s = current;
  if (!STATS_URL || !s || s.custom || !on || status !== 'playing' || document.hidden) return;
  try {
    const r = await fetch('/api/now?id=' + encodeURIComponent(s.id), { credentials: 'omit' });
    if (!r.ok) return;
    const d = await r.json();
    if (current === s && on) showSong(d && typeof d.title === 'string' ? d.title.slice(0, 100) : null);
  } catch (e) {}
}
function watchSong() {   // follows the station that's on; called from update()
  const s = on && current && !current.custom ? current : null;
  if (s !== songFor) {
    songFor = s; songAsked = false; clearInterval(songTimer); songTimer = 0;
    if (nowSong.textContent) showSong(null);
    if (s) songTimer = setInterval(loadSong, 30000);
  }
  if (s && status === 'playing' && !songAsked) { songAsked = true; loadSong(); }   // first check as soon as it plays
}
document.addEventListener('visibilitychange', () => { if (!document.hidden) loadSong(); });

function update() {
  radio.dataset.on = on;
  powerBtn.setAttribute('aria-pressed', on);
  $('nowName').textContent = sel ? sel.name : 'Pick a station';
  const where = sel ? `${sel.f ? fm(sel) + ' · ' : ''}${place(sel)}` : '';
  $('nowLine').textContent = !on ? (sel ? `${where} · off` : 'Off')
    : status === 'playing' ? `${where} · live`
    : status === 'buffering' ? `${where} · buffering…`
    : status === 'unavailable' ? `${where} · down right now · tap it to try again`
    : `${where} · connecting…`;
  eye.style.setProperty('--gap', (status === 'playing' ? 6 : status === 'unavailable' ? 120 : 70) + 'deg');
  volKnob.style.transform = `rotate(${-135 + volume * 270}deg)`;
  volKnob.setAttribute('aria-valuenow', Math.round(volume * 100));
  player.volume = volume * volume;
  markTiles();
  markFavKey();
  watchSong();
}

/* ---------- Station grid ---------- */
// Drawn stars, not ★ ☆ characters: many TV fonts don't have them and show an empty box
const STAR_PATH = 'M12 2.5l2.9 6.1 6.6.8-4.9 4.6 1.3 6.6L12 17.3l-5.9 3.3 1.3-6.6-4.9-4.6 6.6-.8z';
const STAR_ON = `<svg viewBox="0 0 24 24" aria-hidden="true"><path fill="currentColor" d="${STAR_PATH}"/></svg>`;
const STAR_OFF = `<svg viewBox="0 0 24 24" aria-hidden="true"><path fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round" d="${STAR_PATH}"/></svg>`;
const tiles = new Map();   // station -> [tile elements]
function tile(s) {
  const t = document.createElement('div'), b = document.createElement('button'), star = document.createElement('button');
  t.className = 'tile'; b.className = 'play'; star.className = 'star';
  b.dataset.id = star.dataset.id = s.id;
  const top = document.createElement('b'), nm = document.createElement('span'), eq = document.createElement('div');
  top.textContent = s.f ? s.f.toFixed(1) : s.page === 'nigeria' && s.city ? s.city : 'Online';
  if (!s.f) top.className = 'word';
  nm.textContent = s.name;
  b.title = `${s.name} · ${s.f ? fm(s) + ' · ' : ''}${place(s)}`;
  eq.className = 'eq'; eq.innerHTML = '<i></i><i></i><i></i>';
  b.append(top, nm, eq);
  b.addEventListener('click', () => { stopScan(); if (on && sel === s && status !== 'unavailable') off(); else play(s); });
  b.addEventListener('contextmenu', e => { e.preventDefault(); if (playable(s)) toggleFav(s); });   // long-press on phones
  star.addEventListener('click', () => toggleFav(s));
  if (playable(s)) t.append(b, star); else { t.classList.add('nostream'); t.append(b); }
  if (!tiles.has(s)) tiles.set(s, []);
  tiles.get(s).push(t);
  return t;
}
function el(tag, cls, text) { const e = document.createElement(tag); if (cls) e.className = cls; if (text !== undefined) e.textContent = text; return e; }
function grid(list) { const g = el('div', 'grid'); list.forEach(s => g.appendChild(tile(s))); return g; }
function group(title, count, list, cls = 'group-title') {
  const sec = el('section'), h = el('h2', cls, title);
  if (count !== undefined) h.appendChild(el('small', '', count));
  sec.append(h, grid(list));
  return sec;
}
function render() {
  const keep = focusedTile();
  tiles.clear();
  const box = $('pageBox'); box.textContent = '';
  const q = $('find').value.trim().toLowerCase();
  $('tabLagos').setAttribute('aria-selected', page === 'lagos');
  $('tabNigeria').setAttribute('aria-selected', page === 'nigeria');
  const favList = favs.map(byId).filter(s => s && playable(s));
  $('favBox').hidden = !favList.length || !!q;
  const fg = $('favGrid'); fg.textContent = ''; favList.forEach(s => fg.appendChild(tile(s)));
  $('favCount').textContent = favList.length;

  if (q) {   // search covers every station on both pages
    const hits = STATIONS.filter(s => playable(s) &&
      [s.name, s.city, s.state, s.f ? s.f.toFixed(1) : '', s.page === 'lagos' ? 'lagos' : ''].some(x => x && x.toLowerCase().includes(q)));
    const live = hits.filter(playable);
    box.appendChild(group('Search results', `${live.length} found`, [...order('lagos'), ...order('nigeria')].filter(s => live.includes(s))));
    if (!hits.length) box.appendChild(el('p', 'empty', `Nothing matches “${$('find').value.trim()}”`));
  } else if (page === 'lagos') {
    const fmList = order('lagos').filter(s => !s.online), online = order('lagos').filter(s => s.online);
    box.appendChild(group('Lagos FM', `${fmList.length} stations`, fmList));
    if (!fmList.length) box.lastChild.querySelector('.grid').appendChild(el('p', 'empty', 'Finding stations…'));
    if (online.length) box.appendChild(group('Lagos online stations', `${online.length}`, online));
  } else {
    const all = order('nigeria');
    REGIONS.forEach(([region, states]) => {
      const inRegion = all.filter(s => states.includes(s.state));
      if (!inRegion.length) return;
      const sec = el('section'), h = el('h2', 'region-title', region);
      h.appendChild(el('small', '', `${inRegion.length} stations`));
      sec.appendChild(h);
      states.forEach(st => {
        const list = inRegion.filter(s => s.state === st);
        if (list.length) { sec.appendChild(el('h3', 'state-title', `${st} · ${list.length}`)); sec.appendChild(grid(list)); }
      });
      box.appendChild(sec);
    });
    const rest = all.filter(s => !REGIONS.some(([, ss]) => ss.includes(s.state)));
    if (rest.length) box.appendChild(group('Nationwide & online', `${rest.length} stations`, rest, 'region-title'));
  }
  markTiles();
  restoreFocus(keep);
}
/* Redrawing the grid (a new favourite, streams found, a new page) replaces the tiles. Without this the remote's
   highlight would vanish and the next arrow press would start again from the top of the page. */
function focusedTile() {
  const f = document.activeElement;
  if (!f || !f.dataset || !f.dataset.id) return null;
  return { id: f.dataset.id, star: f.classList.contains('star'), fav: !!f.closest('#favGrid') };
}
function restoreFocus(k) {
  if (!k || (document.activeElement && document.activeElement !== document.body)) return;
  const sel = (where, cls) => document.querySelector(`${where} .${cls}[data-id="${CSS.escape(k.id)}"]`);
  const cls = k.star ? 'star' : 'play';
  const t = sel(k.fav ? '#favGrid' : '#pageBox', cls) || sel(k.fav ? '#pageBox' : '#favGrid', cls) || sel('#pageBox', 'play') || sel('#favGrid', 'play');
  if (t) t.focus({ preventScroll: true }); else if (TV) powerBtn.focus();
}
function markTiles() {
  tiles.forEach((els, s) => els.forEach(t => {
    const isCur = sel === s && on;
    t.classList.toggle('current', isCur);
    t.classList.toggle('live', isCur && status === 'playing');
    t.classList.toggle('down', !!s.dead || (!!s.reportedDown && !(isCur && status === 'playing')));
    const b = t.querySelector('.play'), star = t.querySelector('.star');
    b.setAttribute('aria-pressed', isCur);
    b.title = `${s.name} · ${s.f ? fm(s) + ' · ' : ''}${place(s)}` + (s.reportedDown ? ` · down when last checked${s.reportedDown.checked ? ' at ' + new Date(s.reportedDown.checked * 1000).toLocaleString('en-NG', { hour: 'numeric', minute: '2-digit', day: 'numeric', month: 'short' }) : ''}` : '');
    b.setAttribute('aria-label', playable(s) ? `${s.name}, ${s.f ? fm(s) + ', ' : ''}${place(s)}${s.reportedDown || s.dead ? ', may be down' : ''}${isCur ? ', playing. Tap to switch off' : ''}` : `${s.name} ${fm(s)}, no online stream yet. Tap to add its link`);
    if (star) { star.innerHTML = isFav(s) ? STAR_ON : STAR_OFF; star.setAttribute('aria-pressed', isFav(s)); star.setAttribute('aria-label', `${isFav(s) ? 'Remove' : 'Add'} ${s.name} ${isFav(s) ? 'from' : 'to'} Favourites`); }
  }));
}
$('find').addEventListener('input', render);
function setPage(p) { page = p; store.set('starlite-page', p); render(); }
$('tabLagos').addEventListener('click', () => setPage('lagos'));
$('tabNigeria').addEventListener('click', () => setPage('nigeria'));

/* ---------- Buttons and volume ---------- */
let scanning = false, scanTimer = 0;
function stopScan() {
  if (!scanning) return;
  scanning = false; clearTimeout(scanTimer);
  scanBtn.setAttribute('aria-pressed', 'false'); scanBtn.textContent = 'Scan';
}
function scanStep() { if (!scanning) return; step(1); scanTimer = setTimeout(scanStep, 12000); }
scanBtn.addEventListener('click', () => {
  if (scanning) return stopScan();
  scanning = true; scanBtn.setAttribute('aria-pressed', 'true'); scanBtn.textContent = 'Stop scan';
  scanStep();
});
$('next').addEventListener('click', () => { stopScan(); step(1); });
$('prev').addEventListener('click', () => { stopScan(); step(-1); });
powerBtn.addEventListener('click', () => { stopScan(); if (on) off(); else play(sel && playable(sel) ? sel : order(page)[0]); });

function knobDrag(el, onDelta) {
  let last = null;
  const ang = e => { const r = el.getBoundingClientRect(); return Math.atan2(e.clientY - r.top - r.height / 2, e.clientX - r.left - r.width / 2) * 180 / Math.PI; };
  el.addEventListener('pointerdown', e => { el.setPointerCapture(e.pointerId); last = ang(e); });
  el.addEventListener('pointermove', e => {
    if (last === null) return;
    const a = ang(e); let d = a - last;
    if (d > 180) d -= 360; if (d < -180) d += 360;
    last = a; onDelta(d);
  });
  const end = () => { last = null; saveLive(); };
  el.addEventListener('pointerup', end); el.addEventListener('pointercancel', end);
}
knobDrag(volKnob, d => { volume = clamp(volume + d / 270, 0, 1); update(); });
volKnob.addEventListener('keydown', e => {
  if (e.key === 'ArrowRight' || e.key === 'ArrowUp') { volume = clamp(volume + .05, 0, 1); update(); saveLive(); e.preventDefault(); }
  if (e.key === 'ArrowLeft' || e.key === 'ArrowDown') { volume = clamp(volume - .05, 0, 1); update(); saveLive(); e.preventDefault(); }
});

/* ---------- Share ---------- */
// The Android app has its own share sheet (StarliteApp.share, app 1.7 and later); browsers on phones
// have navigator.share; anywhere else the link is copied.
const SITE = 'https://radio.cybergistplanet.com/';
function shareLink(s) { return s && !s.custom ? `${SITE}s/${s.link}/` : SITE; }
async function share() {
  const s = sel, url = shareLink(s);
  const title = s ? `${s.name} on Redio Life` : 'Redio Life';
  const text = s ? `Listen to ${s.name} (${s.f ? fm(s) + ', ' : ''}${place(s)}) live on Redio Life:` : 'Nigerian radio, live and free, on Redio Life:';
  try {
    if (window.StarliteApp && StarliteApp.share) { StarliteApp.share(title, text, url); return; }
  } catch (e) {}
  if (navigator.share) {
    try { await navigator.share({ title, text, url }); return; }
    catch (e) { if (e && e.name === 'AbortError') return; }
  }
  try { await navigator.clipboard.writeText(`${text} ${url}`); toast('Link copied: paste it into WhatsApp or anywhere'); }
  catch (e) { toast(url); }
}
$('shareKey').addEventListener('click', share);

/* ---------- TV remote ---------- */
const TV = 'tv' in document.documentElement.dataset;
function nudgeVolume(d) {
  volume = clamp(Math.round((volume + d) * 10) / 10, 0, 1); update(); saveLive();
  toast(`Volume ${Math.round(volume * 100)}%`);
}
$('volDown').addEventListener('click', () => nudgeVolume(-.1));
$('volUp').addEventListener('click', () => nudgeVolume(.1));
// Save: adds the station that's playing (or was last played) to Favourites; tiles have no stars on a TV
const favKey = $('favKey');
function markFavKey() {
  const saved = !!sel && isFav(sel);
  favKey.innerHTML = saved ? `${STAR_ON.replace('<svg', '<svg class="star-ico"')} Saved` : `${STAR_OFF.replace('<svg', '<svg class="star-ico"')} Save`;
  favKey.setAttribute('aria-pressed', saved);
  favKey.classList.toggle('saved', saved);
}
favKey.addEventListener('click', () => { if (sel) { toggleFav(sel); markFavKey(); } else toast('Play a station first, then Save it'); });

/* Back, from the app's Back button (redio-life-android calls window.redioBack) or a TV browser's Back key.
   Returns true when the page used it: closes an open box, clears a search, or jumps back to the top.
   Only when there's nothing left to do does Back leave the app. */
function goBack() {
  const open = document.querySelector('dialog[open]');
  if (open) { open.close(); return true; }
  const how = document.querySelector('details.howto[open]');
  if (how) { how.open = false; how.querySelector('summary').focus(); return true; }
  const find = $('find');
  if (find.value) { find.value = ''; render(); find.focus(); return true; }
  const atTop = scrollY < 40 && document.activeElement && $('radio').querySelector('.deck').contains(document.activeElement);
  if (!atTop) { scrollTo({ top: 0 }); powerBtn.focus({ preventScroll: true }); return true; }
  return false;
}
window.redioBack = goBack;
// The remote's play/pause, next and previous keys (the app passes these in as redioMedia)
function media(k) {
  if (k === 'playpause') { if (on) off(); else play(sel && playable(sel) ? sel : order(page)[0]); }
  else if (k === 'play') { if (!on) play(sel && playable(sel) ? sel : order(page)[0]); }
  else if (k === 'pause' || k === 'stop') { if (on) off(); }
  else if (k === 'next') { stopScan(); step(1); }
  else if (k === 'previous') { stopScan(); step(-1); }
}
window.redioMedia = media;
const MEDIA_KEYS = { MediaPlayPause: 'playpause', MediaPlay: 'play', MediaPause: 'pause', MediaStop: 'stop', MediaTrackNext: 'next', MediaTrackPrevious: 'previous' };
document.addEventListener('keydown', e => {
  if (MEDIA_KEYS[e.key]) { media(MEDIA_KEYS[e.key]); e.preventDefault(); return; }
  // Back on TV browsers: LG (461) and Samsung (10009); the Android app sends Back through redioBack instead
  if ((e.key === 'GoBack' || e.key === 'BrowserBack' || e.keyCode === 461 || e.keyCode === 10009) && goBack()) e.preventDefault();
});

const toastEl = $('toast');
let toastTimer = 0;
function toast(msg) {
  toastEl.textContent = msg; toastEl.classList.add('show');
  clearTimeout(toastTimer); toastTimer = setTimeout(() => toastEl.classList.remove('show'), 2400);
}

/* ---------- Add a Lagos station, or paste a link for one ---------- */
const sheet = $('sheet'), inFreq = $('inFreq'), inName = $('inName'), inUrl = $('inUrl'), sheetMsg = $('sheetMsg');
function parseFreq(v) {
  const f = Math.round(parseFloat(String(v).replace(',', '.')) * 10) / 10;
  return f >= MIN && f <= MAX ? f : null;
}
function renderMine() {
  const mine = STATIONS.filter(s => s.custom || s.url).sort((a, b) => (a.f || 0) - (b.f || 0)), ul = $('mine');
  $('mineBox').hidden = !mine.length;
  ul.textContent = '';
  mine.forEach(s => {
    const li = document.createElement('li'), label = document.createElement('span'), del = document.createElement('button');
    label.textContent = `${s.f ? s.f.toFixed(1) + ' ' : ''}${s.name}${!s.custom ? ' · your link' : !s.urls.length ? ' · no stream yet' : ''}`;
    del.type = 'button'; del.textContent = 'Remove'; del.setAttribute('aria-label', s.custom ? `Remove ${s.name}` : `Remove your link for ${s.name}`);
    del.addEventListener('click', () => removeStation(s));
    li.append(label, del); ul.appendChild(li);
  });
}
function removeStation(s) {
  if (current === s) off();
  if (!s.custom) {   // built-in station: just drop your link
    s.url = ''; saveCustom(); renderMine();
    lookup(s).then(() => { saveStreamCache(); render(); });
    return toast(`Removed your link for ${s.name}`);
  }
  STATIONS.splice(STATIONS.indexOf(s), 1); ids.delete(s.id);
  if (sel === s) sel = null;
  favs = favs.filter(id => id !== s.id); store.set('starlite-favs', favs);
  saveCustom(); saveStreamCache(); renderMine(); render(); update();
  toast(`Removed ${s.name}`);
}
function openSheet(s) {
  inFreq.value = s ? s.f.toFixed(1) : ''; inName.value = s ? s.name : ''; inUrl.value = '';
  $('sheetTitle').textContent = s ? `Add a link for ${s.name}` : 'Add a Lagos station';
  sheetMsg.textContent = s ? `Paste the stream link for ${s.name} ${s.f.toFixed(1)} and tap Save.` : '';
  renderMine();
  sheet.showModal();
  (s ? inUrl : inFreq).focus();
}
$('addBtn').addEventListener('click', () => openSheet(null));
$('sheetCancel').addEventListener('click', () => sheet.close());
$('sheetForm').addEventListener('submit', e => {
  e.preventDefault();
  const f = parseFreq(inFreq.value), say = (msg, el) => { sheetMsg.textContent = msg; el.focus(); };
  if (f === null) return say('Type a frequency between 88.0 and 108.0, like 101.1', inFreq);
  const name = inName.value.trim(), url = inUrl.value.trim();
  if (url && !/^https:\/\/\S+$/i.test(url)) return say(/^http:/i.test(url) ? 'Phones block http:// streams in apps and browsers. Find the https:// link for this station.' : 'A stream link starts with https://', inUrl);
  let s = byF(f);
  if (s && !s.custom) {
    if (!url) return say(`${s.name} is already on ${f.toFixed(1)}. Paste its stream link to use your own.`, inUrl);
    if (current === s) off();
    s.url = url; s.urls = known(s); s.ui = 0; s.dead = false;
    saveCustom(); sheet.close(); render(); play(s);
    return toast(`Using your stream link for ${s.name}`);
  }
  if (!name) return say('Give the station a name', inName);
  if (s) {   // same frequency as one of yours: update it
    if (current === s) off();
    s.name = name; s.url = url; s.q = [name, String(f)]; s.urls = url ? [url] : []; s.dead = false;
    toast(`Updated ${name} on ${f.toFixed(1)}`);
  } else {
    s = customStation({ f, name, url }); s.url = url; s.urls = url ? [url] : [];
    toast(url ? `Added ${name} on ${f.toFixed(1)}` : `Added ${name} · looking for its stream…`);
  }
  saveCustom(); sheet.close(); setPage('lagos');
  if (url) return play(s);
  lookup(s).then(() => {
    saveStreamCache(); render();
    if (s.urls.length) { toast(`Found a stream for ${s.name}`); play(s); }
    else toast(`No stream found for ${s.name}. Tap + Add again with its stream link to play it.`);
  });
});

render();
if (LINKED) {
  update();
  toast(`${LINKED.name}: tap On / off or the station to play`);
  // The grid may be redrawn just after start-up, so the tile is looked up when it's time to scroll
  if (!TV) setTimeout(() => {
    const t = document.querySelector(`#pageBox .play[data-id="${CSS.escape(LINKED.id)}"]`);
    if (t && scrollY < 50) t.scrollIntoView({ block: 'center' });
  }, 600);
}
update();
findStreams();
// TV: the station box stays at the top, so keys and stations scroll into view below it, not under it
if (TV && window.ResizeObserver) {
  const frame = document.querySelector('.frame'), root = document.documentElement;
  new ResizeObserver(() => {
    const h = frame.offsetHeight;
    if (!h) return;
    root.style.setProperty('--frame-h', h + 'px');
    // The page is zoomed on TVs; scroll padding is in screen pixels, so scale by the zoom
    const zoom = frame.getBoundingClientRect().height / h;
    root.style.scrollPaddingTop = Math.ceil((parseFloat(getComputedStyle(frame).top) + h + 28) * zoom) + 'px';
  }).observe(frame);
}
if (TV) ((sel && document.querySelector(`#pageBox .play[data-id="${CSS.escape(sel.id)}"]`)) || powerBtn).focus();
/* Full dashboard: opens on top of the radio instead of leaving the page, so the station keeps playing */
{
  const sheet = $('dashSheet'), frame = $('dashFrame');
  $('dashLink').addEventListener('click', e => {
    if (e.ctrlKey || e.metaKey || e.shiftKey || e.button) return;   // opening it in a new tab still works
    e.preventDefault();
    frame.src = 'dashboard.html';
    sheet.showModal();
  });
  $('dashClose').addEventListener('click', () => sheet.close());
  sheet.addEventListener('close', () => { frame.src = 'about:blank'; });   // stops the dashboard refreshing while closed
}

/* Colour themes (the list and applyTheme are in theme.js) */
{
  const pick = $('themePick'), dark = matchMedia('(prefers-color-scheme: dark)');
  THEMES.forEach(([k, label]) => pick.appendChild(new Option(label, k)));
  const saved = store.get('redio-theme', 'classic');
  pick.value = OLD_THEMES[saved] || saved;   // e.g. Midnight is now Night
  if (!pick.value) pick.value = 'classic';
  pick.addEventListener('change', () => { store.set('redio-theme', pick.value); applyTheme(pick.value); });
  dark.addEventListener('change', () => applyTheme(pick.value));   // "Match my phone" switches as the phone does
}
/* Updates: check whenever the app comes back to the front, and switch to a new version once the radio is off */
let updateReady = false;
function applyUpdate() { if (updateReady && !on) location.reload(); }
if ('serviceWorker' in navigator) {
  const hadController = !!navigator.serviceWorker.controller;
  navigator.serviceWorker.register('sw.js', { updateViaCache: 'none' }).then(reg => {
    document.addEventListener('visibilitychange', () => { if (!document.hidden) reg.update().catch(() => {}); });
    setInterval(() => reg.update().catch(() => {}), 30 * 60 * 1000);
  }).catch(() => {});
  navigator.serviceWorker.addEventListener('controllerchange', () => { if (hadController) { updateReady = true; applyUpdate(); } });
}
