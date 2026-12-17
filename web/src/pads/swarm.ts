import type { PadDef } from './types';

const N = 100;

export const swarmPad: PadDef = {
  id: 'swarm',
  name: 'Swarm Pad',
  desc: 'A curious cloud of energetic particles.',
  icon: './icons/pointpad_icon.png',
  create({ ctx }) {
    const p = new Float32Array(4 * N);
    let touching = false, tx = 0, ty = 0;
    return {
      frame(w, h) {
        // same integrator as SwarmPad.kt's sparkle()
        const k = 0.975, ax = (1 - k) * tx, ay = (1 - k) * ty, f = 0.875, d = 0.025;
        for (let i = 0; i < N; i++) {
          const o = 4 * i, px = p[o], py = p[o + 1];
          p[o] = p[o + 2]; p[o + 1] = p[o + 3];
          if (touching) {
            p[o + 2] = k * p[o + 2] + ax + (p[o + 2] - px) * f;
            p[o + 3] = k * p[o + 3] + ay + (p[o + 3] - py) * f;
          } else {
            p[o + 2] += (p[o] - px) * f;
            p[o + 3] += (p[o + 1] - py) * f;
          }
          if (Math.random() < 0.1) {
            p[o] = w * Math.random(); p[o + 1] = h * Math.random();
            p[o + 2] = p[o] + d * w * (Math.random() - 0.5);
            p[o + 3] = p[o + 1] + d * h * (Math.random() - 0.5);
          }
        }
        ctx.fillStyle = '#101020'; ctx.fillRect(0, 0, w, h);
        ctx.strokeStyle = 'rgb(255,200,64)'; ctx.lineWidth = 2 * devicePixelRatio;
        ctx.beginPath();
        for (let i = 0; i < N - 1; i++) { const o = 4 * i; ctx.moveTo(p[o], p[o + 1]); ctx.lineTo(p[o + 2], p[o + 3]); }
        ctx.stroke();
      },
      down(x, y) { touching = true; tx = x; ty = y; },
      move(x, y) { tx = x; ty = y; },
      up() { touching = false; },
    };
  },
};
