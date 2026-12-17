// Port of the Kotlin UGen graph (WtOsc, ExpEnv, Delay, Flange, Dac) to an AudioWorklet,
// plus a small pool of one-shot "chime" voices that pads can trigger (Starbirth uses them
// for star births and novas). Everything is mixed into one mono output so the app has a
// single place to tap for recording.

declare const sampleRate: number;
declare function registerProcessor(name: string, ctor: unknown): void;
declare class AudioWorkletProcessor {
  readonly port: MessagePort;
}

// The Kotlin synth ran at 22050 Hz and its time constants are per-sample, so they are
// rescaled to whatever rate the context actually runs at.
const REF_RATE = 22050;
const ENTRIES = 128; // `1 shl BITS - 1` with BITS = 8 in WtOsc.kt
const MASK = ENTRIES - 1;
const SOFT_FACTOR = 0.00005;
const HARD_FACTOR = 0.005;
const IDEAL_MARKER = 0.25;

const rescale = (f: number) => 1 - Math.pow(1 - f, REF_RATE / sampleRate);

function hardSin(exp: number) {
  const t = new Float32Array(ENTRIES);
  for (let i = 0; i < ENTRIES; i++) t[i] = Math.pow(Math.sin((i * 2 * Math.PI) / ENTRIES), exp);
  return t;
}
function sqrDuty(frac: number) {
  const t = new Float32Array(ENTRIES);
  for (let i = 0; i < ENTRIES; i++) t[i] = i / ENTRIES < frac ? 1 : -1;
  return t;
}
const TABLES = {
  soft1: hardSin(7), soft2: hardSin(2),
  hard1: sqrDuty(0.6), hard2: sqrDuty(0.9),
};

class Osc {
  phase = 0;
  inc = 0;
  constructor(public table: Float32Array) {}
  setFreq(f: number) { this.inc = f / sampleRate; }
  next() {
    const s = this.phase * ENTRIES, i = s | 0, fr = s - i, t = this.table;
    this.phase += this.inc;
    if (this.phase >= 1) this.phase -= this.phase | 0;
    return (1 - fr) * t[i & MASK] + fr * t[(i + 1) & MASK];
  }
}

interface Chime { osc: Osc; amp: number; decay: number; attack: number; level: number }

class SynthProcessor extends AudioWorkletProcessor {
  oscA1 = new Osc(TABLES.soft1);
  oscA2 = new Osc(TABLES.soft2);
  active = false;
  att = 0;
  marker = IDEAL_MARKER;
  factor = rescale(SOFT_FACTOR);
  duet = true;

  delayOn = true;
  flangeOn = false;
  delayLine = new Float32Array(Math.round(sampleRate / 2));
  delayPtr = 0;
  flangeLine = new Float32Array(Math.max(1, Math.round(sampleRate / 64)));
  flangePtr = 0;
  flangePhase = 0;
  flangeInc = 0.25 / sampleRate;

  chimes: Chime[] = [];
  chimeTable: Float32Array = TABLES.soft1;

  constructor() {
    super();
    this.port.onmessage = (e: MessageEvent) => this.onMessage(e.data);
  }

  onMessage(m: any) {
    switch (m.t) {
      case 'settings': {
        const soft = !!m.softTimbre;
        this.oscA1.table = soft ? TABLES.soft1 : TABLES.hard1;
        this.oscA2.table = soft ? TABLES.soft2 : TABLES.hard2;
        this.chimeTable = this.oscA1.table;
        this.factor = rescale(m.softEnvelope ? SOFT_FACTOR : HARD_FACTOR);
        this.duet = !!m.duet;
        if (this.delayOn !== !!m.delay) this.delayLine.fill(0);
        this.delayOn = !!m.delay;
        this.flangeOn = !!m.flange;
        if (!this.duet) this.marker = IDEAL_MARKER;
        break;
      }
      case 'on': this.active = true; break;
      case 'off': this.active = false; break;
      case 'xy':
        this.oscA1.setFreq(m.f1);
        // Kotlin left osc 2 at its old frequency when duet was off, which leaves a DC offset;
        // doubling osc 1 instead keeps both timbres layered.
        this.oscA2.setFreq(this.duet ? m.f2 : m.f1);
        if (!this.duet) this.marker = m.gain * IDEAL_MARKER;
        break;
      case 'chime': {
        if (this.chimes.length >= 24) this.chimes.shift();
        const osc = new Osc(this.chimeTable);
        osc.setFreq(m.f);
        this.chimes.push({
          osc, amp: m.amp, level: 0,
          attack: 1 - Math.exp(-1 / (0.004 * sampleRate)),
          decay: Math.exp(-1 / (m.decay * sampleRate)),
        });
        break;
      }
      case 'silence':
        this.active = false; this.att = 0; this.chimes.length = 0;
        this.delayLine.fill(0); this.flangeLine.fill(0);
        break;
    }
  }

  process(_in: Float32Array[][], outputs: Float32Array[][]) {
    const out = outputs[0][0];
    if (!out) return true;
    const n = out.length;
    const dl = this.delayLine, dLen = dl.length, fl = this.flangeLine, fLen = fl.length;
    const chimes = this.chimes;
    for (let i = 0; i < n; i++) {
      let s = 0;
      // primary voice (ExpEnv)
      if (this.active || this.att > 0.0001) {
        const target = this.active ? this.marker : 0;
        s = (this.oscA1.next() + this.oscA2.next()) * this.att;
        this.att += (target - this.att) * this.factor;
      }
      // one-shot chimes
      for (let c = 0; c < chimes.length; c++) {
        const ch = chimes[c];
        ch.level += (1 - ch.level) * ch.attack;
        ch.amp *= ch.decay;
        s += ch.osc.next() * ch.amp * ch.level;
      }
      // Delay.kt: feedback comb, half a second long
      if (this.delayOn) {
        s = s - 0.5 * dl[this.delayPtr];
        dl[this.delayPtr] = s;
        if (++this.delayPtr >= dLen) this.delayPtr = 0;
      }
      // Flange.kt
      if (this.flangeOn) {
        fl[this.flangePtr] = s;
        const p = this.flangePhase;
        const sp = ((this.flangePtr + fLen * (1 - p * (1 - p))) | 0) % fLen;
        s = 0.5 * s - 0.5 * fl[sp];
        if (++this.flangePtr >= fLen) this.flangePtr = 0;
        this.flangePhase += this.flangeInc;
        if (this.flangePhase >= 1) this.flangePhase -= 1;
      }
      out[i] = s > 1 ? 1 : s < -1 ? -1 : s;
    }
    if (chimes.length) this.chimes = chimes.filter(c => c.amp > 0.0005);
    for (let ch = 1; ch < outputs[0].length; ch++) outputs[0][ch].set(out);
    return true;
  }
}

registerProcessor('ethereal-synth', SynthProcessor);
