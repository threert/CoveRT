import * as T from 'three/webgpu';
import { HybridRenderer } from '@threert/three/hybrid';
import { VirtualStore } from '@threert/three/virtual';
import { clock, single, sky, sweep } from './light.ts';
import { sea, waterMap } from './sea.ts';
import { gulls } from './gulls.ts';
import { spray } from './spray.ts';
import { boat } from './boat.ts';
import { rocks, loadCoast, totalTriangles } from './rocks.ts';
import { inventory } from './inventory.ts';
import { meter } from './meter.ts';
import { pilot } from './pilot.ts';
import { ambience } from './ambience.ts';
import { hud } from './hud.ts';
import { LENGTH } from './tour.ts';
import { filmFrame, type Take } from './cut.ts';

// The player supplies its own hybrid WebGPURenderer, including the user's
// ray-tracing switch. Installing another pass would bypass that switch.
// The standalone web and desktop builds construct the SDK renderer here.
declare const __THREERT__: boolean;
const Renderer = typeof __THREERT__ !== 'undefined' && __THREERT__ ? T.WebGPURenderer : HybridRenderer;
type SceneRenderer = T.WebGPURenderer & {
  readonly hybridStats?: HybridRenderer['hybridStats'];
  getHybridStats?(): HybridRenderer['hybridStats'];
};

const options = new URLSearchParams((globalThis as { coveQuery?: string }).coveQuery ?? location.search);
function status(s: string, pct?: number) {
  const el = document.getElementById('status');
  if (el) el.textContent = s;
  const bar = document.getElementById('fill');
  if (bar && pct) bar.style.width = pct + '%';
  console.log('[CoveRT]', s);
}
function failed(error: unknown) {
  const message = error instanceof Error ? error.message : String(error);
  console.error('[CoveRT]', error);
  document.getElementById('hud')?.setAttribute('hidden', '');
  document.getElementById('load')?.removeAttribute('hidden');
  status(message, 100);
  // The web release has an optional recording. Offline players may only
  // include the live assets, in which case don't present a broken link.
  void fetch('tour.mp4', { method: 'HEAD' })
    .then((r) => {
      if (r.ok && r.headers.get('Content-Type')?.startsWith('video/'))
        document.getElementById('watch')?.removeAttribute('hidden');
    })
    .catch(() => {});
}

async function limits() {
  if (!navigator.gpu)
    throw new Error('WebGPU is unavailable. Try a WebGPU browser or the native ThreeRT player.');
  const adapter = await navigator.gpu.requestAdapter({ powerPreference: 'high-performance' });
  if (!adapter) throw new Error('No WebGPU adapter. Enable graphics acceleration or try the native player.');
  const l = adapter.limits as unknown as Record<string, number>;
  return Object.fromEntries(
    [
      'maxStorageBufferBindingSize',
      'maxBufferSize',
      'maxStorageBuffersPerShaderStage',
      'maxSampledTexturesPerShaderStage',
      'maxColorAttachmentBytesPerSample',
    ]
      .filter((k) => l[k] !== undefined)
      .map((k) => [k, l[k]])
  );
}

