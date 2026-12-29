// Old Fishing Boat — Metascan Photogrammetry, Moshe Caine, CC BY 4.0.
// Source, attribution and changes in web/assets/CREDITS.txt.
import { writeFileSync } from 'node:fs';
import { fittings } from './outfit.mjs';
import sharp from 'sharp';
import { buildVirtualMesh, ready } from '@threert/three/virtual/build';
import { gltf, assets } from './gltf.mjs';
import { saturate, smooth } from '../src/config.ts';

const { json, view, mesh } = gltf('boat.glb');
if (!json.asset.extras.license.includes('CC-BY-4.0')) throw new Error('Check the source licence');
const tile = 1280,
  sheets = [],
  position = [],
  normal = [],
  uv = [],
  index = [];
for (let i = 0; i < json.meshes.length; i++) {
  const p = json.meshes[i].primitives[0],
    tex = json.materials[p.material].pbrMetallicRoughness.baseColorTexture.index;
  const img = json.images[json.textures[tex].source];
  const raw = await sharp(view(img.bufferView)).resize(tile, tile).removeAlpha().raw().toBuffer();
  const m = mesh(i),
    base = position.length / 3;
  const keep = [];
  for (let v = 0; v < m.position.length / 3; v++) {
    const [x, y, z] = m.position.subarray(v * 3, v * 3 + 3);
    // Level the gunwales and place the waterline, turning the survey Z axis upwards.
    const a = x + 0.075 * z + 0.026,
      b = z - 0.075 * x - 0.817,
      c = -y + 0.038;
    const [nx, ny, nz] = m.normal.subarray(v * 3, v * 3 + 3);
    position.push(a + 0.043 * c, b, c - 0.043 * a + 0.008);
    normal.push(nx + 0.075 * nz - 0.043 * ny, nz - 0.075 * nx, -ny - 0.043 * (nx + 0.075 * nz));
    const u = m.uv[v * 2],
      w = m.uv[v * 2 + 1];
    uv.push((u + (i % 3)) / 3, ((w + Math.floor(i / 3)) * tile) / (tile * 2 + 512));
    const t = (Math.min(tile - 1, Math.floor(w * tile)) * tile + Math.min(tile - 1, Math.floor(u * tile))) * 3;
    const [r, g, blue] = raw.subarray(t, t + 3);
    const plants = g > blue * 1.07 && g > r * 1.015;
    const radius = Math.abs(c - 0.043 * a + 0.008);
    const inside =
      b > 0.131 &&
      a > -2.805 &&
      a < 3.1 &&
      radius < 1.13 &&
      (b > 0.216 || !plants) &&
      !(a < -0.754 && a > -2.418 && radius < 0.63 && b < 0.493) &&
      !(b < 0.24 && a > 1.4 && radius > (2.755 - a) * 0.569) &&
      !(b < 0.156 && radius > 1.03);
    keep.push(inside);
  }
  for (let j = 0; j < m.index.length; j += 3) {
    const [a, b, c] = m.index.subarray(j, j + 3);
    if (keep[a] && keep[b] && keep[c]) index.push(base + a, base + b, base + c);
  }
  // Remove the colour cast of the grass and recover the blue hull in shadow.
  for (let j = 0; j < raw.length; j += 3) {
    const r = raw[j],
      g = raw[j + 1],
      b = raw[j + 2];
    const teal = smooth(2, 33, g - r),
      light = 0.3 * r + 0.57 * g + 0.13 * b;
    const target = [light * 0.668, light * 0.894, light * 1.082];
    for (let k = 0; k < 3; k++)
      raw[j + k] = Math.round(255 * saturate(((raw[j + k] * (1 - teal) + target[k] * teal) * 1.17) / 255));
  }
  sheets.push({
    input: raw,
    raw: { width: tile, height: tile, channels: 3 },
    left: (i % 3) * tile,
    top: Math.floor(i / 3) * tile,
  });
}
sheets.push(fittings(tile, position, normal, uv, index));
await sharp({ create: { width: tile * 3, height: tile * 2 + 512, channels: 3, background: '#65727e' } })
  .composite(sheets)
  .jpeg({ quality: 92, chromaSubsampling: '4:4:4' })
  .toFile(assets + '/boat.jpg');
await ready;
const { record, bytes } = buildVirtualMesh(
  {
    position: new Float32Array(position),
    normal: new Float32Array(normal),
    uv: new Float32Array(uv),
    index: new Uint32Array(index),
  },
  {
    name: 'boat',
    weights: { uv: 0.012, normal: 0.016 },
    user: {
      ...json.asset.extras,
      changes:
        'Hull isolated, levelled, recoloured, re-atlased and clustered. Keel, running gear, deck, glazing, fenders and lighting added.',
    },
  }
);
writeFileSync(assets + '/boat.bin', bytes);
writeFileSync(assets + '/boat.json', JSON.stringify({ version: 1, file: 'boat.bin', meshes: [record] }));
console.log(
  'Boat',
  index.length / 3,
  record.steps.map((s) => s.triangles)
);
