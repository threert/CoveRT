// World units are metres. The inlet opens towards -Z, with the last light a little to the east.
export const SUN = [0.285, 0.213, -0.934] as const;
export const REEF = [-14.3, 0, 12.8] as const;
export const HERO = [17.26, -0.48, -28.65] as const;
export const COAST_SPAN = 320;
export const ROCKS = ['boulder_01', 'coastal_cliff_02', 'coast_rocks_05', 'coast_land_rocks_03'] as const;
export type Rock = (typeof ROCKS)[number];
export type Coast = {
  parts: { name: Rock; count: number; first: number; sourceTriangles: number }[];
  spray: number[][];
  birds: number[][];
  hero: number;
  width: number;
};
export const TAU = 2 * Math.PI;
export const saturate = (x: number) => Math.max(0, Math.min(1, x));
export const lerp = (x: number, y: number, t: number) => x + (y - x) * t;
export function smooth(a: number, b: number, x: number) {
  const t = saturate((x - a) / (b - a));
  return t * t * (3 - 2 * t);
}
export function rng(seed: number) {
  return () => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return seed / 0x100000000;
  };
}
