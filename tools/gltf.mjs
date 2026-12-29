// Small reader for the tightly packed, indexed glTF primitives in the source manifest.
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

export const source = process.env.SOURCE_DIR || 'out/source';
export const assets = 'web/assets';
export function gltf(name) {
  const glb = name.endsWith('.glb');
  const data = readFileSync(join(source, name));
  const end = glb ? 20 + data.readUInt32LE(12) : 0;
  const json = JSON.parse(glb ? data.subarray(20, end) : data);
  const bin = glb ? data.subarray(end + 8) : readFileSync(join(source, json.buffers[0].uri));
  function view(i) {
    const v = json.bufferViews[i],
      offset = v.byteOffset ?? 0;
    return bin.subarray(offset, offset + v.byteLength);
  }
  function read(i) {
    const a = json.accessors[i],
      v = view(a.bufferView);
    const Type = { 5126: Float32Array, 5125: Uint32Array, 5123: Uint16Array }[a.componentType];
    const width = { SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4 }[a.type];
    if (!Type || !width || a.sparse) throw new Error('Unsupported accessor');
    const stride = json.bufferViews[a.bufferView].byteStride;
    if (stride && stride !== Type.BYTES_PER_ELEMENT * width) throw new Error('Interleaved attributes');
    return new Type(v.buffer, v.byteOffset + (a.byteOffset ?? 0), a.count * width);
  }
  function mesh(i = 0) {
    const p = json.meshes[i].primitives[0],
      a = p.attributes;
    return {
      position: read(a.POSITION),
      normal: read(a.NORMAL),
      uv: read(a.TEXCOORD_0),
      index: Uint32Array.from(read(p.indices)),
    };
  }
  return { json, mesh, view };
}
