import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { validateManifest } from '../engine/cli/src/manifest.ts';
import {
  CLUSTER_TRIANGLES,
  createPacked,
  readStep,
  createDecoded,
  decodeStep,
  cut,
  type MeshRecord,
} from '@threert/three/virtual';
import { ROCKS, HERO, rng, type Coast } from '../src/config.ts';
import { nearest, totalTriangles } from '../src/rocks.ts';
import { inspectQueue } from '../src/meter.ts';
import { chapter, chapterTimes, comparison, layers, LENGTH, lens } from '../src/tour.ts';
import { story } from '../src/story.ts';
import { floatBoat } from '../src/boat.ts';
import { timeInTour } from '../src/pilot.ts';

const file = (name: string) => readFileSync('web/assets/' + name);
const json = (name: string) => JSON.parse(file(name).toString());
const coast: Coast = json('coast.json');

test('manifest resolves the same entry and site root as the interactive build', () => {
  const project = JSON.parse(readFileSync('threert.json', 'utf8'));
  assert.deepEqual(validateManifest(project, process.cwd()), []);
  assert.equal(project.renderer, 'hybrid');
  assert.equal(project.assets, project.root + '/assets');
  assert.equal(project.html, project.root + '/page.html');
  assert.equal(project.entry, project.root + '/start.ts');
});

test('four contiguous instance ranges, non-degenerate transforms and exact source geometry', () => {
  const data = file('places.bin');
  const transforms = new Float32Array(data.buffer, data.byteOffset, data.length / 4);
  const unique = new Set<string>();
  let start = 0;
  assert.equal(coast.parts.length, ROCKS.length);
  assert.equal(coast.hero, 0);
  for (const [i, part] of coast.parts.entries()) {
    assert.equal(part.name, ROCKS[i]);
    assert.equal(part.first, start);
    const mesh = json(part.name + '.json').meshes[0];
    assert.equal(mesh.steps.at(-1).triangles, part.sourceTriangles);
    assert.equal(mesh.user.sourceTriangles, part.sourceTriangles);
    start += part.count;
  }
  assert.equal(start, 9301);
  assert.equal(totalTriangles(coast), 3_675_958_927);
  assert.equal(transforms.length, start * 16);
  assert.ok(transforms.every(Number.isFinite));
  HERO.forEach((v, i) => assert.ok(Math.abs(transforms[12 + i] - v) < 1e-5));
  for (let at = 0; at < transforms.length; at += 16) {
    const a = transforms.subarray(at, at + 16);
    assert.equal(a[15], 1);
    const det =
      a[0] * (a[5] * a[10] - a[9] * a[6]) -
      a[4] * (a[1] * a[10] - a[9] * a[2]) +
      a[8] * (a[1] * a[6] - a[5] * a[2]);
    assert.ok(det > 0);
    unique.add(a.join(','));
  }
  assert.equal(unique.size, start);
  assert.ok(coast.spray.length > 100);
});

for (const name of [...ROCKS, 'boat'])
  test(name + ' has a complete virtual pack and a matching unpadded length table', () => {
    const pack = json(name + '.json');
    assert.equal(pack.file, name + '.bin');
    const mesh: MeshRecord = pack.meshes[0],
      bytes = file(pack.file),
      lengths = file(name + '.used');
    assert.equal(mesh.name, name);
    assert.equal(bytes.length, mesh.bytes);
    const packed = createPacked(mesh, mesh.steps.length, bytes);
    let next = 0,
      prior = Infinity;
    mesh.steps.forEach((step, i) => {
      assert.equal(step.offset, next);
      assert.ok(step.error <= prior);
      prior = step.error;
      next += step.bytes;
      readStep(mesh, i, packed);
    });
    assert.equal(next, bytes.length);
    assert.equal(packed.clusters, lengths.length);
    assert.equal(Buffer.compare(packed.used, lengths), 0);
    assert.ok(lengths.every((v) => v > 0 && v <= CLUSTER_TRIANGLES));
    if (name === 'boat' || name === ROCKS[0]) {
      const geometry = createDecoded(mesh, mesh.steps.length);
      mesh.steps.forEach((step, i) =>
        decodeStep(mesh, i, bytes.subarray(step.offset, step.offset + step.bytes), geometry)
      );
      const finest = mesh.steps.at(-1)!;
      assert.equal(cut(geometry, finest.error).index.length / 3, finest.triangles);
      if (name === ROCKS[0]) assert.equal(finest.triangles, 66122);
    }
  });

