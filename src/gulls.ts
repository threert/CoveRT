import * as T from 'three/webgpu';
import { type Coast, smooth, TAU } from './config.ts';

// A small flock over open water. Body, tail, wrist and primary feathers share
// one dynamic buffer. The analytic pose is the same after a seek or a replay.
export function gulls(scene: T.Scene, layout: Coast) {
  const birds = layout.birds.filter(([x, , z]) => Math.abs(x) < 19 && z < -29);
  const positions: number[] = [],
    colours: number[] = [],
    triangles: number[] = [];
  // Local X is wingspan. The beak faces -Z.
  type Joint = [x: number, y: number, z: number, flex: number];
  const body: Joint[] = [];
  const point = (x: number, y: number, z: number, shade: number, flex = 0) => {
    const i = body.length;
    body.push([x, y, z, flex]);
    colours.push(0.31 * shade, 0.335 * shade, 0.353 * shade);
    return i;
  };
  const panel = (i: number, j: number, k: number, l: number) => triangles.push(i, j, k, i, k, l);
  const neck = point(0, 0.04, -0.205, 0.93),
    beak = point(0, 0.018, -0.29, 0.38);
  const back = point(0, 0.048, 0.04, 0.61),
    breast = point(0, -0.065, -0.043, 0.43),
    rump = point(0, 0.012, 0.159, 0.44);
  for (const side of [-1, 1]) {
    const shoulder = point(side * 0.062, 0.002, -0.103, 0.72);
    triangles.push(
      neck,
      beak,
      shoulder,
      beak,
      breast,
      shoulder,
      shoulder,
      back,
      neck,
      shoulder,
      rump,
      back,
      shoulder,
      breast,
      rump
    );
    panel(rump, point(side * 0.093, 0.01, 0.248, 0.61), point(0, 0.004, 0.269, 0.37), back);
    let lead = shoulder,
      trail = point(0.025 * side, 0.009, 0.109, 0.43);
    for (const [x, y, front, rear, tone, flex] of [
      [0.171, 0.052, -0.083, 0.089, 0.68, 0.05],
      [0.323, 0.086, -0.126, 0.061, 0.71, 0.22],
      [0.475, 0.037, -0.046, 0.093, 0.55, 0.59],
      [0.566, -0.009, 0.039, 0.129, 0.22, 0.82],
      [0.667, -0.054, 0.17, 0.182, 0.062, 1],
    ]) {
      const i = point(side * x, y, front, tone, flex),
        j = point(side * x, y - 0.016, rear, tone * 0.72, flex);
      panel(lead, i, j, trail);
      lead = i;
      trail = j;
    }
  }
  const g = new T.BufferGeometry(),
    base = triangles.slice(),
    colors = colours.slice();
  for (let j = 0; j < birds.length; j++) {
    if (j > 0) {
      colours.push(...colors);
      for (const i of base) triangles.push(i + j * body.length);
    }
    for (const [x, y, z] of body) positions.push(x, y, z);
  }
  const points = new T.Float32BufferAttribute(positions, 3).setUsage(T.DynamicDrawUsage);
  g.setAttribute('position', points);
  g.setAttribute('color', new T.Float32BufferAttribute(colours, 3));
  g.setIndex(triangles);
  const m = new T.MeshBasicNodeMaterial({ vertexColors: true, side: T.DoubleSide });
  const flock = new T.Mesh(g, m);
  flock.name = 'Gulls over the inlet';
  flock.frustumCulled = false;
  flock.userData.threeRTTraced = false;
  flock.userData.threeRTMeshlets = false;
  scene.add(flock);
  const p = new T.Vector3(),
    orientation = new T.Euler(0, 0, 0, 'YXZ'),
    q = new T.Quaternion();
  return (time: number) => {
    let i = 0;
    for (const [x, y, z, seed] of birds) {
      const radius = 10 + seed * 5,
        t = time * (0.39 + seed * 0.169) + seed * TAU + x;
      const bx = x * 0.34 + Math.cos(t) * radius,
        bz = z - 6 + Math.sin(t) * radius * 1.18;
      const by = y * 0.67 + 1.76 * Math.sin(t * 1.69) + 0.34 * Math.sin(t * 4);
      const stroke = (time + seed * 7) * 2.64 * TAU;
      const flap = smooth(0.18, 0.78, Math.sin(t * 2.05 - 0.86));
      orientation.set(
        0.106 * Math.cos(t * 1.69),
        Math.atan2(Math.sin(t), -1.18 * Math.cos(t)),
        0.265 + 0.13 * Math.cos(t * 2.25)
      );
      q.setFromEuler(orientation);
      for (const [a, b, c, flex] of body) {
        const lift = flap * Math.sin(stroke - flex * 0.8) * 0.4;
        p.set(a * (1 - lift * lift * 1.29 * flex), b + lift * flex, c + flex * flap * 0.03).applyQuaternion(q);
        points.setXYZ(i++, bx + p.x, by + p.y - 0.028 * flap * Math.sin(stroke), bz + p.z);
      }
    }
    points.needsUpdate = true;
  };
}