async function start() {
  const canvas = document.getElementById('scene') as HTMLCanvasElement;
  const measured = options.has('measure'),
    capture = options.has('capture'),
    high = options.has('high');
  const sequence = Math.max(0, Number(options.get('sequence') || 0)),
    warm = Math.max(0, Number(options.get('warm') || 36));
  const reel = (globalThis as { coveFrames?: Take[] }).coveFrames;
  const inspection = !capture && !sequence && options.has('frame')
    ? filmFrame(Number(options.get('frame'))) : undefined;
  if (inspection) {
    options.set('t', String(inspection.t));
    options.delete('play');
  }
  const offset = Number(options.get('t')) || 0;
  status('Starting ThreeRT', 19);
  if (options.has('probe')) {
    const { probeMeshlet } = await import('../engine/packages/three/src/meshlet-probe.ts');
    await probeMeshlet();
    console.log('[CoveRT] Meshlet indirect draw and pixel check passed');
  }
  const settings: ConstructorParameters<typeof HybridRenderer>[0] = {
    canvas,
    antialias: false,
    requiredLimits: await limits(),
    powerPreference: 'high-performance',
    hybrid: {
      quality: high ? 'high' : 'medium',
      ...(high ? { renderScale: 1 } : { targetFps: 60, shadowRayScale: 0.5, reflectionSamples: 1 }),
      denoiser: 'temporal',
      proxyTolerance: 0.18,
      reflections: true,
      globalIllumination: false,
      ambientOcclusion: true,
      aoRadius: 1.45,
      aoSamples: high ? 4 : 2,
      shadowSamples: high ? 2 : 1,
      reflectionRayScale: high ? 1 : 0.5,
    },
  };
  const renderer: SceneRenderer = new Renderer(settings);
  const lighting = () => renderer.hybridStats ?? renderer.getHybridStats?.();
  await renderer.init();
  const device = (renderer.backend as unknown as { device: GPUDevice }).device;
  const hw = typeof (device as GPUDevice & { createRayScene?: unknown }).createRayScene === 'function';
  renderer.shadowMap.enabled = !hw;
  renderer.toneMapping = T.NoToneMapping;
  const scene = new T.Scene(),
    camera = new T.PerspectiveCamera(37, innerWidth / innerHeight, 0.055, 1450);
  const store = new VirtualStore(renderer, {
    memoryMiB: 396,
    pixelError: 3,
    occlusionCulling: true,
    lodTransition: 0,
    minScreenRadius: 0.75,
    lookahead: 0.4,
    budgetMs: 6,
    uploadMiB: 24,
  });
  renderer.drawingPipeline = store.pipeline;
  function resize() {
    const w = Math.max(1, innerWidth),
      h = Math.max(1, innerHeight);
    const ratio = Math.min(devicePixelRatio || 1, Math.sqrt((1920 * 1080) / (w * h)));
    renderer.setPixelRatio(ratio);
    renderer.setSize(w, h);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
    const error = Math.max(1.5, Math.min(canvas.height, (canvas.width * 9) / 11) / 312);
    store.pixelError = store.pipeline.lodThreshold = error;
  }
  resize();
  window.addEventListener('resize', resize);
  status('Loading the cliffs, boat and water', 42);
  const [data, ship, light, maps] = await Promise.all([loadCoast(), boat(scene, store), sky(scene), waterMap()]);
  const coast = rocks(data, scene, store),
    counts = meter(renderer, store, [...coast.draws, ship.draw]);
  light.sun.shadow.autoUpdate = false;
  light.sun.shadow.needsUpdate = true;
  const ocean = sea(scene, light, ship, maps);
  spray(scene, coast.layout, maps.ripples);
  const flight = gulls(scene, coast.layout);
  const ordinary = inventory(scene, camera);
  console.log('[meshes]', JSON.stringify(ordinary));
  const director = pilot(camera, canvas, options),
    s = director.state,
    ui = hud(director),
    sound = ambience(director);
  let take: Take | undefined = inspection;
  function pose(dt: number) {
    if (take && (!s.paused || s.free || s.time !== take.t)) take = undefined;
    if (take) s.seaTime = take.sea;
    director.update(dt, take?.pose);
    sound.update();
    clock.value = s.seaTime;
    flight(s.seaTime);
    ship.update(s.seaTime);
    light.dome.position.copy(camera.position);
    const layer = director.view();
    sweep.value = layer.sweep;
    single.value = layer.only;
    coast.update(camera.position);
  }
  pose(0);
  scene.updateMatrixWorld();
  status('Streaming geometry', 71);
  const ready = Promise.all([...coast.pending, ship.pending]);
  const pump = setInterval(() => store.update(camera, canvas.height, 0), 12);
  try {
    await ready;
  } finally {
    clearInterval(pump);
  }
  status('Drawing the first frame', 94);
  let frame = 0,
    last = 0,
    fps = 0,
    since = 0,
    base = 0,
    started = false;
  let lastCut = 0,
    meterWasVisible = false;
  const previousEye = camera.position.clone(),
    previousAngle = camera.quaternion.clone();
  const newView = () => {
    const cut =
      previousEye.distanceToSquared(camera.position) > 16 ||
      Math.abs(previousAngle.dot(camera.quaternion)) < 0.963;
    if (cut) lastCut = frame;
    previousEye.copy(camera.position);
    previousAngle.copy(camera.quaternion);
    // Visibility in the first two frames after a cut cannot rely on last frame's
    // depth. Use coarser clusters while rebuilding the occlusion buffer. Keep
    // requesting full detail from disk even during this very short transition.
    const age = frame - lastCut;
    const scale = age < 2 ? 1.93 : age < 6 ? 1 + 0.93 * Math.pow((6 - age) * 0.25, 2) : 1;
    store.pipeline.lodThreshold = store.pixelError * scale;
  };
  const total = totalTriangles(coast.layout),
    copies = coast.layout.parts.reduce((n, p) => n + p.count, 0);
  const original = coast.layout.parts[0].sourceTriangles;
  const report = () =>
    ui.render({
      frame,
      fps,
      ray: !!lighting()?.active,
      width: canvas.width,
      height: canvas.height,
      slots: counts.slots,
      sample: (counts.sample?.frame ?? 0) > lastCut ? counts.sample : undefined,
      memory: store.stats.memory,
      total,
      copies,
      original,
      others: ordinary.triangles,
    });
  type Job = { left: number; ok: () => void; fail: (e: unknown) => void };
  let job: Job | undefined;
  const app = {
    get state() {
      return {
        t: s.time,
        meshlet: renderer.drawingPipeline === store.pipeline,
        probe: options.has('probe'),
        filmFrame: take?.index,
        seaTime: s.seaTime,
        frame,
        fps,
        paused: s.paused,
        mode: s.mode,
        free: s.free,
        hw,
        total,
        copies,
        ordinary,
        width: canvas.width,
        height: canvas.height,
        eye: camera.position.toArray(),
        split: s.split,
        slots: counts.slots,
        sample: counts.sample,
        stats: store.stats,
        rt: lighting()?.active,
        reason: lighting()?.rasterReason,
      };
    },
    seek: director.seek,
    mode: director.mode,
    play() {
      s.paused = false;
    },
    free: director.free,
    // A frame barrier for the offline film and repeatable browser tests. No pixel or
    // measurement is substituted. Both come from this scene's next GPU submission.
    async step(time: number, frames = 1, shot?: Take) {
      if (!capture || job) throw Error('The capture queue is not available');
      take = shot;
      director.seek(shot?.t ?? time);
      await new Promise<void>((ok, fail) => {
        job = { left: Math.max(1, frames), ok, fail };
      });
      return app.state;
    },
  };
  Object.assign(globalThis, { cove: app });
  const draw = () => {
    if (capture && started && !job) return;
    const now = performance.now(),
      elapsed = last ? (now - last) * 0.001 : 0;
    last = now;
    const dt = elapsed >= 0 && elapsed <= 1 ? elapsed : 0;
    if (sequence) {
      take = reel?.[frame];
      director.seek(take?.t ?? (offset + Math.max(0, frame - warm) / sequence) % LENGTH);
    }
    pose(started ? dt : 0);
    newView();
    store.update(camera, canvas.height, Math.min(0.08, dt));
    ocean.draw(renderer, camera);
    renderer.render(scene, camera);
    frame++;
    if (!started && frame >= 8 && (store.stats.loading === 0 || frame >= 42)) {
      document.getElementById('load')?.setAttribute('hidden', '');
      started = true;
      director.wake();
      since = now;
      base = frame;
    }
    if (started && now - since >= 625) {
      fps = ((frame - base) * 1000) / (now - since);
      base = frame;
      since = now;
    }
    const t = s.time,
      j = job;
    const lastStep = j && --j.left <= 0;
    const visible = ui.samplesVisible();
    const meterDue =
      measured ||
      lastStep ||
      (!capture &&
        ((visible && (!meterWasVisible || frame % 6 === 1 || frame - lastCut <= 5)) ||
          frame % 60 === 1 ||
          frame === 8));
    meterWasVisible = visible;
    const read = meterDue ? counts.read(frame) : undefined;
    if (read && measured) {
      const f = frame;
      void read.then(() => {
        if (counts.sample?.frame === f) console.log('[frame]', JSON.stringify({ t, ...counts.sample }));
      });
    }
    if (lastStep) {
      job = undefined;
      void Promise.resolve(read)
        .then(() => {
          report();
          j.ok();
        })
        .catch(j.fail);
    } else if (started) report();
    if (frame === 8 || frame === 35 || frame % 600 === 0) console.log('[CoveRT]', JSON.stringify(app.state));
  };
  renderer.setAnimationLoop(() => {
    try {
      draw();
    } catch (e) {
      void renderer.setAnimationLoop(null);
      job?.fail(e);
      failed(e);
    }
  });
}
start().catch(failed);
