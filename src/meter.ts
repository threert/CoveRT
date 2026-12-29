import * as T from 'three/webgpu';
import { CLUSTER_TRIANGLES, type VirtualStore } from '@threert/three/virtual';
import type { VirtualDraw } from './rocks.ts';

// Three r188 reports 64 submitted triangle slots per visible cluster. For the tour, also
// read the actual queue and add its used lengths. Keep the revision-specific part here.
// No hook into the GPU commands and no change to the selection or the rendering.
type Batch = { index: number; queueOffset: number; queueCapacity: number };
type Entry = { material: T.Material; batch: Batch | null; objects: T.Mesh[] };
type RecordView = {
  culling: {
    shadow: boolean;
    countersAttribute: T.StorageBufferAttribute;
    queueAttribute: T.StorageBufferAttribute;
  } | null;
  entries: Entry[];
};
export type Sample = {
  rock: number;
  hull: number;
  shore: number;
  clusters: number;
  slots: number;
  frame: number;
  clipped: boolean;
};
export function inspectQueue(
  counters: Uint32Array,
  queue: Uint32Array,
  rows: MapRow[],
  frame: number
): Sample | undefined {
  const s = { rock: 0, hull: 0, shore: 0, clusters: 0, slots: 0, frame, clipped: false };
  for (const { batch, base, count, lengths, name } of rows) {
    const asked = counters[batch.index * 2 + 1],
      drawn = Math.min(asked, batch.queueCapacity);
    if (!Number.isFinite(drawn)) return;
    if (asked > drawn) s.clipped = true;
    let total = 0;
    for (let j = batch.queueOffset * 4, end = j + drawn * 4; j < end; j += 4) {
      const local = queue[j + 1] / CLUSTER_TRIANGLES + (queue[j + 3] & 0xffffff) - base;
      const used = lengths[count - local - 1];
      if (local < 0 || local >= count || !used || used > CLUSTER_TRIANGLES) return;
      total += used;
    }
    s.clusters += drawn;
    if (name === 'boat') s.hull += total;
    else {
      s.shore += total;
      if (name === 'hero') s.rock = total;
    }
  }
  s.slots = s.clusters * CLUSTER_TRIANGLES;
  return s;
}
type MapRow = { name: string; batch: Batch; base: number; count: number; lengths: Uint8Array };
export function meter(renderer: T.WebGPURenderer, store: VirtualStore, draws: VirtualDraw[]) {
  const pipeline = store.pipeline as unknown as {
    _records: Set<WeakRef<RecordView>>;
    info: { clusters: number; triangles: number };
  };
  const known = new Map(draws.map((d) => [d.material, d]));
  let pending = false,
    warned = false,
    latest: Sample | undefined;
  // Reuse a pair of mapped staging buffers. A fresh copy of the whole queue
  // for every HUD update would keep allocating megabytes even on a still view.
  const backend = renderer.backend as unknown as { get(attr: T.BufferAttribute): { buffer?: GPUBuffer } };
  let counters: T.ReadbackBuffer | undefined, queue: T.ReadbackBuffer | undefined;
  const reserve = (target: T.ReadbackBuffer | undefined, attr: T.BufferAttribute) => {
    const bytes = backend.get(attr).buffer?.size ?? attr.array.byteLength;
    if (target && target.maxByteLength >= bytes) return target;
    target?.dispose();
    return new T.ReadbackBuffer(bytes);
  };
  return {
    get sample() {
      return latest;
    },
    get slots() {
      return pipeline.info.triangles;
    },
    read(frame: number) {
      if (pending || warned) return;
      for (const ref of pipeline._records) {
        const view = ref.deref(),
          c = view?.culling;
        if (!view || !c || c.shadow || !c.queueAttribute) continue;
        const rows: MapRow[] = [];
        for (const e of view.entries) {
          const d = known.get(e.material),
            r = d?.mesh.geometry.resident;
          if (!d || !e.batch || !r || !e.objects.includes(d.mesh)) continue;
          rows.push({
            name: d.name,
            batch: {
              index: e.batch.index,
              queueCapacity: e.batch.queueCapacity,
              queueOffset: e.batch.queueOffset,
            },
            base: r.clusterBase,
            count: r.chunkCount,
            lengths: d.lengths,
          });
        }
        if (!rows.length) continue;
        pending = true;
        counters = reserve(counters, c.countersAttribute);
        queue = reserve(queue, c.queueAttribute);
        const a = counters,
          b = queue;
        return Promise.allSettled([
          renderer.getArrayBufferAsync(c.countersAttribute, a),
          renderer.getArrayBufferAsync(c.queueAttribute, b),
        ])
          .then((results) => {
            for (const r of results) if (r.status === 'rejected') throw r.reason;
            if (!a.buffer || !b.buffer) throw Error('Queue was not mapped');
            const result = inspectQueue(new Uint32Array(a.buffer), new Uint32Array(b.buffer), rows, frame);
            if (result) latest = result;
          })
          .catch((e) => {
            warned = true;
            console.warn('Detailed counters unavailable', String(e));
          })
          .finally(() => {
            if (a.buffer) a.release();
            if (b.buffer) b.release();
            pending = false;
          });
      }
    },
  };
}
