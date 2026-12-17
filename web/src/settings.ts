// Per-pad synth settings, ported from PadSettings.kt / PrefsRepository.kt.

export const QUANTIZERS = {
  Chromatic: '0,1,2,3,4,5,6,7,8,9,10,11',
  Major: '0,2,4,5,7,9,11',
  Minor: '0,2,4,5,7,8,11',
  Pentatonic: '0,2,4,7,9',
  Pentatonic2: '1,4,6,9,11',
  Octave: '0',
  Theremin: '',
} as const;
export type QuantizerName = keyof typeof QUANTIZERS;

export interface PadSettings {
  quantizer: QuantizerName;
  octaves: number;
  delay: boolean;
  flange: boolean;
  softEnvelope: boolean;
  softTimbre: boolean;
  duet: boolean;
}

export const DEFAULT_SETTINGS: PadSettings = {
  quantizer: 'Pentatonic2',
  octaves: 3,
  delay: true,
  flange: false,
  softEnvelope: true,
  softTimbre: true,
  duet: true,
};

const KEY = (pad: string) => `ed.settings.${pad}`;

export function loadSettings(pad: string): PadSettings {
  try {
    const raw = localStorage.getItem(KEY(pad));
    if (raw) {
      const s = { ...DEFAULT_SETTINGS, ...JSON.parse(raw) } as PadSettings;
      if (!(s.quantizer in QUANTIZERS)) s.quantizer = DEFAULT_SETTINGS.quantizer;
      return s;
    }
  } catch { /* fall through to defaults */ }
  return { ...DEFAULT_SETTINGS };
}

export function saveSettings(pad: string, s: PadSettings) {
  try { localStorage.setItem(KEY(pad), JSON.stringify(s)); } catch { /* storage full or blocked */ }
}

/** Scale degrees in semitones, or null for Theremin (continuous pitch). */
export function scaleOf(s: PadSettings): number[] | null {
  const v: string = QUANTIZERS[s.quantizer];
  return v ? v.split(',').map(Number) : null;
}

/** Maps a 0..1 input to a frequency, same as Synth.buildFrequency in the Kotlin app. */
export function buildFrequency(scale: number[] | null, octaves: number, input: number, base = 48): number {
  const v = Math.min(Math.max(input, 0), 1);
  let midi: number;
  if (!scale) {
    midi = base + v * octaves * 12;
  } else {
    const idx = Math.floor((scale.length * octaves + 1) * v);
    midi = base + scale[idx % scale.length] + 12 * Math.floor(idx / scale.length);
  }
  return 2 ** ((midi - 69) / 12) * 440;
}
