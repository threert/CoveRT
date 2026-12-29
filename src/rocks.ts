import * as T from 'three/webgpu';
import { type VirtualStore, type VirtualGeometry } from '@threert/three/virtual';
import { type Coast, ROCKS } from './config.ts';
import { get, model, type Pack } from './resources.ts';
import { surface } from './light.ts';

export type VirtualDraw = {
  mesh: T.Mesh<VirtualGeometry>;
  name: string;
  material: T.Material;
  lengths: Uint8Array;
};

export async function loadCoast() {
  const [layout, buf, models, lengths] = await Promise.all([
    get('coast.json').then((r) => r.json()) as Promise<Coast>,
    get('places.bin').then((r) => r.arrayBuffer()),
    Promise.all(ROCKS.map((k) => model(k))),
    Promise.all(ROCKS.map((k) => get(k + '.used').then(async (r) => new Uint8Array(await r.arrayBuffer())))),
  ]);
  const places = new Float32Array(buf);
  if (layout.parts.reduce((n, p) => n + p.count, 0) * 16 !== places.length)
    throw new Error('Incomplete coast transforms');
  return { layout, places, models, lengths };
}

export function totalTriangles(layout: Coast) {
  return layout.parts.reduce((n, p) => n + p.count * p.sourceTriangles, 0);
}
function standIn(pack: Pack, count: number) {
  const g = new T.BufferGeometry(),
    p = pack.proxy;
  g.setAttribute('position', new T.BufferAttribute(p.position, 3));
  g.setAttribute('normal', new T.BufferAttribute(p.normal, 3));
  g.setIndex(new T.BufferAttribute(p.index, 1));
  const m = new T.MeshStandardMaterial({ color: 0x49443f, roughness: 0.89 });
  const rock = new T.InstancedMesh(g, m, count);
  rock.userData.threeRTMeshlets = false;
  rock.userData.threeRTTraced = 'only';
  rock.layers.set(3);
  rock.castShadow = true;
  rock.name = 'Occluder / ' + pack.record.name;
  return rock;
}

// Partition the list in place. Only membership matters. Sorting the thousands
// of distant fragments in depth order costs more than updating both matrices.
export function nearest(order: number[], weights: Float32Array, count: number) {
  if (count <= 0 || count >= order.length) return;
  let left = 0,
    right = order.length - 1;
  while (left < right) {
    let a = left,
      b = right;
    const pivot = weights[order[(left + right) >>> 1]];
    while (a <= b) {
      while (weights[order[a]] < pivot) a++;
      while (weights[order[b]] > pivot) b--;
      if (a <= b) {
        const value = order[a];
        order[a++] = order[b];
        order[b--] = value;
      }
    }
    if (count <= b + 1) right = b;
    else if (count >= a) left = a;
    else return;
  }
}

