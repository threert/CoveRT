// Place the largest outcrops by hand, anchor smaller ledges by ray casting, then sample the
// waterline and the horizon of the sun. This runs once. The runtime contains no scan importer.
import { readFileSync, writeFileSync } from 'node:fs';
import * as T from 'three';
import { createDecoded, decodeStep, cutMesh } from '@threert/three/virtual';
import { COAST_SPAN, HERO, REEF, ROCKS, SUN, TAU, rng, saturate, smooth } from '../src/config.ts';
import { assets } from './gltf.mjs';
import sharp from 'sharp';

const rand = rng(21407),
  range = (a, b) => a + (b - a) * rand();
const vec = (...p) => new T.Vector3(...p);
const up = vec(0, 1, 0),
  seaLight = vec(...SUN).normalize();
const mat = new T.MeshBasicMaterial({ side: T.DoubleSide });
const kit = ROCKS.map((name) => {
  const m = JSON.parse(readFileSync(assets + '/' + name + '.json')).meshes[0];
  const file = readFileSync(assets + '/' + name + '.bin');
  const proxy = (steps) => {
    const d = createDecoded(m, steps);
    for (let i = 0; i < steps; i++) {
      const s = m.steps[i];
      decodeStep(m, i, file.subarray(s.offset, s.offset + s.bytes), d);
    }
    const p = cutMesh(d, m.steps[steps - 1].error);
    const g = new T.BufferGeometry();
    g.setAttribute('position', new T.BufferAttribute(p.position, 3));
    g.setIndex(new T.BufferAttribute(p.index, 1));
    g.computeBoundingSphere();
    return g;
  };
  return {
    name,
    sourceTriangles: m.user.sourceTriangles,
    size: vec(...m.size),
    low: proxy(1),
    mid: proxy(name === ROCKS[0] ? 5 : 4),
    places: [],
  };
});

const place = (kind, point, dims, rot) => {
  const k = kit[kind],
    m = new T.Matrix4().compose(point, rot, dims.clone().divide(k.size));
  k.places.push(m);
  const o = new T.Mesh(k.low, mat);
  o.matrixWorld.copy(m);
  o.userData.kind = kind;
  return o;
};
const orientation = (yaw, roll = 0, pitch = 0) =>
  new T.Quaternion().setFromEuler(new T.Euler(pitch, yaw, roll, 'YXZ'));
const block = (kind, x, y, z, w, h, d, yaw = 0, roll = 0, pitch = 0) =>
  place(kind, vec(x, y, z), vec(w, h, d), orientation(yaw, roll, pitch));

// The solitary boulder is its own draw in order to read its own GPU counters.
block(0, ...HERO, 4.72, 5.04, 5.7, 0.68, -0.103, -0.15);
const [rx, , rz] = REEF;
block(0, rx, -0.05, rz, 3.45, 3.1, 4.41, 0.96, -0.158, 0.188);
for (const [x, z, w, h, yaw] of [
  [-2.25, 0.34, 2.7, 1.2, 1.5],
  [1.6, -0.35, 2.05, 1.35, 0.7],
  [-3.85, 0.6, 1.32, 0.88, 0.7],
  [0.25, 1.65, 1.27, 0.8, 0.4],
  [2.4, 2.7, 0.93, 0.38, 1.1],
  [4.3, 0.3, 1.38, 0.54, 1],
  [6, -1, 2.26, 0.66, 1.1],
  [-5.2, -2.8, 2.5, 1.5, 0.6],
  [-6.8, -4.3, 2.5, 1.16, -0.5],
  [-1, 3.15, 0.75, 0.46, 1.3],
]) {
  block(0, rx + x, -0.03, rz + z, w, h, w * 0.93, yaw, range(-0.4, 0.4));
}
for (const [x, z, w, h] of [
  [-19, -3, 3.9, 2.1],
  [-23, 7, 3, 2.4],
  [-25, -16, 6.3, 4.3],
  [-16, -19, 2.2, 1.1],
  [-13, -32, 3.4, 1.6],
  [25, -41, 4, 1.8],
  [17, -79, 4.8, 1.4],
  [12, -86, 2.1, 1.2],
  [22, -88, 3, 1.2],
  [31, 9, 7.3, 5.4],
  [-5, 37, 2.2, 2],
]) {
  block(0, x, -0.07, z, w, h, w * 0.88, range(-3, 3), range(-0.45, 0.45));
  for (let j = 0; j < 3; j++)
    block(
      0,
      x + range(-0.67, 0.67) * w,
      -0.11,
      z + range(-0.4, 0.4) * w,
      w * 0.43,
      h * 0.47,
      w * 0.63,
      range(0, 6)
    );
}

