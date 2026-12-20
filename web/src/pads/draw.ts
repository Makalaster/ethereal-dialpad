import type { PadDef } from './types';

export const drawPad: PadDef = {
  id: 'draw',
  name: 'Draw Pad',
  desc: 'Glowing light trails follow you around the pad.',
  icon: './icons/trailpad_icon.png',
  create({ ctx }) {
    const lines: number[][] = [];
    let last: [number, number] | null = null;
    return {
      frame(w, h) {
        ctx.fillStyle = '#000'; ctx.fillRect(0, 0, w, h);
        while (lines.length > 60) lines.shift();
        ctx.strokeStyle = '#fff'; ctx.lineCap = 'round'; ctx.lineWidth = 10 * devicePixelRatio;
        ctx.beginPath();
        for (const [a, b, c, d] of lines) { ctx.moveTo(a, b); ctx.lineTo(c, d); }
        ctx.stroke();
      },
      down(x, y) { last = [x, y]; },
      move(x, y) { if (last) lines.push([last[0], last[1], x, y]); last = [x, y]; },
      up() { lines.length = 0; last = null; },
    };
  },
};
