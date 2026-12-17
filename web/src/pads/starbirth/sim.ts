// Starbirth simulation, ported from the standalone Starbirth page
// (claude.ai artifact cf9e08bf-d7c2-43be-8deb-63ed975fdcce, version 1797478041-1f3c).
// Keep the step()/draw() bodies line-for-line with the artifact so its later changes diff cleanly.
// The physics is unchanged;
// the grid size is now a parameter so the field can match a phone's aspect ratio, and the
// sim reports star births and novas so the pad can play them.

export const SL = {
  brush: ['Brush size', 2, 20, 1, 6],
  gravity: ['Gravity strength', 0, 3, 0.05, 1],
  gfreq: ['Gravity frequency', 0.1, 1, 0.05, 1],
  vortexG: ['Vortex gravity', 0, 2, 0.01, 0],
  vortexP: ['Vortex pressure constant', 0, 3, 0.05, 1],
  gasDiss: ['Gas dissipation', 0, 0.4, 0.005, 0.15],
  heatDiss: ['Heat dissipation', 0, 0.1, 0.001, 0.005],
  cooling: ['Global cooling rate', 0, 0.005, 0.0001, 0.0003],
  nova: ['Nova energy', 0, 0.5, 0.005, 0.05],
  starTemp: ['Star temperature', 0, 3, 0.05, 1],
  life: ['Star lifespan', 0.1, 5, 0.1, 1],
  maxStars: ['Max star count', 50, 3000, 10, 750],
  speed: ['Sim speed', 1, 6, 1, 2],
  opacity: ['Gas opacity', 0, 1, 0.01, 0.85],
} as const satisfies Record<string, readonly [string, number, number, number, number]>;

export const CK = {
  conserve: ['Conserve mass', true],
  cull: ['Cull red giants', true],
  wrap: ['Wrap edges', false],
  glow: ['Star glow', false],
  chimes: ['Star births chime', true],
  booms: ['Novas boom', true],
} as const satisfies Record<string, readonly [string, boolean]>;

export const COL = {
  cVoid: ['Space', '#00000a'],
  cLow: ['Cool gas', '#2a38ff'],
  cHigh: ['Warm gas', '#ff26c8'],
  cHeat: ['Hot gas', '#ffb21f'],
} as const;

export const PALS: Record<string, string[]> = {
  Original: ['#00000a', '#2a38ff', '#ff26c8', '#ffb21f'],
  Emerald: ['#010806', '#0fa36a', '#d4ff4a', '#fff3b0'],
  Crimson: ['#080104', '#b0103a', '#ff7a2a', '#ffe9a0'],
  Violet: ['#05020c', '#6a2cff', '#ff4fd8', '#c9fbff'],
  Ice: ['#01040a', '#1f6fd6', '#7fe6ff', '#ffffff'],
  Mono: ['#000000', '#4a4f5c', '#b8bcc6', '#ffffff'],
};

// star classes: name, mass range (solar), default share of births
export const MIX: [string, number, number, number][] = [
  ['O', 20, 40, 0], ['B', 2.75, 19.6, 0.2], ['A', 1.62, 2.67, 1.2], ['F', 1.075, 1.58, 3],
  ['G', 0.83, 1.05, 4], ['K', 0.45, 0.81, 19], ['M', 0.08, 0.435, 72.6],
];
export const MIXP: Record<string, number[]> = {
  Original: MIX.map(c => c[3]), Even: [1, 1, 1, 1, 1, 1, 1], 'Hot & young': [2, 10, 15, 18, 20, 20, 15],
  'Sun-like': [0, 0, 0, 20, 60, 20, 0], 'Red dwarfs': [0, 0, 0, 0, 0, 0, 100],
};

export type Tool = 'heat' | 'gas' | 'star';
type Params = { -readonly [K in keyof typeof SL]: number } & { -readonly [K in keyof typeof CK]: boolean } &
  { -readonly [K in keyof typeof COL]: string } & Record<string, number | boolean | string>;

