import type { PadDef } from './types';

const IDLE = '#404040';

export const flatPad: PadDef = {
  id: 'flat',
  name: 'Flat Pad',
  desc: 'A simple background panel that tastefully shifts in hue.',
  icon: './icons/basicpad_icon.png',
  create({ ctx }) {
    let color = IDLE;
    const setColor = (x: number, y: number, w: number, h: number) => {
      const u = Math.min(1, Math.max(0, x / w)), v = Math.min(1, Math.max(0, y / h));
      const r = (128 + 128 * (u - 0.5)) | 0, g = (128 + 128 * (v - 0.5)) | 0, b = (128 + 128 * (0.5 - u)) | 0;
      color = `rgb(${r},${g},${b})`;
    };
    return {
      frame(w, h) { ctx.fillStyle = color; ctx.fillRect(0, 0, w, h); },
      down: setColor,
      move: setColor,
      up() { color = IDLE; },
      // FlatPad.kt does not invert y (louder / higher towards the bottom); kept as-is.
      toSynth: (x, y, w, h) => [Math.min(1, Math.max(0, x / w)), Math.min(1, Math.max(0, y / h))],
    };
  },
};
