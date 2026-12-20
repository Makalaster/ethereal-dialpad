// Types for the generated Starbirth core (see scripts/sync-starbirth.mjs).
export interface StarbirthStar { x: number; y: number; m: number; T: number }
export type StarbirthEvent = 'nova' | 'burst' | 'merge' | 'kilonova' | 'supernova' | 'flare';
export interface StarbirthHooks {
  /** A star was added (born, painted or generated). W and H are the grid size. */
  birth?(s: StarbirthStar, W: number, H: number): void;
  /** A big event; x and y are 0..1 across the field, m is the mass involved. */
  event?(kind: StarbirthEvent, x: number, y: number, m: number): void;
  /** Called by the full-screen bar's Exit button instead of leaving full screen. */
  exit?(): void;
  /** Keep the stage in full-screen layout. */
  lockFs?: boolean;
}
export interface StarbirthApi {
  setFs(on: boolean): void;
  setPause(p: boolean): void;
  setTool(t: string): void;
  readonly paused: boolean;
  stop(): void;
}
export const STARBIRTH_VERSION: string;
export const css: string;
export const stageHTML: string;
export const panelHTML: string;
export function mountStarbirth(hooks?: StarbirthHooks): StarbirthApi;
