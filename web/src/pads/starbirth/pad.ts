import { audio } from '../../audio/engine';
import type { PadDef } from '../types';
import { CK, COL, MIX, MIXP, PALS, SL, StarbirthSim, defaultParams, type Star, type Tool } from './sim';

const STORE = 'ed.starbirth';
const CELL_BUDGET = 40000; // same cell count as the original 200x200 field

function loadParams() {
  const P = defaultParams();
  try {
    const o = JSON.parse(localStorage.getItem(STORE) || '{}');
    for (const k in P) if (k in o && typeof o[k] === typeof P[k]) P[k] = o[k];
  } catch { /* defaults */ }
  return P;
}

export const starbirthPad: PadDef = {
  id: 'starbirth',
  name: 'Starbirth',
  desc: 'Paint heat into a nebula. Stars ignite and chime, and novas boom.',
  icon: './icons/starbirth_icon.svg',
  create({ ctx }) {
    const P = loadParams();
    let sim: StarbirthSim | null = null;
    let tool: Tool = 'heat', paused = false, ptr: { x: number; y: number } | null = null, tick = 0;
    let birthTokens = 3, lastT = performance.now();
    const save = () => { try { localStorage.setItem(STORE, JSON.stringify(P)); } catch { /* ignore */ } };

    const birth = (s: Star) => {
      if (!P.chimes || !sim || birthTokens < 1) return;
      birthTokens -= 1;
      // hotter (heavier) stars ring an octave up, red dwarfs an octave down
      const shift = s.m >= 1.6 ? 1 : s.m < 0.45 ? -1 : 0;
      audio.chime(s.x / sim.W, 0.05 + 0.06 * Math.min(1, s.m / 2), 0.9, shift);
    };
    const nova = (s: Star) => {
      if (!P.booms || !sim) return;
      audio.chime(s.x / sim.W, Math.min(0.35, 0.12 + 0.02 * s.m), 3, -1);
    };

    function ensureSim(w: number, h: number) {
      const aspect = w / h;
      if (sim && Math.abs(sim.W / sim.H - aspect) < 0.15) return sim;
      const W = Math.max(40, Math.round(Math.sqrt(CELL_BUDGET * aspect)));
      const H = Math.max(40, Math.round(CELL_BUDGET / W));
      sim = new StarbirthSim(W, H, P);
      sim.onBirth = birth; sim.onNova = nova;
      sim.generate('neb');
      return sim;
    }

    return {
      frame(w, h, dt) {
        const s = ensureSim(w, h);
        const now = performance.now();
        birthTokens = Math.min(3, birthTokens + ((now - lastT) / 1000) * 6); // at most ~6 chimes a second
        lastT = now;
        if (ptr) {
          const placed = s.paint(tool, ptr.x * s.W, ptr.y * s.H, ++tick);
          if (placed) birth(placed);
        }
        if (!paused) for (let k = 0; k < P.speed; k++) s.step();
        s.draw(ctx, w, h);
        if (ptr) {
          ctx.strokeStyle = 'rgba(255,255,255,.5)'; ctx.lineWidth = devicePixelRatio;
          ctx.beginPath(); ctx.arc(ptr.x * w, ptr.y * h, (P.brush * w) / s.W, 0, Math.PI * 2); ctx.stroke();
        }
        void dt;
      },
      down(x, y, w, h) { ptr = { x: x / w, y: y / h }; },
      move(x, y, w, h) { if (ptr) ptr = { x: x / w, y: y / h }; },
      up() { ptr = null; },

      settingsUI(el) {
        const h = (tag: string, attrs: Record<string, string> = {}, text = '') => {
          const e = document.createElement(tag); for (const k in attrs) e.setAttribute(k, attrs[k]); e.textContent = text; return e;
        };
        const section = (title: string) => { const s = h('section', { class: 'sb' }); s.append(h('h3', {}, title)); el.append(s); return s; };
        const buttons = (parent: HTMLElement, items: [string, () => void, boolean?][]) => {
          const row = h('div', { class: 'btnrow' });
          for (const [label, fn, pressed] of items) {
            const b = h('button', pressed === undefined ? {} : { 'aria-pressed': String(pressed) }, label);
            b.onclick = () => { fn(); if (pressed !== undefined) for (const c of row.children) c.setAttribute('aria-pressed', String(c === b)); };
            row.append(b);
          }
          parent.append(row); return row;
        };

        const t = section('Touch paints');
        buttons(t, (['heat', 'gas', 'star'] as Tool[]).map(k => [k === 'star' ? 'Stars' : k[0].toUpperCase() + k.slice(1), () => { tool = k; }, tool === k]));
        const brush = SL.brush;
        t.append(slider('brush', brush));

        const f = section('Field');
        const pauseRow = buttons(f, [
          ['Nebula', () => sim?.generate('neb')], ['Starfield', () => sim?.generate('star')], ['Bar', () => sim?.generate('bar')],
          ['Reset', () => sim?.generate(sim.lastGen)],
          [paused ? 'Resume' : 'Pause', () => { paused = !paused; pauseRow.lastElementChild!.textContent = paused ? 'Resume' : 'Pause'; }],
        ]);

        const snd = section('Star sounds');
        snd.append(check('chimes'), check('booms'));

        const s = section('Simulation');
        for (const k of ['gravity', 'gfreq', 'vortexG', 'vortexP', 'gasDiss', 'heatDiss', 'cooling', 'nova', 'starTemp', 'life', 'maxStars', 'speed'] as const) s.append(slider(k, SL[k]));
        s.append(check('conserve'), check('cull'), check('wrap'));

        const m = section('Star mix');
        buttons(m, Object.keys(MIXP).map(n => [n, () => { MIX.forEach((c, i) => (P['mix' + c[0]] = MIXP[n][i])); save(); }]));

        const d = section('Display');
        d.append(slider('opacity', SL.opacity), check('glow'));
        const pals = h('div', { class: 'btnrow' });
        for (const n in PALS) {
          const c = PALS[n], b = h('button', { class: 'pal', style: `background:linear-gradient(90deg,${c[0]},${c[1]} 40%,${c[2]} 72%,${c[3]})` }, n);
          b.onclick = () => { Object.keys(COL).forEach((k, i) => (P[k] = c[i])); sim?.buildLut(); save(); };
          pals.append(b);
        }
        d.append(pals);

        function slider(k: keyof typeof SL, [label, min, max, step]: readonly [string, number, number, number, number]) {
          const l = h('label', { class: 'sl' }), out = h('output');
          const fmt = (v: number) => (step >= 1 ? String(v | 0) : v.toFixed(step < 0.001 ? 4 : step < 0.01 ? 3 : 2));
          const i = h('input', { type: 'range', min: String(min), max: String(max), step: String(step) }) as HTMLInputElement;
          i.value = String(P[k]); out.textContent = fmt(P[k]);
          i.oninput = () => { P[k] = +i.value; out.textContent = fmt(P[k]); save(); };
          l.append(h('span', {}, label), out, i); return l;
        }
        function check(k: keyof typeof CK) {
          const l = h('label', { class: 'ck' }), i = h('input', { type: 'checkbox' }) as HTMLInputElement;
          i.checked = P[k]; i.onchange = () => { P[k] = i.checked; if (k === 'wrap') sim?.buildNbr(); save(); };
          l.append(i, document.createTextNode(CK[k][0])); return l;
        }
      },
    };
  },
};
