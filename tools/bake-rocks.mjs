import { mkdirSync, writeFileSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import sharp from 'sharp';
import { buildVirtualMesh, ready } from '@threert/three/virtual/build';
import { gltf, assets, source } from './gltf.mjs';

await ready;
mkdirSync(assets, { recursive: true });
const names = ['boulder_01', 'coastal_cliff_02', 'coast_rocks_05', 'coast_land_rocks_03'];
const only = process.argv.slice(2);
for (const name of names) {
  if (only.length && !only.includes(name)) continue;
  const start = performance.now();
  const { mesh, json } = gltf(name + '.gltf');
  const { min, max } = json.accessors[0];
  const data = mesh(),
    center = min.map((v, i) => (v + max[i]) * 0.5);
  // Local dimensions and the DAG's errors are both in metres. Keep the UV seams.
  for (let i = 0; i < data.position.length; i++) data.position[i] -= center[i % 3];
  console.log('Building', name, data.index.length / 3, 'triangles');
  const { record, bytes } = buildVirtualMesh(data, {
    name,
    growth: 1.58,
    weights: { normal: 0.008, uv: 0.002 },
    sloppy: true,
    user: { sourceTriangles: data.index.length / 3 },
  });
  writeFileSync(join(assets, name + '.bin'), bytes);
  writeFileSync(
    join(assets, name + '.json'),
    JSON.stringify({ version: 1, file: name + '.bin', meshes: [record] })
  );
  console.log(
    'Packed',
    name,
    bytes.length,
    record.steps.map((s) => s.triangles).join(' '),
    'in',
    Math.round(performance.now() - start),
    'ms'
  );
  // Preserve the scan's albedo and its occlusion, with a salt-darkened palette.
  const size = name === 'boulder_01' || name === 'coastal_cliff_02' ? 2048 : 1024;
  const image = (k) =>
    sharp(readFileSync(join(source, 'textures', name + '_' + k + '_2k.jpg')))
      .resize(size, size)
      .removeAlpha()
      .raw()
      .toBuffer();
  const [albedo, arm] = await Promise.all([image('diff'), image('arm')]);
  for (let i = 0; i < albedo.length; i += 3) {
    const v = 0.29 * albedo[i] + 0.58 * albedo[i + 1] + 0.13 * albedo[i + 2];
    const occlusion = 0.42 + (0.58 * arm[i]) / 255;
    for (let c = 0; c < 3; c++)
      albedo[i + c] = Math.min(255, Math.round((v * 0.52 + albedo[i + c] * 0.48) * occlusion));
  }
  await sharp(albedo, { raw: { width: size, height: size, channels: 3 } })
    .jpeg({ quality: 92, chromaSubsampling: '4:4:4' })
    .toFile(join(assets, name + '.jpg'));
  await sharp(join(source, 'textures', name + '_nor_gl_2k.jpg'))
    .resize(size, size)
    .jpeg({ quality: 91, chromaSubsampling: '4:4:4' })
    .toFile(join(assets, name + '-n.jpg'));
}
