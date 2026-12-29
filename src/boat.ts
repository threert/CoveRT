import * as T from 'three/webgpu';
import type { VirtualStore } from '@threert/three/virtual';
import type { VirtualDraw } from './rocks.ts';
import { get, model } from './resources.ts';
import { surface } from './light.ts';
import { heightAt } from './swell.ts';

export const BOAT_SCALE = 1.43,
  HEADING = 1.043;

// Approximate the displacement averaged across the hull. Sampling fore/aft and
// either side rejects the short waves, which should rock the boat only gently.
export function floatBoat(t: number) {
  const x = 0.26 * Math.sin(0.59 * t),
    z = 0.2 * Math.cos(0.73 * t),
    yaw = HEADING + 0.038 * Math.sin(t * 0.5);
  const c = Math.cos(yaw),
    s = Math.sin(yaw);
  const h = (a: number, b: number) => heightAt(x + a * c + b * s, z - a * s + b * c, t);
  const bow = h(2.92, 0),
    aft = h(-2.92, 0),
    port = h(0, -1.32),
    star = h(0, 1.32);
  return {
    x,
    z,
    yaw,
    y: (bow + aft + port + star + h(0, 0)) * 0.2 - 0.012,
    pitch: (port - star) * 0.282 + 0.012 * Math.cos(t * 1.48),
    roll: (bow - aft) * 0.152,
  };
}

export async function boat(scene: T.Scene, store: VirtualStore) {
  const [pack, lengths] = await Promise.all([
    model('boat', false),
    get('boat.used').then(async (r) => new Uint8Array(await r.arrayBuffer())),
  ]);
  const body = new T.Group();
  body.name = 'Fishing boat';
  body.scale.setScalar(BOAT_SCALE);
  scene.add(body);
  const g = store.geometry(pack.record, pack.read, pack.proxy, { errorScale: 4.18 }),
    m = surface(pack, 'boat');
  m.userData.threeRTRoom = () => 1;
  const hull = new T.Mesh(g, m);
  hull.name = 'Restored hull';
  hull.castShadow = hull.receiveShadow = true;
  hull.frustumCulled = false;
  body.add(hull);
  const draw: VirtualDraw = { mesh: hull, name: 'boat', material: m, lengths };
  const update = (t: number) => {
    const s = floatBoat(t);
    body.position.set(s.x, s.y, s.z);
    body.rotation.set(s.pitch, s.yaw, s.roll, 'YXZ');
    body.updateMatrixWorld();
  };
  update(0);
  store.add(hull);
  return { body, update, draw, color: pack.color, proxy: pack.proxy, pending: store.ready(g) };
}
