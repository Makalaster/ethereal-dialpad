import './styles.css';
import { audio } from './audio/engine';
import { drawPad } from './pads/draw';
import { flatPad } from './pads/flat';
import { gridPad } from './pads/grid';
import { starbirthPad } from './pads/starbirth/pad';
import { swarmPad } from './pads/swarm';
import type { PadDef, PadInstance } from './pads/types';
import { QUANTIZERS, loadSettings, saveSettings, type PadSettings, type QuantizerName } from './settings';

const PADS: PadDef[] = [flatPad, drawPad, swarmPad, gridPad, starbirthPad];
const app = document.getElementById('app')!;

const el = <K extends keyof HTMLElementTagNameMap>(tag: K, attrs: Record<string, string> = {}, ...kids: (Node | string)[]) => {
  const e = document.createElement(tag);
  for (const k in attrs) e.setAttribute(k, attrs[k]);
  e.append(...kids);
  return e;
};
const icon = (name: 'back' | 'info' | 'more' | 'chev') => {
  const d = {
    back: 'M20 11H7.83l5.59-5.59L12 4l-8 8 8 8 1.41-1.41L7.83 13H20v-2z',
    info: 'M12 2a10 10 0 100 20 10 10 0 000-20zm1 15h-2v-6h2v6zm0-8h-2V7h2v2z',
    more: 'M12 8a2 2 0 100-4 2 2 0 000 4zm0 2a2 2 0 100 4 2 2 0 000-4zm0 6a2 2 0 100 4 2 2 0 000-4z',
    chev: 'M10 6L8.59 7.41 13.17 12l-4.58 4.59L10 18l6-6z',
  }[name];
  const s = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  s.setAttribute('viewBox', '0 0 24 24'); s.setAttribute('aria-hidden', 'true');
  s.innerHTML = `<path d="${d}"/>`;
  return s;
};
const iconButton = (name: Parameters<typeof icon>[0], label: string, onclick: () => void) => {
  const b = el('button', { class: 'icon', 'aria-label': label }, icon(name));
  b.onclick = onclick;
  return b;
};

let cleanup: (() => void) | null = null;

function route() {
  cleanup?.(); cleanup = null;
  app.replaceChildren();
  const h = location.hash;
  if (h.startsWith('#/pad/')) {
    const pad = PADS.find(p => p.id === h.slice(6));
    if (pad) return showPad(pad);
  }
  if (h === '#/about') return showAbout();
  showHome();
}

function showHome() {
  const bar = el('header', { class: 'bar' }, el('h1', {}, 'Ethereal Dialpad'), iconButton('info', 'About', () => (location.hash = '#/about')));
  const list = el('ul', { class: 'pads' });
  for (const p of PADS) {
    const a = el('a', { href: `#/pad/${p.id}` },
      el('img', { src: p.icon, alt: '', width: '64', height: '64' }),
      el('span', {}, el('strong', {}, p.name), el('span', {}, p.desc)),
      icon('chev'));
    list.append(el('li', {}, a));
  }
  app.append(bar, el('main', { class: 'home' }, list));
}

function showAbout() {
  const latency = el('p', { class: 'latency' }, 'Play a pad once to measure audio output latency.');
  const c = audio.ctx;
  if (c) {
    const base = (c.baseLatency || 0) * 1000, out = ((c as AudioContext & { outputLatency?: number }).outputLatency || 0) * 1000;
    latency.textContent = `Audio latency reported by this device: ${(base + out).toFixed(0)} ms ` +
      `(processing ${base.toFixed(0)} ms + output ${out ? out.toFixed(0) + ' ms' : 'not reported'}), at ${c.sampleRate} Hz. ` +
      'Touch input and the screen add more on top of this.';
  }
  app.append(
    el('header', { class: 'bar' }, iconButton('back', 'Back', () => history.back()), el('h1', {}, 'Welcome!')),
    el('main', { class: 'about' },
      el('p', {}, 'Each pad is a sandbox in which to play with lights and sounds.'),
      el('p', {}, 'To bring up the settings for a pad, tap the screen once, then tap the three dots button in the top right corner.'),
      el('p', {}, 'Settings apply to each pad individually, so you can customize each to sound exactly how you like.'),
      el('p', {}, 'Based on the original Ethereal Dialpad by Adam Smith.'),
      latency));
}

