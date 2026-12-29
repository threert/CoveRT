import * as T from 'three/webgpu';
import {
  abs,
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
  normalize,
  positionLocal,
  positionWorld,
  pow,
  reflect,
  screenUV,
  sin,
  smoothstep,
  texture,
  uniform,
  varyingProperty,
  vec2,
  vec3,
  vec4,
} from 'three/tsl';
import { COAST_SPAN, REEF, HERO } from './config.ts';
import { picture } from './resources.ts';
import { swells } from './swell.ts';
import { clock, clusterWindow, sunDirection, type Sky } from './light.ts';
import type { boat } from './boat.ts';

type Ship = Awaited<ReturnType<typeof boat>>;

// Keep vertices dense near the breaking reef. At the horizon only the ripples need detail.
function grid() {
  const cells = 432,
    half = cells / 2,
    g = new T.PlaneGeometry(2, 2, cells, cells).rotateX(-Math.PI / 2);
  const p = g.attributes.position;
  const warp = (u: number) => u * (25 + 43 * u * u + 1140 * Math.pow(u, 14));
  for (let z = 0; z <= cells; z++)
    for (let x = 0; x <= cells; x++) {
      p.setXYZ(z * (cells + 1) + x, warp((x - half) / half) - 4, 0, warp((z - half) / half) + 3);
    }
  return g;
}

// The light in the little cabin moves even when the camera stands still. Reflect the
// hull, rig and lights at reduced resolution, leaving the sky and cliffs to the BRDF.
function mirror(ship: Ship) {
  const scene = new T.Scene(),
    flip = new T.Group(),
    model = new T.Group();
  scene.add(flip);
  flip.scale.y = -1;
  flip.add(model);
  const m = new T.MeshBasicMaterial({ map: ship.color, color: 0x8698ab, side: T.DoubleSide });
  const geo = new T.BufferGeometry(),
    p = ship.proxy;
  geo.setAttribute('position', new T.BufferAttribute(p.position, 3));
  geo.setAttribute('uv', new T.BufferAttribute(p.uv!, 2));
  geo.setIndex(new T.BufferAttribute(p.index, 1));
  model.add(new T.Mesh(geo, m));
  model.children.forEach((mesh) => {
    mesh.userData.threeRTMeshlets = false;
    mesh.userData.threeRTTraced = false;
  });
  const rt = new T.RenderTarget(640, 360, {
    type: T.HalfFloatType,
    minFilter: T.LinearFilter,
    magFilter: T.LinearFilter,
  });
  rt.texture.userData.threeRTMainView = false;
  rt.texture.name = 'Water / reflected hull';
  const clear = new T.Color();
  return {
    image: rt.texture,
    draw(renderer: T.WebGPURenderer, camera: T.Camera) {
      model.position.copy(ship.body.position);
      model.quaternion.copy(ship.body.quaternion);
      model.scale.copy(ship.body.scale);
      renderer.getClearColor(clear);
      const alpha = renderer.getClearAlpha();
      renderer.setRenderTarget(rt);
      renderer.setClearColor(0, 0);
      renderer.render(scene, camera);
      renderer.setRenderTarget(null);
      renderer.setClearColor(clear, alpha);
    },
  };
}

