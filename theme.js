/* Redio Life colour themes. Loaded in <head> so the chosen colours are there before the page draws.
   The picker itself is wired up in app.js. "classic" is the walnut radio everyone starts with;
   "auto" follows the phone: Day or Night. */
const THEMES = [
  ['classic', 'Redio Life classic'], ['auto', 'Match my phone'], ['day', 'Day'], ['night', 'Night'],
  ['green', 'Naija Green'], ['hacker', 'Hacker Green'], ['blue', 'Classic Blue'], ['sunset', 'Lagos Sunset'],
];
const OLD_THEMES = { light: 'day', midnight: 'night' };   // renamed; other removed themes fall back to classic
function applyTheme(choice) {
  const root = document.documentElement;
  choice = OLD_THEMES[choice] || choice;
  if (!THEMES.some(([k]) => k === choice)) choice = 'classic';
  if (choice === 'auto') choice = matchMedia('(prefers-color-scheme: dark)').matches ? 'night' : 'day';
  if (choice === 'classic') delete root.dataset.theme; else root.dataset.theme = choice;
  const bar = document.querySelector('meta[name="theme-color"]');
  if (bar) bar.content = getComputedStyle(root).getPropertyValue('--walnut-dark').trim() || '#3B2414';
}
try { applyTheme(JSON.parse(localStorage.getItem('redio-theme') || '"classic"')); } catch (e) { applyTheme('classic'); }

/* Televisions: smart TV browsers, Android TV, Fire TV and Chromecast. index.html makes the radio bigger for them.
   ?tv=1 turns it on (and ?tv=0 off) on any screen, to try it out; the choice is remembered. */
(function () {
  let tv = /SmartTV|SMART-TV|Tizen|Web0S|webOS|NetCast|HbbTV|BRAVIA|VIDAA|AFT[A-Z]|CrKey|GoogleTV|Android TV|AndroidTV|Roku|\bTV\b/i.test(navigator.userAgent);
  try {
    const q = new URLSearchParams(location.search).get('tv');
    if (q === '1' || q === '0') localStorage.setItem('redio-tv', q);
    const saved = localStorage.getItem('redio-tv');
    if (saved !== null) tv = saved === '1';
  } catch (e) {}
  if (tv) document.documentElement.dataset.tv = '';
})();
