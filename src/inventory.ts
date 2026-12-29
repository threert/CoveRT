import type * as T from 'three/webgpu';
import { isVirtual } from '@threert/three/virtual';

// All ordinary scene meshes have a fixed topology and opt out of frustum
// culling. Count their complete geometry once, independently of how many
// passes touch it. The mirror and tracing proxies aren't on this camera.
export function inventory(scene: T.Scene, camera: T.Camera) {
  const meshes: { name: string; triangles: number }[] = [];
  scene.traverseVisible((object) => {
    const mesh = object as T.Mesh;
    if (!mesh.isMesh || !mesh.layers.test(camera.layers) || isVirtual(mesh.geometry)) return;
    const g = mesh.geometry;
    const length = g.index?.count ?? g.getAttribute('position').count;
    const n = Math.min(g.drawRange.count, Math.max(0, length - g.drawRange.start));
    const copies = (mesh as T.InstancedMesh).isInstancedMesh ? (mesh as T.InstancedMesh).count : 1;
    meshes.push({ name: mesh.name, triangles: Math.floor(n / 3) * copies });
  });
  meshes.sort((a, b) => (a.name < b.name ? -1 : a.name === b.name ? 0 : 1));
  return { meshes, triangles: meshes.reduce((n, m) => n + m.triangles, 0) };
}
