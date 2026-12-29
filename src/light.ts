import * as T from 'three/webgpu';
import {
  atan,
  asin,
  cameraPosition,
  clamp,
  cos,
  dot,
  exp,
  float,
  Fn,
  fract,
  length,
  max,
  mix,
  normalMap,
  normalWorld,
  normalize,
  output,
  positionWorld,
  screenUV,
  smoothstep,
  texture,
  uniform,
  uv,
  vec2,
  vec3,
  vec4,
} from 'three/tsl';
import { CLUSTER_TRIANGLES, drawnInstance, drawnTriangle } from '@threert/three/virtual';
import { SUN, TAU } from './config.ts';
import { picture, type Pack } from './resources.ts';
export const clock = uniform(0),
  sweep = uniform(0),
  single = uniform(0);
export const sunVec = new T.Vector3(...SUN).normalize();
export const sunDirection = uniform(sunVec);
export const fogColor = vec3(0.082, 0.121, 0.163);
export const wetHaze = Fn(([p]: [T.Node<'vec3'>]) => {
  const d = length(p.sub(cameraPosition)),
    low = exp(p.y.max(0).mul(-0.45));
  return float(1).sub(exp(d.mul(low.mul(0.0026).add(0.00145)).negate()));
});
export async function sky(scene: T.Scene) {
  const image = await picture('sky.jpg', true);
  image.wrapS = T.RepeatWrapping;
  const radiance = Fn(([dir]: [T.Node<'vec3'>]) => {
    const u = atan(dir.x, dir.z.negate()).div(TAU).add(0.5);
    const v = float(1).sub(asin(clamp(dir.y, 0, 0.99999)).mul(2 / Math.PI));
    return texture(image, vec2(u, v)).rgb;
  });
  const sky = new T.MeshBasicNodeMaterial({ side: T.BackSide, depthWrite: false, fog: false });
  sky.colorNode = radiance(normalize(positionWorld.sub(cameraPosition)));
  const dome = new T.Mesh(new T.SphereGeometry(1040, 48, 24), sky);
  dome.name = 'Cloud deck';
  dome.renderOrder = 10;
  dome.frustumCulled = false;
  dome.userData.threeRTTraced = false;
  dome.userData.threeRTMeshlets = false;
  scene.add(dome);
  const sun = new T.DirectionalLight(0xffc28a, 4.48);
  sun.position.copy(sunVec).multiplyScalar(215);
  sun.castShadow = true;
  sun.shadow.mapSize.setScalar(2048);
  Object.assign(sun.shadow.camera, { left: -86, right: 86, bottom: -86, top: 86, near: 1, far: 480 });
  sun.shadow.camera.layers.enable(3);
  sun.shadow.camera.updateProjectionMatrix();
  sun.shadow.normalBias = 0.094;
  sun.shadow.bias = -0.00024;
  const ambient = new T.HemisphereLight(0xbbd6ff, 0x536a80, 1.54);
  scene.add(sun, sun.target, ambient);
  scene.fogNode = vec4(mix(output.rgb, fogColor, wetHaze(positionWorld)), output.a);
  return { dome, radiance, sun };
}
export type Sky = Awaited<ReturnType<typeof sky>>;
export const clusterWindow = Fn(() => {
  const diagonal = screenUV.x.add(screenUV.y.sub(0.5).mul(0.24));
  return float(1).sub(smoothstep(-0.0015, 0.0015, diagonal.sub(sweep.mul(1.26).sub(0.13))));
});
export function surface(pack: Pack, kind: 'boat' | 'stone' | 'hero') {
  const boat = kind === 'boat';
  const m = new T.MeshStandardNodeMaterial({
    color: boat ? 0xa5bbc2 : 0x54504b,
    roughness: boat ? 0.54 : 0.83,
    metalness: boat ? 0.12 : 0.025,
    side: boat || pack.record.name === 'coastal_cliff_02' ? T.DoubleSide : T.FrontSide,
  });
  m.name = kind === 'hero' ? 'Focus stone' : pack.record.name;
  m.userData.threeRTDrawn = true;
  const layer = kind === 'hero' ? max(clusterWindow(), single) : clusterWindow();
  const stone = texture(pack.color, uv()).rgb;
  const grey = dot(stone, vec3(0.29, 0.58, 0.13));
  const wet = float(1).sub(smoothstep(0.2, 1.95, positionWorld.y));
  const rock = mix(vec3(grey), stone, 0.5)
    .mul(vec3(0.497, 0.541, 0.59))
    .mul(mix(1, 0.55, wet));
  const shade = boat ? stone.mul(vec3(1.74, 1.56, 1.43)) : rock;
  if (pack.detail) {
    m.normalNode = normalMap(texture(pack.detail), vec2(0.7));
    m.roughnessNode = mix(0.85, 0.3, wet);
  }
  const cluster = float(drawnTriangle.div(CLUSTER_TRIANGLES).mod(65536)),
    copy = float(drawnInstance.mod(4096));
  const id = fract(cluster.mul(0.61803399).add(copy.mul(0.27431)));
  const tint = cos(vec3(0.12, 0.45, 0.79).add(id).mul(TAU))
    .mul(0.196)
    .add(0.223);
  m.colorNode = mix(shade, tint.mul(0.56), layer);
  m.emissiveNode = tint.mul(0.64).mul(layer);
  if (boat) {
    const strip = smoothstep(0.833, 0.84, uv().y);
    const glass = strip.mul(smoothstep(0.666, 0.67, uv().x));
    const lamp = strip.mul(smoothstep(0.915, 0.92, uv().x));
    const fender = strip.mul(smoothstep(0.498, 0.504, uv().x)).mul(float(1).sub(smoothstep(0.58, 0.585, uv().x)));
    // Edge falloff on the rubber guards and a cool band of bounced water light
    // distinguish the weathered hull from the warmly lit cabin.
    const facing = dot(normalWorld, normalize(cameraPosition.sub(positionWorld))).abs();
    const latex = mix(1, facing.mul(0.83).add(0.37), fender);
    const bounce = exp(positionWorld.y.sub(0.39).pow2().mul(-10)).mul(float(1).sub(fender));
    m.colorNode = mix(shade.mul(latex), tint.mul(0.56), layer);
    const emission = stone
      .mul(vec3(1.08, 0.99, 0.78))
      .mul(glass.mul(0.91).add(lamp.mul(1.8)).add(fender.mul(0.19).mul(latex)).add(0.066))
      .add(stone.mul(vec3(0.12, 0.215, 0.29)).mul(bounce));
    m.emissiveNode = mix(emission, tint.mul(0.66), layer);
    m.roughnessNode = mix(0.48, 0.14, glass);
  }
  return m;
}
