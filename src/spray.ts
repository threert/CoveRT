import * as T from 'three/webgpu';
import {
  attribute,
  cameraPosition,
  dot,
  float,
  Fn,
  fract,
  length,
  normalize,
  sin,
  smoothstep,
  texture,
  uv,
  varyingProperty,
  vec2,
  vec3,
  vec4,
} from 'three/tsl';
import { type Coast, REEF, rng, TAU } from './config.ts';
import { clock, clusterWindow } from './light.ts';

// Small sheets of fine spray, the slower vapour behind them, and wind torn off
// the advancing wave. Time is evaluated analytically so a seek is deterministic.
type Kind = 'mist' | 'spume' | 'lip';
export function spray(scene: T.Scene, layout: Coast, noise: T.Texture) {
  const rand = rng(9672);
  const make = (kind: Kind) => {
    const mist = kind === 'mist',
      lip = kind === 'lip';
    const points: number[] = [],
      tex: number[] = [],
      anchors: number[] = [],
      random: number[] = [],
      indices: number[] = [];
    function sheet(x: number, z: number, size: number, phase: number) {
      const k = points.length / 3,
        r = [rand(), rand(), rand(), rand()];
      for (const [u, v] of [
        [0, 0],
        [1, 0],
        [1, 1],
        [0, 1],
      ]) {
        anchors.push(x, z, size, phase);
        random.push(...r);
        points.push(x, 0, z);
        tex.push(u, v);
      }
      indices.push(k, k + 1, k + 2, k + 2, k + 3, k);
    }
    if (lip) {
      for (let i = 0; i < 680; i++) sheet(REEF[0] - 9 + 18 * rand(), 0, 0.06 + 0.36 * rand(), rand());
    } else {
      for (const [x, z, size, phase] of layout.spray) {
        if (mist) {
          if (size > 1.05) sheet(x, z, size, phase);
        } else for (let k = 0; k < 8; k++) sheet(x, z, size, phase);
      }
    }
    const g = new T.BufferGeometry();
    g.setAttribute('position', new T.Float32BufferAttribute(points, 3));
    g.setAttribute('uv', new T.Float32BufferAttribute(tex, 2));
    g.setAttribute('eruption', new T.Float32BufferAttribute(anchors, 4));
    g.setAttribute('randoms', new T.Float32BufferAttribute(random, 4));
    g.setIndex(indices);
    const mat = new T.MeshBasicNodeMaterial({
      transparent: true,
      depthWrite: false,
      side: T.DoubleSide,
      fog: false,
    });
    mat.forceSinglePass = true;
    const v = varyingProperty('vec4', 'spumeDirection');
    mat.positionNode = Fn(() => {
      const seed = attribute('randoms', 'vec4'),
        birth = attribute('eruption', 'vec4');
      const size = birth.z,
        scale = seed.z.mul(0.78).add(0.46);
      const t = fract(
        clock
          .mul(lip ? 1.8 : mist ? 0.142 : 0.475)
          .add(birth.w)
          .add(seed.w.mul(lip || mist ? 1 : 0.155))
      );
      const lift = t.mul(float(1).sub(t)).mul(4);
      const w = seed.x.sub(0.5),
        u = seed.y.sub(0.5);
      let P, width, height, strength;
      if (lip) {
        const a = birth.x.sub(REEF[0]);
        const z = fract(clock.mul(3.54 / 16.75).add(0.25))
          .mul(16.75)
          .sub(4.1875)
          .add(8.61)
          .add(a.mul(0.141))
          .sub(sin(a.mul(0.83)).mul(0.22));
        const opacity = float(1).sub(smoothstep(3.2, 9.35, length(vec2(a, z.sub(REEF[2])))));
        P = vec3(
          birth.x.add(w.mul(t)),
          opacity.mul(lift.mul(size).mul(0.436).add(0.507)).add(u.mul(0.21)),
          z.add(0.24).sub(t.mul(0.331))
        );
        width = size.mul(1.66);
        height = size.mul(0.67).add(0.128);
        strength = opacity.mul(lift).mul(0.356);
      } else if (mist) {
        P = vec3(birth.x.add(sin(t.mul(TAU)).mul(size)), size.mul(t.mul(0.56).add(0.29)), birth.y.add(u.mul(1.3)));
        width = size.mul(5.84);
        height = size.mul(2.55);
        strength = lift.mul(0.083);
      } else {
        P = vec3(
          birth.x.add(w.mul(t.add(0.19)).mul(size).mul(1.1)),
          size.mul(lift).mul(scale).mul(0.47).sub(0.128),
          birth.y.add(u.mul(size).mul(t.add(0.21)))
        );
        width = size.mul(seed.z.mul(0.43).add(0.34)).mul(t.add(0.39));
        height = size.mul(scale).mul(t.mul(0.535).add(0.673));
        strength = lift.mul(float(1).sub(smoothstep(0.43, 1, t))).mul(0.225);
      }
      const look = normalize(cameraPosition.sub(P));
      const right = normalize(vec3(look.z, 0, look.x.negate()));
      v.assign(vec4(seed.xy, t, strength));
      const skew = w.mul(uv().y.sub(0.5)).mul(lip ? 0.14 : 0.6);
      return P.add(right.mul(uv().x.sub(0.5).add(skew).mul(width))).add(vec3(0, uv().y.sub(0.5).mul(height), 0));
    })();
    const st = uv().sub(0.5).mul(2);
    const grid = uv()
      .mul(mist ? 0.435 : lip ? 0.243 : 0.375)
      .add(v.xy)
      .add(vec2(-0.066, -0.143).mul(v.z));
    const fog = texture(noise, grid);
    const grain = texture(noise, grid.mul(2.46).add(v.z.mul(0.132)));
    const signal = fog.a.mul(0.81).add(fog.b.mul(0.46)).add(grain.b.mul(0.435));
    const falloff = float(1).sub(smoothstep(0.064, 1, dot(st, st)));
    mat.colorNode = mist ? vec3(0.263, 0.349, 0.425) : lip ? vec3(0.76, 0.641, 0.566) : vec3(0.426, 0.545, 0.629);
    mat.opacityNode = falloff
      .mul(v.w)
      .mul(smoothstep(mist ? 0.235 : 0.43, mist ? 0.93 : 1.025, signal))
      .mul(float(1).sub(clusterWindow().mul(0.86)));
    const mesh = new T.Mesh(g, mat);
    mesh.frustumCulled = false;
    mesh.name = 'Sea spray / ' + kind;
    mesh.userData.threeRTMeshlets = false;
    mesh.userData.threeRTTraced = false;
    mesh.renderOrder = mist ? 20 : 21;
    scene.add(mesh);
  };
  make('mist');
  make('spume');
  make('lip');
}
