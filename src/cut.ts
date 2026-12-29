// The film has a frame clock, a camera clock and an independent clock for water,
// wind, gulls and buoyancy. No measurements or recorded images enter this module.
import { lens, type Pose, type Triple } from './tour.ts';

export type Take = { t: number; sea: number; pose?: Pose; index?: number };
export const FILM_RATE = 60;
export const FILM_FRAMES = 27 * FILM_RATE;
// Output time, tour time, water time, water speed and off-camera warm-up frames.
export const cuts = [
  [0, 0, 0, 1.13, 60],
  [3, 3.65, 3.96, 1.04, 24],
  [6, 7.65, 7.08, 1.04, 0],
  [10.5, 13.6, 14.18, 1, 24],
  [18, 23.65, 23.95, 1.02, 24],
  [21, 27.5, 27.95, 1, 24],
  [24, 31.65, 32.32, 1.02, 24],
  [27, 37, 0, 0, 0],
] as const;

// Join the two boat shots smoothly. Hermite interpolation matches velocity
// on either side of the color wipe along all position, target and fov axes.
const from = 4.94, to = 7.12, d = to - from, dx = 0.00001;
const tour = (s: number) => s < 6 ? 3.65 + (s - 3) * 4 / 3 : 7.65 + (s - 6) * 5.95 / 4.5;
function components(s: number) {
  const p = lens(tour(s));
  return [...p.eye, ...p.aim, p.fov];
}
function gradient(s: number) {
  const f = components(s + dx), b = components(s - dx);
  return f.map((v,i) => d * (v - b[i]) / (2 * dx));
}
const start = components(from), end = components(to), v0 = gradient(from), v1 = gradient(to);
export function boatLens(s: number): Pose {
  if (s <= from || s >= to) return lens(tour(s));
  const x = (s - from) / d, x2 = x ** 2, x3 = x ** 3;
  const p = start.map((v, i) =>
    v * (2*x3 - 3*x2 + 1) + v0[i] * (x3 - 2*x2 + x) +
    end[i] * (-2*x3 + 3*x2) + v1[i] * (x3 - x2));
  return {eye: p.slice(0,3) as Triple, aim: p.slice(3,6) as Triple, fov: p[6]};
}

export function filmFrame(id: number): Take {
  const i = Math.min(FILM_FRAMES - 1, Math.max(0, Math.floor(id) || 0));
  const j = cuts.findLastIndex(([dst]) => dst * FILM_RATE <= i);
  const [begin, t0, w0, speed] = cuts[j], [until, t1] = cuts[j+1];
  const k = i - begin * FILM_RATE;
  const seconds = begin + k / FILM_RATE;
  return {
    index: i, t: t0 + k * (t1 - t0) / ((until - begin) * FILM_RATE),
    sea: w0 + k * speed / FILM_RATE,
    pose: i >= 180 && i < 630 ? boatLens(seconds) : undefined,
  };
}
