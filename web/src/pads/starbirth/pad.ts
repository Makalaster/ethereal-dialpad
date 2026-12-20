import { audio } from '../../audio/engine';
import type { PadDef } from '../types';
import { css, mountStarbirth, panelHTML, stageHTML, type StarbirthEvent } from './generated/core.js';

// Starbirth runs as-is from the generated core: its own stage, full-screen control bar and
// side panel. This file only places it in the app and turns its events into sound.

const SOUND_KEY = 'ed.starbirth.sound';
type Sound = { chimes: boolean; booms: boolean };
const loadSound = (): Sound => {
  try { return { chimes: true, booms: true, ...JSON.parse(localStorage.getItem(SOUND_KEY) || '{}') }; } catch { return { chimes: true, booms: true }; }
};

/** Token bucket so a burst of events can't flood the synth. */
const limiter = (perSecond: number, burst: number) => {
  let tokens = burst, last = performance.now();
  return () => {
    const now = performance.now();
    tokens = Math.min(burst, tokens + ((now - last) / 1000) * perSecond); last = now;
    if (tokens < 1) return false;
    tokens -= 1; return true;
  };
};

export const starbirthPad: PadDef = {
  id: 'starbirth',
  name: 'Starbirth',
  desc: 'Paint heat into a nebula. Stars ignite and chime; novas and black holes boom.',
  icon: './icons/starbirth_icon.svg',
  create({ canvas, host, panelHost }) {
    const sound = loadSound();
    const style = document.createElement('style');
    style.textContent = css;
    document.head.append(style);

    // stage: Starbirth's own markup, with the app's shared canvas standing in for its #cv
    const stageRoot = document.createElement('div');
    stageRoot.className = 'sb-root';
    stageRoot.innerHTML = stageHTML;
    stageRoot.querySelector('#cv')!.replaceWith(canvas);
    canvas.id = 'cv';
    canvas.className = '';
    host.prepend(stageRoot);
    const stage = stageRoot.querySelector<HTMLElement>('#stage')!;
    // stay inside the app's window instead of asking the browser for real full screen
    (stage as unknown as { requestFullscreen?: unknown }).requestFullscreen = undefined;

    // settings sheet: app-level sound toggles, then Starbirth's full panel
    const soundBox = document.createElement('section');
    soundBox.innerHTML = '<h3>Star sounds</h3>';
    for (const [k, label] of [['chimes', 'Star births chime'], ['booms', 'Novas, black holes and supernovae boom']] as const) {
      const l = document.createElement('label'), i = document.createElement('input');
      l.className = 'row'; i.type = 'checkbox'; i.checked = sound[k];
      i.onchange = () => { sound[k] = i.checked; try { localStorage.setItem(SOUND_KEY, JSON.stringify(sound)); } catch { /* ignore */ } };
      l.append(Object.assign(document.createElement('span'), { textContent: label }), i);
      soundBox.append(l);
    }
    const panelRoot = document.createElement('div');
    panelRoot.className = 'sb-root sb-panel';
    panelRoot.innerHTML = panelHTML;
    panelHost.append(soundBox, panelRoot);

    const chimeOk = limiter(6, 3), boomOk = limiter(3, 3);
    const events: Record<StarbirthEvent, (x: number, m: number) => void> = {
      nova: (x, m) => audio.chime(x, Math.min(0.3, 0.12 + 0.02 * m), 3, -1),
      burst: (x, m) => { audio.chime(x, Math.min(0.4, 0.2 + 0.004 * m), 5, -2); audio.chime(x, 0.12, 3, -1); },
      merge: x => { audio.chime(x, 0.25, 4, -2); audio.chime(Math.min(1, x + 0.15), 0.15, 4, -1); },
      kilonova: x => { audio.chime(x, 0.25, 3, 1); audio.chime(x, 0.25, 4, -1); },
      supernova: x => audio.chime(x, 0.3, 4, -1),
      flare: x => audio.chime(x, 0.1, 0.5, 2),
    };

    const api = mountStarbirth({
      lockFs: true,
      exit: () => history.back(),
      birth(s, W) {
        if (!sound.chimes || !chimeOk()) return;
        // hotter (heavier) stars ring an octave up, red dwarfs an octave down
        const shift = s.m >= 1.6 ? 1 : s.m < 0.45 ? -1 : 0;
        audio.chime(s.x / W, 0.05 + 0.06 * Math.min(1, s.m / 2), 0.9, shift);
      },
      event(kind, x, _y, m) {
        if (!sound.booms || !boomOk()) return;
        events[kind]?.(x, m);
      },
    });
    api.setFs(true);

    return {
      ownsCanvas: true,
      inputEl: stage,
      frame() { /* Starbirth runs its own frame loop */ },
      down() {}, move() {}, up() {},
      destroy() { api.stop(); style.remove(); },
    };
  },
};