export function defaultParams(): Params {
  const P: Record<string, number | boolean | string> = {};
  for (const c of MIX) P['mix' + c[0]] = c[3];
  for (const k in SL) P[k] = SL[k as keyof typeof SL][4];
  for (const k in CK) P[k] = CK[k as keyof typeof CK][1];
  for (const k in COL) P[k] = COL[k as keyof typeof COL][1];
  return P as Params;
}

export interface Star { x: number; y: number; m: number; age: number; life: number; giant: boolean; T: number }

const MPS = 0.01, GAS_MEAN = 0.41;
const K = { lifeCap: 3000, gblur: 8, hblur: 1, G: 0.15, PV: 0.075, VG: 0.3, PH: 0.06, damp: 0.8, vmax: 0.9, thr: 0.55, rate: 0.0011, hmax: 20, lum: 0.03, novaHeat: 16000, novaPush: 0.25, heatShow: 0.65, radCool: 0.0015, glow: 0.06 };
const CLS: [string, number, string][] = [['O', 30000, '#9bb4ff'], ['B', 10000, '#c4d4ff'], ['A', 7500, '#ffffff'], ['F', 6000, '#fff4c0'], ['G', 5200, '#ffe066'], ['K', 3700, '#ffa040'], ['M', 0, '#ff2a1a']];
export const clsOf = (T: number) => CLS.findIndex(c => T >= c[1]);

const hexRGB = (h: string) => [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16));
const mix = (a: number[], b: number[], f: number) => a.map((v, i) => v + (b[i] - v) * f);
function kelvin(T: number) {
  T /= 100;
  const r = T <= 66 ? 255 : 329.7 * Math.pow(T - 60, -0.1332);
  const g = T <= 66 ? 99.47 * Math.log(T) - 161.1 : 288.1 * Math.pow(T - 60, -0.0755);
  const b = T >= 66 ? 255 : T <= 19 ? 0 : 138.5 * Math.log(T - 10) - 305;
  const c = (v: number) => Math.max(0, Math.min(255, v | 0));
  return [c(r), c(g), c(b)];
}
const NB = 28;
let sprites: HTMLCanvasElement[] | null = null;
function getSprites() {
  if (sprites) return sprites;
  sprites = [];
  for (let b = 0; b < NB; b++) {
    const T = 2600 * Math.pow(42000 / 2600, b / (NB - 1)), [r, g, bl] = kelvin(T), s = document.createElement('canvas');
    s.width = s.height = 64;
    const c = s.getContext('2d')!, gr = c.createRadialGradient(32, 32, 0, 32, 32, 32);
    gr.addColorStop(0, 'rgba(255,255,255,1)'); gr.addColorStop(0.12, `rgba(${r},${g},${bl},1)`);
    gr.addColorStop(0.35, `rgba(${r},${g},${bl},.35)`); gr.addColorStop(1, `rgba(${r},${g},${bl},0)`);
    c.fillStyle = gr; c.fillRect(0, 0, 64, 64); sprites.push(s);
  }
  return sprites;
}
const bucket = (T: number) => Math.max(0, Math.min(NB - 1, Math.round(Math.log(T / 2600) / Math.log(42000 / 2600) * (NB - 1))));

export class StarbirthSim {
  readonly N: number;
  P: Params;
  onBirth: ((s: Star) => void) | null = null;
  onNova: ((s: Star) => void) | null = null;

  gas: Float32Array; heat: Float32Array; vx: Float32Array; vy: Float32Array;
  private dens; private hb; private t1; private t2; private fxF; private fyF; private scl;
  private nL; private nR; private nU; private nD;
  stars: Star[] = [];
  private flashes: { x: number; y: number; t: number; r: number }[] = [];
  private tick = 0; private gAcc = 0; private totalMass = 0; private seed = 1; lastGen: 'neb' | 'star' | 'bar' = 'neb';
  private off: HTMLCanvasElement; private octx: CanvasRenderingContext2D; private img: ImageData;
  private ramp = new Float32Array(256 * 3); private VR = 0; private VG = 0; private VB = 0; private MR = 0; private MG = 0; private MB = 0;

