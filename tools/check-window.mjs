// Use the engine's own window test. It presents 18 frames, presses W, drags,
// wheels and resizes. Observe the application without synthesizing OS input.
import { spawnSync } from 'node:child_process';
import { readFileSync, writeFileSync, readdirSync, unlinkSync } from 'node:fs';
import { join, resolve } from 'node:path';
import assert from 'node:assert/strict';

const dir = resolve('out/play'),
  exe = readdirSync(dir).find((name) => /^threert-hybrid(\.exe)?$/.test(name));
if (!exe) throw Error('Build the desktop project first with npm run native');
const sample = join(dir, 'window-test-' + process.pid + '.js');
const probe = `
;(()=>{
  const heard={};
  const watch=['keydown','keyup','pointerdown','pointermove','pointerup','wheel','resize'];
  for(const type of watch)window.addEventListener(type,()=>{heard[type]=(heard[type]||0)+1;},true);
  const byId=id=>document.getElementById(id);
  let last=0;
  function poll(){
    const state=globalThis.cove?.state;
    if(state&&state.frame!==last){
      const {frame,t,free,width,height,eye,mode,rt,sample}=state;
      const isHidden=id=>byId(id)?.hasAttribute('hidden');
      const snapshot={frame,t,free,width,height,eye,mode,rt,ready:isHidden('load')&&!isHidden('hud'),heard,
        ordinary:state.ordinary?.triangles,stats:!isHidden('stats'),count:sample?.shore,title:byId('captionTitle')?.textContent, audio:byId('audio')?.getAttribute('data-ready'), pressed:byId('audio')?.getAttribute('aria-pressed')};
      console.log('[smoke]',JSON.stringify(snapshot));
      if(frame===11)byId('measure').click();
      if(frame===13)byId('clusters').click();
      if(frame===15&&free)byId('fly').click();
      if(frame===45){byId('audio').click();byId('next').click();}
      last=frame;
    }
    requestAnimationFrame(poll);
  }
  requestAnimationFrame(poll);
})();
`;
writeFileSync(sample, readFileSync(join(dir, 'sample.js'), 'utf8') + probe);
try {
  function run(kind, args) {
    const task = spawnSync(
      join(dir, exe),
      [...args, '--size', '1152x648', '--timeout', '90', '--script', sample],
      { cwd: dir, encoding: 'utf8', timeout: 100000, maxBuffer: 8 * 1024 * 1024 }
    );
    const out = task.stdout + '\n' + task.stderr;
    writeFileSync('out/window-' + kind + '.log', out);
    if (task.error) throw task.error;
    assert.equal(task.status, 0, out.slice(-800));
    assert.ok(!out.includes('[error]'), out.slice(-800));
    return out
      .split('\n')
      .filter((l) => l.includes('[smoke] {'))
      .map((l) => JSON.parse(l.split('[smoke] ')[1]));
  }
  const records = run('smoke', ['--window-test']);
  const initial = records[0],
    end = records.at(-1);
  assert.ok(end && end.frame >= 16, 'Window test did not report enough frames');
  const moved = records.find((x) => x.free && x.eye.some((v, i) => Math.abs(v - initial.eye[i]) > 0.1));
  assert.ok(moved, 'W or wheel did not move the camera');
  for (const key of ['keydown', 'keyup', 'pointerdown', 'pointermove', 'pointerup', 'wheel'])
    assert.ok(end.heard[key], key);
  assert.ok(
    records.some((x) => x.width !== initial.width && x.height !== initial.height),
    'Resize was ignored'
  );
  assert.equal(end.mode, 'clusters');
  assert.equal(end.free, false);
  // The 18-frame input test can finish before streaming has filled the scene.
  const live = run('controls', ['--window-bench', '--frames', '112']).at(-1);
  assert.ok(live.ready && live.count > 0, 'Scene or interface missing');
  assert.equal(live.ordinary, JSON.parse(readFileSync('web/data/meshes.json')).triangles);
  assert.equal(live.mode, 'clusters');
  assert.equal(live.stats, true);
  assert.ok(live.t >= 3.65);
  assert.equal(live.audio, 'yes');
  console.log(
    'Window passed',
    JSON.stringify({
      frames: end.frame,
      heard: end.heard,
      initial: [initial.width, initial.height],
      resized: [end.width, end.height],
      view: live.mode,
      stats: live.stats,
      rt: live.rt,
      audio: live.audio,
    })
  );
} finally {
  unlinkSync(sample);
}
