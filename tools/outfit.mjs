// Restoration of the scanned fishing boat. Dimensions were measured from cross
// sections of the survey. The new parts share an atlas and the same virtual mesh.
import * as T from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { rng, lerp, saturate } from '../src/config.ts';
const palette = [
  [18, 34, 49],
  [48, 72, 96],
  [219, 210, 188],
  [141, 135, 117],
  [149, 96, 62],
  [46, 40, 35],
  [234, 143, 61],
  [98, 67, 44],
  [253, 199, 142],
  [60, 47, 42],
  [250, 183, 109],
  [255, 250, 227],
];
const [navy, keel, cream, metal, wood, tar, orange, trim, lit, smoked, aft, lamp] = palette.map((_, i) => i);
export function fittings(tile, position, normal, uv, index) {
  const rand = rng(119031),
    w = 3 * tile,
    h = 512,
    strip = w / palette.length,
    raw = Buffer.alloc(w * h * 3);
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      const i = Math.floor(x / strip),
        u = (x % strip) / strip,
        v = y / h;
      let c = palette[i],
        value = (rand() - 0.5) * 10;
      if (i === wood || i === trim)
        value += Math.sin(163 * u + 2 * Math.sin(v * 8 + u * 31)) * 3 + Math.sin(421 * u + v * 8) * 6;
      if (i === keel) value += Math.sin(x * 1.2 + Math.sin(y * 0.002) * 67) * 4 + (rand() - 0.5) * 16;
      if (i === orange) {
        // The UV seam on the cylinders sits at the back. Streaks run down the rubber.
        const a = ((u - 0.047) / 0.906) * Math.PI * 2;
        const strength =
          0.85 + 0.14 * Math.sin(a + 0.7) + 0.043 * Math.cos(a * 13 + v * 2) + 0.04 * Math.sin(a * 21);
        c = c.map((q) => q * strength);
        value += 10 * (0.5 - v) + 25 * Math.pow(Math.max(Math.sin(a + 1.35), 0), 12);
      }
      if (i === lit || i === smoked || i === aft) {
        const o = i === lit ? 0.582 : 0.63;
        const r = Math.hypot((u - o) * (i === lit ? 1.23 : 1.82), (v - 0.54) * 0.93);
        const glow =
          (0.63 * Math.exp(-11 * r * r) + 0.235 * Math.exp(-106 * r * r) + 0.22 * Math.exp(-2 * r * r)) *
          (i === smoked ? 0.17 : i === lit ? 1 : 0.87);
        const cool = [30, 38, 48],
          warm = [289, 180, 105];
        c = c.map((_, k) => lerp(cool[k], warm[k], glow) + Math.max(0, v - 0.66) * 75);
        value = value * 0.4 + Math.max(0, 1 - Math.abs(u - 0.24 - v * 0.117) * 38) * 12;
      }
      for (let k = 0; k < 3; k++) raw[3 * (y * w + x) + k] = Math.round(255 * saturate((c[k] + value) / 255));
    }
  const tx = (i, u = 0.5) => (i + 0.047 + u * 0.906) / palette.length,
    ty = (v = 0.5) => (tile * 2 + 24 + (1 - v) * (h - 48)) / (tile * 2 + h);
  const add = (i, g) => {
    if (!g.attributes.normal) g.computeVertexNormals();
    const base = position.length / 3,
      { position: p, normal: n, uv: q } = g.attributes;
    for (let j = 0; j < p.count; j++) {
      position.push(p.getX(j), p.getY(j), p.getZ(j));
      normal.push(n.getX(j), n.getY(j), n.getZ(j));
      uv.push(tx(i, q ? Math.abs(q.getX(j)) % 1.000001 : 0.5), ty(q ? Math.abs(q.getY(j)) % 1.000001 : 0.5));
    }
    if (g.index) for (const v of g.index.array) index.push(base + v);
    else for (let j = 0; j < p.count; j++) index.push(base + j);
  };
  function box(i, center, size, yaw = 0, roll = 0, radius = 0) {
    const g = radius ? new RoundedBoxGeometry(...size, 1, radius) : new T.BoxGeometry(...size);
    add(
      i,
      g
        .rotateZ(roll)
        .rotateY(yaw)
        .translate(...center)
    );
  }
  function rod(i, from, to, r = 0.011, end = r, segments = 9) {
    const a = new T.Vector3(...from),
      b = new T.Vector3(...to),
      offset = b.clone().sub(a);
    const g = new T.CylinderGeometry(end, r, offset.length(), segments);
    const rotation = new T.Quaternion().setFromUnitVectors(new T.Vector3(0, 1, 0), offset.normalize());
    const mid = a.lerp(b, 0.5);
    add(i, g.applyQuaternion(rotation).translate(mid.x, mid.y, mid.z));
  }
  function pane(i, a, b, c, d, reverse = false) {
    const g = new T.BufferGeometry();
    g.setAttribute('position', new T.Float32BufferAttribute([...a, ...b, ...c, ...d], 3));
    g.setAttribute('uv', new T.Float32BufferAttribute([0, 0, 1, 0, 1, 1, 0, 1], 2));
    g.setIndex(reverse ? [0, 2, 1, 0, 3, 2] : [0, 1, 2, 0, 2, 3]);
    add(i, g);
  }
  // Profile at the top of the bootstripe. Taper both the stem and transom below it.
  const profile = [
    [-2.702, 0.467],
    [-2.643, 0.538],
    [-2.515, 0.618],
    [-2.4, 0.674],
    [-2.2, 0.741],
    [-2, 0.806],
    [-1.8, 0.865],
    [-1.6, 0.915],
    [-1.4, 0.958],
    [-1.2, 0.997],
    [-1, 1.024],
    [-0.8, 1.041],
    [-0.5, 1.053],
    [-0.25, 1.047],
    [0, 1.027],
    [0.25, 0.996],
    [0.5, 0.951],
    [0.75, 0.899],
    [1, 0.836],
    [1.25, 0.748],
    [1.5, 0.644],
    [1.75, 0.535],
    [2, 0.42],
    [2.25, 0.29],
    [2.45, 0.168],
    [2.64, 0.037],
    [2.674, 0],
  ];
  const rings = [
    [0.328, 0.956, 0],
    [0.207, 0.986, 0.028],
    [0.186, 1, 0.044],
    [0.159, 1, 0.065],
    [0.079, 0.949, 0.124],
    [-0.12, 0.816, 0.336],
    [-0.31, 0.449, 0.584],
    [-0.417, 0.012, 0.82],
  ];
  const at = (k, j, side) => {
    const [x, width] = profile[j],
      [y, scale, stem] = rings[k];
    return [x - (x > 1.2 ? stem * ((x - 1.2) / 1.474) ** 1.3 : 0), y, width * scale * side];
  };
  for (let k = 0; k < rings.length - 1; k++) {
    const color = k < 2 ? keel : navy;
    for (const side of [1, -1])
      for (let j = 1; j < profile.length; j++) {
        pane(color, at(k, j - 1, side), at(k + 1, j - 1, side), at(k + 1, j, side), at(k, j, side), side < 0);
      }
    pane(color, at(k, 0, -1), at(k + 1, 0, -1), at(k + 1, 0, 1), at(k, 0, 1));
  }
  // A bench and a teak-covered engine hatch over the excavated cockpit.
  box(trim, [-1.666, 0.438, 0], [1.75, 0.089, 1.28], 0, 0, 0.022);
  for (let j = 0; j < 14; j++) box(wood, [-1.655, 0.487, (j - 6.5) * 0.086], [1.668, 0.02, 0.0835], 0, 0, 0.004);
  for (const s of [-1, 1]) {
    box(cream, [-1.693, 0.477, 0.647 * s], [1.717, 0.064, 0.051]);
    box(wood, [-1.527, 0.43, 0.763 * s], [1.35, 0.041, 0.178]);
    box(cream, [-2.474, 0.524, 0.686 * s], [0.235, 0.113, 0.115], 0, 0, 0.02);
    box(navy, [-2.44, 0.598, 0.678 * s], [0.202, 0.021, 0.047]);
  }
  box(cream, [-1.12, 0.511, 0], [0.132, 0.052, 1.33], 0, -0.12);
  box(cream, [-0.732, 0.543, 0], [0.204, 0.176, 1.45], 0, 0.27, 0.039);
  box(cream, [-0.53, 0.634, 0], [0.17, 0.125, 1.385], 0, 0.127, 0.045);
  box(tar, [-0.61, 0.688, 0], [0.05, 0.015, 1.18]);
  // Glazing follows the rake of the original moulded wheelhouse. Side mullions
  // separate the illuminated cabin from a dark forward pane.
  for (const s of [-1, 1]) {
    const a = [-0.407, 0.622, 0.816 * s],
      b = [0.185, 0.626, 0.771 * s],
      c = [0.212, 0.925, 0.652 * s],
      d = [-0.374, 0.949, 0.712 * s];
    const e = [0.911, 0.634, 0.56 * s],
      f = [0.69, 0.897, 0.501 * s];
    pane(lit, a, b, c, d, s < 0);
    pane(smoked, b, e, f, c, s < 0);
    for (const [start, end, r] of [
      [a, d, 0.017],
      [a, b, 0.019],
      [b, c, 0.018],
      [c, d, 0.023],
      [b, e, 0.018],
      [e, f, 0.022],
      [f, c, 0.021],
    ])
      rod(navy, start, end, r);
    rod(cream, b, c, 0.01);
    pane(smoked, e, [1.138, 0.623, 0], [0.965, 0.943, 0], f, s < 0);
    rod(cream, e, [1.138, 0.623, 0], 0.025);
    rod(cream, [-0.544, 0.621, 0.72 * s], [-0.472, 0.98, 0.63 * s], 0.051, 0.036);
  }
  pane(aft, [-0.577, 0.666, -0.731], [-0.577, 0.666, 0.731], [-0.452, 0.989, 0.629], [-0.452, 0.989, -0.629]);
  for (const s of [-1, 1]) rod(cream, [-0.575, 0.643, 0.371 * s], [-0.465, 1.022, 0.375 * s], 0.023);
  rod(cream, [1.156, 0.604, 0], [0.961, 0.968, 0], 0.023);
  box(cream, [-0.168, 1.026, 0], [0.619, 0.071, 0.777], 0, -0.046, 0.029);
  box(navy, [-0.137, 1.07, 0.008], [0.474, 0.026, 0.539], 0, -0.05, 0.012);
  box(cream, [-0.136, 1.088, 0.008], [0.46, 0.023, 0.527], 0, -0.05, 0.009);
  box(cream, [1.566, 0.588, 0], [0.644, 0.053, 0.602], 0, -0.026, 0.024);
  box(trim, [1.59, 0.609, 0], [0.524, 0.032, 0.486], 0, -0.039, 0.014);
  for (const side of [-1, 1]) {
    const posts = [
      [1.069, 0.899, 0.808 * side],
      [1.576, 0.912, 0.653 * side],
      [2.086, 0.923, 0.453 * side],
      [2.577, 0.95, 0.239 * side],
      [2.968, 0.964, 0.001 * side],
    ];
    posts.forEach((p, i) => {
      rod(cream, [p[0] - 0.078, 0.515, p[2] * 0.978], p, 0.0125);
      if (i) rod(cream, posts[i - 1], p, 0.016);
    });
    for (const x of [-1.566, -0.482]) {
      const z = (x < -1 ? 1.029 : 1.162) * side;
      rod(tar, [x - 0.085, 0.524, z * 0.871], [x - 0.078, 0.623, z * 0.884], 0.013);
      rod(tar, [x - 0.078, 0.623, z * 0.884], [x, 0.431, z], 0.012);
      rod(tar, [x, 0.429, z], [x, 0.398, z], 0.029);
      const rings = [
        [0.407, 0.028],
        [0.388, 0.064],
        [0.356, 0.085],
        [0.337, 0.086],
        [0.33, 0.082],
        [0.324, 0.086],
        [0.134, 0.087],
        [0.127, 0.081],
        [0.12, 0.086],
        [0.106, 0.081],
        [0.074, 0.045],
        [0.07, 0],
      ];
      const centre = (y) => [x + (0.41 - y) * (x < -1 ? 0.154 : 0.065), y, z - (0.41 - y) * 0.091 * side];
      for (let i = 1; i < rings.length; i++) {
        const [y0, r0] = rings[i - 1],
          [y1, r1] = rings[i];
        rod(i === 1 ? trim : orange, centre(y0), centre(y1), r0, r1, 16);
      }
    }
    rod(tar, [-0.142, 1.938, 0.01], [-0.715, 0.629, 0.838 * side], 0.004);
    rod(tar, [-0.151, 1.838, 0.01], [1.026, 0.578, 0.76 * side], 0.004);
    rod(metal, [0.057, 1.058, 0.432 * side], [0.056, 1.103, 0.432 * side], 0.045);
  }
  rod(cream, [-0.099, 1.084, 0.012], [-0.154, 2.014, 0.012], 0.037, 0.019);
  rod(metal, [-0.146, 1.673, -0.37], [-0.146, 1.673, 0.394], 0.013);
  rod(metal, [-0.146, 1.656, -0.366], [-0.175, 2.215, -0.366], 0.007, 0.0035);
  rod(metal, [-0.146, 1.662, 0.387], [-0.15, 1.802, 0.387], 0.011);
  rod(navy, [-0.154, 1.99, 0.012], [-0.154, 2.033, 0.012], 0.061);
  rod(lamp, [-0.154, 2.033, 0.012], [-0.154, 2.143, 0.012], 0.054);
  rod(metal, [-0.154, 2.143, 0.012], [-0.154, 2.158, 0.012], 0.058);
  return { input: raw, raw: { width: w, height: h, channels: 3 }, left: 0, top: tile * 2 };
}
