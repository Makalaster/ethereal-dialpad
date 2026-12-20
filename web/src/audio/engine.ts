import workletUrl from './synth.worklet.ts?worker&url';
import { buildFrequency, scaleOf, type PadSettings } from '../settings';

/**
 * One AudioContext for the whole app. Every sound goes through `master`, so recording
 * later only needs `master.connect(ctx.createMediaStreamDestination())`.
 */
class AudioEngine {
  ctx: AudioContext | null = null;
  master: GainNode | null = null;
  private node: AudioWorkletNode | null = null;
  private loading: Promise<void> | null = null;
  private settings: PadSettings | null = null;
  private scale: number[] | null = null;

  /** Must be called from a user gesture the first time (iOS and Chrome autoplay rules). */
  unlock(): Promise<void> {
    if (!this.loading) this.loading = this.init();
    if (this.ctx && this.ctx.state !== 'running') void this.ctx.resume();
    return this.loading;
  }

  private async init() {
    // iOS mutes Web Audio with the ringer switch unless the session is "playback".
    const nav = navigator as Navigator & { audioSession?: { type: string } };
    if (nav.audioSession) nav.audioSession.type = 'playback';
    let ctx: AudioContext;
    try {
      // The Kotlin synth ran at 22050 Hz; matching it keeps its lo-fi aliasing character.
      ctx = new AudioContext({ sampleRate: 22050, latencyHint: 'interactive' });
    } catch {
      ctx = new AudioContext({ latencyHint: 'interactive' });
    }
    this.ctx = ctx;
    void ctx.resume();
    await ctx.audioWorklet.addModule(workletUrl);
    this.node = new AudioWorkletNode(ctx, 'ethereal-synth', { outputChannelCount: [1] });
    this.master = ctx.createGain();
    this.node.connect(this.master).connect(ctx.destination);
    if (this.settings) this.applySettings(this.settings);
    for (const m of this.queue.splice(0)) this.node.port.postMessage(m);
  }

  // Messages sent before the worklet has loaded (the first touch starts loading it) are queued,
  // so that first touch still sounds once audio is ready.
  private queue: object[] = [];
  private post(m: object) {
    if (this.node) this.node.port.postMessage(m);
    else if (this.loading && this.queue.length < 200) this.queue.push(m);
  }

  applySettings(s: PadSettings) {
    this.settings = { ...s };
    this.scale = scaleOf(s);
    this.post({ t: 'settings', ...s });
  }

  primaryOn() { this.post({ t: 'on' }); }
  primaryOff() { this.post({ t: 'off' }); }

  /** x and y are 0..1 with y = 1 at the top, as in Synth.primaryXY. */
  primaryXY(x: number, y: number) {
    const s = this.settings;
    if (!s) return;
    this.post({
      t: 'xy',
      f1: buildFrequency(this.scale, s.octaves, x),
      f2: buildFrequency(this.scale, s.octaves, y),
      gain: 2 * y * y,
    });
  }

  /** A one-shot note on the pad's scale. `x` picks the degree, `octaveShift` moves it. */
  chime(x: number, amp: number, decaySeconds: number, octaveShift = 0) {
    const s = this.settings;
    if (!s) return;
    const f = buildFrequency(this.scale, s.octaves, x, 48 + 12 * octaveShift);
    this.post({ t: 'chime', f, amp, decay: decaySeconds });
  }

  silence() { this.post({ t: 'silence' }); }
}

export const audio = new AudioEngine();
