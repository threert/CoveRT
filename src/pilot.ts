import * as T from 'three/webgpu';
import { saturate } from './config.ts';
import { type Pose, chapter, chapterTimes, comparison, layers, lens, LENGTH, type Layer } from './tour.ts';

const clamp = T.MathUtils.clamp;
export const timeInTour = (n: number) => (Number.isFinite(n) ? clamp(n, 0, LENGTH - 0.001) : 0);
export function pilot(camera: T.PerspectiveCamera, canvas: HTMLCanvasElement, opts: URLSearchParams) {
  const layer = opts.get('mode') as Layer;
  const state = {
    time: timeInTour(Number(opts.get('t'))),
    seaTime: 0,
    paused: opts.has('t') && !opts.has('play'),
    mode: layers.includes(layer) ? layer : ('tour' as Layer),
    free: false,
    split: 0.5,
    speed: 1,
    clean: opts.get('ui') === 'clean',
    film: opts.get('ui') === 'film',
    help: false,
    stats: opts.has('stats'),
    lastActive: performance.now(),
    hover: false,
    dragging: false,
  };
  state.seaTime = state.time;
  const rotate = new T.Euler(0, 0, 0, 'YXZ'),
    keys = new Set<string>(),
    ahead = new T.Vector3(),
    across = new T.Vector3();
  const pointers = new Map<number, { x: number; y: number }>();
  let pinch = 0,
    interact = false;
  const wake = () => {
    state.lastActive = performance.now();
  };
  function free(value: boolean) {
    if (value === state.free) return;
    state.free = value;
    if (!value) keys.clear();
    wake();
    if (value) rotate.setFromQuaternion(camera.quaternion, 'YXZ');
    else state.seaTime = state.time;
  }
  const onHero = (t: number) => t >= chapterTimes[3] && t < chapterTimes[5];
  function seek(t: number, pause = true) {
    if (state.mode === 'rock' && !onHero(t)) state.mode = 'tour';
    free(false);
    state.seaTime = state.time = timeInTour(t);
    state.paused = pause;
    wake();
  }
  function mode(value: Layer) {
    if (!layers.includes(value)) return;
    state.mode = value;
    if (value === 'split') state.split = 0.5;
    if (value === 'rock' && (state.free || !onHero(state.time))) seek(16.7, true);
    wake();
  }
  function toggle() {
    state.paused = !state.paused;
    wake();
  }
  function chapterAt(i: number) {
    const target = chapterTimes[(i + chapterTimes.length) % chapterTimes.length];
    seek(target, state.paused);
  }
  const jump = (step: number) => chapterAt(chapter(state.time) + step);
  const restart = () => {
    mode('tour');
    state.speed = 1;
    seek(0, false);
  };
  const cycle = () => mode(layers[(layers.indexOf(state.mode) + 1) % layers.length]);
  const view = () => {
    const v = comparison(state.free && state.mode === 'tour' ? 'surface' : state.mode, state.time);
    if (state.mode === 'split') v.sweep = (state.split + 0.13) / 1.26;
    return v;
  };
  function look(x: number, y: number) {
    rotate.y -= x;
    rotate.x = clamp(rotate.x - y, -1.53, 1.53);
    rotate.z = 0;
    camera.quaternion.setFromEuler(rotate);
  }
  function fly(x: number, y: number, z: number) {
    camera.getWorldDirection(ahead);
    across.crossVectors(ahead, camera.up).normalize();
    const p = camera.position.addScaledVector(across, x).addScaledVector(ahead, z);
    p.x = clamp(p.x, -137, 137);
    p.y = clamp(p.y + y, 0.64, 124);
    p.z = clamp(p.z, -137, 137);
  }
  // A controller can take over without first needing the keyboard. Poll once
  // so the host can latch taps which began and ended between two frames.
  let held = 0,
    reclaim = false;
  function controller(dt: number) {
    let pad: Gamepad | null | undefined;
    try {
      pad = navigator.getGamepads?.().find((g) => !!g);
    } catch {
      return;
    }
    if (!pad) {
      held = 0;
      reclaim = false;
      return;
    }
    const stick = (i: number) => {
      const n = pad.axes[i] || 0;
      return Math.sign(n) * saturate((Math.abs(n) - 0.16) / 0.84);
    };
    const down = pad.buttons.reduce((mask, b, i) => (b.pressed ? mask | (1 << i) : mask), 0);
    const pressed = down & ~held;
    held = down;
    const hit = (i: number) => !!(pressed & (1 << i));
    if (pressed) wake();
    if (hit(9)) {
      state.help = !state.help;
      state.clean = false;
      keys.clear();
      return;
    }
    if (state.help) {
      if (hit(1)) state.help = false;
      return;
    }
    if (hit(1)) {
      free(false);
      reclaim = true;
      return;
    }
    if (hit(0)) toggle();
    if (hit(2)) cycle();
    if (hit(3)) state.stats = !state.stats;
    if (hit(8)) state.clean = !state.clean;
    if (hit(4) || hit(14)) jump(-1);
    if (hit(5) || hit(15)) jump(1);
    if (hit(12)) mode('rock');
    if (hit(13)) restart();
    const x = stick(0),
      z = -stick(1),
      yaw = stick(2),
      pitch = stick(3);
    const y = (pad.buttons[7]?.value || 0) - (pad.buttons[6]?.value || 0);
    if (!(x || z || yaw || pitch || Math.abs(y) > 0.06)) {
      reclaim = false;
      return;
    }
    if (reclaim || dt <= 0) return;
    free(true);
    return { x, y, z, yaw, pitch, fast: !!(down & (1 << 10)) };
  }
  function update(dt: number, take?: Pose) {
    const pad = opts.has('sequence') || opts.has('capture') ? undefined : controller(dt);
    if (!state.paused && !state.help) {
      if (state.free) state.seaTime += dt * state.speed;
      else {
        const next = (state.time + dt * state.speed) % LENGTH;
        state.seaTime = state.time =
          state.mode === 'rock' && next >= chapterTimes[5] ? chapterTimes[3] + next - chapterTimes[5] : next;
      }
    }
    if (!state.free) {
      const shot = take ?? lens(state.time);
      camera.position.set(...shot.eye);
      camera.lookAt(...shot.aim);
      const fov =
        (2 * Math.atan(Math.tan((shot.fov * Math.PI) / 360) * Math.max(1, 1.46 / camera.aspect)) * 180) / Math.PI;
      if (camera.fov !== Math.min(89, fov)) {
        camera.fov = Math.min(89, fov);
        camera.updateProjectionMatrix();
      }
    } else if (!state.help) {
      dt = Math.min(0.08, dt);
      const axis = (a: string, b: string) => Number(keys.has(a)) - Number(keys.has(b));
      const speed = dt * (keys.has('ShiftLeft') || keys.has('ShiftRight') || pad?.fast ? 24 : 5.6);
      let x = axis('KeyD', 'KeyA'),
        y = axis('KeyE', 'KeyQ'),
        z = axis('KeyW', 'KeyS');
      let yaw = axis('ArrowRight', 'ArrowLeft'),
        pitch = axis('ArrowDown', 'ArrowUp');
      if (pad) {
        x += pad.x;
        y += pad.y;
        z += pad.z;
        yaw += pad.yaw;
        pitch += pad.pitch;
      }
      if (yaw || pitch) look(yaw * dt * 1.35, pitch * dt * 1.35);
      const k = speed / Math.max(1, Math.hypot(x, y, z));
      fly(k * x, k * y, k * z);
    }
  }
  const distance = () => {
    const [a, b] = pointers.values();
    return a && b ? Math.hypot(a.x - b.x, a.y - b.y) : 0;
  };
  canvas.addEventListener('contextmenu', (e) => e.preventDefault());
  canvas.addEventListener('pointerdown', (e) => {
    if (state.help) return;
    pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
    canvas.setPointerCapture?.(e.pointerId);
    pinch = distance();
    interact = false;
  });
  canvas.addEventListener('pointermove', (e) => {
    const before = pointers.get(e.pointerId);
    if (!before || state.help) return;
    const dx = e.clientX - before.x,
      dy = e.clientY - before.y;
    if (!interact && Math.abs(dx) + Math.abs(dy) < 2) return;
    interact = true;
    free(true);
    state.dragging = true;
    before.x = e.clientX;
    before.y = e.clientY;
    const next = distance();
    if (next && pinch) {
      fly(0, 0, (next - pinch) * 0.035);
      pinch = next;
    } else if (e.buttons === 2 || e.buttons === 4) fly(-dx * 0.014, dy * 0.014, 0);
    else look((dx * 1.5) / innerHeight, (dy * 1.5) / innerHeight);
  });
  function release(e: PointerEvent) {
    if (!pointers.delete(e.pointerId)) return;
    if (!pointers.size) {
      if (!interact && !state.help) {
        state.clean = false;
        wake();
      }
      state.dragging = false;
    }
    pinch = distance();
  }
  for (const type of ['lostpointercapture', 'pointercancel', 'pointerup'] as const)
    canvas.addEventListener(type, release);
  canvas.addEventListener(
    'wheel',
    (e) => {
      if (state.help) return;
      e.preventDefault();
      free(true);
      fly(0, 0, clamp(-e.deltaY * (e.deltaMode ? 0.52 : 0.017), -6, 6));
    },
    { passive: false }
  );
  const movements = [
    'KeyW',
    'KeyA',
    'KeyS',
    'KeyD',
    'KeyQ',
    'KeyE',
    'ArrowUp',
    'ArrowDown',
    'ArrowLeft',
    'ArrowRight',
  ];
  window.addEventListener('keydown', (e) => {
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    if (state.help) {
      if (e.code === 'Escape' || e.code === 'Slash') {
        e.preventDefault();
        state.help = false;
        wake();
      }
      return;
    }
    if ((e.target as HTMLElement)?.tagName === 'INPUT' && e.code.startsWith('Arrow')) return;
    if (
      e.code === 'Space' &&
      (e.target as HTMLElement)?.tagName === 'BUTTON' &&
      (e.target as HTMLElement)?.matches?.(':focus-visible')
    )
      return;
    if (movements.includes(e.code)) {
      free(true);
      keys.add(e.code);
      e.preventDefault();
      return;
    }
    if (e.code.startsWith('Shift')) {
      keys.add(e.code);
      return;
    }
    if (e.repeat) return;
    switch (e.code) {
      case 'Space':
        toggle();
        break;
      case 'KeyF':
        free(!state.free);
        break;
      case 'KeyH':
        state.clean = !state.clean;
        break;
      case 'KeyC':
        cycle();
        break;
      case 'KeyR':
        restart();
        break;
      case 'KeyI':
      case 'KeyP':
        state.stats = !state.stats;
        break;
      case 'Comma':
        jump(-1);
        break;
      case 'Period':
        jump(1);
        break;
      case 'Slash':
        state.clean = false;
        state.help = true;
        keys.clear();
        break;
      case 'Escape':
        if (state.clean) state.clean = false;
        else if (state.free) free(false);
        else if (state.stats) state.stats = false;
        else mode('tour');
        break;
      default:
        if (/^Digit[1-8]$/.test(e.code)) chapterAt(Number(e.code.at(-1)) - 1);
        else return;
    }
    wake();
    e.preventDefault();
  });
  window.addEventListener('keyup', (e) => keys.delete(e.code));
  window.addEventListener('blur', () => {
    keys.clear();
    pointers.clear();
    state.dragging = false;
    state.hover = false;
    held = 0;
  });
  window.addEventListener('pointermove', (e) => {
    if (!state.dragging && e.pointerType !== 'touch') wake();
  });
  function scrub(ratio: number) {
    seek(saturate(ratio) * LENGTH, true);
  }
  if (state.mode === 'rock' && !onHero(state.time)) seek(16.7, !opts.has('play'));
  return { state, view, update, free, seek, mode, toggle, jump, chapterAt, restart, cycle, scrub, wake };
}
export type Pilot = ReturnType<typeof pilot>;
