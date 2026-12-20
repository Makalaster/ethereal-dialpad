// Generates src/pads/starbirth/generated/core.js from vendor/starbirth.html, the Starbirth
// page exactly as published. To pick up a new Starbirth version: replace vendor/starbirth.html
// with the new page, update VERSION below, and run `npm run sync:starbirth`.
//
// The page's code is kept as-is. This script only:
//  - pulls out its CSS (scoped under .sb-root so it can't restyle the rest of the app),
//    the stage markup and the side panel markup,
//  - wraps its script in mountStarbirth(hooks), with listeners and timers that unmount cleanly,
//  - inserts a few one-line hooks so the pad can play star births, novas and other events.
// Every insertion is anchored on an exact snippet of the page. If Starbirth changes one of those
// snippets, the script stops with an error naming it, instead of producing a silently broken pad.

import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const VERSION = '1797784165-5845';
const ARTIFACT = 'cf9e08bf-d7c2-43be-8deb-63ed975fdcce';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const html = readFileSync(resolve(root, 'vendor/starbirth.html'), 'utf8');

// ---------- markup ----------
const stageM = html.match(/<div id="stage">[\s\S]*?<\/div>\s*<\/section>/);
const asideM = html.match(/<aside>[\s\S]*<\/aside>/);
if (!stageM || !asideM) throw new Error('Could not find #stage or <aside> in vendor/starbirth.html');
const stageHTML = stageM[0].replace(/<\/section>$/, '').trim();
const panelHTML = asideM[0];

// ---------- css ----------
const css = [...html.matchAll(/<style>([\s\S]*?)<\/style>/g)].map(m => m[1]).join('\n');
function scope(sel) {
  return sel.split(',').map(s => {
    s = s.trim();
    if (!s) return s;
    if (/^(:root|html|body)$/.test(s)) return '.sb-root';
    if (/^(header|main)\b/.test(s)) return null; // the page's own header and layout aren't used
    return '.sb-root ' + s;
  }).filter(Boolean).join(',');
}
function scopeCss(src) {
  let out = '', i = 0;
  while (i < src.length) {
    const open = src.indexOf('{', i);
    if (open < 0) break;
    const head = src.slice(i, open).trim();
    // find the matching close brace
    let depth = 1, j = open + 1;
    while (depth && j < src.length) { if (src[j] === '{') depth++; else if (src[j] === '}') depth--; j++; }
    const body = src.slice(open + 1, j - 1);
    if (head.startsWith('@media') || head.startsWith('@supports')) out += `${head}{${scopeCss(body)}}\n`;
    else if (head.startsWith('@')) out += `${head}{${body}}\n`;
    else { const s = scope(head); if (s) out += `${s}{${body}}\n`; }
    i = j;
  }
  return out;
}
const scopedCss = scopeCss(css);

// ---------- script ----------
const scripts = [...html.matchAll(/<script>([\s\S]*?)<\/script>/g)];
let js = scripts[scripts.length - 1][1];

function patch(find, replace, label) {
  const n = js.split(find).length - 1;
  if (n !== 1) throw new Error(`Starbirth sync: anchor for "${label}" found ${n} times (expected 1):\n  ${find}`);
  js = js.replace(find, () => replace);
}

// event hooks
patch('function addStar(x,y,m){const s={x,y,m,age:0,life:lifeOf(m),giant:false,T:teff(m)};stars.push(s);',
  'function addStar(x,y,m){const s={x,y,m,age:0,life:lifeOf(m),giant:false,T:teff(m)};stars.push(s);hooks.birth?.(s,W,H);', 'star birth');
patch('if(s.m>=2){ // nova', "if(s.m>=2){hooks.event?.('nova',s.x/W,s.y/H,s.m); // nova", 'nova');
patch('function holeBurst(b){', "function holeBurst(b){hooks.event?.('burst',b.x/W,b.y/H,b.m);", 'black hole burst');
patch('function merge(A,B){', "function merge(A,B){hooks.event?.('merge',A.x/W,A.y/H,A.m+B.m);", 'black hole merger');
patch('function kilonova(o,b){', "function kilonova(o,b){hooks.event?.('kilonova',o.x/W,o.y/H,b.m);", 'kilonova');
patch('wdSNs++;lastWdSN=tick;', "wdSNs++;lastWdSN=tick;hooks.event?.('supernova',d.x/W,d.y/H,d.m);", 'white dwarf supernova');
patch('g.flare=1;', "g.flare=1;hooks.event?.('flare',g.x/W,g.y/H,1);", 'magnetar flare');

// inside the app the field is always full screen, and Exit goes back to the pad list
patch('function setFs(on){', 'function setFs(on){if(hooks.lockFs)on=true;', 'full screen lock');
patch("$('fsExit').onclick=()=>setFs(false);", "$('fsExit').onclick=()=>hooks.exit?hooks.exit():setFs(false);", 'exit button');

// lifecycle: stop the frame loop on unmount, and start without the artifact runtime
patch('function loop(now){requestAnimationFrame(loop);', 'function loop(now){if(__stopped)return;requestAnimationFrame(loop);', 'frame loop');
patch('hot?.ready?hot.ready(start):start(hot?.data??{});',
  `start({});
return {
 setFs, setPause, setTool,
 get paused(){return paused},
 stop(){__stopped=true;try{saveRemembered()}catch{}for(const f of __offs)f();__offs.length=0;if(wakeLk){try{wakeLk.release()}catch{}wakeLk=null}if(window.starbirth&&window.starbirth.P===P)window.starbirth=undefined}
};`, 'startup');

// window/document listeners and timers are tracked so unmounting removes them
js = js
  .replace(/\bwindow\.addEventListener\(/g, '__on(window,')
  .replace(/\bdocument\.addEventListener\(/g, '__on(document,')
  .replace(/(^|[^.\w$])addEventListener\(/gm, '$1__on(window,')
  .replace(/(^|[^.\w$])setInterval\(/gm, '$1__every(');

const out = `// GENERATED by scripts/sync-starbirth.mjs from vendor/starbirth.html. Do not edit by hand.
// Starbirth artifact ${ARTIFACT}, version ${VERSION}.
/* eslint-disable */
// @ts-nocheck

export const STARBIRTH_VERSION = ${JSON.stringify(VERSION)};
export const css = ${JSON.stringify(scopedCss)};
export const stageHTML = ${JSON.stringify(stageHTML)};
export const panelHTML = ${JSON.stringify(panelHTML)};

/**
 * Runs Starbirth. The stage and panel markup must already be in the document, and the
 * canvas with id "cv" inside the stage is the one it draws on.
 */
export function mountStarbirth(hooks = {}) {
let __stopped = false;
const __offs = [];
const __on = (t, ...a) => { t.addEventListener(...a); __offs.push(() => t.removeEventListener(...a)); };
const __every = (f, ms) => { const id = setInterval(f, ms); __offs.push(() => clearInterval(id)); return id; };
${js}
}
`;

const dest = resolve(root, 'src/pads/starbirth/generated/core.js');
mkdirSync(dirname(dest), { recursive: true });
writeFileSync(dest, out);
console.log(`Starbirth ${VERSION}: wrote ${dest.replace(root + '/', '')} (${(out.length / 1024).toFixed(0)} KB)`);