test('readback reverses the resident order, masks flags, includes the hero once and keeps boat separate', () => {
  assert.equal(CLUSTER_TRIANGLES, 64);
  const batch = (name: string, index: number, queueOffset: number, queueCapacity: number) => ({
    name,
    batch: { index, queueOffset, queueCapacity },
    base: 20,
    count: 3,
    lengths: new Uint8Array([21, 12, 64]),
  });
  const rows = [batch('hero', 0, 0, 2), batch('coast', 1, 2, 1), batch('boat', 2, 3, 1)];
  const counters = new Uint32Array([0, 2, 0, 1, 0, 1]);
  const queue = new Uint32Array([0, 0, 0, 0x2000014, 0, 64, 0, 20, 0, 128, 0, 20, 0, 64, 0, 20]);
  const measured = inspectQueue(counters, queue, rows, 5);
  assert.deepEqual(measured, { shore: 97, rock: 76, hull: 12, frame: 5, clusters: 4, slots: 256, clipped: false });
  counters[3] = 4;
  assert.equal(inspectQueue(counters, queue, rows, 6)?.clipped, true);
  queue[1] = 256;
  assert.equal(inspectQueue(counters, queue, rows, 7), undefined);
  assert.equal(inspectQueue(new Uint32Array(), queue, rows, 8), undefined);
});

test('all chapters and the two comparison sweeps share a deterministic 37-second clock', () => {
  assert.equal(LENGTH, 37);
  assert.equal(timeInTour(NaN), 0);
  assert.equal(timeInTour(-1), 0);
  assert.ok(timeInTour(50) < LENGTH);
  for (const [i, t] of chapterTimes.entries()) {
    assert.equal(chapter(t), i);
    assert.equal(story(t).i, i);
    assert.ok(story(t).name.length > 0);
  }
  assert.equal(comparison('tour', 9).sweep, 1);
  assert.equal(comparison('tour', 16.3).only, 1);
  assert.equal(comparison('tour', 21.2).only, 0);
  assert.equal(story(36).end, 1);
  for (let i = 0; i < LENGTH * 60; i++) {
    const t = i / 60,
      pose = lens(t),
      ship = floatBoat(t);
    assert.ok([...pose.eye, ...pose.aim, pose.fov, ...Object.values(ship)].every(Number.isFinite));
    assert.ok(pose.eye[1] > 0.7 && pose.fov > 18 && pose.fov < 80);
    assert.ok(Math.abs(ship.pitch) < 0.25 && Math.abs(ship.roll) < 0.25 && Math.abs(ship.y) < 0.31);
    for (const layer of layers) {
      const { sweep, only } = comparison(layer, t);
      assert.ok(sweep >= 0 && sweep <= 1 && only >= 0 && only <= 1);
    }
  }
});

test('asset credits and the scene contain the same scan and licence', () => {
  const credit = file('CREDITS.txt').toString();
  const boat = json('boat.json').meshes[0].user;
  assert.match(boat.license, /CC-BY-4.0/);
  for (const word of [
    'Moshe Caine',
    '5038686b3c074ebba576b85f0bb48970',
    'https://creativecommons.org/licenses/by/4.0/',
    ...ROCKS,
  ])
    assert.ok(credit.includes(word));
  for (const licence of ['engine/LICENSE', 'engine/node_modules/three/LICENSE']) {
    assert.ok(file('SOFTWARE.txt').toString().includes(readFileSync(licence, 'utf8').trim()));
  }
});

test('partial distance partition keeps the same nearest set as a full sort, including ties', () => {
  const random = rng(912);
  for (const n of [1, 2, 3, 8, 48, 165, 1001, 2671, 5463]) {
    const order = Array.from({ length: n }, (_, i) => i);
    for (const k of [0, 1, 2, 17, Math.floor(n / 2), n - 1, n]) {
      for (const repeated of [false, true]) {
        const w = Float32Array.from(order, () => (repeated ? Math.floor(random() * 6) : random()));
        const expected = Array.from(w)
          .sort((a, b) => a - b)
          .slice(0, k);
        nearest(order, w, k);
        assert.deepEqual(
          order
            .slice(0, k)
            .map((i) => w[i])
            .sort((a, b) => a - b),
          expected
        );
        assert.equal(new Set(order).size, n);
      }
    }
  }
});

test('inventory includes active geometry, obeys draw ranges and excludes ray-only and virtual proxies', async () => {
  const { inventory } = await import('../src/inventory.ts');
  const T = await import('three/webgpu');
  const scene = new T.Scene(),
    camera = new T.PerspectiveCamera();
  const plane = new T.PlaneGeometry(1, 1, 2, 2);
  plane.setDrawRange(6, 9);
  const a = new T.Mesh(plane);
  a.name = 'A';
  const b = new T.InstancedMesh(plane, undefined, 5);
  b.name = 'B';
  const c = new T.Mesh(plane);
  c.layers.set(3);
  const d = new T.Mesh(plane);
  d.visible = false;
  const e = new T.Mesh(Object.assign(plane.clone(), { isVirtualGeometry: true }));
  scene.add(a, b, c, d, e);
  assert.deepEqual(inventory(scene, camera), {
    meshes: [
      { name: 'A', triangles: 3 },
      { name: 'B', triangles: 15 },
    ],
    triangles: 18,
  });
});