export async function waterMap() {
  const [ripples, field] = await Promise.all([picture('swell.png', false, true), picture('shore.png')]);
  field.anisotropy = 1;
  ripples.anisotropy = 2;
  return { ripples, field };
}
export type WaterMap = Awaited<ReturnType<typeof waterMap>>;
export function sea(scene: T.Scene, sky: Sky, ship: Ship, { ripples, field }: WaterMap) {
  const mat = new T.MeshBasicNodeMaterial({ fog: false, side: T.DoubleSide }),
    hull = mirror(ship);
  const boatPose = uniform(new T.Vector4());
  const breaker = varyingProperty('vec4', 'crestShape'),
    slope = varyingProperty('vec2', 'swellSlope');
  const atShore = Fn(([p]: [T.Node<'vec2'>]) => p.div(COAST_SPAN).add(0.5));
  mat.positionNode = Fn(() => {
    const p = positionLocal.xz.toVar();
    const dist = length(p.sub(vec2(REEF[0], REEF[2])));
    const nearReef = float(1).sub(smoothstep(3.2, 9.35, dist));
    const exposure = mix(0.65, 1.18, smoothstep(4, 28, length(p)));
    const h = float(0).toVar(),
      lateral = vec2(0).toVar(),
      slopes = vec2(0).toVar();
    for (const w of swells) {
      const dir = vec2(w.x, w.z);
      const phi = dot(dir, p).mul(w.k).add(w.phase).sub(clock.mul(w.speed));
      h.addAssign(sin(phi).mul(w.height));
      lateral.addAssign(dir.mul(cos(phi).mul(w.height * w.sharp)));
      slopes.addAssign(dir.mul(cos(phi).mul(w.k * w.height)));
    }
    // The crest steepens over the submerged shoal and throws a sheet of water forward.
    const a = p.x.sub(REEF[0]),
      x = p.y
        .sub(8.61)
        .sub(a.mul(0.141))
        .add(sin(a.mul(0.83)).mul(0.22))
        .sub(clock.mul(3.54));
    const q = fract(x.div(16.75).add(0.5)).sub(0.5).mul(16.75);
    const k = mix(0.47, 1.43, smoothstep(-0.6, 0.6, q));
    const peak = exp(q.mul(q).mul(k).negate()).mul(nearReef);
    const lip = exp(q.mul(q).mul(-5.5)).mul(nearReef);
    const curl = lip.mul(
      sin(a.mul(7).add(clock.mul(3)))
        .mul(0.036)
        .add(0.18)
    );
    const lift = peak.mul(0.49).add(curl);
    const grad = peak
      .mul(q)
      .mul(k)
      .mul(-0.98)
      .sub(q.mul(curl).mul(8))
      .div(max(0.31, float(1).sub(q.mul(lip).mul(2.8))));
    breaker.assign(vec4(peak, lip, nearReef, q));
    slope.assign(slopes.mul(exposure).add(vec2(-0.23, 1).mul(grad)));
    const displaced = p.add(lateral.mul(exposure)).add(vec2(-0.04, 0.31).mul(peak.add(lip.mul(0.36))));
    return vec3(displaced.x, h.mul(exposure).add(lift), displaced.y);
  })();
  mat.colorNode = Fn(() => {
    const p = positionWorld.xz.toVar(),
      view = normalize(cameraPosition.sub(positionWorld));
    const range = length(positionWorld.sub(cameraPosition)),
      far = smoothstep(30, 164, range);
    const peak = breaker.x,
      lip = breaker.y,
      reef = breaker.z;
    const mask = texture(field, atShore(p));
    const pool = smoothstep(5.25, 15.2, length(p.sub(vec2(HERO[0], HERO[2]))));
    const coast = mask.r.mul(mask.r).mul(24);
    const shallows = exp(coast.mul(-0.39)),
      edge = exp(coast.mul(-2.25));
    const uv0 = p.add(vec2(-0.087, -0.29).mul(clock));
    const waves = texture(ripples, uv0.mul(0.074)).toVar();
    const warp = waves.rg.sub(0.5);
    const foamUV = p.add(warp.mul(0.45)).add(vec2(0.14, -0.135).mul(clock));
    const detail = texture(ripples, foamUV.mul(vec2(0.198, 0.217))).toVar();
    const grain = texture(
      ripples,
      vec2(p.y, p.x.negate()).mul(0.71).sub(vec2(0.15, -0.11).mul(clock)).add(warp.mul(0.065))
    ).toVar();
    const tide = texture(ripples, uv0.mul(0.029).add(warp.mul(0.012))).a;
    const wind = warp.mul(0.22).add(detail.rg.sub(0.5).mul(0.142)).add(grain.gr.sub(0.5).mul(0.086));
    const s = slope.mul(mix(0.69, 0.15, far)).add(wind.mul(mix(0.76, 1.2, reef)));
    const N = normalize(vec3(s.x.negate(), 1, s.y.negate()));
    const R = reflect(view.negate(), N).toVar();
    const f = pow(float(1).sub(clamp(dot(N, view), 0, 1)), 4);
    const fresnel = mix(0.079, 0.56, f);
    // Sparse cone test against the baked height field, in the reflection direction.
    const occlusion = float(0).toVar();
    for (const step of [1.15, 3.4, 7.3, 14, 24, 38, 55, 78, 106]) {
      const h = texture(field, atShore(p.add(R.xz.mul(step))))
        .level(float(0.42 + step * 0.039))
        .b.mul(54)
        .sub(2);
      const y = max(0.05, R.y.mul(step).add(positionWorld.y));
      occlusion.assign(max(occlusion, smoothstep(-0.34 - step * 0.03, 0.54 + step * 0.069, h.sub(y))));
    }
    const towardSun = dot(R, sunDirection).max(0);
    const inSun = float(1).sub(max(occlusion, mask.g.mul(0.3)));
    const skyLight = sky.radiance(normalize(vec3(R.x, max(0.023, R.y), R.z)));
    const granite = vec3(0.022, 0.037, 0.053).mul(waves.a.mul(0.46).add(0.56));
    const reflected = mix(skyLight.mul(0.57), granite, occlusion);
    const bright = pow(towardSun, 76)
      .mul(0.13)
      .add(pow(towardSun, 630).mul(1.23))
      .add(pow(towardSun, 2700).mul(6.9));
    const sun = vec3(1, 0.753, 0.51)
      .mul(bright.div(bright.mul(0.17).add(1)))
      .mul(inSun);
    const depth = clamp(tide.sub(0.44).mul(1.36).add(shallows.mul(0.36)).add(reef.mul(0.35)), 0, 1);
    const dark = vec3(0.0037, 0.022, 0.042),
      shallow = vec3(0.003, 0.092, 0.104);
    const water = mix(dark, shallow, depth).mul(
      clamp(positionWorld.y.mul(0.66).add(0.83).add(s.y.mul(0.48)), 0.24, 1.6)
    );
    const color = mix(water, reflected, fresnel)
      .add(sun.mul(fresnel.add(0.21)))
      .toVar();
    // Inverse rotation of the boat gives its local water line and a thin rim of froth.
    const off = p.sub(boatPose.xy),
      along = off.x.mul(boatPose.z).sub(off.y.mul(boatPose.w));
    const across = abs(off.x.mul(boatPose.w).add(off.y.mul(boatPose.z)));
    const beam = float(1.348)
      .sub(smoothstep(-0.18, 4.03, along).mul(1.23))
      .sub(smoothstep(0.58, 4.21, along.negate()).mul(0.615));
    const toHull = length(max(vec2(along.abs().sub(3.81), across.sub(beam)), vec2(0)));
    const contact = exp(toHull.mul(-5.72));
    const reflUV = screenUV.add(vec2(s.x.mul(-0.15), s.y.mul(0.295)).mul(mix(1, 0.32, far)));
    const reflectedBoat = texture(hull.image, clamp(reflUV, 0.001, 0.999));
    color.assign(mix(color, reflectedBoat.rgb.mul(0.37), reflectedBoat.a.mul(0.39)));
    color.mulAssign(float(1).sub(contact.mul(0.34)));
    const lantern = exp(along.add(0.16).pow2().mul(-1.25)).mul(exp(across.sub(1).max(0).mul(-0.82)));
    color.addAssign(
      vec3(0.328, 0.127, 0.043)
        .mul(lantern)
        .mul(grain.a.mul(1.45))
        .mul(float(1).sub(contact.mul(0.8)))
    );
    // The sun comes through the lifted face before the lip breaks into aerated water.
    const body = peak.mul(detail.a.mul(0.74).add(0.54));
    color.addAssign(vec3(0.006, 0.162, 0.144).mul(body));
    const web = waves.b.mul(0.59).add(detail.b.mul(0.6)).add(grain.b.mul(0.18)).add(tide.mul(0.44));
    const lines = smoothstep(0.68, 0.991, web.add(edge.mul(0.204)).add(contact.mul(0.1)));
    const wash = clamp(shallows.mul(0.52).add(reef.mul(0.13)).add(contact.mul(0.58)), 0, 1);
    const crest = smoothstep(
      0.38,
      1.16,
      peak.mul(0.37).add(lip.mul(0.55)).add(detail.b.mul(0.49)).add(grain.b.mul(0.14)).sub(0.234)
    );
    const white = clamp(crest.add(lines.mul(wash)).add(edge.mul(0.075)).add(contact.mul(0.065)), 0, 1).mul(
      mix(0.022, 1, pool)
    );
    const cream = mix(vec3(0.196, 0.286, 0.39), vec3(0.68, 0.613, 0.585), max(inSun.mul(0.8), lip));
    const density = detail.a.mul(0.38).add(grain.a.mul(0.22)).add(0.32);
    color.assign(mix(color, cream.mul(density), white.mul(float(1).sub(clusterWindow().mul(0.69)))));
    const horizon = smoothstep(76, 480, range);
    return mix(color, vec3(0.133, 0.148, 0.177), horizon.mul(0.91));
  })();
  const ocean = new T.Mesh(grid(), mat);
  ocean.name = 'Inlet / wind sea';
  ocean.frustumCulled = false;
  ocean.userData.threeRTMeshlets = false;
  ocean.userData.threeRTTraced = false;
  scene.add(ocean);
  return {
    draw(renderer: T.WebGPURenderer, camera: T.Camera) {
      const rot = ship.body.rotation.y;
      boatPose.value.set(ship.body.position.x, ship.body.position.z, Math.cos(rot), Math.sin(rot));
      hull.draw(renderer, camera);
    },
  };
}
