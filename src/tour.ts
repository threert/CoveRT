import { HERO, REEF, saturate, smooth } from './config.ts';

export const LENGTH = 37;
export const chapterTimes = [0, 3.65, 7.65, 13.6, 20, 23.65, 27.5, 31.65] as const;
export type Triple = [number, number, number];
export type Pose = { eye: Triple; aim: Triple; fov: number };
export type Layer = 'tour' | 'surface' | 'clusters' | 'split' | 'rock';
export const layers: Layer[] = ['tour', 'surface', 'clusters', 'split', 'rock'];
export const chapter = (t: number) =>
  Math.max(
    0,
    chapterTimes.findLastIndex((s) => t >= s)
  );
export const phase = (t: number) => {
  const i = chapter(t);
  return saturate((t - chapterTimes[i]) / ((chapterTimes[i + 1] ?? LENGTH) - chapterTimes[i]));
};
// Progress along a dolly, with a non-zero velocity at both ends.
const ease = (p: number) => 0.48 * p + 0.52 * smooth(0, 1, p);
export function lens(t: number): Pose {
  const shot = chapter(t),
    u = ease(phase(t));
  const [x, , z] = HERO,
    [a, , b] = REEF;
  switch (shot) {
    case 0:
      return {
        eye: [a + 4.85 - 2.3 * u, 2.1 - 0.57 * u, b + 7.75 - 1.49 * u],
        aim: [a + 1.42 + 1.4 * u, 0.61 - 0.41 * u, b - 1.85],
        fov: 36,
      };
    case 1:
      return {
        eye: [1.42 + 5.38 * u, 3.82 - 1.42 * u, 22.64 - 4.5 * u],
        aim: [4.52 - 1.81 * u, 0.96 + 0.05 * u, -1],
        fov: 34,
      };
    case 2:
      return {
        eye: [6.87 + 4.82 * u, 2.39 + 0.46 * u, 18.05 - 6 * u],
        aim: [2.63 - 4.6 * u, 0.69 + 0.32 * u, -1.05 - 1.25 * u],
        fov: 34 + 5 * u,
      };
    case 3:
    case 4: {
      const q = ease(saturate((t - chapterTimes[3]) / (chapterTimes[5] - chapterTimes[3])));
      const theta = 0.047 + 0.704 * q,
        r = 3.12 + 23.46 * Math.pow(1 - q, 2.02);
      return {
        eye: [x + Math.sin(theta) * r, 3.52 + 0.85 * Math.sin(q * Math.PI) - 0.48 * q, z + Math.cos(theta) * r],
        aim: [x, 0.49 + 0.035 * q, z],
        fov: 36 + 4 * q,
      };
    }
    case 5:
      return {
        eye: [-7.6 + 1.45 * u, 12.15 + 1.46 * u, 12.7 - 14 * u],
        aim: [-30.8 + 5 * u, 10.6, -25 - 11 * u],
        fov: 43,
      };
    case 6:
      return { eye: [13.1 - 5.22 * u, 1.78 + 0.59 * u, 8.36 + 5.76 * u], aim: [0.23, 1.05, -0.48], fov: 32 };
    default:
      return {
        eye: [-4.85 - 6.75 * u, 8.25 + 12.8 * u, 14.6 + 26.3 * u],
        aim: [-0.2, 1.6, -5.88 - 10 * u],
        fov: 38 + 5.65 * u,
      };
  }
}
export function comparison(layer: Layer, t: number) {
  let sweep = 0,
    only = 0;
  if (layer === 'tour') {
    if (t >= 7.33 && t < 13.6) sweep = smooth(7.33, 8.42, t);
    else if (t >= 13.6 && t < 20.83) only = 1 - smooth(19.94, 20.83, t);
  } else if (layer === 'split') sweep = 0.5;
  else if (layer === 'clusters') sweep = 1;
  else if (layer === 'rock') only = 1;
  return { sweep, only };
}