function showPad(def: PadDef) {
  const settings: PadSettings = loadSettings(def.id);
  audio.applySettings(settings);

  const canvas = el('canvas', { class: 'pad' });
  const ctx = canvas.getContext('2d', { alpha: false })!;

  const bar = el('header', { class: 'bar overlay', hidden: '' },
    iconButton('back', 'Go back', () => history.back()), el('h1', {}, def.name), iconButton('more', 'Show settings', () => openSheet()));
  const synthBox = el('section', {});
  const padBox = el('div', { class: 'padbox' });
  const sheet = el('div', { class: 'sheet', hidden: '' }, el('div', { class: 'grab' }), synthBox, padBox);
  const scrim = el('div', { class: 'scrim', hidden: '' });
  app.append(bar, scrim, sheet);

  const pad: PadInstance = def.create({ canvas, ctx, settings, host: app, panelHost: padBox });
  if (!canvas.isConnected) app.prepend(canvas);
  pad.settingsUI?.(padBox);

  let hideTimer = 0;
  const showBar = (v: boolean) => {
    bar.hidden = !v; clearTimeout(hideTimer);
    if (v && sheet.hidden) hideTimer = window.setTimeout(() => showBar(false), 5000);
  };

  // --- canvas sizing: one canvas, device pixels (unless the pad manages it) ---
  let w = 1, h = 1;
  const resize = () => {
    if (pad.ownsCanvas) return;
    const d = Math.min(2, devicePixelRatio || 1);
    w = canvas.width = Math.max(1, Math.round(canvas.clientWidth * d));
    h = canvas.height = Math.max(1, Math.round(canvas.clientHeight * d));
  };
  const ro = new ResizeObserver(resize); ro.observe(canvas); resize();

  // --- touch: one voice, like the Kotlin app ---
  const input = pad.inputEl ?? canvas;
  let active: number | null = null, downAt = 0, downX = 0, downY = 0, moved = false;
  const pos = (e: PointerEvent): [number, number] => {
    if (pad.ownsCanvas) { w = canvas.width || 1; h = canvas.height || 1; }
    const r = canvas.getBoundingClientRect();
    return [((e.clientX - r.left) / r.width) * w, ((e.clientY - r.top) / r.height) * h];
  };
  const toSynth = (x: number, y: number) => pad.toSynth?.(x, y, w, h) ?? [Math.min(1, Math.max(0, x / w)), Math.min(1, Math.max(0, 1 - y / h))];
  input.addEventListener('pointerdown', e => {
    // only touches on the field itself play; buttons and panels drawn over it don't
    if (active !== null || e.target !== canvas) return;
    active = e.pointerId; input.setPointerCapture(e.pointerId);
    void audio.unlock();
    const [x, y] = pos(e);
    downAt = performance.now(); downX = e.clientX; downY = e.clientY; moved = false;
    audio.primaryOn(); audio.primaryXY(...toSynth(x, y));
    pad.down(x, y, w, h);
  });
  input.addEventListener('pointermove', e => {
    if (e.pointerId !== active) return;
    if (Math.hypot(e.clientX - downX, e.clientY - downY) > 10) moved = true;
    const [x, y] = pos(e);
    audio.primaryXY(...toSynth(x, y));
    pad.move(x, y, w, h);
  });
  const end = (e: PointerEvent) => {
    if (e.pointerId !== active) return;
    active = null;
    audio.primaryOff(); pad.up();
    if (!moved && performance.now() - downAt < 250 && e.type === 'pointerup') showBar(bar.hidden);
  };
  input.addEventListener('pointerup', end);
  input.addEventListener('pointercancel', end);

  // --- settings sheet ---
  const changed = () => { saveSettings(def.id, settings); audio.applySettings(settings); pad.settingsChanged?.(); };
  const select = (label: string, opts: string[], value: string, on: (v: string) => void) => {
    const s = el('select');
    for (const o of opts) s.append(el('option', o === value ? { selected: '' } : {}, o));
    s.onchange = () => { on(s.value); changed(); };
    return el('label', { class: 'row' }, el('span', {}, label), s);
  };
  const check = (label: string, key: 'delay' | 'flange' | 'softEnvelope' | 'softTimbre' | 'duet', hint = '') => {
    const i = el('input', { type: 'checkbox' }); i.checked = settings[key];
    i.onchange = () => { settings[key] = i.checked; changed(); };
    return el('label', { class: 'row' }, el('span', {}, label, hint ? el('small', {}, hint) : ''), i);
  };
  synthBox.append(
    el('h3', {}, 'Synth'),
    select('Pitch quantizer', Object.keys(QUANTIZERS), settings.quantizer, v => (settings.quantizer = v as QuantizerName)),
    select('Octaves', ['1', '2', '3', '4'], String(settings.octaves), v => (settings.octaves = +v)),
    check('Delay effect', 'delay'),
    check('Flange effect', 'flange'),
    check('Soft envelope', 'softEnvelope'),
    check('Soft timbre', 'softTimbre'),
    check('Duet', 'duet', 'On: pitch A vs. pitch B. Off: pitch vs. volume.'));
  function openSheet() {
    sheet.hidden = false; scrim.hidden = false;
    clearTimeout(hideTimer);
  }
  scrim.onclick = () => { sheet.hidden = true; scrim.hidden = true; showBar(true); };

  // --- frame loop ---
  let raf = 0, last = performance.now();
  const loop = (t: number) => {
    if (!pad.ownsCanvas) pad.frame(w, h, Math.min(0.1, (t - last) / 1000));
    last = t;
    raf = requestAnimationFrame(loop);
  };
  raf = requestAnimationFrame(loop);

  cleanup = () => {
    cancelAnimationFrame(raf); ro.disconnect(); clearTimeout(hideTimer);
    audio.primaryOff(); audio.silence(); pad.destroy?.();
  };
}

addEventListener('hashchange', route);
route();
