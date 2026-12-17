import type { PadSettings } from '../settings';

/** What a pad gets from the shell. All drawing goes to the one shared canvas. */
export interface PadContext {
  canvas: HTMLCanvasElement;
  ctx: CanvasRenderingContext2D;
  /** Current synth settings for this pad (live object, updated when the sheet changes). */
  settings: PadSettings;
}

export interface PadInstance {
  /** Called every animation frame. Width/height are canvas pixels. */
  frame(w: number, h: number, dt: number): void;
  /** Pointer positions are in canvas pixels. */
  down(x: number, y: number, w: number, h: number): void;
  move(x: number, y: number, w: number, h: number): void;
  up(): void;
  /** Map a canvas position to synth x/y in 0..1. Defaults to (x/w, 1 - y/h). */
  toSynth?(x: number, y: number, w: number, h: number): [number, number];
  /** Extra controls for the settings sheet. */
  settingsUI?(container: HTMLElement): void;
  settingsChanged?(): void;
  destroy?(): void;
}

export interface PadDef {
  id: string;
  name: string;
  desc: string;
  icon: string;
  create(c: PadContext): PadInstance;
}