// Both lists draw from the same cluster hierarchy. The distant list only needs a prefix
// of it, so it can keep a much smaller visibility buffer. Crossing the boundary changes
// the storage available, never the screen-space rule used to choose the visible triangles.
function divide(near: T.InstancedMesh, far: T.InstancedMesh, positions: Float32Array) {
  const n = near.count + far.count;
  const scales = new Float32Array(n),
    order = Array.from({ length: n }, (_, i) => i);
  const weights = new Float32Array(n),
    isNear = new Uint8Array(n);
  const slots = Int32Array.from(order, (i) => (i < near.count ? i : i - near.count));
  const last = new T.Vector3(Infinity, Infinity, Infinity);
  for (let i = 0; i < n; i++) {
    const a = positions.subarray(i * 16, i * 16 + 16);
    scales[i] =
      1 /
      Math.max(
        a[0] ** 2 + a[1] ** 2 + a[2] ** 2,
        a[4] ** 2 + a[5] ** 2 + a[6] ** 2,
        a[8] ** 2 + a[9] ** 2 + a[10] ** 2
      );
    isNear[i] = +(i < near.count);
  }
  const eyeUpdate = (eye: T.Vector3) => {
    if (last.distanceToSquared(eye) < 0.25) return;
    last.copy(eye);
    for (let i = 0; i < n; i++) {
      const o = i * 16;
      weights[i] =
        ((positions[o + 12] - eye.x) ** 2 + (positions[o + 13] - eye.y) ** 2 + (positions[o + 14] - eye.z) ** 2) *
        scales[i] *
        (isNear[i] ? 0.88 : 1);
    }
    nearest(order, weights, near.count);
    let j = near.count;
    for (let k = 0; k < near.count; k++) {
      const a = order[k];
      if (isNear[a]) continue;
      while (!isNear[order[j]]) j++;
      const b = order[j++],
        i0 = slots[b],
        i1 = slots[a];
      near.instanceMatrix.array.set(positions.subarray(a * 16, a * 16 + 16), i0 * 16);
      far.instanceMatrix.array.set(positions.subarray(b * 16, b * 16 + 16), i1 * 16);
      near.instanceMatrix.needsUpdate = far.instanceMatrix.needsUpdate = true;
      slots[a] = i0;
      slots[b] = i1;
      isNear[a] = 1;
      isNear[b] = 0;
    }
  };
  return eyeUpdate;
}

export function rocks(data: Awaited<ReturnType<typeof loadCoast>>, scene: T.Scene, store: VirtualStore) {
  const { layout, places, models, lengths } = data;
  const pending: Promise<void>[] = [],
    draws: VirtualDraw[] = [];
  const updates: ((p: T.Vector3) => void)[] = [];
  for (const [i, part] of layout.parts.entries()) {
    const pack = models[i],
      { record, read, proxy } = pack;
    if (part.name !== record.name || part.sourceTriangles !== record.steps.at(-1)?.triangles)
      throw Error('Geometry manifest mismatch');
    const stand = standIn(pack, part.count);
    stand.instanceMatrix.array.set(places.subarray(part.first * 16, (part.first + part.count) * 16));
    stand.instanceMatrix.needsUpdate = true;
    stand.computeBoundingSphere();
    stand.static = true;
    scene.add(stand);
    const hasHero = i === 0;
    const add = (name: string, first: number, count: number, levels = record.steps.length, hero = false) => {
      const r = { ...record, steps: record.steps.slice(0, levels) };
      const g = store.geometry(r, read, proxy, {
        errorScale: hero ? 1.02 : levels < record.steps.length ? 0.67 : 1,
      });
      const material = surface(pack, hero ? 'hero' : 'stone');
      material.userData.threeRTRoom = () => count;
      const inst = new T.InstancedMesh(g, material, count);
      inst.instanceMatrix.array.set(places.subarray(first * 16, (first + count) * 16));
      inst.instanceMatrix.needsUpdate = true;
      inst.name = name;
      inst.frustumCulled = false;
      inst.receiveShadow = true;
      inst.userData.threeRTTraced = false;
      inst.userData.threeRTRayStart = hero ? 0.13 : 0.36;
      inst.updateMatrixWorld();
      store.add(inst);
      scene.add(inst);
      draws.push({ mesh: inst, name, material, lengths: lengths[i] });
      pending.push(store.ready(g));
      return inst;
    };
    if (hasHero) add('hero', layout.hero, 1, undefined, true);
    const first = part.first + Number(hasHero),
      n = part.count - Number(hasHero);
    const close = [288, 48, 70, 40][i];
    const near = add(part.name, first, close);
    const steps = record.steps.filter((s) => s.clusters <= [225, 3750, 960, 900][i]).length;
    const far = add(part.name + ' / distant', first + close, n - close, steps);
    updates.push(divide(near, far, places.subarray(first * 16, (first + n) * 16)));
  }
  return {
    layout,
    draws,
    pending,
    update(p: T.Vector3) {
      for (const f of updates) f(p);
    },
  };
}