  constructor(readonly W: number, readonly H: number, P?: Params) {
    const N = (this.N = W * H);
    this.P = P ?? defaultParams();
    const f = () => new Float32Array(N), n = () => new Int32Array(N);
    this.gas = f(); this.heat = f(); this.vx = f(); this.vy = f();
    this.dens = f(); this.hb = f(); this.t1 = f(); this.t2 = f(); this.fxF = f(); this.fyF = f(); this.scl = f();
    this.nL = n(); this.nR = n(); this.nU = n(); this.nD = n();
    this.off = document.createElement('canvas'); this.off.width = W; this.off.height = H;
    this.octx = this.off.getContext('2d')!; this.img = this.octx.createImageData(W, H);
    this.buildNbr(); this.buildLut();
  }

  private rnd = () => { this.seed = (this.seed * 1664525 + 1013904223) >>> 0; return this.seed / 4294967296; };

  buildNbr() {
    const { W, H } = this, w = this.P.wrap;
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
      const i = y * W + x;
      this.nL[i] = y * W + (x > 0 ? x - 1 : w ? W - 1 : 0);
      this.nR[i] = y * W + (x < W - 1 ? x + 1 : w ? 0 : W - 1);
      this.nU[i] = (y > 0 ? y - 1 : w ? H - 1 : 0) * W + x;
      this.nD[i] = (y < H - 1 ? y + 1 : w ? 0 : H - 1) * W + x;
    }
  }

  private cellIdx(x: number, y: number) {
    const { W, H } = this; x = Math.round(x); y = Math.round(y);
    if (this.P.wrap) { x = ((x % W) + W) % W; y = ((y % H) + H) % H; } else if (x < 0 || y < 0 || x >= W || y >= H) return -1;
    return y * W + x;
  }
  private splat(f: Float32Array, cx: number, cy: number, r: number, amt: number) {
    const R = Math.ceil(r * 2), ws: number[] = []; let s = 0;
    for (let dy = -R; dy <= R; dy++) for (let dx = -R; dx <= R; dx++) {
      const d2 = dx * dx + dy * dy; if (d2 > R * R) continue;
      const i = this.cellIdx(cx + dx, cy + dy); if (i < 0) continue;
      const w = Math.exp(-d2 / (r * r)); ws.push(i, w); s += w;
    }
    if (!s) return;
    for (let k = 0; k < ws.length; k += 2) f[ws[k]] += amt * ws[k + 1] / s;
  }
  private takeGas(cx: number, cy: number, r: number, need: number) {
    let a = 0; const ids: number[] = [];
    for (let dy = -r; dy <= r; dy++) for (let dx = -r; dx <= r; dx++) {
      if (dx * dx + dy * dy > r * r) continue; const i = this.cellIdx(cx + dx, cy + dy); if (i >= 0) { ids.push(i); a += this.gas[i]; }
    }
    if (a <= 0) return 0; const f = Math.min(1, need / a); for (const i of ids) this.gas[i] *= 1 - f; return a * f;
  }

  private fbm(oct: number, base: number) {
    const { W, H, N } = this, out = new Float32Array(N); let amp = 1, tot = 0;
    for (let o = 0; o < oct; o++) {
      const cs = Math.max(2, base >> o), gw = Math.ceil(W / cs) + 2, gh = Math.ceil(H / cs) + 2, g = new Float32Array(gw * gh);
      for (let i = 0; i < g.length; i++) g[i] = this.rnd();
      for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
        const gx = x / cs, gy = y / cs, x0 = gx | 0, y0 = gy | 0; let fx = gx - x0, fy = gy - y0;
        fx = fx * fx * (3 - 2 * fx); fy = fy * fy * (3 - 2 * fy);
        const a = g[y0 * gw + x0], b = g[y0 * gw + x0 + 1], c = g[(y0 + 1) * gw + x0], d = g[(y0 + 1) * gw + x0 + 1];
        out[y * W + x] += amp * ((a + (b - a) * fx) * (1 - fy) + (c + (d - c) * fx) * fy);
      }
      tot += amp; amp *= 0.6;
    }
    for (let i = 0; i < N; i++) out[i] /= tot; return out;
  }
  private grain() {
    const { N, t1 } = this, g = new Float32Array(N);
    for (let i = 0; i < N; i++) g[i] = this.rnd();
    for (let i = 0; i < N; i++) t1[i] = (g[i] * 2 + g[this.nR[i]] + g[this.nD[i]]) / 4;
    return t1;
  }
  private normGas(mean: number) {
    const { N, gas } = this; let g = 0; for (let i = 0; i < N; i++) g += gas[i];
    const k = mean * N / (g || 1); for (let i = 0; i < N; i++) gas[i] *= k;
  }

  imf() {
    const P = this.P; let tot = 0; for (const c of MIX) tot += Math.max(0, P['mix' + c[0]] as number);
    let c = MIX[6];
    if (tot > 0) { let r = this.rnd() * tot; for (const x of MIX) { r -= Math.max(0, P['mix' + x[0]] as number); if (r < 0) { c = x; break; } } }
    return this.massIn(c[1], c[2]);
  }
  // realistic mass within a class: the lognormal initial mass function (mean ln m -1.3, sigma 0.8)
  // limited to the class's mass range, sampled by rejection in z = (ln m + 1.3) / 0.8
  private massIn(lo: number, hi: number) {
    const za = (Math.log(lo) + 1.3) / 0.8, zb = (Math.log(hi) + 1.3) / 0.8, z0 = za > 0 ? za : zb < 0 ? zb : 0;
    for (let k = 0; k < 2000; k++) { const z = za + (zb - za) * this.rnd(); if (this.rnd() < Math.exp((z0 * z0 - z * z) / 2)) return Math.exp(z * 0.8 - 1.3); }
    return lo;
  }
  private lifeOf(m: number) { return this.P.life * Math.min(K.lifeCap, Math.max(400, 6000 / m)) * (0.75 + 0.5 * Math.random()); }
  private teff(m: number) { return Math.min(42000, Math.max(2600, 5800 * Math.pow(m, 0.55))); }
  addStar(x: number, y: number, m: number) {
    const s: Star = { x, y, m, age: 0, life: this.lifeOf(m), giant: false, T: this.teff(m) };
    this.stars.push(s); return s;
  }

  generate(g: 'neb' | 'star' | 'bar') {
    this.lastGen = g; this.tick = 0; this.seed = (Math.random() * 4294967296) >>> 0;
    const { W, H, N, gas, vx, vy } = this;
    gas.fill(0); this.heat.fill(0); vx.fill(0); vy.fill(0); this.stars = []; this.flashes = [];
    const neb = () => { const a = this.fbm(4, 64), f = this.grain(); for (let i = 0; i < N; i++) gas[i] = Math.max(0, 1 + 1.5 * (a[i] - 0.5) + 0.9 * (f[i] - 0.5)); this.normGas(GAS_MEAN); };
    if (g === 'neb') neb();
    else if (g === 'star') {
      neb(); for (let i = 0; i < N; i++) gas[i] *= 0.7;
      const n = Math.round(400 * N / 40000);
      for (let k = 0; k < n; k++) { const s = this.addStar(this.rnd() * W, this.rnd() * H, this.imf()); s.age = this.rnd() * s.life * 0.9; }
    } else {
      const n = this.fbm(4, 48), f = this.grain(), cx = W / 2, cy = H / 2;
      // the bar lies along the longer side of the field
      const a = H > W ? Math.PI / 2 - 0.3 : 0.5, ca = Math.cos(a), sa = Math.sin(a), L = Math.max(W, H), S = Math.min(W, H);
      for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
        const dx = x - cx, dy = y - cy, u = dx * ca + dy * sa, v = -dx * sa + dy * ca, i = y * W + x;
        gas[i] = (Math.exp(-((u / (L * 0.33)) ** 2 + (v / (S * 0.08)) ** 2) * 1.6) * 1.3 + 0.12) * (0.6 + 0.8 * n[i]) * (0.8 + 0.4 * f[i]);
        vx[i] = -dy * 0.01; vy[i] = dx * 0.01;
      }
      this.normGas(GAS_MEAN);
    }
    let gm = 0; for (let i = 0; i < N; i++) gm += gas[i];
    let sm = 0; for (const s of this.stars) sm += s.m;
    this.totalMass = gm + sm * MPS;
  }

  private blur(src: Float32Array, dst: Float32Array, passes: number) {
    const { N, t1, nL, nR, nU, nD } = this; let a = src;
    for (let p = 0; p < passes; p++) {
      for (let i = 0; i < N; i++) t1[i] = (a[nL[i]] + 2 * a[i] + a[nR[i]]) * 0.25;
      for (let i = 0; i < N; i++) dst[i] = (t1[nU[i]] + 2 * t1[i] + t1[nD[i]]) * 0.25;
      a = dst;
    }
  }
  private faces() {
    const { N, vx, vy, fxF, fyF, scl, nL, nR, nU, nD } = this;
    for (let i = 0; i < N; i++) { const R = nR[i], D = nD[i]; fxF[i] = R == i ? 0 : (vx[i] + vx[R]) * 0.5; fyF[i] = D == i ? 0 : (vy[i] + vy[D]) * 0.5; }
    for (let i = 0; i < N; i++) {
      const L = nL[i], U = nU[i]; let o = (fxF[i] > 0 ? fxF[i] : 0) + (fyF[i] > 0 ? fyF[i] : 0);
      if (L != i && fxF[L] < 0) o -= fxF[L]; if (U != i && fyF[U] < 0) o -= fyF[U]; scl[i] = o > 1 ? 1 / o : 1;
    }
  }
  private advect(src: Float32Array, dst: Float32Array) {
    const { N, fxF, fyF, scl, nR, nD } = this; dst.set(src);
    for (let i = 0; i < N; i++) {
      let f = fxF[i]; if (f) { const R = nR[i], q = f > 0 ? f * src[i] * scl[i] : f * src[R] * scl[R]; dst[i] -= q; dst[R] += q; }
      f = fyF[i]; if (f) { const D = nD[i], q = f > 0 ? f * src[i] * scl[i] : f * src[D] * scl[D]; dst[i] -= q; dst[D] += q; }
    }
  }

  step() {
    const { N, W, P, gas, heat, vx, vy, dens, hb, t1, t2, nL, nR, nU, nD } = this;
    this.tick++;
    this.blur(gas, dens, K.gblur); this.blur(heat, hb, K.hblur);
    for (let i = 0; i < N; i++) t2[i] = gas[i] * gas[i]; this.blur(t2, t2, 1);
    this.gAcc += P.gfreq; const doG = this.gAcc >= 1; if (doG) this.gAcc -= 1;
    const G = doG ? P.gravity * K.G / P.gfreq : 0, VG = doG ? P.vortexG * K.VG / P.gfreq : 0, PV = P.vortexP * K.PV, PH = K.PH, dm = K.damp, vm = K.vmax * K.vmax;
    for (let i = 0; i < N; i++) {
      const dDx = (dens[nR[i]] - dens[nL[i]]) * 0.5, dDy = (dens[nD[i]] - dens[nU[i]]) * 0.5;
      const fx = G * dDx - VG * dDy - PV * (t2[nR[i]] - t2[nL[i]]) * 0.5 - PH * (hb[nR[i]] - hb[nL[i]]) * 0.5;
      const fy = G * dDy + VG * dDx - PV * (t2[nD[i]] - t2[nU[i]]) * 0.5 - PH * (hb[nD[i]] - hb[nU[i]]) * 0.5;
      let a = (vx[i] + fx) * dm, b = (vy[i] + fy) * dm; const sp = a * a + b * b;
      if (sp > vm) { const k = K.vmax / Math.sqrt(sp); a *= k; b *= k; }
      vx[i] = a; vy[i] = b;
    }
    this.blur(vx, vx, 1); this.blur(vy, vy, 1);
    this.faces(); this.advect(gas, t1); this.advect(heat, t2);
    const gd = P.gasDiss, hd = P.heatDiss, cool = 1 - P.cooling, rc = K.radCool;
    for (let i = 0; i < N; i++) {
      const g = t1[i], h = t2[i];
      gas[i] = g + gd * ((t1[nL[i]] + t1[nR[i]] + t1[nU[i]] + t1[nD[i]]) * 0.25 - g);
      heat[i] = (h + hd * ((t2[nL[i]] + t2[nR[i]] + t2[nU[i]] + t2[nD[i]]) * 0.25 - h)) * (cool - rc * gas[i]);
    }
    let sm = 0; for (const s of this.stars) sm += s.m;
    if (P.conserve) {
      if (this.tick % 4 === 0) {
      let g = 0; for (let i = 0; i < N; i++) g += gas[i];
      const tgt = Math.max(0, this.totalMass - sm * MPS); if (g > 0) { const k = tgt / g; for (let i = 0; i < N; i++) gas[i] *= k; }
      }
    } else { let g = 0; for (let i = 0; i < N; i++) g += gas[i]; this.totalMass = g + sm * MPS; }
    // star formation in dense, not-too-hot gas (attempt count scaled to grid size)
    if (this.stars.length < P.maxStars) {
      const tries = Math.round(400 * N / 40000);
      for (let k = 0; k < tries; k++) {
        const i = (Math.random() * N) | 0, g = gas[i];
        if (g < K.thr || heat[i] > K.hmax) continue;
        if (Math.random() > K.rate * (g - K.thr) * 20) continue;
        const x = i % W, y = (i / W) | 0, m = this.imf(); this.takeGas(x, y, 2, m * MPS);
        const s = this.addStar(x + Math.random() - 0.5, y + Math.random() - 0.5, m);
        this.onBirth?.(s);
        if (this.stars.length >= P.maxStars) break;
      }
    }
    const st = P.starTemp, keep: Star[] = [];
    for (const s of this.stars) {
      s.age++;
      const tt = s.T / 5800, lum = s.giant ? 0.5 : Math.min(30, tt * tt * tt * tt);
      this.splat(heat, s.x, s.y, s.giant ? 2 : 1.3, K.lum * lum * st);
      if (s.age < s.life) { keep.push(s); continue; }
      if (s.m >= 2) { // nova
        this.splat(heat, s.x, s.y, 3, P.nova * s.m * K.novaHeat);
        this.splat(gas, s.x, s.y, 3, s.m * MPS * (P.conserve ? 1 : 0.5));
        this.flashes.push({ x: s.x, y: s.y, t: 0, r: 4 + Math.min(24, P.nova * s.m * 25) });
        this.onNova?.(s);
        const R = 7, str = Math.min(1, P.nova * s.m * K.novaPush * 4);
        for (let dy = -R; dy <= R; dy++) for (let dx = -R; dx <= R; dx++) {
          const ox = dx + (s.x - Math.round(s.x)), oy = dy + (s.y - Math.round(s.y)), d2 = ox * ox + oy * oy;
          if (d2 < 0.25 || d2 > R * R) continue; const i = this.cellIdx(s.x + dx, s.y + dy); if (i < 0) continue;
          const dd = Math.sqrt(d2), k = str * Math.exp(-d2 / 12) * Math.min(1, dd / 2.5) / dd; vx[i] += ox * k; vy[i] += oy * k;
        }
      } else if (!s.giant && !P.cull && s.m >= 0.6) { s.giant = true; s.T = 3300; s.life += s.life * 0.18 + 80; keep.push(s); }
      else this.splat(gas, s.x, s.y, 2, s.m * MPS * (P.conserve ? 1 : 0.5));
    }
    this.stars = keep;
    for (const f of this.flashes) f.t++;
    this.flashes = this.flashes.filter(f => f.t < 40);
  }

  /** Paint with a tool at grid coordinates. Returns a star if one was placed. */
  paint(tool: Tool, x: number, y: number, tick: number): Star | null {
    const r = this.P.brush;
    if (tool === 'heat') this.splat(this.heat, x, y, r * 0.6, r * r * 0.15);
    else if (tool === 'gas') { const a = r * r * 0.05; this.splat(this.gas, x, y, r * 0.6, a); this.totalMass += a; }
    else if (tick % 3 === 0) {
      const a = Math.random() * 6.283, d = Math.random() * r, m = this.imf();
      this.totalMass += m * MPS; return this.addStar(x + Math.cos(a) * d, y + Math.sin(a) * d, m);
    }
    return null;
  }

  buildLut() {
    const P = this.P;
    [this.VR, this.VG, this.VB] = hexRGB(P.cVoid);
    [this.MR, this.MG, this.MB] = mix(hexRGB(P.cHigh), hexRGB(P.cHeat), 0.3);
    const lo = hexRGB(P.cLow), mid = hexRGB(P.cHigh), hi = hexRGB(P.cHeat), top = mix(hi, [255, 255, 255], 0.3);
    const stops = [[0, ...lo], [0.12, ...lo], [0.48, ...mid], [0.8, ...hi], [1, ...top]];
    for (let i = 0; i < 256; i++) {
      const t = i / 255; let k = 0; while (k < stops.length - 2 && t > stops[k + 1][0]) k++;
      const a = stops[k], b = stops[k + 1], f = (t - a[0]) / (b[0] - a[0]);
      for (let c = 0; c < 3; c++) this.ramp[i * 3 + c] = a[c + 1] + (b[c + 1] - a[c + 1]) * f;
    }
  }

  draw(ctx: CanvasRenderingContext2D, cw: number, ch: number) {
    const { N, W, H, gas, heat, dens, ramp, P } = this, d = this.img.data, op = P.opacity, hs = K.heatShow;
    for (let i = 0, j = 0; i < N; i++, j += 4) {
      const g = gas[i], h = heat[i];
      const T = h / (dens[i] + 0.15), gi = Math.min(1, (1 - Math.exp(-g * 1.7)) * op), li = ((1 - Math.exp(-T * hs)) * 255) | 0, hg = K.glow * (1 - Math.exp(-h * 0.5));
      d[j] = this.VR + ramp[li * 3] * gi + this.MR * hg;
      d[j + 1] = this.VG + ramp[li * 3 + 1] * gi + this.MG * hg;
      d[j + 2] = this.VB + ramp[li * 3 + 2] * gi + this.MB * hg;
      d[j + 3] = 255;
    }
    this.octx.putImageData(this.img, 0, 0);
    ctx.globalCompositeOperation = 'source-over'; ctx.imageSmoothingEnabled = true;
    ctx.drawImage(this.off, 0, 0, cw, ch);
    const sx = cw / W, sy = ch / H;
    if (P.glow) {
      const sp = getSprites();
      ctx.globalCompositeOperation = 'lighter';
      for (const s of this.stars) {
        const fade = (s.giant ? 0.9 : Math.min(1, s.age / 12)) * (0.4 + 0.6 * Math.min(1, s.m / 1.5)), rad = sx * (s.giant ? 2 : 1) * (0.45 + 0.55 * Math.pow(s.m, 0.4)) * 1.7;
        ctx.globalAlpha = fade; ctx.drawImage(sp[bucket(s.T)], s.x * sx - rad, s.y * sy - rad, rad * 2, rad * 2);
      }
      ctx.globalAlpha = 1;
      ctx.globalCompositeOperation = 'source-over';
    } else {
      const ds = Math.max(1.5, sx * 0.85);
      for (const s of this.stars) {
        ctx.fillStyle = s.giant ? '#ff5a3a' : CLS[clsOf(s.T)][2];
        const z = s.giant ? ds * 1.6 : ds * (s.m >= 2 ? 1.4 : 1);
        ctx.fillRect(s.x * sx - z / 2, s.y * sy - z / 2, z, z);
      }
    }
    // nova flashes always show; they are the visual half of the nova sound
    ctx.globalCompositeOperation = 'lighter';
    for (const f of this.flashes) {
      const k = f.t / 40, R = f.r * sx * (0.3 + k), g = ctx.createRadialGradient(f.x * sx, f.y * sy, 0, f.x * sx, f.y * sy, R);
      g.addColorStop(0, `rgba(255,250,235,${(1 - k) * 0.9})`); g.addColorStop(0.5, `rgba(255,160,80,${(1 - k) * 0.4})`); g.addColorStop(1, 'rgba(255,90,40,0)');
      ctx.fillStyle = g; ctx.beginPath(); ctx.arc(f.x * sx, f.y * sy, R, 0, 6.283); ctx.fill();
    }
    ctx.globalCompositeOperation = 'source-over';
  }
}
