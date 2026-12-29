import { chapter } from './tour.ts';
import { smooth } from './config.ts';

export const names = [
  'Breakers', 'Into the inlet', 'Clusters', 'Approach', 'Surface', 'Cliff pass', 'Cabin lights', 'Looking back',
];
// Cues follow the tour clock, so scrubbing requires no separate timers.
const cues: [number, number, string, string, string][] = [
  [0, 3.52, 'COVERT   /   THREE.JS × THREERT', '3.68 billion triangles', 'Four rock scans across 9,301 instances'],
  [3.65, 7.55, 'VIRTUAL GEOMETRY', 'How many per frame?', 'Watch the GPU choose detail as the camera moves.'],
  [7.65, 10.55, '', 'Each color marks a cluster', 'Up to 64 triangles per cluster'],
  [10.6, 13.56, '', 'Which details are visible?', 'ThreeRT skips hidden clusters and simplifies distant cliffs.'],
  [13.64, 16.95, '', 'One rock in the distance', ''],
  [17, 20.4, '', 'More detail up close', 'Smaller triangles follow the cracks in the rock.'],
  [20.69, 23.62, '', 'The same rock, shaded', ''],
  [23.7, 27.42, '', 'Along the cliffs', 'Nearby edges keep their shape as distant cliffs use fewer triangles.'],
  [27.54, 31.55, '', 'Hull to masthead', 'The boat uses the same cluster selection.'],
];
export function story(t: number) {
  const i = chapter(t),
    cue = cues.find(([a, b]) => t >= a && t < b);
  return {
    i,
    name: names[i],
    title: cue?.[3] ?? '',
    line: cue?.[4] ?? '',
    topic: cue?.[2] ?? '',
    opacity: cue
      ? (cue[0] === 0 ? 1 : smooth(cue[0], cue[0] + 0.23, t)) * (1 - smooth(cue[1] - 0.28, cue[1], t))
      : 0,
    hero: i === 3 || i === 4,
    numeric: t >= 7.67 && t < 20.22,
    end: smooth(31.66, 32.18, t),
  };
}
