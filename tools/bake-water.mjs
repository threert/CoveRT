// Seamless wave slopes and sea froth. All animation is evaluated by the running scene.
import sharp from 'sharp';
import { readFileSync } from 'node:fs';
import { HDRLoader } from 'three/addons/loaders/HDRLoader.js';
import { FloatType } from 'three';
import { TAU, rng, saturate, smooth, lerp } from '../src/config.ts';
import { source, assets } from './gltf.mjs';

const rnd = rng(484521);
const grid = Float32Array.from({ length: 512 * 512 }, () => rnd());
const cell = (i, j, m) => grid[((j & m) << 9) + (i & m)];
function noise(u, v, n) {
  const x = u * n,
    y = v * n,
    a = Math.floor(x),
    b = Math.floor(y),
    tx = smooth(0, 1, x - a),
    ty = smooth(0, 1, y - b),
    m = n - 1;
  return lerp(lerp(cell(a, b, m), cell(a + 1, b, m), tx), lerp(cell(a, b + 1, m), cell(a + 1, b + 1, m), tx), ty);
}
function turbulence(u, v, n, octaves, fall = 0.5) {
  let sum = 0,
    weight = 1,
    total = 0;
  for (let i = 0; i < octaves; i++) {
    sum += weight * (noise(u, v, n) - 0.5);
    total += weight;
    n *= 2;
    weight *= fall;
    u += 0.657;
    v -= 0.38;
  }
  return sum / total;
}
function web(u, v, n) {
  const x = u * n,
    y = v * n,
    a = Math.floor(x),
    b = Math.floor(y);
  let best = 20,
    next = 20;
  for (let j = b - 1; j <= b + 1; j++)
    for (let i = a - 1; i <= a + 1; i++) {
      const dx = i + 0.13 + 0.74 * cell(i, j, n - 1) - x,
        dy = j + 0.13 + 0.74 * cell(i + 7, j + 17, n - 1) - y;
      const d = dx * dx + dy * dy;
      if (d < best) {
        next = best;
        best = d;
      } else if (d < next) next = d;
    }
  return Math.sqrt(next) - Math.sqrt(best);
}
if (!process.argv.includes('--sky')) {
  const N = 1024,
    w = Buffer.alloc(N * N * 4),
    h = new Float32Array(N * N);
  const remap = (v) => Math.round(255 * saturate(v));
  for (let z = 0; z < N; z++)
    for (let x = 0; x < N; x++) {
      const u = x / N,
        v = z / N,
        k = z * N + x;
      const s = turbulence(u, v, 4, 6, 0.63),
        t = turbulence(u + 0.21, v + 0.38, 4, 6, 0.65);
      const a = u + s * 0.182,
        b = v + t * 0.192;
      const field = turbulence(a, b, 8, 6, 0.68),
        sprinkle = noise(a, b, 256);
      const edge = web(a, b, 8) + field * 0.29;
      const lines = 1 - smooth(0.01, 0.16, edge);
      const bubbles = 1 - smooth(0.03, 0.25, web(a, b, 32) + t * 0.08);
      const body = turbulence(a - 0.11, b + 0.28, 4, 7, 0.68);
      w[4 * k + 2] = remap(
        0.16 + body * 1.42 + lines * 0.58 + bubbles * 0.24 + field * 0.38 + (sprinkle - 0.5) * 0.14
      );
      w[4 * k + 3] = remap(0.5 + turbulence(u, v, 4, 7, 0.63) * 1.65);
      const j = v + 0.011 * noise(u, v, 8) + 0.021 * t;
      h[k] = turbulence(u, j * 2, 8, 6, 0.55) + turbulence(u + 0.31, v, 16, 5, 0.46) * 0.44;
    }
  for (let z = 0; z < N; z++)
    for (let x = 0; x < N; x++) {
      const k = z * N + x;
      const dx = h[z * N + ((x + 1) & 1023)] - h[z * N + ((x - 1) & 1023)],
        dz = h[((z + 1) & 1023) * N + x] - h[((z - 1) & 1023) * N + x];
      w[4 * k] = remap(0.5 + dx * 5.4);
      w[4 * k + 1] = remap(0.5 + dz * 4.4);
    }
  await sharp(w, { raw: { width: N, height: N, channels: 4 } })
    .png()
    .toFile(assets + '/swell.png');
}
// Build a continuous hemispherical sky for the background, water and ambient light.
// The source is an unclipped CC0 sky. A narrow bank of haze obscures the disk.
const readHDR = (name) => {
  const b = readFileSync(source + '/' + name + '_puresky.hdr');
  const {
    width: w,
    height: h,
    data: d,
  } = new HDRLoader().setDataType(FloatType).parse(b.buffer.slice(b.byteOffset, b.byteOffset + b.length));
  return (u, v) => {
    const i = 4 * (Math.floor(w * ((u + 2) % 1)) + w * Math.min(h - 1, Math.floor(saturate(v) * h)));
    return d[i] * 0.28 + d[i + 1] * 0.59 + d[i + 2] * 0.13;
  };
};
const overcast = readHDR('kloofendal_overcast'),
  clouds = readHDR('citrus_orchard');
const W = 4096,
  H = 1024,
  sky = Buffer.alloc(W * H * 3);
for (let j = 0; j < H; j++)
  for (let i = 0; i < W; i++) {
    const az = (i / W - 0.5) * TAU,
      el = ((1 - j / H) * Math.PI) / 2,
      dx = Math.atan2(Math.sin(az - 0.292), Math.cos(az - 0.292));
    const band = Math.sin(dx);
    const t = 0.5 - el / Math.PI;
    const m = clouds(0.697 + dx / TAU, t - 0.017 + 0.04 * band);
    const o = overcast(0.588 + dx / TAU, t - 0.025);
    const detail = clouds(0.597 + (dx / TAU) * 2, t - 0.073 - 0.048 * band);
    const opening = Math.exp(-Math.pow(dx / 0.415, 2) - Math.pow((el - 0.149 - 0.306 * band) / 0.078, 2));
    const grey = saturate(Math.log2(0.76 * o + 0.24 * m) * 0.43 + 0.175);
    const broken = Math.log2(0.77 * m + 0.23 * detail);
    const light = saturate(opening * (0.15 + Math.pow(saturate((broken - 0.26) * 0.42), 0.88)));
    const haze = Math.pow(1 - smooth(0.0, 0.16, el), 2.35);
    const bottom = [0.401, 0.414, 0.461],
      night = [0.084, 0.133, 0.184],
      day = [0.343, 0.384, 0.419];
    const glow = [0.789, 0.45, 0.201];
    for (let c = 0; c < 3; c++) {
      const curtain =
        lerp(night[c], day[c], grey) * (0.68 + 0.2 * Math.min(broken, 2.5) + Math.log2(detail) * 0.11);
      const exposed = curtain + light * glow[c] + opening * glow[c] * 0.147;
      sky[(j * W + i) * 3 + c] = Math.round(255 * saturate(lerp(exposed, bottom[c], haze)));
    }
  }
await sharp(sky, { raw: { width: W, height: H, channels: 3 } })
  .jpeg({ quality: 96, chromaSubsampling: '4:4:4' })
  .toFile(assets + '/sky.jpg');
