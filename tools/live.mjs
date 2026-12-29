// Real-time run, without recording PNGs or waiting on GPU readbacks.
// Measure just one normal lap, from the first unlocked frame through wrap.
import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync, unlinkSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import assert from 'node:assert/strict';
import { openBrowser, observe, origin } from './browser.mjs';
import { chapterTimes, LENGTH, chapter } from '../src/tour.ts';
const width = +(process.env.W || 1920),
  height = +(process.env.H || 1080);
const native = process.argv.includes('--native');
const out = process.env.RESULTS || 'out/timing';
mkdirSync(out, { recursive: true });
const label = native ? 'window' : 'web';
// Share the timing lock with other ThreeRT measurements on this host.
process.env.THREERT_GPU_LOCK ??= join(existsSync('/tmp') ? '/tmp' : tmpdir(), 'threert-gpu.lock');
const { requireGpuLock } = await import('../engine/tools/lib/bench.ts');
requireGpuLock('CoveRT ' + label);
let steps, configuration;

// The same passive callback runs in the host and the browser, after each
// ordinary application update. Timestamps in the native run come from present.
function monitor(done) {
  const steps = [];
  let last;
  function tick() {
    const scene = globalThis.cove;
    if (scene && document.getElementById('load').hasAttribute('hidden')) {
      const state = scene.state;
      const { t, frame, width, height, rt } = state;
      if (!last || frame !== last.frame) {
        const row = { t, frame, now: performance.now() };
        steps.push(row);
        if (last && last.t > 36.5 && t < 1) {
          done({ steps, configuration: { width, height, rt: Boolean(rt) } });
          return;
        }
        last = row;
      }
    }
    requestAnimationFrame(tick);
  }
  requestAnimationFrame(tick);
}
if (native) {
  const dir = resolve('out/play'),
    exe = readdirSync(dir).find((n) => /^threert-hybrid(\.exe)?$/.test(n));
  if (!exe) throw Error('Build the desktop project first');
  const script = join(dir, 'timing-' + process.pid + '.js');
  // Print short groups. Some hosts limit the length of a console message.
  const probe =
    ';(' +
    monitor.toString() +
    ')(({steps,configuration})=>{console.log("[view]",JSON.stringify(configuration));for(let i=0;i<steps.length;i+=24)console.log("[lap]",JSON.stringify(steps.slice(i,i+24)));});';
  writeFileSync(script, readFileSync(join(dir, 'sample.js'), 'utf8') + '\n' + probe);
  try {
    const result = spawnSync(
      join(dir, exe),
      [
        '--window-bench',
        '--size',
        width + 'x' + height,
        '--timeout',
        '240',
        '--frames',
        process.env.FRAMES || '3250',
        '--script',
        script,
      ],
      { cwd: dir, timeout: 255000, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 }
    );
    if (result.error) throw result.error;
    const log = result.stdout + '\n' + result.stderr;
    writeFileSync(join(out, 'host.log'), log);
    assert.equal(result.status, 0, log.slice(-350));
    const read = (key) =>
      log
        .split('\n')
        .filter((s) => s.includes(key))
        .map((s) => JSON.parse(s.split(key)[1]));
    steps = read('[lap] ').flat();
    configuration = read('[view] ')[0];
    assert.ok(steps.length, 'Tour did not wrap. Increase FRAMES for a faster configuration.');
    const times = read('[present-us] ')[0];
    for (const s of steps) s.ms = times[s.frame - 1] / 1000;
  } finally {
    unlinkSync(script);
  }
} else {
  const browser = await openBrowser();
  try {
    const page = await browser.newPage({ viewport: { width, height }, deviceScaleFactor: 1 }),
      errors = observe(page);
    await page.addInitScript({ content: 'window.coveTiming=new Promise(' + monitor.toString() + ');' });
    await page.goto(origin + '/');
    await page.waitForFunction(() => window.cove?.state.frame > 10, null, { timeout: 90000 });
    ({ steps, configuration } = await page.evaluate(() => window.coveTiming));
    assert.deepEqual(errors, []);
    steps.forEach((s, i) => {
      if (i) s.ms = s.now - steps[i - 1].now;
    });
  } finally {
    await browser.close();
  }
}
assert.equal(configuration.width, width);
assert.equal(configuration.height, height);
assert.ok(steps[0].t < 0.1 && steps.at(-2).t > LENGTH - 0.13);
const rows = steps.slice(1).map((s, i) => {
  assert.equal(s.frame, steps[i].frame + 1);
  assert.ok(Number.isFinite(s.ms));
  return { frame: s.frame, t: steps[i].t, ms: s.ms };
});
function stats(group) {
  const sorted = group.map((s) => s.ms).sort((a, b) => a - b);
  const seconds = sorted.reduce((a, b) => a + b, 0) / 1000;
  const q = (p) => sorted[Math.ceil(sorted.length * p) - 1];
  return {
    frames: group.length,
    seconds: +seconds.toFixed(3),
    fps: +(group.length / seconds).toFixed(2),
    p50Ms: +q(0.5).toFixed(3),
    p95Ms: +q(0.95).toFixed(3),
    p99Ms: +q(0.99).toFixed(3),
    maxMs: +q(1).toFixed(3),
  };
}
const summary = {
  ...configuration,
  clock: native ? 'hidden window present interval' : 'animation frame interval',
  overview: stats(rows),
  chapters: chapterTimes.map((from, i) => ({ from, ...stats(rows.filter((s) => chapter(s.t) === i)) })),
};
writeFileSync(
  join(out, label + '.csv'),
  'frame,t,ms\n' + rows.map((s) => [s.frame, s.t, s.ms].join(',')).join('\n') + '\n'
);
writeFileSync(join(out, label + '.json'), JSON.stringify(summary, null, 2) + '\n');
console.log(label, JSON.stringify(summary.overview));