// x, z, half-width, half-depth, height, azimuth of the seaward face
const stacks = [
  [-48, -40, 26, 26, 29, 0.9],
  [-60, -3, 29, 25, 36, 1.48],
  [-49, 29, 23, 20, 25, 2.32],
  [-70, -69, 26, 27, 32, 0.23],
  [-89, 25, 36, 29, 38, 2.15],
  [-55, 65, 25, 23, 25, 2.74],
  [60, -49, 25, 32, 39, -0.9],
  [71, -8, 30, 27, 33, -1.46],
  [57, 31, 23, 23, 21, -2.08],
  [87, -77, 24, 20, 28, -0.48],
  [98, 19, 28, 26, 28, -1.79],
  [52, 71, 24, 30, 35, -2.5],
  [15, 95, 26, 20, 23, -2.93],
  [-22, 100, 26, 24, 35, 3.06],
  [-94, -27, 21, 35, 31, 1.4],
];
const islands = [];
for (const [x, z, a, b, h, yaw] of stacks) {
  const body = [];
  // Closed cores extend below sea level. The long scans form the broken strata over them.
  body.push(block(0, x, h * 0.17, z, a * 1.95, h * 1.65, b * 1.93, range(-0.25, 0.25), range(-0.16, 0.16)));
  const around = range(0, TAU);
  for (let i = 0; i < 9; i++) {
    const dir = around + (i * TAU) / 9,
      y = range(0.08, 0.35) * h,
      w = range(0.69, 1.28) * a;
    body.push(
      block(
        0,
        x + Math.sin(dir) * a * 0.47,
        y,
        z + Math.cos(dir) * b * 0.48,
        w,
        range(0.77, 1.31) * h,
        w * range(0.66, 1.08),
        dir + range(-0.4, 0.4),
        range(-0.34, 0.34),
        range(-0.14, 0.31)
      )
    );
  }
  for (let i = 0; i < 11; i++) {
    const tier = i >= 7,
      dir = yaw + (tier ? (i - 8.5) * 0.71 : (i * TAU) / 7),
      r = tier ? 0.57 : 0.78;
    body.push(
      block(
        1,
        x + Math.sin(dir) * a * r,
        h * (tier ? 0.495 : 0.135),
        z + Math.cos(dir) * b * r,
        a * range(0.83, 1.32),
        h * range(0.51, 0.88),
        b * range(0.26, 0.52),
        dir + range(-0.11, 0.11),
        range(-0.16, 0.16),
        range(-0.32, 0.09)
      )
    );
  }
  // Battered buttresses and the foot of each stack.
  for (let i = 0; i < 46; i++) {
    const dir = i * 2.4 + around,
      vertical = i % 4 !== 0,
      r = vertical ? range(0.68, 1.07) : range(0.98, 1.24),
      w = range(0.22, 0.56) * a;
    const y = vertical ? h * range(0.05, 0.44) : -w * 0.08;
    const height = vertical ? w * range(0.89, 1.67) : w * range(0.47, 0.91);
    // Shoulder ledges sit within the slope. The outer rocks must reach below sea level.
    const radius = r > 0.85 && y > height * 0.24 ? 0.85 : r;
    body.push(
      block(
        0,
        x + Math.sin(dir) * a * radius,
        y,
        z + Math.cos(dir) * b * radius,
        w,
        height,
        w * range(0.73, 1.37),
        dir + range(-0.7, 0.7),
        range(-0.46, 0.49),
        range(-0.29, 0.41)
      )
    );
  }
  // Anchor against a detailed cut instead of the silhouette used by shadow rays.
  for (const o of body) o.geometry = kit[o.userData.kind].mid;
  islands.push({ x, z, a, b, h, yaw, body });
}

