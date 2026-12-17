// Global build timeline. One shared clock drives every shader uniform and the
// camera, so the whole garden assembles in sync. All times are in seconds of
// "build time" (they scale with the speed buttons).

export interface Stage {
  id: string;
  label: string;
  start: number;
  end: number;
}

export const STAGES: Stage[] = [
  { id: 'ground', label: 'soil & grass', start: 0, end: 7 },
  { id: 'stones', label: 'stepping stones', start: 4.5, end: 13 },
  { id: 'cottage', label: 'cottage', start: 11, end: 27 },
  { id: 'trees', label: 'trees', start: 24, end: 33 },
  { id: 'fence', label: 'picket fence', start: 29, end: 36 },
  { id: 'bushes', label: 'bushes', start: 33, end: 40 },
  { id: 'lavender', label: 'lavender', start: 37, end: 45 },
  { id: 'roses', label: 'roses', start: 42, end: 50 },
  { id: 'flowers', label: 'flowers & lanterns', start: 47, end: 54 },
  { id: 'sky', label: 'sky & sun', start: 51, end: 60 },
];

/** Sub-timings inside the cottage stage. */
export const COTTAGE = {
  walls: [11, 18] as const,
  windows: [16, 20] as const,
  door: [18, 22] as const,
  roof: [20, 27] as const,
};

export const stage = (id: string) => STAGES.find((s) => s.id === id)!;

/** End of the whole film, including the final push towards the door. */
export const TOTAL = 66;

const params = new URLSearchParams(location.search);

/** The shared clock. Mutated every frame by <ClockDriver/>. */
export const clock = {
  t: Number(params.get('t') ?? 0),
  speed: 1,
  frozen: params.has('freeze'),
  /** wall-clock seconds, used for wind and idle motion (never scaled) */
  wall: 0,
};

/** Uniform objects shared by every patched material. */
export const uTime = { value: clock.t };
export const uWall = { value: 0 };

export function replay() {
  clock.t = 0;
  uTime.value = 0;
}

// ---- easing helpers --------------------------------------------------------
export const clamp01 = (x: number) => Math.min(1, Math.max(0, x));
export const smooth = (a: number, b: number, x: number) => {
  const t = clamp01((x - a) / (b - a));
  return t * t * (3 - 2 * t);
};
export const easeInOutCubic = (t: number) =>
  t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
export const lerp = (a: number, b: number, t: number) => a + (b - a) * t;

/** Deterministic PRNG so the garden is identical on every load. */
export function rng(seed: number) {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
