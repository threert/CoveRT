import { execFileSync, spawn } from 'node:child_process';
import {
  createWriteStream,
  readFileSync,
  writeFileSync,
  readdirSync,
  mkdirSync,
  unlinkSync,
  existsSync,
} from 'node:fs';
import { join, resolve } from 'node:path';
import { LENGTH } from '../src/tour.ts';
const project = resolve(import.meta.dirname, '..'),
  out = join(project, 'out/play');
const args = process.argv.slice(2);
const opt = (key, def) => args.find((x) => x.startsWith('--' + key + '='))?.slice(key.length + 3) ?? def;
const on = (key) => args.includes('--' + key);
const shots = on('check') || on('sequence');
if (!on('no-build')) {
  mkdirSync(out, { recursive: true });
  execFileSync(
    process.execPath,
    ['cli/threert.ts', 'build', 'desktop', '--renderer', 'hybrid', '--project', project, '--out', out],
    { cwd: join(project, 'engine'), stdio: 'inherit' }
  );
}
const name = readdirSync(out).find((n) => /^threert-hybrid(\.exe)?$/.test(n));
if (!name) throw Error('Missing ThreeRT executable in ' + out);
if (!shots && !on('play')) {
  console.log(join(out, name));
  process.exit(0);
}
const flags = ['--size', opt('size', shots ? '1920x1080' : '1440x810')];
const query = new URLSearchParams(opt('query', ''));
const warm = Number(opt('warm', 48)),
  fps = Number(opt('fps', 30));
if (on('high')) query.set('high', '1');
if (on('measure')) query.set('measure', '1');
const dest = resolve(opt('dest', on('sequence') ? 'out/sequence' : 'out/frame.png'));
if (shots) {
  query.set('t', opt('time', on('sequence') ? '0' : '5.7'));
  const frames = Number(opt('frames', on('sequence') ? warm + Math.round(LENGTH * fps) + 2 : 64));
  flags.push('--frames', String(frames), '--timeout', String(Math.max(90, frames * 2)));
  if (on('sequence')) {
    if (existsSync(dest) && readdirSync(dest).some((name) => /^\d+\.png$/.test(name)))
      throw Error('Choose an empty --dest for the sequence');
    mkdirSync(dest, { recursive: true });
    flags.push('--sequence', dest);
    query.set('sequence', String(fps));
    query.set('warm', String(warm));
    query.set('measure', '1');
  } else flags.push('--shot', dest);
} else flags.push('--window');
const variant = join(out, 'capture-' + process.pid + '.js');
if (query.size) {
  writeFileSync(
    variant,
    'globalThis.coveQuery=' +
      JSON.stringify('?' + query.toString()) +
      ';\n' +
      readFileSync(join(out, 'sample.js'), 'utf8')
  );
  flags.push('--script', variant);
}
try {
  const journal = on('sequence') ? createWriteStream(join(dest, 'capture.log')) : undefined;
  const child = spawn(join(out, name), flags, { cwd: out, stdio: shots ? ['ignore', 'pipe', 'pipe'] : 'inherit' });
  let reported = '';
  const tee = (pipe, sink) =>
    pipe?.on('data', (data) => {
      sink.write(data);
      journal?.write(data);
      if (data.toString().includes('[error] [CoveRT]')) {
        reported = data.toString().slice(0, 280);
        child.kill();
      }
    });
  tee(child.stdout, process.stdout);
  tee(child.stderr, process.stderr);
  const code = await new Promise((ok, fail) => {
    child.on('error', fail);
    child.on('close', (status, signal) => ok(signal || status));
  });
  if (journal) await new Promise((ok) => journal.end(ok));
  if (reported) throw Error(reported);
  if (code !== 0) throw Error('ThreeRT terminated with ' + code);
  if (shots && !existsSync(on('sequence') ? join(dest, '00000.png') : dest)) throw Error('No image written');
} finally {
  if (existsSync(variant)) unlinkSync(variant);
}