const ray = new T.Raycaster();
function surface(island, top) {
  const { x, z, a, b, h, yaw, body } = island;
  for (let attempt = 0; attempt < 50; attempt++) {
    const angle = rand() < 0.58 ? yaw + range(-1.7, 1.7) : range(0, TAU),
      r = top ? range(0.03, 0.98) : range(0.12, 0.74);
    const origin = vec(
      x + Math.sin(angle) * a * (top ? r : 2),
      top ? h * 2 : h * range(0.018, 0.95),
      z + Math.cos(angle) * b * (top ? r : 2)
    );
    const dir = top
      ? vec(0, -1, 0)
      : vec(x, origin.y - h * 0.19, z)
          .sub(origin)
          .normalize();
    ray.set(origin, dir);
    const hit = ray.intersectObjects(body, false)[0];
    if (!hit || hit.point.y < 0.08) continue;
    const n = hit.face.normal.clone().applyNormalMatrix(new T.Matrix3().getNormalMatrix(hit.object.matrixWorld));
    if (n.dot(dir) > 0) {
      // Long cliff scans are open on their landward side.
      if (hit.object.userData.kind === 1) continue;
      n.negate();
    }
    if (top && n.y < 0.37) continue;
    return [hit.point, n];
  }
  throw Error('Could not anchor rock');
}
for (const [kind, n] of [
  [3, 1001],
  [2, 2671],
  [0, 5464 - kit[0].places.length],
]) {
  for (let i = 0; i < n; i++) {
    const island = islands[i % islands.length],
      top = rand() < (kind === 3 ? 0.71 : 0.31);
    const [at, normal] = surface(island, top);
    const d = kind === 3 ? range(3.4, 9.22) : kind === 2 ? range(1.35, 5.92) : range(0.48, 4.85);
    const h = d * (kind === 3 ? range(0.15, 0.27) : kind === 2 ? range(0.29, 0.55) : range(0.35, 0.75));
    const turn = new T.Quaternion()
      .setFromUnitVectors(up, normal)
      .multiply(orientation(range(-3.14, 3.14), range(-0.2, 0.2), range(-0.23, 0.23)));
    place(
      kind,
      at.addScaledVector(normal, -h * (kind === 0 ? 0.134 : 0.204)),
      vec(d, h, d * range(0.53, 1.04)),
      turn
    );
  }
}

const matrices = [],
  parts = [];
let total = 0;
for (const k of kit) {
  const count = k.places.length;
  parts.push({ name: k.name, count, first: matrices.length / 16, sourceTriangles: k.sourceTriangles });
  for (const m of k.places) matrices.push(...m.elements);
  total += count * k.sourceTriangles;
}
console.log(parts, matrices.length / 16, total);
writeFileSync(assets + '/places.bin', Buffer.from(Float32Array.from(matrices).buffer));

// Topmost solid surface and distance to dry land for the optical depth, foam and spray.
const N = 1536,
  span = COAST_SPAN,
  density = N / span;
