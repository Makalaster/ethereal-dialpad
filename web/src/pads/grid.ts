import { scaleOf } from '../settings';
import type { PadDef } from './types';

const noteColor = (n: number) => `hsl(${(n / 12) * 300},100%,${n === 0 ? 100 : 50}%)`;

export const gridPad: PadDef = {
  id: 'grid',
  name: 'Grid Pad',
  desc: "Moonblink's Grid: A hue-shifting background overlaid with strings.",
  icon: './icons/gridpad_icon.png',
  create({ ctx, settings }) {
    let touching = false, tx = 0, ty = 0;
    const set = (x: number, y: number, w: number, h: number) => { tx = x / w; ty = 1 - y / h; };
    return {
      frame(w, h) {
        // GridPad.kt crashes on Theremin (empty scale); treat it as a single string per octave.
        const scale = scaleOf(settings) ?? [0];
        const nx = scale.length * settings.octaves + 1;
        const ny = settings.duet ? nx : 0;
        ctx.fillStyle = '#404040'; ctx.fillRect(0, 0, w, h);
        if (touching) {
          const r = (0.5 + 0.5 * (tx - 0.5)) * 255, g = (0.5 + 0.5 * (ty - 0.5)) * 255, b = (0.5 + 0.5 * (0.5 - tx)) * 255;
          ctx.fillStyle = `rgb(${r | 0},${g | 0},${b | 0})`; ctx.fillRect(0, 0, w, h);
          ctx.fillStyle = 'rgba(255,255,255,0.5)';
          ctx.beginPath();
          ctx.arc((w * (0.5 + Math.floor(tx * nx))) / nx, (1 - ty) * h, w / (2 * nx), 0, Math.PI * 2);
          ctx.fill();
        }
        ctx.lineWidth = 1.5 * devicePixelRatio;
        const nw = w / nx;
        for (let s = 0; s < nx; s++) {
          ctx.strokeStyle = noteColor(scale[s % scale.length]);
          ctx.beginPath(); ctx.moveTo(s * nw + nw / 2, 0); ctx.lineTo(s * nw + nw / 2, h); ctx.stroke();
        }
        const nh = h / Math.max(1, ny);
        for (let s = 0; s < ny; s++) {
          ctx.strokeStyle = noteColor(scale[s % scale.length]);
          ctx.beginPath(); ctx.moveTo(0, s * nh + nh / 2); ctx.lineTo(w, s * nh + nh / 2); ctx.stroke();
        }
      },
      down(x, y, w, h) { touching = true; set(x, y, w, h); },
      move: set,
      up() { touching = false; },
    };
  },
};
