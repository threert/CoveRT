import * as T from 'three/webgpu';
import {
  createDecoded,
  cutMesh,
  decodeStep,
  loadPack,
  type MeshRecord,
  type ReadRange,
} from '@threert/three/virtual';

export const asset = (name: string) => 'assets/' + name;
export async function get(name: string) {
  const r = await fetch(asset(name));
  if (!r.ok) throw Error(name + ' HTTP ' + r.status);
  return r;
}
export async function picture(name: string, color = false, tile = false) {
  const t = await new T.TextureLoader().loadAsync(asset(name));
  t.flipY = false;
  t.name = name;
  t.anisotropy = 4;
  if (color) t.colorSpace = T.SRGBColorSpace;
  if (tile) t.wrapS = t.wrapT = T.RepeatWrapping;
  return t;
}
export type Pack = Awaited<ReturnType<typeof model>>;
export async function model(name: string, normal = true) {
  const [pack, color, detail] = await Promise.all([
    loadPack(asset(name + '.json')),
    picture(name + '.jpg', true),
    normal ? picture(name + '-n.jpg') : undefined,
  ]);
  const record = pack.index.meshes[0];
  const proxy = await coarse(record, pack.read, name === 'boat' ? record.steps.length : 1);
  return { record, read: pack.read, proxy, color, detail };
}
export async function coarse(record: MeshRecord, read: ReadRange, count: number) {
  const d = createDecoded(record, count),
    last = record.steps[count - 1],
    buf = await read(record.offset, last.offset + last.bytes);
  if (buf.byteLength !== last.offset + last.bytes) throw Error(record.name + ' incomplete');
  for (let i = 0; i < count; i++) {
    const s = record.steps[i];
    decodeStep(record, i, buf.subarray(s.offset, s.offset + s.bytes), d);
  }
  return cutMesh(d, last.error);
}