const heights = new Float32Array(N * N).fill(-28);
for (const k of kit)
  for (const matrix of k.places) {
    const g = matrix.elements[13] < 6 ? k.mid : k.low;
    const attr = g.getAttribute('position'),
      indices = g.index.array,
      xyz = new Float32Array(attr.count * 3);
    const p = vec();
    for (let i = 0; i < attr.count; i++) {
      p.fromBufferAttribute(attr, i).applyMatrix4(matrix);
      xyz[3 * i] = N / 2 + density * p.x - 0.5;
      xyz[3 * i + 1] = N / 2 + density * p.z - 0.5;
      xyz[3 * i + 2] = p.y;
    }
    for (let i = 0; i < indices.length; i += 3) {
      const a = 3 * indices[i],
        b = 3 * indices[i + 1],
        c = 3 * indices[i + 2],
        x0 = xyz[a],
        z0 = xyz[a + 1],
        x1 = xyz[b],
        z1 = xyz[b + 1],
        x2 = xyz[c],
        z2 = xyz[c + 1];
      const inv = 1 / ((x1 - x0) * (z2 - z0) - (z1 - z0) * (x2 - x0));
      if (!isFinite(inv)) continue;
      const endX = Math.min(N - 1, Math.max(x0, x1, x2)),
        endZ = Math.min(N - 1, Math.max(z0, z1, z2));
      for (let iz = Math.max(0, Math.ceil(Math.min(z0, z1, z2))); iz <= endZ; iz++)
        for (let ix = Math.max(0, Math.ceil(Math.min(x0, x1, x2))); ix <= endX; ix++) {
          const u = ((ix - x0) * (z2 - z0) - (iz - z0) * (x2 - x0)) * inv,
            v = ((iz - z0) * (x1 - x0) - (ix - x0) * (z1 - z0)) * inv;
          if (u < 0 || v < 0 || u + v > 1) continue;
          const addr = iz * N + ix,
            y = (1 - u - v) * xyz[a + 2] + u * xyz[b + 2] + v * xyz[c + 2];
          if (y > heights[addr]) heights[addr] = y;
        }
    }
  }
const distance = heights.map((h) => (h > -0.1 ? 0 : 1e4));
for (const s of [1, -1])
  for (let iz = 1; iz < N - 1; iz++)
    for (let ix = 1; ix < N - 1; ix++) {
      const k = s > 0 ? ix + iz * N : N * N - 1 - (ix + iz * N);
      distance[k] = Math.min(
        distance[k],
        distance[k - s] + 1,
        distance[k - s * N] + 1,
        distance[k - s * N - s] + 1.414,
        distance[k - s * N + s] + 1.414
      );
    }
const shore = Buffer.alloc(N * N * 3),
  spray = [];
for (let iz = 0; iz < N; iz++)
  for (let ix = 0; ix < N; ix++) {
    const k = ix + iz * N,
      x = (ix + 0.5 - N / 2) / density,
      z = (iz + 0.5 - N / 2) / density;
    const d = distance[k] / density;
    shore[k * 3] = Math.round(255 * saturate(Math.sqrt(d / 24)));
    let shade = 0;
    if (heights[k] < 0.5)
      for (let q = 1; q < 680; q += q < 15 ? 1 : q < 70 ? 3 : 7) {
        const px = Math.round(ix + q * seaLight.x),
          pz = Math.round(iz + q * seaLight.z);
        if (px >= N || pz < 0) break;
        shade = Math.max(shade, (heights[pz * N + px] - (q * seaLight.y) / density) / (0.4 + 0.018 * q));
        if (shade > 1) break;
      }
    shore[3 * k + 1] = Math.round(saturate(shade) * 255);
    shore[3 * k + 2] = Math.round(255 * saturate((heights[k] + 2) / 54));
    if (distance[k] === 1 && rand() < 0.036 && Math.hypot(x - HERO[0], z - HERO[2]) > 6) {
      const size = Math.abs(x) > 17 ? range(0.75, 2.85) : range(0.32, 0.87);
      spray.push([x, z, size, rand()]);
    }
  }
await sharp(shore, { raw: { width: N, height: N, channels: 3 } })
  .png()
  .toFile(assets + '/shore.png');
const birds = Array.from({ length: 17 }, () => [range(-62, 66), range(6, 27), range(-74, -14), rand()]);
writeFileSync(
  assets + '/coast.json',
  JSON.stringify({ parts, spray, birds, hero: 0, width: span }, (k, v) =>
    typeof v === 'number' ? +v.toFixed(4) : v
  )
);
console.log(spray.length, 'foam emitters');
